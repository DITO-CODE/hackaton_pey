"""El dinero llega directo al técnico, nunca a la cuenta de la plataforma en su lugar."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import CodiQr, Technician

ADMIN = {"X-Admin-Key": "clave-admin"}
ACCOUNT = "01JACCOUNT0000000000000000"


@pytest.fixture
def settings_overrides():
    return {"admin_key": "clave-admin"}


@pytest.fixture
def job(client):
    for name in ("Juan", "Luis"):
        client.post("/api/technicians", json={"name": name, "specialty": "Plomería"})
    client.post("/api/orders", json={"client_name": "Ana", "title": "Fuga", "description": "x"})
    client.post("/api/orders/1/quotes", json={"technician_id": 1, "amount": "650.00"})
    client.post("/api/orders/1/quotes/1/accept")


@pytest.fixture
def bank(pey):
    """El Pey de prueba también responde el estado de una cuenta."""
    status = {"codiStatus": "ACTIVE"}
    original = type(pey).__call__

    class WithAccounts(type(pey)):
        def __call__(self, request):
            if request.url.path.startswith("/bank-account/"):
                self.requests.append(request)
                return httpx.Response(200, json={"id": ACCOUNT, **status})
            return original(self, request)

    pey.__class__ = WithAccounts
    return status


def expire(db):
    for qr in db.scalars(select(CodiQr)):
        qr.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()


def link(client, technician_id=1, headers=ADMIN, **body):
    return client.put(
        f"/api/technicians/{technician_id}/payout-account", json=body, headers=headers
    )


def charge(client):
    return client.post("/api/orders/1/request-payment")


def detail(client):
    return client.get("/api/orders/1?client_name=Ana").json()


def test_without_account_there_is_no_qr(client, pey, job):
    response = charge(client)

    assert response.status_code == 409
    assert "cuenta" in response.json()["detail"]
    assert pey.created == []
    assert detail(client)["status"] == "IN_PROGRESS"


def test_own_account_omits_the_bank_account(client, pey, job):
    assert link(client, own_account=True).json()["can_receive_payments"] is True

    assert charge(client).status_code == 200
    assert "bankAccountId" not in pey.created[0]


def test_technician_account_receives_the_payment(client, pey, bank, job):
    assert link(client, bank_account_id=ACCOUNT).status_code == 200

    assert charge(client).status_code == 200
    assert pey.created[0]["bankAccountId"] == ACCOUNT


def test_inactive_account_is_rejected(client, db, bank, job):
    bank["codiStatus"] = "PENDING"

    assert link(client, bank_account_id=ACCOUNT).status_code == 409
    assert db.get(Technician, 1).payout_account is None


@pytest.mark.parametrize("headers", [{}, {"X-Admin-Key": "otra"}])
def test_linking_requires_the_admin_key(client, db, job, headers):
    assert link(client, headers=headers, own_account=True).status_code == 401
    assert client.delete("/api/technicians/1/payout-account", headers=headers).status_code == 401
    assert db.get(Technician, 1).payout_account is None


@pytest.mark.parametrize("settings_overrides", [{}])
def test_linking_is_disabled_without_admin_key(client, job):
    assert link(client, own_account=True).status_code == 503


@pytest.mark.parametrize(
    "body", [{}, {"own_account": True, "bank_account_id": ACCOUNT}, {"bank_account_id": "a/b"}]
)
def test_invalid_link_body(client, job, body):
    assert link(client, **body).status_code == 422


def test_own_account_belongs_to_one_technician(client, job):
    link(client, 1, own_account=True)

    assert link(client, 2, own_account=True).status_code == 409
    client.delete("/api/technicians/1/payout-account", headers=ADMIN)
    assert link(client, 2, own_account=True).status_code == 200


def test_old_qr_disappears_when_the_account_changes(client, db, pey, bank, job):
    link(client, own_account=True)
    charge(client)
    assert detail(client)["qr"]["codi_qr_id"] == "IDC-1"

    client.delete("/api/technicians/1/payout-account", headers=ADMIN)
    assert detail(client)["qr"] is None
    assert charge(client).status_code == 409

    link(client, bank_account_id=ACCOUNT)
    assert detail(client)["qr"] is None
    # Mientras el QR viejo se pueda pagar no se crea otro: el cliente pagaría dos veces.
    assert charge(client).status_code == 409
    assert len(pey.created) == 1
    expire(db)
    assert charge(client).json()["qr"]["codi_qr_id"] == "IDC-2"
    assert db.scalars(select(CodiQr.payout_account).order_by(CodiQr.id)).all() == ["OWN", ACCOUNT]


def test_account_id_is_never_public(client, bank, job):
    link(client, bank_account_id=ACCOUNT)
    charge(client)

    for path in (
        "/api/technicians",
        "/api/technicians/1",
        "/api/orders/1?client_name=Ana",
        "/api/orders/1?technician_id=1",
    ):
        text = client.get(path).text
        assert ACCOUNT not in text and "payout_account" not in text, path


def test_filter_by_who_can_be_paid(client, job):
    link(client, 2, own_account=True)

    names = lambda query: [t["name"] for t in client.get(f"/api/technicians{query}").json()["items"]]

    assert names("?can_receive_payments=true") == ["Luis"]
    assert names("?can_receive_payments=false") == ["Juan"]


@pytest.mark.parametrize("new_account", [None, ACCOUNT])
def test_payment_to_a_replaced_account_does_not_close_the_order(
    client, db, bank, send, job, new_account
):
    link(client, own_account=True)
    charge(client)
    client.delete("/api/technicians/1/payout-account", headers=ADMIN)
    if new_account:
        link(client, bank_account_id=new_account)

    assert send(codiQrId="IDC-1").json() == {"outcome": "WRONG_ACCOUNT"}
    assert detail(client)["status"] == "PENDING_PAYMENT"
    assert db.get(Technician, 1).completed_jobs_count == 0


def test_a_bank_account_belongs_to_one_technician(client, bank, job):
    link(client, 1, bank_account_id=ACCOUNT)

    assert link(client, 2, bank_account_id=ACCOUNT).status_code == 409
    assert link(client, 1, bank_account_id=ACCOUNT).status_code == 200


def test_database_refuses_a_shared_account(db):
    db.add_all([Technician(name=n, specialty="x", payout_account="OWN") for n in ("a", "b")])

    with pytest.raises(IntegrityError):
        db.commit()


def test_old_paid_orders_are_not_shown_as_direct(client, db, pending_order):
    order = pending_order[0]
    order.status, order.gross_amount = "PAID_DELIVERED", Decimal("650.00")
    order.platform_fee, order.technician_payout = Decimal("65.00"), Decimal("585.00")
    db.commit()

    assert detail(client)["breakdown"]["direct"] is False
