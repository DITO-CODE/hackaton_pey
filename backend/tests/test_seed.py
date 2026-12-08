from decimal import Decimal

from sqlalchemy import func, select

from app.models import CodiQr, OrderStatus, Quote, QuoteStatus, Review, ServiceOrder, Technician
from scripts.seed import seed

RATE = Decimal("0.10")


def test_loads_once_and_keeps_existing_data(db):
    db.add(Technician(name="Real", specialty="Plomería"))
    db.commit()

    created = seed(db, RATE)

    assert created == 144
    assert seed(db, RATE) == 0
    assert db.scalar(select(func.count(Technician.id))) == 27
    assert db.scalar(select(func.count(ServiceOrder.id))) == 144


def test_data_respects_business_rules(db):
    seed(db, RATE)
    paid = (OrderStatus.PAID_DELIVERED, OrderStatus.COMPLETED_RATED)

    for technician in db.scalars(select(Technician)):
        jobs = db.scalar(
            select(func.count(ServiceOrder.id))
            .join(Quote, Quote.id == ServiceOrder.accepted_quote_id)
            .where(Quote.technician_id == technician.id, ServiceOrder.status.in_(paid))
        )
        assert technician.completed_jobs_count == jobs
    for order in db.scalars(select(ServiceOrder)):
        quotes = db.scalars(select(Quote).where(Quote.order_id == order.id)).all()
        accepted = [q for q in quotes if q.status == QuoteStatus.ACCEPTED]
        assert order.num_ref == f"ORD-{order.id}"
        assert bool(quotes) == (order.status != OrderStatus.OPEN_FOR_QUOTES)
        assert [q.id for q in accepted] == ([order.accepted_quote_id] if order.accepted_quote_id else [])
        assert (order.gross_amount is not None) == (order.status in paid)
    assert db.scalar(select(func.count(Review.id))) == 84
    # Un cobro pendiente de ejemplo se consultaría a Pey con un QR falso.
    assert db.scalar(select(func.count(CodiQr.id))) == 0
    pending = select(ServiceOrder.id).where(ServiceOrder.status == OrderStatus.PENDING_PAYMENT)
    assert db.scalar(pending) is None


def test_seeded_job_can_be_charged(client, db, pey):
    seed(db, RATE)
    order = db.scalar(select(ServiceOrder).where(ServiceOrder.status == OrderStatus.IN_PROGRESS))

    assert client.post(f"/api/orders/{order.id}/request-payment").status_code == 200
    assert pey.created[0]["numRef"] == str(order.id)
