from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session, paginate
from app.models import Review, Technician
from app.schemas import (
    DbId,
    Page,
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
