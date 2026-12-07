from functools import lru_cache

from sqlalchemy import Select, create_engine, func, select, text
from sqlalchemy.orm import DeclarativeBase, Session

from app.config import get_settings


class Base(DeclarativeBase):
    pass


@lru_cache
def get_engine():
    return create_engine(get_settings().database_url, pool_pre_ping=True)


def init_schema(engine) -> None:
    """Crea las tablas y agrega las columnas nuevas a una base ya existente."""
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS category VARCHAR(60)")
        )
        connection.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_service_orders_category "
                "ON service_orders (category)"
            )
        )


def get_session():
    # Quien modifica datos hace commit; al cerrar sin commit se revierte.
    with Session(get_engine()) as session:
        yield session


def paginate(session: Session, stmt: Select, page: int, page_size: int) -> dict:
    total = session.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    items = session.scalars(stmt.limit(page_size).offset((page - 1) * page_size)).all()
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": (total + page_size - 1) // page_size,
    }
