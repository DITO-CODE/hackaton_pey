from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class OrderStatus(StrEnum):
    OPEN_FOR_QUOTES = "OPEN_FOR_QUOTES"
    QUOTES_RECEIVED = "QUOTES_RECEIVED"
    IN_PROGRESS = "IN_PROGRESS"
    PENDING_PAYMENT = "PENDING_PAYMENT"
    PAID_DELIVERED = "PAID_DELIVERED"
    COMPLETED_RATED = "COMPLETED_RATED"


class QuoteStatus(StrEnum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


class PaymentOutcome(StrEnum):
    APPLIED = "APPLIED"
    SURPLUS = "SURPLUS"
    AMOUNT_MISMATCH = "AMOUNT_MISMATCH"
    UNMATCHED = "UNMATCHED"
    WRONG_ACCOUNT = "WRONG_ACCOUNT"


def created_at_column():
    return mapped_column(DateTime(timezone=True), server_default=func.now())


# El pago va a la cuenta de la API key: solo para quien es dueño de esa cuenta.
OWN_ACCOUNT = "OWN"
# Cuenta simulada ("DEMO:<id técnico>"). El ":" no existe en los ids de Pey.
DEMO_PREFIX = "DEMO:"
# Todo cobro a una cuenta simulada es de un centavo: no es dinero de nadie más.
DEMO_AMOUNT = Decimal("0.01")


def is_demo_account(account: str | None) -> bool:
    return account is not None and account.startswith(DEMO_PREFIX)


class Technician(Base):
    __tablename__ = "technicians"
    # Una cuenta es de un solo técnico: compartirla sería cobrar por otro.
    __table_args__ = (
        Index(
            "uq_technicians_payout_account",
            "payout_account",
            unique=True,
            postgresql_where=text("payout_account IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    specialty: Mapped[str] = mapped_column(String(60), index=True)
    bio: Mapped[str | None] = mapped_column(Text)
    average_rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), default=Decimal("0.00"))
    completed_jobs_count: Mapped[int] = mapped_column(default=0)
    # Dónde se deposita: id de cuenta en Pey, OWN_ACCOUNT o nada. Nunca una CLABE.
    payout_account: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = created_at_column()

    @property
    def can_receive_payments(self) -> bool:
        return self.payout_account is not None

    @property
    def payout_demo(self) -> bool:
        return is_demo_account(self.payout_account)


class ServiceOrder(Base):
    __tablename__ = "service_orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    num_ref: Mapped[str] = mapped_column(String(40), unique=True)
    client_name: Mapped[str] = mapped_column(String(120))
    title: Mapped[str] = mapped_column(String(160))
    category: Mapped[str | None] = mapped_column(String(60), index=True)
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default=OrderStatus.OPEN_FOR_QUOTES, index=True)
    accepted_quote_id: Mapped[int | None] = mapped_column(
        ForeignKey("quotes.id", use_alter=True, name="fk_order_accepted_quote")
    )
    gross_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    platform_fee: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    technician_payout: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    created_at: Mapped[datetime] = created_at_column()


class Quote(Base):
    __tablename__ = "quotes"
    __table_args__ = (
        UniqueConstraint("order_id", "technician_id"),
        CheckConstraint("amount > 0"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("service_orders.id"), index=True)
    technician_id: Mapped[int] = mapped_column(ForeignKey("technicians.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    estimated_time: Mapped[str | None] = mapped_column(String(60))
    notes: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), default=QuoteStatus.PENDING)
    created_at: Mapped[datetime] = created_at_column()


class CodiQr(Base):
    """Cada QR emitido. Se conservan todos para no perder pagos de un QR anterior."""

    __tablename__ = "codi_qrs"
    __table_args__ = (CheckConstraint("amount > 0"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("service_orders.id"), index=True)
    codi_qr_id: Mapped[str] = mapped_column(String(64), unique=True)
    qr_string: Mapped[str] = mapped_column(Text)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    # A qué cuenta deposita este QR: si ya no es la del técnico, no se muestra.
    payout_account: Mapped[str | None] = mapped_column(String(40))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()


class PaymentEvent(Base):
    __tablename__ = "payment_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    transaction_id: Mapped[str] = mapped_column(String(64), unique=True)
    num_ref: Mapped[str | None] = mapped_column(String(40), index=True)
    event_type: Mapped[str] = mapped_column(String(60))
    codi_qr_id: Mapped[str | None] = mapped_column(String(64))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    outcome: Mapped[str] = mapped_column(String(20))
    raw_payload: Mapped[dict] = mapped_column(JSONB)
    processed_at: Mapped[datetime] = created_at_column()


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (CheckConstraint("rating BETWEEN 1 AND 5"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("service_orders.id"), unique=True)
    technician_id: Mapped[int] = mapped_column(ForeignKey("technicians.id"), index=True)
    rating: Mapped[int]
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at_column()
