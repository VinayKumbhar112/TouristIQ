#!/usr/bin/env python3
"""Exercise the deployed TouristIQ HTTP contract before accepting traffic.

Usage:
  python scripts/production_smoke.py --base-url https://api.example.gov

The script deliberately does not send SOS unless --exercise-sos is supplied.
Use a disposable account and a staging origin when exercising that path.
"""

from __future__ import annotations

import argparse
import json
import secrets
import sys
import time
from typing import Any

import httpx


def fail(message: str) -> None:
    raise RuntimeError(message)


def expect(response: httpx.Response, label: str) -> dict[str, Any]:
    if response.status_code >= 400:
        fail(f"{label} failed with HTTP {response.status_code}: {response.text[:500]}")
    try:
        return response.json()
    except ValueError as exc:
        fail(f"{label} returned invalid JSON")
        raise exc


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", required=True, help="Deployed API origin")
    parser.add_argument("--phone", help="Disposable phone number; generated when omitted")
    parser.add_argument("--password", default=secrets.token_urlsafe(18))
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--exercise-sos", action="store_true", help="Submit a real SOS test event")
    args = parser.parse_args()

    base_url = args.base_url.rstrip("/")
    phone = args.phone or f"+1999{secrets.randbelow(10**7):07d}"
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    with httpx.Client(base_url=base_url, timeout=args.timeout, follow_redirects=False) as client:
        health = expect(client.get("/api/health", headers=headers), "health")
        ready = expect(client.get("/api/ready", headers=headers), "readiness")
        if health.get("status") != "healthy" or ready.get("status") != "ready":
            fail(f"service did not report healthy/ready: {health!r} {ready!r}")

        auth_body = {
            "phoneNumber": phone,
            "password": args.password,
            "fullName": "TouristIQ smoke test",
            "age": 30,
            "nationality": "SMOKE",
            "emergencyContactPhone": phone,
            "consentLocationMonitoring": True,
            "consentEmergencyDataSharing": True,
        }
        registered_response = client.post("/api/tourist/auth/register", headers=headers, json=auth_body)
        if registered_response.status_code == 409:
            registered = expect(client.post("/api/tourist/auth/login", headers=headers, json=auth_body), "login")
        else:
            registered = expect(registered_response, "registration")
        token = registered.get("token")
        if not token:
            fail("auth response did not include a token")
        tourist_headers = {**headers, "Authorization": f"Bearer {token}"}

        pack = expect(client.get("/api/tourist/packs/current", headers=tourist_headers), "safety pack")
        routes = pack.get("routes") or []
        if not pack.get("checksumSha256") or not pack.get("packVersion") or not routes:
            fail("safety pack is missing version, checksum, or routes")

        trip_id = f"SMOKE-{int(time.time())}-{secrets.token_hex(3)}"
        trip = expect(
            client.post(
                "/api/tourist/trips",
                headers=tourist_headers,
                json={
                    "tripId": trip_id,
                    "routeId": routes[0].get("route_id"),
                    "plannedReturnTime": "2099-01-01T18:00:00Z",
                    "safetyBriefingAccepted": True,
                    "offlinePackVersion": pack["packVersion"],
                    "offlinePackChecksum": pack["checksumSha256"],
                },
            ),
            "trip creation",
        )
        expect(client.post(f"/api/tourist/trips/{trip_id}/start", headers=tourist_headers, json={}), "trip start")

        event = {
            "eventId": f"smoke-{secrets.token_hex(8)}",
            "eventType": "CHECK_IN",
            "touristId": registered["touristId"],
            "tripId": trip["tripId"],
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        telemetry = expect(client.post("/api/tourist/telemetry/batch", headers=tourist_headers, json={"events": [event]}), "telemetry")
        duplicate = expect(client.post("/api/tourist/telemetry/batch", headers=tourist_headers, json={"events": [event]}), "telemetry retry")
        if event["eventId"] not in telemetry.get("ackedEventIds", []) or event["eventId"] not in duplicate.get("ackedEventIds", []):
            fail("telemetry was not idempotently acknowledged")

        if args.exercise_sos:
            expect(
                client.post(
                    "/api/tourist/incidents/sos",
                    headers=tourist_headers,
                    json={
                        "eventId": f"smoke-sos-{secrets.token_hex(8)}",
                        "touristId": registered["touristId"],
                        "tripId": trip["tripId"],
                        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                        "signalStatus": "STRONG",
                        "batteryLevel": 0.8,
                        "touristMessage": "Production smoke test SOS; resolve immediately.",
                    },
                ),
                "SOS",
            )

    print(json.dumps({"ok": True, "touristId": registered["touristId"], "tripId": trip_id, "sosExercised": args.exercise_sos}))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (httpx.HTTPError, RuntimeError) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        raise SystemExit(1)
