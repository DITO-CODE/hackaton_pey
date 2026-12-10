"""Alta simulada para los jueces: siempre un centavo y nunca sobre una cuenta real."""

import pytest

from app.db import unlink_demo_accounts
from app.models import Technician

DEMO_URL = "/api/technicians/1/payout-account/demo"


@pytest.fixture
def settings_overrides():
    return {"demo_payouts": True}


@pytest.fixture
def job(client):
    """Orden 1 de $650 en curso, con un técnico sin cuenta."""
    client.post("/api/technicians", json={"name": "Juan", "specialty": "Plomería"})
    client.post(
        "/api/orders", json={"client_name": "Ana", "title": "Fuga", "description": "x"}
    )
    client.post("/api/orders/1/quotes", json={"technician_id": 1, "amount": "650"})
    client.post("/api/orders/1/quotes/1/accept")


def detail(client):
    return client.get("/api/orders/1", params={"client_name": "Ana"}).json()


def test_config_tells_the_frontend(client):
    assert client.get("/api/config").json() == {"demo_payouts": True}


def test_demo_account_charges_one_cent_and_closes_the_order(client, db, pey, send, job):
    assert client.post(DEMO_URL).json()["can_receive_payments"] is True

    body = client.post("/api/orders/1/request-payment").json()

    assert body["qr"]["amount"] == "0.01"
    assert body["breakdown"] == {"total": "650.00", "confirmed": False, "direct": False, "demo": True}
    assert pey.created[0]["amount"] == 0.01
    assert "bankAccountId" not in pey.created[0]

    assert send(codiQrId="IDC-1", amount=0.01).json() == {"outcome": "APPLIED"}
    paid = detail(client)
    assert paid["status"] == "PAID_DELIVERED"
    assert paid["breakdown"] == {"total": "650.00", "confirmed": True, "direct": False, "demo": True}


def test_registering_twice_is_harmless(client, job):
    client.post(DEMO_URL)

    assert client.post(DEMO_URL).status_code == 200


@pytest.mark.parametrize("account", ["OWN", "01JACCOUNT0000000000000000"])
def test_never_replaces_a_real_account(client, db, job, account):
    db.get(Technician, 1).payout_account = account
    db.commit()

    assert client.post(DEMO_URL).status_code == 409
    db.expire_all()
    assert db.get(Technician, 1).payout_account == account


def test_technician_is_marked_as_test_account(client, job):
    assert client.post(DEMO_URL).json()["payout_demo"] is True


def test_breakdown_follows_the_current_account(client, db, job):
    client.post(DEMO_URL)
    client.post("/api/orders/1/request-payment")

    db.get(Technician, 1).payout_account = "OWN"
    db.commit()

    assert detail(client)["breakdown"]["demo"] is False


def test_paid_order_stays_marked_as_test(client, db, engine, send, job):
    client.post(DEMO_URL)
    client.post("/api/orders/1/request-payment")
    send(codiQrId="IDC-1", amount=0.01)

    unlink_demo_accounts(engine)

    assert detail(client)["breakdown"]["demo"] is True


def test_turning_demo_off_removes_the_account_and_its_qr(client, db, engine, send, job):
    client.post(DEMO_URL)
    client.post("/api/orders/1/request-payment")

    unlink_demo_accounts(engine)

    assert detail(client)["qr"] is None
    assert db.get(Technician, 1).can_receive_payments is False
    assert send(codiQrId="IDC-1", amount=0.01).json() == {"outcome": "WRONG_ACCOUNT"}


def test_turning_demo_off_keeps_real_accounts(db, engine):
    db.add(Technician(name="Juan", specialty="x", payout_account="OWN"))
    db.commit()

    unlink_demo_accounts(engine)

    db.expire_all()
    assert db.get(Technician, 1).payout_account == "OWN"


def test_unknown_technician(client):
    assert client.post(DEMO_URL).status_code == 404


class TestDemoOff:
    @pytest.fixture
    def settings_overrides(self):
        return {}

    def test_cannot_register(self, client, job):
        assert client.get("/api/config").json() == {"demo_payouts": False}
        assert client.post(DEMO_URL).status_code == 404

    def test_old_demo_accounts_stop_charging(self, client, db, pey, job):
        db.get(Technician, 1).payout_account = "DEMO:1"
        db.commit()

        assert client.post("/api/orders/1/request-payment").status_code == 409
        assert pey.created == []
