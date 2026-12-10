import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from standardwebhooks.webhooks import Webhook

from app.config import Settings, get_settings
from app.db import Base, get_session
from app.main import app
from app.models import CodiQr, OrderStatus, Quote, QuoteStatus, ServiceOrder, Technician
from app.pey import PeyClient, get_pey
from app.routers.orders import last_reconciliation

SECRET = "whsec_dGVzdC1zZWNyZXQtc29sby1wYXJhLXBydWViYXM="
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "postgresql+psycopg://localhost/chambitas_test")


@pytest.fixture(scope="session")
def engine():
    # Las pruebas borran las tablas: nunca permitir otra base.
    assert TEST_DATABASE_URL.endswith("_test"), "La base de pruebas debe terminar en _test"
    engine = create_engine(TEST_DATABASE_URL)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine):
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    with Session(engine) as session:
        yield session


class FakePey:
    def __init__(self):
        self.created = []  # cuerpos enviados a POST /codi/qr
        self.requests = []
        self.transactions = {}  # codi_qr_id -> lista de transacciones
        self.error_status = None
        self.error_methods = ("GET", "POST")

    def __call__(self, request):
        self.requests.append(request)
        if self.error_status and request.method in self.error_methods:
            return httpx.Response(self.error_status, json={"error": {"type": "SERVICE_UNAVAILABLE"}})
        if request.method == "POST":
            self.created.append(json.loads(request.content))
            number = len(self.created)
            return httpx.Response(201, json={"id": f"IDC-{number}", "qrString": f"qr-{number}"})
        qr_id = request.url.path.rsplit("/", 1)[-1]
        return httpx.Response(
            200, json={"items": self.transactions.get(qr_id, []), "nextToken": None}
        )


@pytest.fixture
def pey():
    return FakePey()


@pytest.fixture
def settings_overrides():
    return {}


@pytest.fixture
def client(engine, db, pey, settings_overrides):
    def test_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = test_session
    app.dependency_overrides[get_settings] = lambda: Settings(
        pey_webhook_secret=SECRET, **settings_overrides
    )
    app.dependency_overrides[get_pey] = lambda: PeyClient(
        "test-key", transport=httpx.MockTransport(pey)
    )
    last_reconciliation.clear()
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def pending_order(db):
    """Orden de $650 esperando el pago del QR "QR-1"."""
    technician = Technician(name="Juan", specialty="Plomería", payout_account="OWN")
    order = ServiceOrder(
        num_ref="ORD-1",
        client_name="Ana",
        title="Fuga",
        description="Fuga en tarja",
        status=OrderStatus.PENDING_PAYMENT,
    )
    db.add_all([technician, order])
    db.flush()
    quote = Quote(
        order_id=order.id,
        technician_id=technician.id,
        amount=Decimal("650.00"),
        status=QuoteStatus.ACCEPTED,
    )
    db.add(quote)
    db.flush()
    order.accepted_quote_id = quote.id
    db.add(
        CodiQr(
            order_id=order.id,
            codi_qr_id="QR-1",
            qr_string="fake",
            amount=Decimal("650.00"),
            payout_account="OWN",
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
    )
    db.commit()
    return order, technician


@pytest.fixture
def send(client):
    def _send(secret=SECRET, **overrides):
        payload = {
            "type": "codi.qr.payment_received",
            "transactionId": "TX-1",
            "codiQrId": "QR-1",
            "amount": 650.00,
            "numRef": "1",
        } | overrides
        body = json.dumps(payload)
        message_id = f"msg_{uuid.uuid4().hex}"
        now = datetime.now(timezone.utc)
        return client.post(
            "/api/webhooks/pey",
            content=body,
            headers={
                "webhook-id": message_id,
                "webhook-timestamp": str(int(now.timestamp())),
                "webhook-signature": Webhook(secret).sign(message_id, now, body),
            },
        )

    return _send
