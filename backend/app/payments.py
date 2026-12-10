import logging
from decimal import Decimal

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import (
    CodiQr,
    OrderStatus,
    PaymentEvent,
    PaymentOutcome,
    Quote,
    ServiceOrder,
    Technician,
)

logger = logging.getLogger("uvicorn.error")

DUPLICATE = "DUPLICATE"
QR_PAYMENT = "codi.qr.payment_received"


def apply_consulted_payments(
    session: Session, paid: list[tuple[str, Decimal]], codi_qr_id: str
) -> None:
    """Registra pagos obtenidos al consultar Pey, con la misma lógica del webhook."""
    for transaction_id, amount in paid:
        apply_payment(
            session,
            transaction_id=transaction_id,
            event_type=QR_PAYMENT,
            amount=amount,
            codi_qr_id=codi_qr_id,
            num_ref=None,
            raw_payload={"source": "consulta", "id": transaction_id, "amount": str(amount)},
        )


def apply_payment(
    session: Session,
    *,
    transaction_id: str,
    event_type: str,
    amount: Decimal,
    codi_qr_id: str | None,
    num_ref: str | None,
    raw_payload: dict,
) -> str:
    """Única lógica que cierra una orden. Todo ocurre en una transacción."""
    # Registrar primero: una entrega simultánea del mismo evento espera aquí.
    event_id = session.execute(
        insert(PaymentEvent)
        .values(
            transaction_id=transaction_id,
            event_type=event_type,
            amount=amount,
            codi_qr_id=codi_qr_id,
            num_ref=num_ref,
            raw_payload=raw_payload,
            outcome=PaymentOutcome.UNMATCHED,
        )
        .on_conflict_do_nothing(index_elements=["transaction_id"])
        .returning(PaymentEvent.id)
    ).scalar_one_or_none()
    if event_id is None:
        session.rollback()
        return DUPLICATE

    outcome = _close_order(session, codi_qr_id, amount)
    session.execute(
        update(PaymentEvent).where(PaymentEvent.id == event_id).values(outcome=outcome)
    )
    session.commit()
    return outcome


def _close_order(session: Session, codi_qr_id: str | None, amount: Decimal) -> PaymentOutcome:
    if not codi_qr_id:
        return PaymentOutcome.UNMATCHED
    qr = session.scalar(select(CodiQr).where(CodiQr.codi_qr_id == codi_qr_id))
    if qr is None:
        return PaymentOutcome.UNMATCHED

    order = session.get(ServiceOrder, qr.order_id, with_for_update=True, populate_existing=True)
    if order.status != OrderStatus.PENDING_PAYMENT:
        return PaymentOutcome.SURPLUS
    if amount != qr.amount:
        return PaymentOutcome.AMOUNT_MISMATCH

    quote = session.get(Quote, order.accepted_quote_id)
    technician = session.get(Technician, quote.technician_id)
    if qr.payout_account is None or qr.payout_account != technician.payout_account:
        # El dinero fue a una cuenta que ya no es la del técnico: revisar a mano.
        logger.error("Pago en un QR de otra cuenta: orden %s, QR %s", order.id, codi_qr_id)
        return PaymentOutcome.WRONG_ACCOUNT
    # Se registra la cotización, aunque en modo prueba se cobre menos. Sin comisión:
    # el dinero llega directo a la cuenta del técnico.
    order.gross_amount = quote.amount
    order.platform_fee, order.technician_payout = Decimal("0.00"), quote.amount
    order.status = OrderStatus.PAID_DELIVERED
    session.execute(
        update(Technician)
        .where(Technician.id == quote.technician_id)
        .values(completed_jobs_count=Technician.completed_jobs_count + 1)
    )
    return PaymentOutcome.APPLIED
