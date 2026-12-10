import threading
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models import CodiQr, Technician


@pytest.fixture
def in_progress(client, db):
    db.add(Technician(name="Juan", specialty="Plomería", payout_account="OWN"))
    db.commit()
    client.post(
        "/api/orders", json={"client_name": "Ana", "title": "Fuga", "description": "En tarja"}
    )
    client.post("/api/orders/1/quotes", json={"technician_id": 1, "amount": "650.00"})
    client.post("/api/orders/1/quotes/1/accept")


def request_payment(client):
    return client.post("/api/orders/1/request-payment")


def expire_qr(db):
    for qr in db.scalars(select(CodiQr)):
        qr.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()


def paid(amount=650, status="PAID", transaction_id="TX-1"):
    return [{"id": transaction_id, "status": status, "amount": amount}]


def test_creates_qr(client, pey, in_progress):
    body = request_payment(client).json()

    assert body["status"] == "PENDING_PAYMENT"
    assert body["qr"]["qr_string"] == "qr-1"
    assert body["breakdown"] == {"total": "650.00", "confirmed": False, "direct": True, "demo": False}
    assert body["breakdown"]["confirmed"] is False
    assert pey.created[0]["amount"] == 650.0
    assert pey.created[0]["numRef"] == "1"


def test_valid_qr_is_reused(client, pey, in_progress):
    request_payment(client)

    assert request_payment(client).json()["qr"]["qr_string"] == "qr-1"
    assert len(pey.created) == 1


def test_double_click_creates_one_qr(client, pey, in_progress):
    barrier = threading.Barrier(2)
    results = []

    def click():
        barrier.wait()
        results.append(request_payment(client).json()["qr"]["codi_qr_id"])

    threads = [threading.Thread(target=click) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)

    assert results == ["IDC-1", "IDC-1"]
    assert len(pey.created) == 1


def test_expired_unpaid_qr_is_replaced(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)

    assert request_payment(client).json()["qr"]["codi_qr_id"] == "IDC-2"


def test_expired_but_paid_qr_closes_the_order(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)
    pey.transactions["IDC-1"] = paid()

    assert request_payment(client).status_code == 409
    assert len(pey.created) == 1
    assert client.get("/api/orders/1").json()["status"] == "PAID_DELIVERED"


@pytest.mark.parametrize("settings_overrides", [{"pey_test_amount": Decimal("0.01")}])
def test_test_amount_charges_one_cent(client, pey, send, in_progress):
    body = request_payment(client).json()

    assert pey.created[0]["amount"] == 0.01
    assert body["breakdown"]["total"] == "650.00"
    assert send(codiQrId="IDC-1", amount=0.01).json() == {"outcome": "APPLIED"}


def test_pey_failure_keeps_order(client, pey, in_progress):
    pey.error_status = 503

    assert request_payment(client).status_code == 502
    assert client.get("/api/orders/1").json()["status"] == "IN_PROGRESS"


def test_failed_regeneration_keeps_qr(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)
    pey.error_status = 503
    pey.error_methods = ("POST",)  # la consulta responde; falla crear el QR nuevo

    assert request_payment(client).status_code == 502
    body = client.get("/api/orders/1?client_name=Ana").json()
    assert body["status"] == "PENDING_PAYMENT"
    assert body["qr"]["codi_qr_id"] == "IDC-1"


def test_payment_on_previous_qr_still_counts(client, db, pey, send, in_progress):
    request_payment(client)
    expire_qr(db)
    request_payment(client)

    assert send(codiQrId="IDC-1").json() == {"outcome": "APPLIED"}


def test_wrong_state(client, in_progress):
    client.post("/api/orders", json={"client_name": "Eva", "title": "Luz", "description": "x"})

    assert client.post("/api/orders/2/request-payment").status_code == 409


def test_fallback_applies_paid_once_every_15_seconds(client, pey, in_progress):
    request_payment(client)
    pey.transactions["IDC-1"] = paid(status="PENDING")

    assert client.get("/api/orders/1").json()["status"] == "PENDING_PAYMENT"
    pey.transactions["IDC-1"] = paid()
    # Segunda lectura inmediata: no vuelve a consultar a Pey.
    assert client.get("/api/orders/1").json()["status"] == "PENDING_PAYMENT"


def test_fallback_closes_order_and_webhook_is_duplicate(client, pey, send, in_progress):
    request_payment(client)
    pey.transactions["IDC-1"] = paid()

    body = client.get("/api/orders/1?client_name=Ana").json()

    assert body["status"] == "PAID_DELIVERED"
    assert body["breakdown"]["confirmed"] is True
    assert send(codiQrId="IDC-1").json() == {"outcome": "DUPLICATE"}


def test_detail_answers_when_pey_fails(client, pey, in_progress):
    request_payment(client)
    pey.error_status = 500

    assert client.get("/api/orders/1").status_code == 200


def test_fallback_checks_replaced_qrs(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)
    request_payment(client)
    pey.transactions["IDC-1"] = paid()

    assert client.get("/api/orders/1").json()["status"] == "PAID_DELIVERED"


def test_no_new_qr_if_an_older_one_was_paid(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)
    request_payment(client)
    expire_qr(db)
    pey.transactions["IDC-1"] = paid()

    assert request_payment(client).status_code == 409
    assert len(pey.created) == 2


def test_paid_with_other_amount_blocks_new_qr(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)
    pey.transactions["IDC-1"] = paid(amount=655)

    assert request_payment(client).status_code == 409
    assert request_payment(client).status_code == 409
    assert len(pey.created) == 1


def test_pending_payment_blocks_new_qr_for_a_while(client, db, pey, in_progress):
    request_payment(client)
    expire_qr(db)
    pey.transactions["IDC-1"] = paid(status="PENDING")

    assert request_payment(client).status_code == 409

    for qr in db.scalars(select(CodiQr)):
        qr.expires_at = datetime.now(timezone.utc) - timedelta(minutes=6)
    db.commit()

    assert request_payment(client).json()["qr"]["codi_qr_id"] == "IDC-2"


def test_qr_reports_seconds_left(client, db, pey, in_progress):
    assert 590 <= request_payment(client).json()["qr"]["seconds_left"] <= 600

    expire_qr(db)
    pey.error_status = 503  # el detalle responde aunque la consulta falle

    assert client.get("/api/orders/1?client_name=Ana").json()["qr"]["seconds_left"] == 0
