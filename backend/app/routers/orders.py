import logging
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.db import get_session, paginate
from app.models import (
    CodiQr,
    OrderStatus,
    Quote,
    QuoteStatus,
    Review,
    ServiceOrder,
    Technician,
)
from app.money import CENT, build_concept, pey_num_ref, split_amount
from app.payments import apply_consulted_payments
from app.pey import QR_EXPIRATION_SECONDS, PeyClient, PeyError, get_pey
from app.routers.technicians import recent_reviews
from app.schemas import (
    Breakdown,
    DbId,
    OrderCreate,
    OrderDetail,
    OrderOut,
    OrderSummary,
    Page,
    PaymentRequestOut,
    QrOut,
    QuoteCreate,
    QuoteDetail,
    QuoteOut,
    ReviewCreate,
    ReviewOut,
    ReviewResult,
    TechnicianListItem,
    TechnicianReputation,
)

router = APIRouter(prefix="/api/orders", tags=["orders"])
logger = logging.getLogger("uvicorn.error")

# Respaldo del webhook: no consultar una misma orden más de una vez cada 15 s.
RECONCILE_EVERY_SECONDS = 15
# Tiempo tras expirar un QR en que un pago PENDING impide generar otro.
PENDING_GRACE = timedelta(minutes=5)
last_reconciliation: dict[int, float] = {}


@router.post("", status_code=201, response_model=OrderOut)
def create_order(data: OrderCreate, session: Session = Depends(get_session)):
    # num_ref depende del id: se usa un valor temporal único hasta conocerlo.
    order = ServiceOrder(**data.model_dump(), num_ref=uuid4().hex)
    session.add(order)
    session.flush()
    order.num_ref = f"ORD-{order.id}"
    session.commit()
    return order


def count_quotes(session: Session, orders: list[ServiceOrder]) -> None:
    """Añade quotes_count a cada orden con una sola consulta."""
    counts = dict(
        session.execute(
            select(Quote.order_id, func.count())
            .where(Quote.order_id.in_([order.id for order in orders]))
            .group_by(Quote.order_id)
        ).all()
    )
    for order in orders:
        order.quotes_count = counts.get(order.id, 0)


# PostgreSQL no admite el carácter NUL.
NO_NUL = r"^[^\x00]*$"


OPEN_STATUSES = (OrderStatus.OPEN_FOR_QUOTES, OrderStatus.QUOTES_RECEIVED)


def public_status(status: str) -> str:
    """Quien no es el dueño no sabe si el trabajo ya tiene cotizaciones."""
    return OrderStatus.OPEN_FOR_QUOTES if status == OrderStatus.QUOTES_RECEIVED else status


@router.get("", response_model=Page[OrderSummary])
def list_orders(
    page: int = Query(1, ge=1, le=1_000_000),
    page_size: int = Query(10, ge=1, le=50),
    status: OrderStatus | None = None,
    category: str | None = Query(None, max_length=60, pattern=NO_NUL),
    q: str | None = Query(None, max_length=100, pattern=NO_NUL),
    client_name: str | None = Query(None, max_length=120, pattern=NO_NUL),
    technician_id: int | None = Query(None, ge=1, le=2_147_483_647),
    open_only: bool = False,
    session: Session = Depends(get_session),
):
    # Igual que al crear: sin espacios sobrantes.
    category = category.strip() if category else None
    client_name = client_name.strip() if client_name else None
    stmt = select(ServiceOrder)
    if open_only:
        stmt = stmt.where(ServiceOrder.status.in_(OPEN_STATUSES))
    if status in OPEN_STATUSES and not client_name:
        # Filtrar por separado delataría cuáles ya tienen cotizaciones.
        stmt = stmt.where(ServiceOrder.status.in_(OPEN_STATUSES))
    elif status:
        stmt = stmt.where(ServiceOrder.status == status)
    elif not client_name and not technician_id:
        # El feed muestra lo abierto o en curso; "Mis trabajos" incluye lo cerrado.
        stmt = stmt.where(ServiceOrder.status != OrderStatus.COMPLETED_RATED)
    if category:
        stmt = stmt.where(ServiceOrder.category == category)
    if q:
        stmt = stmt.where(
            or_(
                ServiceOrder.title.icontains(q, autoescape=True),
                ServiceOrder.description.icontains(q, autoescape=True),
            )
        )
    if client_name:
        stmt = stmt.where(ServiceOrder.client_name == client_name)
    if technician_id:
        quoted = select(Quote.order_id).where(Quote.technician_id == technician_id)
        stmt = stmt.where(ServiceOrder.id.in_(quoted))
    stmt = stmt.order_by(ServiceOrder.created_at.desc(), ServiceOrder.id.desc())
    result = paginate(session, stmt, page, page_size)
    # Solo el cliente sabe cuántas cotizaciones hay y si ya llegó alguna.
    if client_name:
        count_quotes(session, result["items"])
        return result
    result["items"] = [OrderSummary.model_validate(order) for order in result["items"]]
    for item in result["items"]:
        item.status = public_status(item.status)
    return result


def build_breakdown(
    session: Session, order: ServiceOrder, fee_rate: Decimal
) -> Breakdown | None:
    if order.gross_amount is not None:
        return Breakdown(
            total=order.gross_amount,
            platform_fee=order.platform_fee,
            technician_payout=order.technician_payout,
            confirmed=True,
        )
    if order.status != OrderStatus.PENDING_PAYMENT:
        return None
    # Estimado para la pantalla de cobro; se guarda solo al confirmarse el pago.
    total = session.get(Quote, order.accepted_quote_id).amount
    fee, payout = split_amount(total, fee_rate)
    return Breakdown(total=total, platform_fee=fee, technician_payout=payout, confirmed=False)


def current_qr(session: Session, order_id: int) -> CodiQr | None:
    return session.scalar(
        select(CodiQr).where(CodiQr.order_id == order_id).order_by(CodiQr.id.desc()).limit(1)
    )


def quote_detail(session: Session, quote: Quote) -> QuoteDetail:
    technician = session.get(Technician, quote.technician_id)
    reputation = TechnicianReputation(
        **TechnicianListItem.model_validate(technician).model_dump(),
        recent_reviews=recent_reviews(session, technician.id, 3),
    )
    return QuoteDetail(**QuoteOut.model_validate(quote).model_dump(), technician=reputation)


@dataclass
class QrCheck:
    paid: bool = False
    in_process: bool = False
    error: PeyError | None = None


def check_qrs(session: Session, order_id: int, pey: PeyClient, fee_rate: Decimal) -> QrCheck:
    """Consulta todos los QR de la orden: uno reemplazado pudo pagarse antes de expirar."""
    qrs = session.execute(
        select(CodiQr.codi_qr_id, CodiQr.expires_at)
        .where(CodiQr.order_id == order_id)
        .order_by(CodiQr.id.desc())
    ).all()
    # Sin transacción abierta mientras se espera a Pey: no retiene conexiones ni bloqueos.
    session.rollback()
    check = QrCheck()
    for codi_qr_id, expires_at in qrs:
        try:
            paid, pending = pey.get_qr_transactions(codi_qr_id)
        except PeyError as error:
            logger.warning("No se pudo consultar el QR: %s", error)
            check.error = error
            break  # Si Pey está caído o limitando, no insistir con los demás.
        if paid:
            check.paid = True
            apply_consulted_payments(session, paid, codi_qr_id, fee_rate)
        if pending and datetime.now(timezone.utc) < expires_at + PENDING_GRACE:
            check.in_process = True
    return check


def reconcile(session: Session, order_id: int, pey: PeyClient, fee_rate: Decimal):
    now = time.monotonic()
    if now - last_reconciliation.get(order_id, float("-inf")) < RECONCILE_EVERY_SECONDS:
        return
    last_reconciliation[order_id] = now
    check_qrs(session, order_id, pey, fee_rate)


@dataclass
class Viewer:
    """Quién consulta. Sin inicio de sesión es lo que el navegador declara."""

    client_name: str | None = None
    technician_id: int | None = None


def build_detail(
    session: Session, order: ServiceOrder, fee_rate: Decimal, viewer: Viewer
) -> OrderDetail:
    """Cada quien ve lo suyo: el dueño todo; un técnico, solo su cotización."""
    owner = viewer.client_name == order.client_name
    accepted_id = order.accepted_quote_id
    stmt = select(Quote).where(Quote.order_id == order.id).order_by(Quote.amount, Quote.id)
    if owner:
        quotes = session.scalars(stmt).all()
    elif viewer.technician_id:
        quotes = session.scalars(stmt.where(Quote.technician_id == viewer.technician_id)).all()
        if accepted_id not in [quote.id for quote in quotes]:
            accepted_id = None
    else:
        quotes, accepted_id = [], None
    # El desglose revelaría el precio ganador: solo para quienes participan en el cobro.
    participant = owner or accepted_id is not None
    pending = order.status == OrderStatus.PENDING_PAYMENT
    order.quotes_count = len(quotes)
    fields = OrderOut.model_validate(order).model_dump()
    if not owner:
        fields["status"] = public_status(order.status)
    return OrderDetail(
        **fields,
        accepted_quote_id=accepted_id,
        platform_fee_rate=fee_rate,
        quotes=[quote_detail(session, quote) for quote in quotes],
        breakdown=build_breakdown(session, order, fee_rate) if participant else None,
        qr=current_qr(session, order.id) if participant and pending else None,
    )


@router.get("/{order_id}", response_model=OrderDetail)
def get_order(
    order_id: DbId,
    client_name: str | None = Query(None, max_length=120, pattern=NO_NUL),
    technician_id: int | None = Query(None, ge=1, le=2_147_483_647),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    pey: PeyClient = Depends(get_pey),
):
    if client_name is not None and technician_id is not None:
        raise HTTPException(422, "Indica client_name o technician_id, no ambos")
    viewer = Viewer(client_name.strip() if client_name else client_name, technician_id)
    order = session.get(ServiceOrder, order_id)
    # El trabajo de otro cliente se responde igual que uno inexistente.
    if order is None or (viewer.client_name is not None and viewer.client_name != order.client_name):
        raise HTTPException(404, "Orden no encontrada")
    if order.status == OrderStatus.PENDING_PAYMENT:
        reconcile(session, order.id, pey, settings.platform_fee_rate)
        session.refresh(order)
    return build_detail(session, order, settings.platform_fee_rate, viewer)


def lock_order(session: Session, order_id: int) -> ServiceOrder:
    # Bloquea la fila para que dos peticiones no cambien el estado a la vez.
    order = session.get(ServiceOrder, order_id, with_for_update=True, populate_existing=True)
    if order is None:
        raise HTTPException(404, "Orden no encontrada")
    return order


@router.post("/{order_id}/quotes", status_code=201, response_model=QuoteOut)
def create_quote(order_id: DbId, data: QuoteCreate, session: Session = Depends(get_session)):
    order = lock_order(session, order_id)
    if order.status not in (OrderStatus.OPEN_FOR_QUOTES, OrderStatus.QUOTES_RECEIVED):
        raise HTTPException(409, "La orden ya no admite cotizaciones")
    if session.get(Technician, data.technician_id) is None:
        raise HTTPException(404, "Técnico no encontrado")
    already_quoted = session.scalar(
        select(Quote.id).where(
            Quote.order_id == order.id, Quote.technician_id == data.technician_id
        )
    )
    if already_quoted:
        raise HTTPException(409, "El técnico ya cotizó esta orden")
    quote = Quote(order_id=order.id, **data.model_dump())
    session.add(quote)
    order.status = OrderStatus.QUOTES_RECEIVED
    session.commit()
    return quote


@router.post("/{order_id}/quotes/{quote_id}/accept", response_model=OrderDetail)
def accept_quote(
    order_id: DbId,
    quote_id: DbId,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    order = lock_order(session, order_id)
    if order.status != OrderStatus.QUOTES_RECEIVED:
        raise HTTPException(409, "La orden no está esperando que se acepte una cotización")
    quote = session.get(Quote, quote_id)
    if quote is None or quote.order_id != order.id:
        raise HTTPException(404, "Cotización no encontrada en esta orden")

    session.execute(
        update(Quote)
        .where(Quote.order_id == order.id, Quote.id != quote.id)
        .values(status=QuoteStatus.REJECTED)
    )
    quote.status = QuoteStatus.ACCEPTED
    order.accepted_quote_id = quote.id
    order.status = OrderStatus.IN_PROGRESS
    session.commit()
    # Quien acepta es el dueño del trabajo.
    return build_detail(
        session, order, settings.platform_fee_rate, Viewer(client_name=order.client_name)
    )


@router.post("/{order_id}/request-payment", response_model=PaymentRequestOut)
def request_payment(
    order_id: DbId,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    pey: PeyClient = Depends(get_pey),
):
    fee_rate = settings.platform_fee_rate
    # El bloqueo se mantiene al llamar a Pey: un doble clic no crea dos QR.
    order = lock_order(session, order_id)

    def respond(qr: CodiQr) -> PaymentRequestOut:
        return PaymentRequestOut(
            order_id=order.id,
            status=order.status,
            qr=QrOut.model_validate(qr),
            breakdown=build_breakdown(session, order, fee_rate),
        )

    if order.status == OrderStatus.PENDING_PAYMENT:
        qr = current_qr(session, order.id)
        if qr.expires_at > datetime.now(timezone.utc):
            return respond(qr)
        expired_id = qr.codi_qr_id
        # Antes de cobrar de nuevo, confirmar que ningún QR de la orden fue pagado.
        check = check_qrs(session, order_id, pey, fee_rate)
        order = lock_order(session, order_id)
        if order.status != OrderStatus.PENDING_PAYMENT:
            raise HTTPException(409, "La orden ya fue pagada")
        latest = current_qr(session, order.id)
        if latest.codi_qr_id != expired_id:
            return respond(latest)
        if check.error:
            raise HTTPException(502, str(check.error))
        if check.paid:
            raise HTTPException(409, "Hay un pago recibido que no cierra la orden: revisar")
        if check.in_process:
            raise HTTPException(409, "Hay un pago en proceso: intenta en unos minutos")
    elif order.status != OrderStatus.IN_PROGRESS:
        raise HTTPException(409, "La orden no está lista para cobrar")

    amount = settings.pey_test_amount or session.get(Quote, order.accepted_quote_id).amount
    # Se toma antes de llamar a Pey para no mostrar un QR que Pey ya venció.
    requested_at = datetime.now(timezone.utc)
    try:
        created = pey.create_qr(
            amount=amount,
            concept=build_concept(order.num_ref, order.title),
            num_ref=pey_num_ref(order.id),
            metadata={"orderId": str(order.id)},
        )
    except PeyError as error:
        # Sin commit: la orden conserva su estado y su QR.
        raise HTTPException(502, str(error))

    qr = CodiQr(
        order_id=order.id,
        codi_qr_id=created["id"],
        qr_string=created["qr_string"],
        amount=amount,
        expires_at=requested_at + timedelta(seconds=QR_EXPIRATION_SECONDS),
    )
    session.add(qr)
    order.status = OrderStatus.PENDING_PAYMENT
    session.commit()
    return respond(qr)


@router.post("/{order_id}/review", status_code=201, response_model=ReviewResult)
def create_review(order_id: DbId, data: ReviewCreate, session: Session = Depends(get_session)):
    order = lock_order(session, order_id)
    if order.status != OrderStatus.PAID_DELIVERED:
        raise HTTPException(409, "Solo se califica una orden pagada y sin reseña")
    technician_id = session.get(Quote, order.accepted_quote_id).technician_id
    # Bloquear al técnico: dos reseñas simultáneas calcularían mal el promedio.
    technician = session.get(
        Technician, technician_id, with_for_update=True, populate_existing=True
    )

    review = Review(order_id=order.id, technician_id=technician_id, **data.model_dump())
    session.add(review)
    session.flush()
    average = session.scalar(
        select(func.avg(Review.rating)).where(Review.technician_id == technician_id)
    )
    technician.average_rating = average.quantize(CENT, rounding=ROUND_HALF_UP)
    order.status = OrderStatus.COMPLETED_RATED
    session.commit()
    return ReviewResult(
        order_status=order.status,
        review=ReviewOut.model_validate(review),
        technician=TechnicianListItem.model_validate(technician),
    )
