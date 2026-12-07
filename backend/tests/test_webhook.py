import threading
from decimal import Decimal

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import OrderStatus, PaymentEvent, ServiceOrder, Technician
from app.payments import apply_payment


def reload(db, pending_order):
    db.expire_all()
    order, technician = pending_order
    return db.get(ServiceOrder, order.id), db.get(Technician, technician.id)


def test_payment_closes_order(db, send, pending_order):
    assert send().json() == {"outcome": "APPLIED"}

    order, technician = reload(db, pending_order)
    assert order.status == OrderStatus.PAID_DELIVERED
    assert order.gross_amount == Decimal("650.00")
    assert order.platform_fee == Decimal("65.00")
    assert order.technician_payout == Decimal("585.00")
    assert technician.completed_jobs_count == 1


def test_invalid_signature_changes_nothing(db, send, pending_order):
    response = send(secret="whsec_b3Ryby1zZWNyZXRvLWRpc3RpbnRvLWRlLXBydWViYQ==")

    assert response.status_code == 401
    order, technician = reload(db, pending_order)
    assert order.status == OrderStatus.PENDING_PAYMENT
    assert technician.completed_jobs_count == 0
    assert db.scalar(select(func.count(PaymentEvent.id))) == 0


def test_retry_is_not_counted_twice(db, send, pending_order):
    send()
    response = send()

    assert response.status_code == 200
    assert response.json() == {"outcome": "DUPLICATE"}
    assert reload(db, pending_order)[1].completed_jobs_count == 1


def test_second_payment_is_surplus(db, send, pending_order):
    send()

    assert send(transactionId="TX-2").json() == {"outcome": "SURPLUS"}
    assert reload(db, pending_order)[1].completed_jobs_count == 1


def test_amount_mismatch(db, send, pending_order):
    assert send(amount=1.00).json() == {"outcome": "AMOUNT_MISMATCH"}
    assert reload(db, pending_order)[0].status == OrderStatus.PENDING_PAYMENT


def test_unknown_qr_is_recorded(send, pending_order):
    response = send(codiQrId="OTRO")

    assert response.status_code == 200
    assert response.json() == {"outcome": "UNMATCHED"}


def test_other_events_are_ignored(send):
    assert send(type="bank.account.updated").json() == {"outcome": "IGNORED"}


def test_missing_transaction_id(send, pending_order):
    assert send(transactionId=None).status_code == 400


def test_simultaneous_payments_count_once(engine, db, pending_order):
    barrier = threading.Barrier(2)
    outcomes = []

    def pay(transaction_id):
        with Session(engine) as session:
            barrier.wait()
            outcomes.append(
                apply_payment(
                    session,
                    transaction_id=transaction_id,
                    event_type="codi.qr.payment_received",
                    amount=Decimal("650.00"),
                    codi_qr_id="QR-1",
                    num_ref="1",
                    raw_payload={},
                    fee_rate=Decimal("0.10"),
                )
            )

    threads = [threading.Thread(target=pay, args=(tx,)) for tx in ("TX-A", "TX-B")]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)

    assert sorted(outcomes) == ["APPLIED", "SURPLUS"]
    assert reload(db, pending_order)[1].completed_jobs_count == 1


def test_odd_num_ref_does_not_lose_the_payment(send, pending_order):
    assert send(numRef=12).json() == {"outcome": "APPLIED"}


@pytest.mark.parametrize(
    "extra",
    [
        {"metadata": {"x": float("nan")}},
        {"concept": "a\u0000b"},
        {"metadata": ["\ud800", float("inf")]},
        {"numRef": "1\u0000"},
    ],
)
def test_odd_extra_values_do_not_lose_the_payment(send, pending_order, extra):
    assert send(**extra).json() == {"outcome": "APPLIED"}


@pytest.mark.parametrize("field", ["transactionId", "codiQrId"])
def test_invalid_characters_in_identifiers(send, pending_order, field):
    assert send(**{field: "A\u0000"}).status_code == 400
