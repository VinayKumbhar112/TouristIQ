import asyncio
import base64
from contextlib import asynccontextmanager
import hashlib
import hmac
import json
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional
import jwt
from jwt import PyJWKClient
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Query, Header
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from app.engine.models import (
    TouristProfile,
    TouristGPSUpdate,
    Incident,
    ResponseUnit,
    Geofence,
    Coordinates
)
from app.engine.simulation import SimulationEngine
from app.engine.scenarios import TrekkingScenarioRunner
from app.tourist_repository import repository_from_environment, TouristStateRepository

@asynccontextmanager
async def app_lifespan(_app: FastAPI):
    """Start and stop the simulation ticker with the ASGI application."""
    global sim_task
    sim_task = asyncio.create_task(simulation_loop())
    global fanout_task
    if REDIS_URL:
        fanout_task = asyncio.create_task(redis_fanout_loop())
    try:
        yield
    finally:
        for task_name in ("sim_task", "fanout_task"):
            task = globals().get(task_name)
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
                globals()[task_name] = None


app = FastAPI(
    title="Smart Tourist Safety Platform API",
    description="Backend API and WebSocket stream for Tourist Safety & Response System",
    version="1.0.0",
    lifespan=app_lifespan,
)

TOURIST_TOKEN_SECRET_VALUE = os.getenv("TOURISTIQ_TOKEN_SECRET", "local-development-secret-change-me").strip()
TOURIST_TOKEN_SECRET = TOURIST_TOKEN_SECRET_VALUE.encode()
TOURISTIQ_ENV = os.getenv("TOURISTIQ_ENV", "development").strip().lower()
PRODUCTION_MODE = TOURISTIQ_ENV in {"production", "prod"}
ALLOWED_HOSTS = [host.strip() for host in os.getenv("TOURISTIQ_ALLOWED_HOSTS", "*").split(",") if host.strip()]

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("TOURISTIQ_CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=ALLOWED_HOSTS,
)

# Shared global simulation engine and scenario runner instances
sim_engine = SimulationEngine(seed=42)
trekking_runner = TrekkingScenarioRunner(sim_engine=sim_engine, tourist_id="T-101")

# WebSocket connection manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
        self.scopes: Dict[WebSocket, List[str]] = {}

    async def connect(self, websocket: WebSocket, jurisdictions: Optional[List[str]] = None):
        await websocket.accept()
        self.active_connections.append(websocket)
        self.scopes[websocket] = jurisdictions or []

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
        self.scopes.pop(websocket, None)

    async def broadcast(self, message: Dict[str, Any]):
        for connection in list(self.active_connections):
            try:
                scope = self.scopes.get(connection, [])
                scoped_message = message
                if scope and "*" not in scope:
                    if message.get("event") in {"SIMULATION_TICK", "INIT_STATE", "STATE_SNAPSHOT"}:
                        scoped_message = build_state_payload(str(message.get("event")), scope)
                    elif message.get("event") == "TOURIST_EVENT":
                        tourist = sim_engine.tourists.get(str(message.get("tourist_id")))
                        if tourist and tourist.jurisdiction not in scope:
                            continue
                await connection.send_json(scoped_message)
            except Exception:
                self.disconnect(connection)

ws_manager = ConnectionManager()

# Tourist API state is intentionally kept behind a small repository boundary so
# it can be replaced by PostgreSQL without changing the HTTP contract. The
# simulation store remains available for the command-centre training mode.
OFFICER_AUTH_REQUIRED = os.getenv("TOURISTIQ_OFFICER_AUTH_REQUIRED", "false").lower() in {"1", "true", "yes"}
OFFICER_TOKEN = os.getenv("TOURISTIQ_OFFICER_TOKEN", "").strip()
OFFICER_ID = os.getenv("TOURISTIQ_OFFICER_ID", "DISPATCH-HQ-01").strip()
OFFICER_JWKS_URL = os.getenv("TOURISTIQ_OFFICER_JWKS_URL", "").strip()
OFFICER_JWT_SECRET = os.getenv("TOURISTIQ_OFFICER_JWT_SECRET", "").strip()
OFFICER_JWT_ISSUER = os.getenv("TOURISTIQ_OFFICER_JWT_ISSUER", "").strip() or None
OFFICER_JWT_AUDIENCE = os.getenv("TOURISTIQ_OFFICER_JWT_AUDIENCE", "").strip() or None
OFFICER_JWT_ROLES_CLAIM = os.getenv("TOURISTIQ_OFFICER_JWT_ROLES_CLAIM", "roles").strip()
OFFICER_JWT_JURISDICTION_CLAIM = os.getenv("TOURISTIQ_OFFICER_JWT_JURISDICTION_CLAIM", "jurisdictions").strip()
REQUIRE_OFFICER_JURISDICTION = os.getenv("TOURISTIQ_REQUIRE_OFFICER_JURISDICTION", "false").lower() in {"1", "true", "yes"}
_officer_jwk_client = PyJWKClient(OFFICER_JWKS_URL) if OFFICER_JWKS_URL else None
REQUIRE_TOURIST_PASSWORD = os.getenv("TOURISTIQ_REQUIRE_TOURIST_PASSWORD", "false").lower() in {"1", "true", "yes"}
REQUIRE_EVENT_METADATA = os.getenv("TOURISTIQ_REQUIRE_EVENT_METADATA", "false").lower() in {"1", "true", "yes"}
PACK_SIGNING_SECRET = os.getenv("TOURISTIQ_PACK_SIGNING_SECRET", "").strip() or TOURIST_TOKEN_SECRET
ACCESS_SESSION_SECONDS = int(os.getenv("TOURISTIQ_ACCESS_SESSION_SECONDS", "900"))
REFRESH_SESSION_SECONDS = int(os.getenv("TOURISTIQ_REFRESH_SESSION_SECONDS", str(30 * 86400)))
tourist_accounts: Dict[str, Dict[str, Any]] = {}
tourist_sessions: Dict[str, Dict[str, Any]] = {}
tourist_trips: Dict[str, Dict[str, Any]] = {}
accepted_tourist_events: Dict[str, str] = {}
ws_tickets: Dict[str, Dict[str, Any]] = {}
auth_failures: Dict[str, List[float]] = {}
telemetry_windows: Dict[str, List[float]] = {}
sos_windows: Dict[str, List[float]] = {}
tourist_state: TouristStateRepository = repository_from_environment()
(
    _stored_accounts,
    _stored_sessions,
    _stored_trips,
    _stored_events,
) = tourist_state.load()
tourist_accounts.update(_stored_accounts)
tourist_sessions.update(_stored_sessions)
tourist_trips.update(_stored_trips)
accepted_tourist_events.update(_stored_events)

def _authenticate_officer_token(token: Optional[str]) -> Dict[str, Any]:
    """Validate the configured officer credential and return trusted claims.

    JWKS validation is the production path. A local HS256 secret is useful for
    a private deployment without an identity provider. The static token mode
    remains only as an explicit backwards-compatible development transition.
    """
    if not OFFICER_AUTH_REQUIRED:
        return {"sub": OFFICER_ID, "roles": ["safety_officer"]}
    if not token:
        raise HTTPException(status_code=401, detail="Officer authentication required")
    try:
        if _officer_jwk_client:
            signing_key = _officer_jwk_client.get_signing_key_from_jwt(token).key
            claims = jwt.decode(
                token,
                signing_key,
                algorithms=["RS256", "RS384", "RS512", "ES256", "ES384", "ES512"],
                issuer=OFFICER_JWT_ISSUER,
                audience=OFFICER_JWT_AUDIENCE,
                options={"require": ["sub", "exp"]},
            )
        elif OFFICER_JWT_SECRET:
            claims = jwt.decode(
                token,
                OFFICER_JWT_SECRET,
                algorithms=["HS256"],
                issuer=OFFICER_JWT_ISSUER,
                audience=OFFICER_JWT_AUDIENCE,
                options={"require": ["sub", "exp"]},
            )
        elif OFFICER_TOKEN and hmac.compare_digest(token, OFFICER_TOKEN):
            return {"sub": OFFICER_ID, "roles": ["safety_officer"]}
        else:
            raise ValueError("No matching officer credential")
    except (jwt.PyJWTError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=401, detail="Invalid officer credential") from exc

    roles = claims.get(OFFICER_JWT_ROLES_CLAIM, [])
    if isinstance(roles, str):
        roles = [roles]
    if not isinstance(roles, list) or not any(role in {"safety_officer", "dispatch", "admin"} for role in roles):
        raise HTTPException(status_code=403, detail="Officer role is not permitted")
    jurisdictions = claims.get(OFFICER_JWT_JURISDICTION_CLAIM, claims.get("jurisdiction", []))
    if isinstance(jurisdictions, str):
        jurisdictions = [jurisdictions]
    if REQUIRE_OFFICER_JURISDICTION and (not isinstance(jurisdictions, list) or not jurisdictions):
        raise HTTPException(status_code=403, detail="Officer jurisdiction claim is required")
    claims["jurisdictions"] = jurisdictions if isinstance(jurisdictions, list) else []
    return {**claims, "roles": roles}


def _require_officer_token(token: Optional[str]) -> Dict[str, Any]:
    return _authenticate_officer_token(token)

def _officer_actor(authorization: Optional[str], submitted_id: str) -> str:
    if OFFICER_AUTH_REQUIRED:
        claims = _require_officer_token(
            authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else None
        )
        return str(claims.get("sub") or OFFICER_ID)
    return submitted_id


def _require_incident_scope(authorization: Optional[str], incident: Incident) -> None:
    """Enforce jurisdiction claims for incident reads and workflow actions."""
    if not OFFICER_AUTH_REQUIRED:
        return
    token = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else None
    claims = _require_officer_token(token)
    jurisdictions = claims.get("jurisdictions") or []
    if jurisdictions and "*" not in jurisdictions and incident.jurisdiction not in jurisdictions:
        raise HTTPException(status_code=403, detail="Officer is not authorised for this jurisdiction")

class OfficerAuthMiddleware:
    """Pure ASGI middleware so auth does not introduce BaseHTTPMiddleware buffering."""

    def __init__(self, application):
        self.application = application

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.application(scope, receive, send)
            return
        path = scope.get("path", "")
        public = (
            path in {"/api/health", "/api/ready"}
            or path.startswith("/api/tourist/")
            or path in {"/docs", "/redoc", "/openapi.json"}
        )
        if path.startswith("/api/") and not public:
            headers = {key.lower(): value for key, value in scope.get("headers", [])}
            raw = headers.get(b"authorization", b"").decode("latin-1")
            token = raw[7:].strip() if raw.startswith("Bearer ") else None
            try:
                _require_officer_token(token)
            except HTTPException as exc:
                body = json.dumps({"detail": exc.detail}).encode("utf-8")
                await send({
                    "type": "http.response.start",
                    "status": exc.status_code,
                    "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
                })
                await send({"type": "http.response.body", "body": body})
                return
        await self.application(scope, receive, send)

app.add_middleware(OfficerAuthMiddleware)

def _password_digest(password: str, salt: str) -> str:
    return hashlib.scrypt(password.encode(), salt=salt.encode(), n=2**14, r=8, p=1).hex()

def _check_auth_rate_limit(identifier: str) -> None:
    now = time.time()
    recent = [stamp for stamp in auth_failures.get(identifier, []) if stamp > now - 900]
    auth_failures[identifier] = recent
    if len(recent) >= 5:
        raise HTTPException(status_code=429, detail="Too many failed login attempts; try again later")

def _record_auth_failure(identifier: str) -> None:
    auth_failures.setdefault(identifier, []).append(time.time())


def _check_write_rate_limit(bucket: Dict[str, List[float]], identifier: str, limit: int, window_seconds: float, detail: str) -> None:
    now = time.time()
    recent = [stamp for stamp in bucket.get(identifier, []) if stamp > now - window_seconds]
    if len(recent) >= limit:
        bucket[identifier] = recent
        raise HTTPException(status_code=429, detail=detail)
    recent.append(now)
    bucket[identifier] = recent


def _validate_occurred_at(value: Any) -> None:
    """Allow delayed offline events but reject timestamps too far in the future."""
    if value is None:
        return
    try:
        if isinstance(value, (int, float)):
            occurred = float(value)
        else:
            occurred = datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
        if occurred > time.time() + 300:
            raise HTTPException(status_code=400, detail="Event timestamp is too far in the future")
    except HTTPException:
        raise
    except (TypeError, ValueError, OverflowError) as exc:
        raise HTTPException(status_code=400, detail="Event timestamp is invalid") from exc

def _issue_tourist_session(tourist_id: str) -> Dict[str, Any]:
    now = int(time.time())
    payload = f"tourist:{tourist_id}:{now + ACCESS_SESSION_SECONDS}:{secrets.token_urlsafe(12)}"
    signature = hmac.new(TOURIST_TOKEN_SECRET, payload.encode(), hashlib.sha256).hexdigest()
    token = base64.urlsafe_b64encode(f"{payload}:{signature}".encode()).decode()
    expires_at = time.time() + ACCESS_SESSION_SECONDS
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    refresh_token = secrets.token_urlsafe(48)
    refresh_hash = hashlib.sha256(refresh_token.encode()).hexdigest()
    refresh_expires_at = time.time() + REFRESH_SESSION_SECONDS
    tourist_sessions[token_hash] = {
        "tourist_id": tourist_id,
        "expires_at": expires_at,
        "refresh_token_hash": refresh_hash,
        "refresh_expires_at": refresh_expires_at,
    }
    tourist_state.save_session(token_hash, tourist_id, expires_at, refresh_hash, refresh_expires_at)
    return {
        "token": token,
        "refreshToken": refresh_token,
        "expiresAt": datetime.fromtimestamp(expires_at, timezone.utc).isoformat().replace("+00:00", "Z"),
    }


def _issue_tourist_token(tourist_id: str) -> str:
    """Compatibility helper for internal callers that only need access tokens."""
    return str(_issue_tourist_session(tourist_id)["token"])

def _token_expiry_iso(seconds: int = ACCESS_SESSION_SECONDS) -> str:
    return datetime.fromtimestamp(time.time() + seconds, tz=timezone.utc).isoformat().replace("+00:00", "Z")

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

def _tourist_from_token(authorization: Optional[str]) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Bearer authentication required")
    token = authorization[7:].strip()
    session = tourist_sessions.get(hashlib.sha256(token.encode()).hexdigest())
    if not session or session["expires_at"] < time.time():
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    return str(session["tourist_id"])

def _session_hash(authorization: Optional[str]) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Bearer authentication required")
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Bearer authentication required")
    return hashlib.sha256(token.encode()).hexdigest()

def _require_tourist(authorization: Optional[str], tourist_id: Optional[str] = None) -> str:
    authenticated = _tourist_from_token(authorization)
    if tourist_id and authenticated != tourist_id:
        raise HTTPException(status_code=403, detail="Tourist session is not authorized for this resource")
    return authenticated

def _tourist_profile_payload(profile: TouristProfile, account: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    return {
        "touristId": profile.tourist_id,
        "fullName": profile.name,
        "age": profile.age,
        "nationality": profile.nationality,
        "phoneNumber": (account or {}).get("phone", profile.emergency_contact),
        "emergencyContactName": "Emergency Contact",
        "emergencyContactPhone": profile.emergency_contact,
        "extraEmergencyContacts": [],
        "medicalNotes": "",
        "preferredLanguage": "en",
        "consentLocationMonitoring": profile.consent_given,
        "consentEmergencyDataSharing": profile.consent_given,
        "consentTimestamp": _now_iso(),
        "createdAt": _now_iso(),
        "updatedAt": _now_iso(),
    }

def build_state_payload(event_name: str = "SIMULATION_TICK", jurisdictions: Optional[List[str]] = None) -> Dict[str, Any]:
    """Build complete synchronized state snapshot."""
    allowed = set(jurisdictions or [])
    filter_scope = bool(allowed and "*" not in allowed)
    tourists = [t for t in sim_engine.tourists.values() if not filter_scope or t.jurisdiction in allowed]
    incidents = [i for i in sim_engine.store.list_incidents() if not filter_scope or i.jurisdiction in allowed]
    return {
        "event": event_name,
        "sim_time": sim_engine.sim_time,
        "is_paused": sim_engine.is_paused,
        "speed_multiplier": sim_engine.speed_multiplier,
        "tourists": [t.model_dump() for t in tourists],
        "incidents": [i.model_dump() for i in incidents],
        "response_units": [u.model_dump() for u in sim_engine.store.list_response_units()],
        "geofences": [g.model_dump() for g in sim_engine.geofences],
        "stats": {
            "total_tourists": len(sim_engine.tourists),
            "high_critical_risk_count": sum(1 for t in sim_engine.tourists.values() if t.risk_level in ["HIGH", "CRITICAL"]),
            "open_incidents_count": sum(1 for i in sim_engine.store.list_incidents() if i.status not in ["RESOLVED", "FALSE_ALARM"]),
            "available_units_count": sum(1 for u in sim_engine.store.list_response_units() if u.status == "AVAILABLE")
        },
        "trekking_scenario": trekking_runner.get_state()
    }

async def broadcast_now():
    """Immediately push latest state to all connected WebSocket clients."""
    await ws_manager.broadcast(build_state_payload("SIMULATION_TICK"))

# Background simulation runner task
sim_task: Optional[asyncio.Task] = None
fanout_task: Optional[asyncio.Task] = None
REDIS_URL = os.getenv("TOURISTIQ_REDIS_URL", "").strip()
REDIS_STREAM = os.getenv("TOURISTIQ_REDIS_STREAM", "touristiq:events").strip()
REDIS_START_ID = os.getenv("TOURISTIQ_REDIS_START_ID", "$").strip() or "$"
REDIS_REQUIRED = os.getenv("TOURISTIQ_REDIS_REQUIRED", "false").lower() in {"1", "true", "yes"}

async def simulation_loop():
    """Background ticker advancing simulation state and broadcasting live events."""
    while True:
        try:
            if not sim_engine.is_paused:
                sim_engine.step(delta_seconds=2.0)
            # Always broadcast current state so UI stays responsive even when paused
            await broadcast_now()
            await asyncio.sleep(1.0)
        except asyncio.CancelledError:
            break
        except Exception as e:
            print(f"[Error in simulation_loop]: {e}")
            await asyncio.sleep(1.0)


async def redis_fanout_loop():
    """Forward durable outbox events to authenticated command-centre sockets."""
    try:
        from redis import asyncio as redis_asyncio
    except ImportError:
        print("[fanout] redis package unavailable; stream fan-out disabled")
        return
    client = redis_asyncio.from_url(REDIS_URL, decode_responses=True)
    last_id = REDIS_START_ID
    try:
        while True:
            try:
                batches = await client.xread({REDIS_STREAM: last_id}, block=1000, count=100)
                for _stream, messages in batches:
                    for message_id, fields in messages:
                        last_id = message_id
                        await ws_manager.broadcast({
                            "event": "TOURIST_EVENT",
                            "event_id": fields.get("event_id"),
                            "tourist_id": fields.get("tourist_id"),
                            "event_type": fields.get("event_type"),
                            "payload": fields.get("payload"),
                        })
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                print(f"[fanout] Redis stream read failed: {exc}")
                await asyncio.sleep(2.0)
    finally:
        await client.aclose()

# --- REST API Endpoints ---

@app.get("/api/health")
def health_check():
    return {"status": "healthy", "sim_time": sim_engine.sim_time}

@app.get("/api/ready")
def readiness_check():
    """Readiness probe for a load balancer or container orchestrator."""
    checks = {"tourist_state": "ok", "incident_store": "ok"}
    try:
        if PRODUCTION_MODE:
            if len(TOURIST_TOKEN_SECRET_VALUE) < 32 or TOURIST_TOKEN_SECRET_VALUE == "local-development-secret-change-me":
                raise RuntimeError("TOURISTIQ_TOKEN_SECRET must be a unique secret of at least 32 characters")
            if "*" in ALLOWED_HOSTS:
                raise RuntimeError("TOURISTIQ_ALLOWED_HOSTS cannot contain * in production")
            if OFFICER_AUTH_REQUIRED and not (OFFICER_JWKS_URL or OFFICER_JWT_SECRET or OFFICER_TOKEN):
                raise RuntimeError("Officer authentication is enabled but no verifier is configured")
            checks["security_config"] = "ok"
        tourist_state.load()
        sim_engine.store.list_response_units()
        if REDIS_REQUIRED:
            if not REDIS_URL:
                raise RuntimeError("Redis is required but TOURISTIQ_REDIS_URL is unset")
            import redis
            redis.Redis.from_url(REDIS_URL, socket_connect_timeout=1, socket_timeout=1).ping()
            checks["redis"] = "ok"
    except Exception:
        checks = {key: "failed" for key in {**checks, **({"redis": "failed"} if REDIS_REQUIRED else {})}}
        raise HTTPException(status_code=503, detail={"status": "not_ready", "checks": checks})
    return {"status": "ready", "checks": checks}

@app.get("/api/metrics", response_class=PlainTextResponse)
def metrics():
    """Prometheus-compatible operational gauges for deployment monitoring."""
    incidents = sim_engine.store.list_incidents()
    active_incidents = sum(1 for item in incidents if item.status not in {"RESOLVED", "FALSE_ALARM"})
    available_units = sum(1 for item in sim_engine.store.list_response_units() if item.status == "AVAILABLE")
    pending_outbox = 0
    if hasattr(tourist_state, "list_pending_outbox"):
        try:
            pending_outbox = len(tourist_state.list_pending_outbox(time.time()))
        except Exception:
            pending_outbox = -1
    lines = [
        "# HELP touristiq_tourists_total Registered tourists currently loaded",
        "# TYPE touristiq_tourists_total gauge",
        f"touristiq_tourists_total {len(sim_engine.tourists)}",
        "# HELP touristiq_open_incidents_total Open safety incidents",
        "# TYPE touristiq_open_incidents_total gauge",
        f"touristiq_open_incidents_total {active_incidents}",
        "# HELP touristiq_available_response_units Available response units",
        "# TYPE touristiq_available_response_units gauge",
        f"touristiq_available_response_units {available_units}",
        "# HELP touristiq_dashboard_websockets_active Active dashboard WebSocket connections",
        "# TYPE touristiq_dashboard_websockets_active gauge",
        f"touristiq_dashboard_websockets_active {len(ws_manager.active_connections)}",
        "# HELP touristiq_outbox_pending_events Events waiting for delivery",
        "# TYPE touristiq_outbox_pending_events gauge",
        f"touristiq_outbox_pending_events {pending_outbox}",
    ]
    return "\n".join(lines) + "\n"


@app.post("/api/officer/ws-ticket")
def issue_officer_ws_ticket(authorization: Optional[str] = Header(None)):
    """Mint a one-use, short-lived WebSocket credential.

    Browser WebSocket clients cannot set Authorization headers. Keeping the
    long-lived OIDC access token out of the URL prevents proxy and access-log
    leakage; the legacy token query remains available only for compatibility.
    """
    claims = _require_officer_token(
        authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else None
    )
    now = time.time()
    ticket = secrets.token_urlsafe(32)
    ws_tickets[ticket] = {
        "kind": "officer",
        "expires_at": now + 60.0,
        "jurisdictions": claims.get("jurisdictions") or [],
        "subject": claims.get("sub") or OFFICER_ID,
    }
    # Bound memory if a client repeatedly requests tickets without connecting.
    for value, record in list(ws_tickets.items()):
        if record.get("expires_at", 0) <= now:
            ws_tickets.pop(value, None)
    return {"ticket": ticket, "expiresAt": datetime.fromtimestamp(now + 60, timezone.utc).isoformat().replace("+00:00", "Z")}

@app.post("/api/tourist/ws-ticket")
def issue_tourist_ws_ticket(authorization: Optional[str] = Header(None)):
    """Mint a one-use tourist WebSocket credential.

    Mobile WebSocket APIs cannot reliably attach an Authorization header. The
    short-lived ticket keeps the durable bearer access token out of URLs and
    access logs while preserving tourist scoping on the server.
    """
    tourist_id = _require_tourist(authorization)
    now = time.time()
    ticket = secrets.token_urlsafe(32)
    ws_tickets[ticket] = {
        "kind": "tourist",
        "tourist_id": tourist_id,
        "expires_at": now + 60.0,
    }
    for value, record in list(ws_tickets.items()):
        if record.get("expires_at", 0) <= now:
            ws_tickets.pop(value, None)
    return {"ticket": ticket, "expiresAt": datetime.fromtimestamp(now + 60, timezone.utc).isoformat().replace("+00:00", "Z")}

@app.get("/api/state")
def get_full_state(authorization: Optional[str] = Header(None)):
    """Fallback HTTP endpoint returning complete state snapshot."""
    if not OFFICER_AUTH_REQUIRED:
        return build_state_payload("STATE_SNAPSHOT")
    token = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else None
    claims = _require_officer_token(token)
    return build_state_payload("STATE_SNAPSHOT", claims.get("jurisdictions") or [])

@app.get("/api/tourists", response_model=List[TouristProfile])
def list_tourists():
    return list(sim_engine.tourists.values())

@app.get("/api/tourists/{tourist_id}", response_model=TouristProfile)
def get_tourist(tourist_id: str):
    t = sim_engine.tourists.get(tourist_id)
    if not t:
        raise HTTPException(status_code=404, detail="Tourist not found")
    return t

@app.get("/api/geofences", response_model=List[Geofence])
def list_geofences():
    return sim_engine.geofences

@app.post("/api/geofences", response_model=Geofence)
def create_custom_geofence(gf_data: Geofence):
    """Create or update a custom geofence perimeter."""
    if not gf_data.id or gf_data.id.strip() == "":
        gf_data.id = f"gf_custom_{uuid.uuid4().hex[:8]}"

    if gf_data.type == "circle":
        if not gf_data.center or gf_data.center.lat is None or gf_data.center.lon is None:
            raise HTTPException(status_code=400, detail="Circle geofence requires a valid center coordinate (lat, lon)")
        if not gf_data.radius_meters or gf_data.radius_meters <= 0:
            raise HTTPException(status_code=400, detail="Circle geofence requires radius_meters > 0")
    elif gf_data.type == "polygon":
        if not gf_data.polygon_points or len(gf_data.polygon_points) < 3:
            raise HTTPException(status_code=400, detail="Polygon geofence requires at least 3 boundary vertices")

    created = sim_engine.add_geofence(gf_data)
    return created

@app.delete("/api/geofences/{geofence_id}")
def delete_geofence(geofence_id: str):
    """Remove a custom or existing geofence perimeter."""
    success = sim_engine.delete_geofence(geofence_id)
    if not success:
        raise HTTPException(status_code=404, detail="Geofence not found")
    return {"deleted": True, "geofence_id": geofence_id}

@app.post("/api/geofences/reset", response_model=List[Geofence])
def reset_geofences():
    """Reset geofences to initial system defaults."""
    return sim_engine.reset_geofences()

@app.get("/api/response-units", response_model=List[ResponseUnit])
def list_response_units():
    return sim_engine.store.list_response_units()

@app.get("/api/incidents", response_model=List[Incident])
def list_incidents(status: Optional[str] = Query(None), authorization: Optional[str] = Header(None)):
    incidents = sim_engine.store.list_incidents(status=status)
    if not OFFICER_AUTH_REQUIRED:
        return incidents
    token = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else None
    claims = _require_officer_token(token)
    jurisdictions = claims.get("jurisdictions") or []
    return incidents if not jurisdictions or "*" in jurisdictions else [item for item in incidents if item.jurisdiction in jurisdictions]


@app.get("/api/incidents/export")
def export_incident_audit(status: Optional[str] = None, authorization: Optional[str] = Header(None)):
    """Export the officer-visible incident timeline and evidence snapshot."""
    incidents = sim_engine.store.list_incidents(status=status)
    if OFFICER_AUTH_REQUIRED:
        token = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else None
        claims = _require_officer_token(token)
        jurisdictions = claims.get("jurisdictions") or []
        if jurisdictions and "*" not in jurisdictions:
            incidents = [item for item in incidents if item.jurisdiction in jurisdictions]
    return {
        "generatedAt": _now_iso(),
        "count": len(incidents),
        "incidents": [item.model_dump() for item in incidents],
    }

@app.get("/api/incidents/{incident_id}", response_model=Incident)
def get_incident(incident_id: str, authorization: Optional[str] = Header(None)):
    inc = sim_engine.store.get_incident(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    _require_incident_scope(authorization, inc)
    return inc

@app.get("/api/incidents/{incident_id}/recommended-units")
def get_recommended_units(incident_id: str, authorization: Optional[str] = Header(None)):
    try:
        incident = sim_engine.store.get_incident(incident_id)
        if not incident:
            raise HTTPException(status_code=404, detail="Incident not found")
        _require_incident_scope(authorization, incident)
        units = sim_engine.workflow.get_recommended_units(incident_id)
        return [{
            "unit": item["unit"].model_dump(),
            "distance_meters": item["distance_meters"],
            "distance_km": item["distance_km"],
            "is_available": item["is_available"]
        } for item in units]
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

class ActionRequest(BaseModel):
    officer_id: str = "OFFICER-HQ-01"
    note: Optional[str] = ""

class AssignRequest(BaseModel):
    officer_id: str = "OFFICER-HQ-01"
    unit_id: str

class DispatchRequest(BaseModel):
    officer_id: str = "OFFICER-HQ-01"
    eta_minutes: int = 15

class ResolveRequest(BaseModel):
    officer_id: str = "OFFICER-HQ-01"
    summary: str

class FalseAlarmRequest(BaseModel):
    officer_id: str = "OFFICER-HQ-01"
    reason: str

@app.post("/api/incidents/{incident_id}/acknowledge")
async def acknowledge_incident(incident_id: str, req: ActionRequest, authorization: Optional[str] = Header(None)):
    try:
        actor = _officer_actor(authorization, req.officer_id)
        existing = sim_engine.store.get_incident(incident_id)
        if existing:
            _require_incident_scope(authorization, existing)
        if existing and existing.status != "NEW":
            # Idempotent return if already acknowledged
            await broadcast_now()
            return existing
        inc = sim_engine.workflow.acknowledge_incident(incident_id, actor, req.note)
        await broadcast_now()
        return inc
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/incidents/{incident_id}/assign")
async def assign_unit(incident_id: str, req: AssignRequest, authorization: Optional[str] = Header(None)):
    try:
        actor = _officer_actor(authorization, req.officer_id)
        existing = sim_engine.store.get_incident(incident_id)
        if existing:
            _require_incident_scope(authorization, existing)
        inc = sim_engine.workflow.assign_response_unit(incident_id, req.unit_id, actor)
        await broadcast_now()
        return inc
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/incidents/{incident_id}/dispatch")
async def dispatch_unit(incident_id: str, req: DispatchRequest, authorization: Optional[str] = Header(None)):
    try:
        actor = _officer_actor(authorization, req.officer_id)
        existing = sim_engine.store.get_incident(incident_id)
        if existing:
            _require_incident_scope(authorization, existing)
        inc = sim_engine.workflow.dispatch_unit_responding(incident_id, actor, req.eta_minutes)
        await broadcast_now()
        return inc
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/incidents/{incident_id}/resolve")
async def resolve_incident(incident_id: str, req: ResolveRequest, authorization: Optional[str] = Header(None)):
    try:
        actor = _officer_actor(authorization, req.officer_id)
        existing = sim_engine.store.get_incident(incident_id)
        if existing:
            _require_incident_scope(authorization, existing)
        inc = sim_engine.workflow.resolve_incident(incident_id, actor, req.summary)
        # Also clear tourist emergency mode if resolved
        tid = inc.tourist_id
        if tid in sim_engine.tourists:
            sim_engine.tourist_modes[tid] = "normal"
            sim_engine.tourists[tid].risk_score = 0.0
            sim_engine.tourists[tid].risk_level = "LOW"
            sim_engine.tourists[tid].last_assessment_reason = "Incident resolved by command center"
        await broadcast_now()
        return inc
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/incidents/{incident_id}/false-alarm")
async def mark_false_alarm(incident_id: str, req: FalseAlarmRequest, authorization: Optional[str] = Header(None)):
    try:
        actor = _officer_actor(authorization, req.officer_id)
        existing = sim_engine.store.get_incident(incident_id)
        if existing:
            _require_incident_scope(authorization, existing)
        inc = sim_engine.workflow.mark_false_alarm(incident_id, actor, req.reason)
        tid = inc.tourist_id
        if tid in sim_engine.tourists:
            sim_engine.tourist_modes[tid] = "normal"
            sim_engine.tourists[tid].risk_score = 0.0
            sim_engine.tourists[tid].risk_level = "LOW"
            sim_engine.tourists[tid].last_assessment_reason = "Classified as False Alarm"
        await broadcast_now()
        return inc
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

class TransmitGuidanceRequest(BaseModel):
    officer_id: str = "OFFICER-SATARA-HQ"
    guidance_message: str

@app.post("/api/incidents/{incident_id}/transmit-guidance")
async def transmit_guidance(incident_id: str, req: TransmitGuidanceRequest, authorization: Optional[str] = Header(None)):
    actor = _officer_actor(authorization, req.officer_id)
    inc = sim_engine.store.get_incident(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    _require_incident_scope(authorization, inc)

    ts = sim_engine.sim_time
    if inc.status == "NEW":
        inc.status = "ACKNOWLEDGED"
    inc.updated_at = ts

    if not inc.evidence_breakdown:
        inc.evidence_breakdown = {}
    inc.evidence_breakdown["advisory_response"] = req.guidance_message
    inc.evidence_breakdown["advisory_timestamp"] = ts
    inc.evidence_breakdown["advisory_officer"] = actor

    inc.notes.append(f"[{actor} -> TOURIST ADVISORY]: {req.guidance_message}")
    inc.timeline.append({
        "timestamp": ts,
        "action": "GUIDANCE_ADVISORY_TRANSMITTED",
        "actor": actor,
        "from_status": inc.status,
        "to_status": inc.status,
        "reason": req.guidance_message
    })
    sim_engine.store.save_incident(inc)

    tid = inc.tourist_id
    if tid in sim_engine.tourists:
        sim_engine.tourists[tid].last_assessment_reason = f"Advisory Received from {actor}: '{req.guidance_message}'"

    await broadcast_now()
    return inc

# Simulation Controls
class SimControlRequest(BaseModel):
    action: str # "pause", "resume", "step", "reset", "set_speed"
    speed: Optional[float] = 1.0

@app.post("/api/simulation/control")
async def control_simulation(req: SimControlRequest):
    global sim_engine, trekking_runner
    if req.action == "pause":
        sim_engine.is_paused = True
    elif req.action == "resume":
        sim_engine.is_paused = False
    elif req.action == "step":
        sim_engine.step(delta_seconds=5.0)
    elif req.action == "set_speed":
        if req.speed and req.speed > 0:
            sim_engine.speed_multiplier = req.speed
    elif req.action == "reset":
        sim_engine.store.clear_all()
        sim_engine = SimulationEngine(seed=42)
        trekking_runner = TrekkingScenarioRunner(sim_engine=sim_engine, tourist_id="T-101")
    await broadcast_now()
    return {
        "status": "success",
        "is_paused": sim_engine.is_paused,
        "speed_multiplier": sim_engine.speed_multiplier,
        "sim_time": sim_engine.sim_time
    }

# Scenarios Controller
class ScenarioRequest(BaseModel):
    scenario_name: str # "trekking_escalation", "false_alarm_cafe", "sos_immediate", "signal_loss", "crowd_surge"
    tourist_id: Optional[str] = "T-101"

@app.post("/api/simulation/scenarios/run")
async def trigger_scenario(req: ScenarioRequest):
    tid = req.tourist_id or "T-101"
    if tid not in sim_engine.tourists and req.scenario_name != "crowd_surge":
        raise HTTPException(status_code=404, detail="Tourist not found")

    if req.scenario_name == "trekking_escalation":
        trekking_runner.sim = sim_engine
        trekking_runner.set_stage(5)
    elif req.scenario_name == "false_alarm_cafe":
        sim_engine.tourist_modes[tid] = "stopped"
        sim_engine.step(1080.0)
    elif req.scenario_name == "sos_immediate":
        sim_engine.tourist_modes[tid] = "sos"
        sim_engine.step(5.0)
    elif req.scenario_name == "signal_loss":
        sim_engine.tourist_modes[tid] = "lost_signal"
        sim_engine.sim_time += 360.0
        tourist = sim_engine.tourists[tid]
        evidence = sim_engine.detector.evaluate_telemetry(
            tourist,
            TouristGPSUpdate(
                tourist_id=tid,
                lat=tourist.current_location.lat if tourist.current_location else 0,
                lon=tourist.current_location.lon if tourist.current_location else 0,
                timestamp=tourist.last_update_timestamp,
                speed_kmh=0.0
            ),
            sim_engine.geofences,
            sim_engine.sim_time
        )
        score, level, reason, factors = sim_engine.risk_engine.evaluate_risk(evidence, tourist)
        tourist.risk_score = score
        tourist.risk_level = level
        tourist.last_assessment_reason = reason
        tourist.is_signal_lost = True
        tourist.signal_delay_seconds = evidence["signal_delay_seconds"]
        sim_engine.workflow.process_telemetry_risk(tourist, evidence, score, level, reason, sim_engine.sim_time)
    elif req.scenario_name == "crowd_surge":
        for gf in sim_engine.geofences:
            if gf.id == "gf_crowd_mall_road":
                gf.crowd_density = 0.92
                gf.description = "CRITICAL CROWD CONGESTION: Exceeded 90% threshold at Bamnoli Boat Jetty"
                crowd_inc = Incident(
                    incident_id=f"INC-CROWD-BAMNOLI-{int(sim_engine.sim_time)}",
                    tourist_id="ZONE-BAMNOLI-JETTY",
                    tourist_name="Bamnoli Boat Jetty Hub",
                    type="CROWD_SURGE",
                    severity="HIGH",
                    risk_score=78.0,
                    status="NEW",
                    location=gf.center or Coordinates(lat=17.7270, lon=73.7460),
                    created_at=sim_engine.sim_time,
                    updated_at=sim_engine.sim_time,
                    evidence_breakdown={
                        "zone_name": gf.name,
                        "crowd_density": 0.92,
                        "threshold": 0.80,
                        "risk_level": "HIGH",
                        "recommended_actions": [
                            "Hold departing tourist boats at Bamnoli staging point",
                            "Deploy Forest Guard crowd marshals at permit counters",
                            "Broadcast advisory alert to tourist mobile companions"
                        ]
                    },
                    notes=["Automated crowd intelligence alert: density exceeded 90% capacity at boat boarding dock."],
                    timeline=[{
                        "timestamp": sim_engine.sim_time,
                        "action": "CROWD_SURGE_DETECTED",
                        "actor": "CROWD_ENGINE",
                        "from_status": None,
                        "to_status": "NEW",
                        "severity": "HIGH",
                        "risk_score": 78.0,
                        "reason": "Crowd density reached 0.92 (Threshold: 0.80)"
                    }]
                )
                sim_engine.store.save_incident(crowd_inc)
                break
    else:
        raise HTTPException(status_code=400, detail=f"Unknown scenario {req.scenario_name}")

    await broadcast_now()
    return {
        "status": "scenario_applied",
        "scenario": req.scenario_name,
        "tourist_id": tid,
        "tourist_risk_score": sim_engine.tourists[tid].risk_score if tid in sim_engine.tourists else 78.0,
        "tourist_risk_level": sim_engine.tourists[tid].risk_level if tid in sim_engine.tourists else "HIGH",
        "active_incidents": len(sim_engine.store.list_incidents())
    }

class TrekkingStageRequest(BaseModel):
    action: str # "next", "reset", "set_stage"
    stage: Optional[int] = 1

@app.post("/api/simulation/scenarios/trekking/stage")
async def control_trekking_stage(req: TrekkingStageRequest):
    trekking_runner.sim = sim_engine
    if req.action == "next":
        res = trekking_runner.advance()
    elif req.action == "reset":
        res = trekking_runner.reset()
    elif req.action == "set_stage":
        res = trekking_runner.set_stage(req.stage or 1)
    else:
        res = trekking_runner.get_state()
    await broadcast_now()
    return res

@app.get("/api/simulation/scenarios/trekking/state")
def get_trekking_stage_state():
    return trekking_runner.get_state()

# ---------------------------------------------------------------------------
# Authenticated tourist API
# ---------------------------------------------------------------------------
class TouristAuthRequest(BaseModel):
    phoneNumber: str
    password: Optional[str] = None
    fullName: Optional[str] = None
    touristId: Optional[str] = None
    age: int = 18
    nationality: str = "Unknown"
    emergencyContactPhone: Optional[str] = None
    consentLocationMonitoring: bool = False
    consentEmergencyDataSharing: bool = False

class TouristRefreshRequest(BaseModel):
    refreshToken: str = Field(..., min_length=20, max_length=512)

class TouristTripRequest(BaseModel):
    tripId: Optional[str] = None
    routeId: Optional[str] = None
    plannedReturnTime: str = "18:00"
    companions: List[str] = []
    emergencyContacts: List[Dict[str, Any]] = []
    safetyBriefingAccepted: bool = False
    offlinePackVersion: Optional[str] = None
    offlinePackChecksum: Optional[str] = None

class TouristTripEndRequest(BaseModel):
    status: str = "COMPLETED"

class TouristAccountDeleteRequest(BaseModel):
    confirm: bool = False

class TouristEventBatch(BaseModel):
    events: List[Dict[str, Any]] = Field(..., min_length=1, max_length=500)

class TouristSOSRequest(BaseModel):
    eventId: str
    schemaVersion: Optional[int] = None
    deviceId: Optional[str] = None
    occurredAt: Optional[str] = None
    touristId: str
    tripId: Optional[str] = None
    currentLatitude: Optional[float] = None
    currentLongitude: Optional[float] = None
    lastKnownLatitude: Optional[float] = None
    lastKnownLongitude: Optional[float] = None
    timestamp: str
    touristMessage: Optional[str] = ""
    batteryLevel: Optional[float] = None
    signalStatus: Optional[str] = "UNKNOWN"

class TouristGuidanceRequest(BaseModel):
    eventId: str
    touristId: str
    tripId: Optional[str] = None
    requestType: str = "GUIDANCE"
    message: str = ""
    coordinates: Optional[Dict[str, Any]] = None
    timestamp: Optional[str] = None


MAX_EVENT_BYTES = 64 * 1024
MAX_BATCH_BYTES = 1024 * 1024
MAX_TEXT_BYTES = 4000

class TouristCheckInRequest(BaseModel):
    eventId: str
    touristId: str
    tripId: Optional[str] = None
    status: str = "SAFE"
    coordinates: Optional[Dict[str, Any]] = None
    timestamp: Optional[str] = None

def _ensure_sim_tourist(tourist_id: str, profile: Optional[Dict[str, Any]] = None) -> TouristProfile:
    existing = sim_engine.tourists.get(tourist_id)
    if existing:
        return existing
    route = sim_engine.routes[0] if getattr(sim_engine, "routes", []) else None
    tourist = TouristProfile(
        tourist_id=tourist_id,
        name=(profile or {}).get("fullName") or "Tourist",
        nationality=(profile or {}).get("nationality") or "Unknown",
        age=int((profile or {}).get("age", 18)),
        persona_type="explorer",
        emergency_contact=(profile or {}).get("emergencyContactPhone") or "",
        digital_id_hash=hashlib.sha256(tourist_id.encode()).hexdigest(),
        consent_given=True,
        planned_route=route,
    )
    sim_engine.tourists[tourist_id] = tourist
    return tourist


def _has_active_sos(tourist_id: str) -> bool:
    """Return whether an emergency SOS remains unresolved for this tourist."""
    return any(
        incident.tourist_id == tourist_id
        and incident.type in {"SOS", "SOS_EMERGENCY"}
        and incident.status not in {"RESOLVED", "FALSE_ALARM"}
        for incident in sim_engine.store.list_incidents()
    )


def _current_safety_pack_content() -> Dict[str, Any]:
    routes_by_id: Dict[str, Dict[str, Any]] = {}
    for tourist in sim_engine.tourists.values():
        route = getattr(tourist, "planned_route", None)
        if route is not None:
            routes_by_id.setdefault(route.route_id, route.model_dump())
    return {
        "geofences": [item.model_dump() for item in sim_engine.geofences],
        "routes": list(routes_by_id.values()),
        "safePoints": [],
    }


@app.get("/api/tourist/packs/current")
def get_current_safety_pack(authorization: Optional[str] = Header(None)):
    """Return the authenticated, integrity-protected offline safety dataset."""
    _require_tourist(authorization)
    content = _current_safety_pack_content()
    canonical = json.dumps(content, separators=(",", ":"), sort_keys=True).encode("utf-8")
    checksum = hashlib.sha256(canonical).hexdigest()
    signature = hmac.new(PACK_SIGNING_SECRET, canonical, hashlib.sha256).hexdigest()
    now = datetime.now(timezone.utc)
    return {
        "packVersion": f"{checksum[:16]}-v1",
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "expiresAt": (now + timedelta(hours=24)).isoformat().replace("+00:00", "Z"),
        "checksumSha256": checksum,
        "signature": signature,
        **content,
    }

@app.post("/api/tourist/auth/register")
def tourist_register(req: TouristAuthRequest):
    if not req.phoneNumber.strip() or len(req.phoneNumber.strip()) > 32:
        raise HTTPException(status_code=400, detail="A valid phone number is required")
    if req.age < 0 or req.age > 120:
        raise HTTPException(status_code=400, detail="Age must be between 0 and 120")
    if req.password is not None and len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must contain at least 8 characters")
    if REQUIRE_TOURIST_PASSWORD and not req.password:
        raise HTTPException(status_code=400, detail="Password is required for this deployment")
    if not req.consentLocationMonitoring or not req.consentEmergencyDataSharing:
        raise HTTPException(status_code=400, detail="Both safety consents are required")
    if any(account["phone"] == req.phoneNumber.strip() for account in tourist_accounts.values()):
        raise HTTPException(status_code=409, detail="A tourist account already exists for this phone number")
    tourist_id = req.touristId or f"TRQ-{secrets.randbelow(900000) + 100000}"
    if tourist_id in tourist_accounts:
        raise HTTPException(status_code=409, detail="Tourist account already exists")
    salt = secrets.token_hex(16)
    password = req.password or secrets.token_urlsafe(18)
    tourist_accounts[tourist_id] = {
        "tourist_id": tourist_id,
        "phone": req.phoneNumber.strip(),
        "full_name": req.fullName or "Explorer Guest",
        "age": req.age,
        "nationality": req.nationality,
        "emergency_contact": req.emergencyContactPhone or "",
        "salt": salt,
        "password_digest": _password_digest(password, salt),
        "consent": True,
    }
    tourist_state.save_account(tourist_id, tourist_accounts[tourist_id], time.time())
    _ensure_sim_tourist(tourist_id, {"fullName": req.fullName, "age": req.age, "nationality": req.nationality, "emergencyContactPhone": req.emergencyContactPhone})
    session = _issue_tourist_session(tourist_id)
    return {**session, "touristId": tourist_id, "profile": _tourist_profile_payload(sim_engine.tourists[tourist_id], tourist_accounts[tourist_id])}

@app.post("/api/tourist/auth/login")
def tourist_login(req: TouristAuthRequest):
    phone = req.phoneNumber.strip()
    _check_auth_rate_limit(phone or (req.touristId or "unknown"))
    account = next((a for a in tourist_accounts.values() if a["phone"] == phone or a["tourist_id"] == req.touristId), None)
    if not account:
        _record_auth_failure(phone or (req.touristId or "unknown"))
        raise HTTPException(status_code=401, detail="Invalid tourist credentials")
    if REQUIRE_TOURIST_PASSWORD and not req.password:
        _record_auth_failure(account["phone"])
        raise HTTPException(status_code=401, detail="Password is required for this deployment")
    if req.password and not hmac.compare_digest(_password_digest(req.password, account["salt"]), account["password_digest"]):
        _record_auth_failure(account["phone"])
        raise HTTPException(status_code=401, detail="Invalid tourist credentials")
    auth_failures.pop(account["phone"], None)
    session = _issue_tourist_session(account["tourist_id"])
    tourist = _ensure_sim_tourist(account["tourist_id"], {"fullName": account["full_name"], "age": account["age"], "nationality": account["nationality"], "emergencyContactPhone": account["emergency_contact"]})
    return {**session, "touristId": account["tourist_id"], "profile": _tourist_profile_payload(tourist, account)}


@app.post("/api/tourist/auth/refresh")
def tourist_refresh(req: TouristRefreshRequest):
    """Rotate a refresh token and revoke the session it replaced."""
    refresh_hash = hashlib.sha256(req.refreshToken.encode()).hexdigest()
    now = time.time()
    existing_hash, existing = next(
        ((token_hash, session) for token_hash, session in tourist_sessions.items()
         if session.get("refresh_token_hash") == refresh_hash),
        (None, None),
    )
    if not existing_hash or not existing or float(existing.get("refresh_expires_at") or 0) <= now:
        raise HTTPException(status_code=401, detail="Refresh token expired or invalid")
    tourist_id = str(existing["tourist_id"])
    tourist_sessions.pop(existing_hash, None)
    tourist_state.delete_session(existing_hash)
    session = _issue_tourist_session(tourist_id)
    tourist = _ensure_sim_tourist(tourist_id, tourist_accounts.get(tourist_id))
    return {**session, "touristId": tourist_id, "profile": _tourist_profile_payload(tourist, tourist_accounts.get(tourist_id))}

@app.post("/api/tourist/auth/logout")
def tourist_logout(authorization: Optional[str] = Header(None)):
    token_hash = _session_hash(authorization)
    _require_tourist(authorization)
    tourist_sessions.pop(token_hash, None)
    tourist_state.delete_session(token_hash)
    return {"revoked": True}

@app.get("/api/tourist/me")
def tourist_me(authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    account = tourist_accounts.get(tourist_id)
    tourist = _ensure_sim_tourist(tourist_id, account)
    return _tourist_profile_payload(tourist, account)

@app.get("/api/tourist/me/export")
def export_tourist_data(authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    account = tourist_accounts.get(tourist_id)
    if not account:
        raise HTTPException(status_code=404, detail="Tourist account not found")
    return {
        "touristId": tourist_id,
        "profile": _tourist_profile_payload(_ensure_sim_tourist(tourist_id, account), account),
        **tourist_state.export_tourist(tourist_id),
        "incidents": [item.model_dump() for item in sim_engine.store.list_incidents() if item.tourist_id == tourist_id],
    }

@app.delete("/api/tourist/me")
def delete_tourist_account(req: TouristAccountDeleteRequest, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    if not req.confirm:
        raise HTTPException(status_code=400, detail="Account deletion requires confirm=true")
    tourist_state.delete_tourist(tourist_id)
    tourist_accounts.pop(tourist_id, None)
    tourist_trips_copy = [trip_id for trip_id, trip in tourist_trips.items() if trip["tourist_id"] == tourist_id]
    for trip_id in tourist_trips_copy:
        tourist_trips.pop(trip_id, None)
    for token_hash, session in list(tourist_sessions.items()):
        if session["tourist_id"] == tourist_id:
            tourist_sessions.pop(token_hash, None)
    for event_id, owner in list(accepted_tourist_events.items()):
        if owner == tourist_id:
            accepted_tourist_events.pop(event_id, None)
    sim_engine.tourists.pop(tourist_id, None)
    sim_engine.tourist_modes.pop(tourist_id, None)
    sim_engine.store.delete_incidents_for_tourist(tourist_id)
    return {"deleted": True, "touristId": tourist_id}

@app.post("/api/tourist/trips")
def create_tourist_trip(req: TouristTripRequest, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    if not req.safetyBriefingAccepted:
        raise HTTPException(status_code=400, detail="Safety briefing must be accepted")
    trip_id = req.tripId or f"TRIP-{uuid.uuid4().hex[:12].upper()}"
    # Idempotent retries must return the existing resource before applying
    # one-active-trip constraints.
    if trip_id in tourist_trips:
        existing = tourist_trips[trip_id]
        if existing["tourist_id"] != tourist_id:
            raise HTTPException(status_code=409, detail="Trip identifier belongs to another tourist")
        return {"tripId": trip_id, "status": existing["status"]}
    if any(
        t["tourist_id"] == tourist_id and t["status"] in {"PLANNED", "ACTIVE", "PAUSED"}
        for t in tourist_trips.values()
    ):
        raise HTTPException(status_code=409, detail="Tourist already has a planned or active trip")
    if req.offlinePackVersion or req.offlinePackChecksum:
        pack_content = _current_safety_pack_content()
        pack_bytes = json.dumps(pack_content, separators=(",", ":"), sort_keys=True).encode("utf-8")
        current_checksum = hashlib.sha256(pack_bytes).hexdigest()
        current_version = f"{current_checksum[:16]}-v1"
        if req.offlinePackVersion and req.offlinePackVersion != current_version:
            raise HTTPException(status_code=409, detail="Safety pack version is stale; refresh before starting a trip")
        if req.offlinePackChecksum and req.offlinePackChecksum != current_checksum:
            raise HTTPException(status_code=409, detail="Safety pack checksum does not match the current safety data")
    route_candidates = [t.planned_route for t in sim_engine.tourists.values() if t.planned_route]
    route = next((r for r in route_candidates if not req.routeId or r.route_id == req.routeId), None)
    if route is None and route_candidates:
        route = route_candidates[0]
    tourist_trips[trip_id] = {"id": trip_id, "tourist_id": tourist_id, "route": route.model_dump() if route else None, "planned_return_time": req.plannedReturnTime, "companions": req.companions, "emergency_contacts": req.emergencyContacts, "offline_pack_version": req.offlinePackVersion, "offline_pack_checksum": req.offlinePackChecksum, "status": "PLANNED", "created_at": time.time()}
    tourist_state.save_trip(trip_id, tourist_id, tourist_trips[trip_id], time.time())
    return {"tripId": trip_id, "status": "PLANNED"}

@app.get("/api/tourist/trips")
def list_tourist_trips(authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    return [trip for trip in tourist_trips.values() if trip["tourist_id"] == tourist_id]

@app.get("/api/tourist/trips/{trip_id}")
def get_tourist_trip(trip_id: str, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    trip = tourist_trips.get(trip_id)
    if not trip or trip["tourist_id"] != tourist_id:
        raise HTTPException(status_code=404, detail="Trip not found")
    return trip

@app.post("/api/tourist/trips/{trip_id}/start")
def start_tourist_trip(trip_id: str, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    trip = tourist_trips.get(trip_id)
    if not trip or trip["tourist_id"] != tourist_id:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip["status"] in {"COMPLETED", "CANCELLED"}:
        raise HTTPException(status_code=409, detail="Completed trips cannot be restarted")
    trip["status"] = "ACTIVE"; trip.setdefault("started_at", time.time())
    tourist_state.save_trip(trip_id, tourist_id, trip, time.time())
    _ensure_sim_tourist(tourist_id, tourist_accounts.get(tourist_id))
    return {"startedAt": trip["started_at"], "status": "ACTIVE"}

@app.post("/api/tourist/trips/{trip_id}/end")
def end_tourist_trip(trip_id: str, req: TouristTripEndRequest, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    trip = tourist_trips.get(trip_id)
    if not trip or trip["tourist_id"] != tourist_id:
        raise HTTPException(status_code=404, detail="Trip not found")
    if req.status not in {"COMPLETED", "CANCELLED"}:
        raise HTTPException(status_code=400, detail="Invalid trip end status")
    trip["status"] = req.status; trip["ended_at"] = time.time()
    tourist_state.save_trip(trip_id, tourist_id, trip, time.time())
    return {"endedAt": trip["ended_at"], "status": req.status}


@app.post("/api/tourist/trips/{trip_id}/pause")
def pause_tourist_trip(trip_id: str, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    trip = tourist_trips.get(trip_id)
    if not trip or trip["tourist_id"] != tourist_id:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip["status"] != "ACTIVE":
        raise HTTPException(status_code=409, detail="Only an active trip can be paused")
    trip["status"] = "PAUSED"
    trip["paused_at"] = time.time()
    tourist_state.save_trip(trip_id, tourist_id, trip, time.time())
    return {"pausedAt": trip["paused_at"], "status": "PAUSED"}


@app.post("/api/tourist/trips/{trip_id}/resume")
def resume_tourist_trip(trip_id: str, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    trip = tourist_trips.get(trip_id)
    if not trip or trip["tourist_id"] != tourist_id:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip["status"] != "PAUSED":
        raise HTTPException(status_code=409, detail="Only a paused trip can be resumed")
    trip["status"] = "ACTIVE"
    trip["resumed_at"] = time.time()
    tourist_state.save_trip(trip_id, tourist_id, trip, time.time())
    return {"resumedAt": trip["resumed_at"], "status": "ACTIVE"}

@app.post("/api/tourist/telemetry/batch")
def ingest_tourist_telemetry(req: TouristEventBatch, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    _check_write_rate_limit(telemetry_windows, tourist_id, 120, 60.0, "Telemetry rate limit exceeded; retry later")
    try:
        batch_bytes = len(json.dumps(req.model_dump(), separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Telemetry payload is not JSON serializable") from exc
    if batch_bytes > MAX_BATCH_BYTES:
        raise HTTPException(status_code=413, detail="Telemetry batch exceeds the 1 MiB limit")
    acked: List[str] = []
    tourist = _ensure_sim_tourist(tourist_id, tourist_accounts.get(tourist_id))
    for event in req.events:
        try:
            event_bytes = len(json.dumps(event, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
        except (TypeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail="Telemetry event is not JSON serializable") from exc
        if event_bytes > MAX_EVENT_BYTES:
            raise HTTPException(status_code=413, detail="Telemetry event exceeds the 64 KiB limit")
        event_id = str(event.get("eventId", ""))
        if not event_id:
            raise HTTPException(status_code=400, detail="Every telemetry event requires eventId")
        if REQUIRE_EVENT_METADATA and (
            not event.get("deviceId") or event.get("schemaVersion") is None or not (event.get("tripId") or event.get("occurredAt") or event.get("timestamp"))
        ):
            raise HTTPException(status_code=400, detail="Telemetry requires deviceId, schemaVersion, and occurrence metadata")
        if len(event_id) > 160:
            raise HTTPException(status_code=400, detail="eventId is too long")
        if event_id in accepted_tourist_events:
            if accepted_tourist_events[event_id] != tourist_id:
                raise HTTPException(status_code=409, detail="eventId was already accepted for another tourist")
            acked.append(event_id)
            continue
        _validate_occurred_at(event.get("timestamp") or event.get("occurredAt"))
        coordinates = event.get("coordinates") or {}
        if event.get("eventType") == "GPS_PING" and coordinates.get("latitude") is not None:
            if coordinates.get("longitude") is None:
                raise HTTPException(status_code=400, detail="GPS longitude is required")
            try:
                latitude = float(coordinates["latitude"])
                longitude = float(coordinates.get("longitude"))
            except (TypeError, ValueError) as exc:
                raise HTTPException(status_code=400, detail="GPS coordinates must be numeric") from exc
            if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
                raise HTTPException(status_code=400, detail="GPS coordinates are outside valid bounds")
            gps = TouristGPSUpdate(tourist_id=tourist_id, lat=coordinates["latitude"], lon=coordinates["longitude"], timestamp=time.time(), accuracy_meters=float(coordinates.get("accuracyMeters") or 5), speed_kmh=float((coordinates.get("speedMps") or 0) * 3.6), battery_level=float((event.get("batteryLevel") or 1) * 100))
            evidence = sim_engine.detector.evaluate_telemetry(tourist, gps, sim_engine.geofences, sim_engine.sim_time)
            score, level, reason, factors = sim_engine.risk_engine.evaluate_risk(evidence, tourist)
            tourist.current_location = Coordinates(lat=gps.lat, lon=gps.lon); tourist.risk_score = score; tourist.risk_level = level; tourist.risk_factors = factors; tourist.last_assessment_reason = reason
            sim_engine.workflow.process_telemetry_risk(tourist, evidence, score, level, reason, sim_engine.sim_time)
        accepted_tourist_events[event_id] = tourist_id
        tourist_state.save_event(event_id, tourist_id, time.time(), event)
        acked.append(event_id)
    return {"ackedEventIds": acked}

@app.post("/api/tourist/incidents/sos")
async def tourist_sos(req: TouristSOSRequest, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization, req.touristId)
    if len((req.touristMessage or "").encode("utf-8")) > MAX_TEXT_BYTES:
        raise HTTPException(status_code=413, detail="SOS message is too long")
    _validate_occurred_at(req.timestamp)
    if REQUIRE_EVENT_METADATA and (not req.deviceId or req.schemaVersion is None or not req.tripId):
        raise HTTPException(status_code=400, detail="SOS requires deviceId, schemaVersion, and tripId")
    for coordinate in (req.currentLatitude, req.currentLongitude, req.lastKnownLatitude, req.lastKnownLongitude):
        if coordinate is not None or coordinate == 0:
            if not isinstance(coordinate, (int, float)):
                raise HTTPException(status_code=400, detail="SOS coordinates must be numeric")
    if req.currentLatitude is not None and not -90 <= req.currentLatitude <= 90:
        raise HTTPException(status_code=400, detail="Current latitude is outside valid bounds")
    if req.currentLongitude is not None and not -180 <= req.currentLongitude <= 180:
        raise HTTPException(status_code=400, detail="Current longitude is outside valid bounds")
    if req.eventId not in accepted_tourist_events:
        _check_write_rate_limit(sos_windows, tourist_id, 5, 900.0, "Too many SOS attempts; contact emergency services directly")
    if req.eventId in accepted_tourist_events:
        if accepted_tourist_events[req.eventId] != tourist_id:
            raise HTTPException(status_code=409, detail="eventId was already accepted for another tourist")
        existing = next(
            (item for item in sim_engine.store.list_incidents()
             if item.tourist_id == tourist_id and item.evidence_breakdown.get("event_id") == req.eventId),
            None,
        )
        return {
            "incidentId": existing.incident_id if existing else f"INC-SOS-{req.eventId}",
            "status": "RECEIVED_BY_BACKEND",
        }
    accepted_tourist_events[req.eventId] = tourist_id
    tourist_state.save_event(req.eventId, tourist_id, time.time(), req.model_dump())
    tourist = _ensure_sim_tourist(tourist_id, tourist_accounts.get(tourist_id))
    if req.currentLatitude is not None and req.currentLongitude is not None:
        tourist.current_location = Coordinates(lat=req.currentLatitude, lon=req.currentLongitude)
    evidence = {
        "event_id": req.eventId,
        "trip_id": req.tripId,
        "is_sos": True,
        "tourist_message": req.touristMessage,
        "signal_status": req.signalStatus,
        "battery_level": req.batteryLevel,
    }
    tourist.risk_score = 100.0
    tourist.risk_level = "CRITICAL"
    tourist.last_assessment_reason = "Immediate SOS distress button triggered by tourist"
    inc = sim_engine.workflow.process_telemetry_risk(tourist, evidence, 100.0, "CRITICAL", "Immediate SOS distress button triggered by tourist", time.time())
    await broadcast_now()
    return {"incidentId": inc.incident_id if inc else f"INC-SOS-{req.eventId}", "status": "RECEIVED_BY_BACKEND"}

@app.get("/api/tourist/incidents")
def list_tourist_incidents(authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    return [i.model_dump() for i in sim_engine.store.list_incidents() if i.tourist_id == tourist_id]

@app.get("/api/tourist/advisories")
def list_tourist_advisories(authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization)
    advisories = []
    for incident in sim_engine.store.list_incidents():
        if incident.tourist_id == tourist_id and incident.status not in ["RESOLVED", "FALSE_ALARM"]:
            advisories.append({
                "id": f"adv-{incident.incident_id}",
                "title": f"{incident.severity.title()} safety advisory",
                "message": incident.notes[-1] if incident.notes else "Follow the latest officer guidance.",
                "senderRole": "SAFETY_OFFICER",
                "severity": incident.severity,
                "recommendedAction": "Stay at a safe location and follow the marked return route.",
                "issuedAt": _now_iso(),
                "read": False,
                "isSimulated": False,
            })
    return advisories

@app.post("/api/tourist/incidents/{incident_id}/check-in")
async def tourist_check_in(incident_id: str, req: TouristCheckInRequest, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization, req.touristId)
    if req.status != "SAFE":
        raise HTTPException(status_code=400, detail="Only SAFE check-ins are accepted on this endpoint")
    if _has_active_sos(tourist_id):
        raise HTTPException(
            status_code=409,
            detail="An active SOS cannot be cleared by a tourist check-in; an officer must resolve the emergency.",
        )
    tourist = _ensure_sim_tourist(tourist_id, tourist_accounts.get(tourist_id))
    tourist.risk_score = 0.0
    tourist.risk_level = "LOW"
    tourist.inactivity_minutes = 0.0
    tourist.last_movement_timestamp = sim_engine.sim_time
    tourist.last_assessment_reason = "Safety check confirmed safe by tourist"
    for inc in sim_engine.store.list_incidents():
        if inc.tourist_id == tourist_id and inc.type == "ASSISTANCE_REQUEST" and inc.status not in ["RESOLVED", "FALSE_ALARM"]:
            try:
                sim_engine.workflow.resolve_incident(inc.incident_id, "TOURIST_COMPANION", "Tourist confirmed safe")
            except ValueError:
                pass
    await broadcast_now()
    return {"incidentId": incident_id, "inactivityTimerReset": True, "status": "RECEIVED_BY_BACKEND"}

@app.post("/api/tourist/incidents/{incident_id}/guidance")
async def tourist_guidance(incident_id: str, req: TouristGuidanceRequest, authorization: Optional[str] = Header(None)):
    tourist_id = _require_tourist(authorization, req.touristId)
    tourist = _ensure_sim_tourist(tourist_id, tourist_accounts.get(tourist_id))
    msg = req.message.strip() or "Tourist requested trail guidance"
    now = time.time()
    inc = next((item for item in sim_engine.store.list_incidents() if item.tourist_id == tourist_id and item.type == "ASSISTANCE_REQUEST" and item.status not in ["RESOLVED", "FALSE_ALARM"]), None)
    if inc is None:
        inc = Incident(
            incident_id=f"INC-GUIDE-{tourist_id}-{int(now)}", tourist_id=tourist_id, tourist_name=tourist.name,
            type="ASSISTANCE_REQUEST", severity="MEDIUM", risk_score=45.0, status="NEW",
            location=tourist.current_location or Coordinates(lat=17.6717, lon=73.7172), created_at=now, updated_at=now,
            evidence_breakdown={"request_type": req.requestType, "tourist_message": msg, "risk_level": "MEDIUM"},
            notes=[f"[TOURIST GUIDANCE REQUEST]: {msg}"],
            timeline=[{"timestamp": now, "action": "GUIDANCE_REQUESTED", "actor": "TOURIST_COMPANION", "from_status": None, "to_status": "NEW", "reason": msg}],
        )
    else:
        inc.updated_at = now
        inc.evidence_breakdown.update({"request_type": req.requestType, "tourist_message": msg})
        inc.notes.append(f"[TOURIST GUIDANCE REQUEST]: {msg}")
    sim_engine.store.save_incident(inc)
    await broadcast_now()
    return {"incidentId": inc.incident_id, "guidance": "Stay at your current position and follow the marked return route to the nearest safe point."}

class SafetyCheckRequest(BaseModel):
    is_safe: bool = True
    message: Optional[str] = "Tourist responded: I am fine."

@app.post("/api/tourists/{tourist_id}/safety-check")
async def tourist_safety_check(tourist_id: str, req: SafetyCheckRequest):
    tourist = sim_engine.tourists.get(tourist_id)
    if not tourist:
        raise HTTPException(status_code=404, detail="Tourist not found")

    if req.is_safe:
        if _has_active_sos(tourist_id):
            return {
                "status": "safety_check_recorded_but_emergency_active",
                "tourist_id": tourist_id,
                "risk_level": tourist.risk_level,
                "risk_score": tourist.risk_score,
            }
        sim_engine.tourist_modes[tourist_id] = "normal"
        tourist.last_movement_timestamp = sim_engine.sim_time
        tourist.inactivity_minutes = 0.0
        tourist.risk_score = 0.0
        tourist.risk_level = "LOW"
        tourist.last_assessment_reason = f"Safety check confirmed safe by tourist: '{req.message}'"

        # Also auto-resolve any active ASSISTANCE_REQUEST for this tourist
        for inc in sim_engine.store.list_incidents():
            if inc.tourist_id == tourist_id and inc.type == "ASSISTANCE_REQUEST" and inc.status not in ["RESOLVED", "FALSE_ALARM"]:
                try:
                    sim_engine.workflow.resolve_incident(inc.incident_id, "TOURIST_COMPANION", f"Tourist confirmed safe on trail: {req.message}")
                except Exception:
                    pass
        await broadcast_now()
        return {"status": "safety_check_acknowledged", "tourist_id": tourist_id, "risk_level": tourist.risk_level, "risk_score": tourist.risk_score}
    else:
        # Tourist requested guidance / assistance:
        # Set persistent guidance mode so simulation retains medium risk and stationary hold
        sim_engine.tourist_modes[tourist_id] = "guidance"
        tourist.risk_score = 45.0
        tourist.risk_level = "MEDIUM"
        msg = req.message or "Need route guidance near Vasota Fort trail"
        tourist.last_assessment_reason = f"Guidance Requested: '{msg}' — Advisory assistance ticket dispatched"

        # Check if active guidance incident already exists for this tourist
        active_guide_inc = None
        for inc in sim_engine.store.list_incidents():
            if inc.tourist_id == tourist_id and inc.status not in ["RESOLVED", "FALSE_ALARM"]:
                if inc.type == "ASSISTANCE_REQUEST":
                    active_guide_inc = inc
                    break

        res_incident_id = ""
        if active_guide_inc:
            active_guide_inc.updated_at = sim_engine.sim_time
            if tourist.current_location:
                active_guide_inc.location = tourist.current_location
            if not active_guide_inc.evidence_breakdown:
                active_guide_inc.evidence_breakdown = {}
            active_guide_inc.evidence_breakdown["request_type"] = "TRAIL_GUIDANCE"
            active_guide_inc.evidence_breakdown["tourist_message"] = msg
            active_guide_inc.evidence_breakdown["risk_level"] = "MEDIUM"
            active_guide_inc.notes.append(f"[TOURIST GUIDANCE REQUEST]: {msg}")
            active_guide_inc.timeline.append({
                "timestamp": sim_engine.sim_time,
                "action": "GUIDANCE_REQUESTED",
                "actor": "TOURIST_COMPANION",
                "from_status": active_guide_inc.status,
                "to_status": active_guide_inc.status,
                "severity": "MEDIUM",
                "risk_score": 45.0,
                "reason": msg
            })
            sim_engine.store.save_incident(active_guide_inc)
            res_incident_id = active_guide_inc.incident_id
        else:
            guidance_inc = Incident(
                incident_id=f"INC-GUIDE-{tourist_id}-{int(sim_engine.sim_time)}",
                tourist_id=tourist_id,
                tourist_name=tourist.name,
                type="ASSISTANCE_REQUEST",
                severity="MEDIUM",
                risk_score=45.0,
                status="NEW",
                location=tourist.current_location or Coordinates(lat=17.6717, lon=73.7172),
                created_at=sim_engine.sim_time,
                updated_at=sim_engine.sim_time,
                evidence_breakdown={
                    "request_type": "TRAIL_GUIDANCE",
                    "tourist_message": msg,
                    "inactivity_minutes": tourist.inactivity_minutes,
                    "deviation_meters": tourist.current_route_deviation_meters,
                    "risk_level": "MEDIUM",
                    "recommended_actions": [
                        "Transmit trail waypoint guidance to tourist device",
                        "Radio nearest forest guard squad for advisory check"
                    ]
                },
                notes=[f"[TOURIST APP GUIDANCE REQUEST]: {msg}"],
                timeline=[{
                    "timestamp": sim_engine.sim_time,
                    "action": "GUIDANCE_REQUESTED",
                    "actor": "TOURIST_COMPANION",
                    "from_status": None,
                    "to_status": "NEW",
                    "severity": "MEDIUM",
                    "risk_score": 45.0,
                    "reason": f"Tourist tapped Need Guidance: {msg}"
                }]
            )
            sim_engine.store.save_incident(guidance_inc)
            res_incident_id = guidance_inc.incident_id

        await broadcast_now()
        return {
            "status": "guidance_requested",
            "tourist_id": tourist_id,
            "risk_level": "MEDIUM",
            "risk_score": 45.0,
            "incident_id": res_incident_id
        }

# WebSocket endpoint
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    jurisdictions: List[str] = []
    ticket = websocket.query_params.get("ticket")
    if ticket:
        record = ws_tickets.pop(ticket, None)
        if not record or record.get("kind", "officer") != "officer" or record.get("expires_at", 0) <= time.time():
            await websocket.close(code=1008, reason="WebSocket ticket expired or invalid")
            return
        jurisdictions = record.get("jurisdictions") or []
    else:
        try:
            # Compatibility path for older dashboard builds. New clients use a
            # one-use ticket so bearer tokens never appear in the URL.
            claims = _require_officer_token(websocket.query_params.get("token"))
            jurisdictions = claims.get("jurisdictions") or []
        except HTTPException:
            await websocket.close(code=1008, reason="Officer authentication required")
            return
    await ws_manager.connect(websocket, jurisdictions)
    try:
        await websocket.send_json(build_state_payload("INIT_STATE"))
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)

@app.websocket("/ws/tourist/{tourist_id}")
async def tourist_websocket_endpoint(
    websocket: WebSocket,
    tourist_id: str,
    ticket: Optional[str] = Query(None),
    token: Optional[str] = Query(None),
):
    try:
        authenticated: Optional[str] = None
        if ticket:
            record = ws_tickets.pop(ticket, None)
            if record and record.get("kind") == "tourist" and record.get("expires_at", 0) > time.time():
                authenticated = str(record.get("tourist_id"))
        elif token:
            # Compatibility path for older mobile builds. New clients must use
            # the one-use ticket so bearer tokens never appear in the URL.
            authenticated = _tourist_from_token(f"Bearer {token}")
        if authenticated != tourist_id:
            await websocket.close(code=4403)
            return
        await websocket.accept()
        await websocket.send_json({"type": "CONNECTED", "touristId": tourist_id})
        for incident in sim_engine.store.list_incidents():
            if incident.tourist_id == tourist_id and incident.status not in ["RESOLVED", "FALSE_ALARM"]:
                await websocket.send_json({
                    "type": "ADVISORY",
                    "id": f"adv-{incident.incident_id}",
                    "title": f"{incident.severity.title()} safety advisory",
                    "message": incident.notes[-1] if incident.notes else "Follow officer guidance.",
                    "severity": incident.severity,
                    "recommendedAction": "Stay at a safe location and follow the marked return route.",
                })
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        return
    except Exception:
        try:
            await websocket.close(code=1011)
        except Exception:
            pass
