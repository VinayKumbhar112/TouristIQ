"""Redis Streams publisher for the transactional tourist event outbox.

Run as a separate process/container. Database acceptance remains independent of
Redis availability; failed publishes are returned to the outbox with backoff.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any

from app.tourist_repository import repository_from_environment


def _redis_client():
    try:
        import redis
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("Outbox worker requires redis>=5") from exc
    url = os.getenv("TOURISTIQ_REDIS_URL")
    if not url:
        raise RuntimeError("TOURISTIQ_REDIS_URL is required for the outbox worker")
    return redis.Redis.from_url(url, decode_responses=True)


def publish_once(repository: Any, redis_client: Any, stream: str, now: float, limit: int = 100, maxlen: int | None = None) -> int:
    claimed = repository.claim_pending_outbox(now, limit=limit)
    published = 0
    for event in claimed:
        try:
            kwargs = {"maxlen": maxlen, "approximate": True} if maxlen else {}
            redis_client.xadd(stream, {
                "event_id": event["event_id"],
                "tourist_id": event["tourist_id"],
                "event_type": event["event_type"],
                "payload": json.dumps(event["payload"], separators=(",", ":"), ensure_ascii=False),
            }, **kwargs)
            repository.acknowledge_outbox(event["event_id"], time.time())
            published += 1
        except Exception:
            attempts = int(event.get("attempts", 0))
            delay = min(300.0, 2.0 ** min(attempts, 8))
            repository.fail_outbox(event["event_id"], time.time() + delay, time.time())
    return published


def run() -> None:
    repository = repository_from_environment()
    redis_client = _redis_client()
    stream = os.getenv("TOURISTIQ_REDIS_STREAM", "touristiq:events")
    maxlen = max(100, int(os.getenv("TOURISTIQ_REDIS_MAXLEN", "10000")))
    interval = max(0.25, float(os.getenv("TOURISTIQ_OUTBOX_POLL_SECONDS", "1")))
    while True:
        publish_once(repository, redis_client, stream, time.time(), maxlen=maxlen)
        time.sleep(interval)


if __name__ == "__main__":  # pragma: no cover
    run()
