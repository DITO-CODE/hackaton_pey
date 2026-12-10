import secrets
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.db import get_session, paginate
from app.models import DEMO_PREFIX, OWN_ACCOUNT, Review, Technician, is_demo_account
from app.pey import PeyClient, PeyError, get_pey
from app.schemas import (
    DbId,
    Page,
    PayoutAccountLink,
    TechnicianCreate,
    TechnicianListItem,
    TechnicianOut,
    TechnicianProfile,
)

router = APIRouter(prefix="/api/technicians", tags=["technicians"])


@router.post("", status_code=201, response_model=TechnicianOut)
def create_technician(data: TechnicianCreate, session: Session = Depends(get_session)):
    # Sin KYC ni aprobación: el perfil queda activo de inmediato.
    technician = Technician(**data.model_dump())
    session.add(technician)
    session.commit()
    return technician


SORT_COLUMNS = {
    "rating": Technician.average_rating,
    "jobs": Technician.completed_jobs_count,
    "recent": Technician.created_at,
}


@router.get("", response_model=Page[TechnicianListItem])
def list_technicians(
    page: int = Query(1, ge=1, le=1_000_000),
    page_size: int = Query(10, ge=1, le=50),
    specialty: str | None = Query(None, max_length=60, pattern=r"^[^\x00]*$"),
    q: str | None = Query(None, max_length=100, pattern=r"^[^\x00]*$"),
    min_rating: Decimal | None = Query(None, ge=0, le=5),
    sort: Literal["rating", "jobs", "recent"] = "rating",
    can_receive_payments: bool | None = None,
    session: Session = Depends(get_session),
):
    stmt = select(Technician)
    if specialty:
        stmt = stmt.where(Technician.specialty == specialty)
    if q:
        # autoescape: "%" y "_" se buscan como texto, no como comodines.
        stmt = stmt.where(Technician.name.icontains(q, autoescape=True))
    if min_rating is not None:
        stmt = stmt.where(Technician.average_rating >= min_rating)
    if can_receive_payments is not None:
        has_account = Technician.payout_account.is_not(None)
        stmt = stmt.where(has_account if can_receive_payments else ~has_account)
    # El desempate por id evita repetir registros entre páginas.
    stmt = stmt.order_by(SORT_COLUMNS[sort].desc(), Technician.id.desc())
    return paginate(session, stmt, page, page_size)


def recent_reviews(session: Session, technician_id: int, limit: int) -> list[Review]:
    return session.scalars(
        select(Review)
        .where(Review.technician_id == technician_id)
        .order_by(Review.created_at.desc(), Review.id.desc())
        .limit(limit)
    ).all()


@router.get("/{technician_id}", response_model=TechnicianProfile)
def get_technician(technician_id: DbId, session: Session = Depends(get_session)):
    technician = session.get(Technician, technician_id)
    if technician is None:
        raise HTTPException(404, "Técnico no encontrado")
    return {
        **TechnicianOut.model_validate(technician).model_dump(),
        # Solo las 20 más recientes para no cargar de más.
        "reviews": recent_reviews(session, technician_id, 20),
    }


def require_admin(
    x_admin_key: str = Header(""), settings: Settings = Depends(get_settings)
) -> None:
    # Sin inicio de sesión, cualquiera podría desviar los pagos de un técnico.
    if not settings.admin_key:
        raise HTTPException(503, "ADMIN_KEY no configurada")
    if not secrets.compare_digest(x_admin_key.encode(), settings.admin_key.encode()):
        raise HTTPException(401, "Clave de administrador incorrecta")


def lock_technician(session: Session, technician_id: int) -> Technician:
    technician = session.get(Technician, technician_id, with_for_update=True)
    if technician is None:
        raise HTTPException(404, "Técnico no encontrado")
    return technician


@router.put(
    "/{technician_id}/payout-account",
    response_model=TechnicianOut,
    dependencies=[Depends(require_admin)],
)
def link_payout_account(
    technician_id: DbId,
    data: PayoutAccountLink,
    session: Session = Depends(get_session),
    pey: PeyClient = Depends(get_pey),
):
    if data.own_account:
        account = OWN_ACCOUNT
    else:
        try:
            status = pey.get_bank_account_status(data.bank_account_id)
        except PeyError as error:
            raise HTTPException(502, str(error))
        if status != "ACTIVE":
            raise HTTPException(409, f"La cuenta aún no puede recibir pagos ({status})")
        account = data.bank_account_id
    # Cada cuenta es de una sola persona: cobrar para otro sería concentrar.
    other = session.scalar(
        select(Technician.name).where(
            Technician.payout_account == account, Technician.id != technician_id
        )
    )
    taken = HTTPException(409, f"La cuenta ya está vinculada a {other or 'otro técnico'}")
    if other:
        raise taken
    technician = lock_technician(session, technician_id)
    technician.payout_account = account
    try:
        session.commit()
    except IntegrityError:  # Dos vinculaciones simultáneas.
        raise taken
    return technician


@router.post("/{technician_id}/payout-account/demo", response_model=TechnicianOut)
def link_demo_account(
    technician_id: DbId,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    """Alta simulada del asistente. No recibe ni guarda datos bancarios."""
    if not settings.demo_payouts:
        raise HTTPException(404, "El modo demostración está apagado")
    technician = lock_technician(session, technician_id)
    # Es público: nunca debe reemplazar una cuenta real.
    if technician.payout_account and not is_demo_account(technician.payout_account):
        raise HTTPException(409, "Ya tienes una cuenta para recibir pagos")
    technician.payout_account = f"{DEMO_PREFIX}{technician.id}"
    session.commit()
    return technician


@router.delete(
    "/{technician_id}/payout-account",
    response_model=TechnicianOut,
    dependencies=[Depends(require_admin)],
)
def unlink_payout_account(technician_id: DbId, session: Session = Depends(get_session)):
    technician = lock_technician(session, technician_id)
    technician.payout_account = None
    session.commit()
    return technician
