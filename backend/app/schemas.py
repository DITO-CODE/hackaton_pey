import math
from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    computed_field,
    model_validator,
)

# Las llaves son INTEGER: un valor mayor provocaría un error 500 en PostgreSQL.
DbId = Annotated[int, Field(ge=1, le=2_147_483_647)]


def text_field(max_length: int, min_length: int = 1):
    # PostgreSQL no admite el carácter NUL; rechazarlo evita un error 500.
    return Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            min_length=min_length,
            max_length=max_length,
            pattern=r"^[^\x00]*$",
        ),
    ]


class OrmModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page[T](BaseModel):
    items: list[T]
    page: int
    page_size: int
    total: int
    total_pages: int


class TechnicianCreate(BaseModel):
    name: text_field(120)
    specialty: text_field(60)
    bio: text_field(2000, min_length=0) | None = None


class TechnicianOut(OrmModel):
    id: int
    name: str
    specialty: str
    bio: str | None
    average_rating: Decimal
    completed_jobs_count: int
    can_receive_payments: bool
    payout_demo: bool
    created_at: datetime


class TechnicianListItem(OrmModel):
    id: int
    name: str
    specialty: str
    average_rating: Decimal
    completed_jobs_count: int
    can_receive_payments: bool
    payout_demo: bool


class ReviewOut(OrmModel):
    id: int
    order_id: int
    rating: int
    comment: str | None
    created_at: datetime


class TechnicianProfile(TechnicianOut):
    reviews: list[ReviewOut]


class OrderCreate(BaseModel):
    client_name: text_field(120)
    title: text_field(160)
    description: text_field(4000)
    category: text_field(60) | None = None


class OrderSummary(OrmModel):
    id: int
    num_ref: str
    client_name: str
    title: str
    category: str | None
    description: str
    status: str
    created_at: datetime
    quotes_count: int = 0


class OrderOut(OrderSummary):
    pass


class QuoteOut(OrmModel):
    id: int
    order_id: int
    technician_id: int
    amount: Decimal
    estimated_time: str | None
    notes: str | None
    status: str
    created_at: datetime


class TechnicianReputation(TechnicianListItem):
    recent_reviews: list[ReviewOut]


class QuoteDetail(QuoteOut):
    technician: TechnicianReputation


class Breakdown(BaseModel):
    # Sin comisión: el total completo llega al técnico.
    total: Decimal
    confirmed: bool
    direct: bool = True
    # Cobro de prueba: un centavo que no llega al técnico.
    demo: bool = False


class QrOut(OrmModel):
    codi_qr_id: str
    qr_string: str
    amount: Decimal
    expires_at: datetime

    @computed_field
    @property
    def seconds_left(self) -> int:
        # El navegador cuenta con esto: el reloj del dispositivo puede estar mal.
        remaining = (self.expires_at - datetime.now(timezone.utc)).total_seconds()
        return max(0, math.ceil(remaining))


class OrderDetail(OrderOut):
    accepted_quote_id: int | None
    quotes: list[QuoteDetail]
    breakdown: Breakdown | None
    qr: QrOut | None


class PayoutAccountLink(BaseModel):
    """Exactamente una de las dos opciones."""

    own_account: bool = False
    bank_account_id: str | None = Field(None, pattern=r"^[A-Za-z0-9]{10,40}$")

    @model_validator(mode="after")
    def one_option(self):
        if self.own_account == bool(self.bank_account_id):
            raise ValueError("Indica own_account o bank_account_id")
        return self


class QuoteCreate(BaseModel):
    technician_id: DbId
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    estimated_time: text_field(60) | None = None
    notes: text_field(2000, min_length=0) | None = None


class PaymentRequestOut(BaseModel):
    order_id: int
    status: str
    qr: QrOut
    breakdown: Breakdown


class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: text_field(2000)


class ReviewResult(BaseModel):
    order_status: str
    review: ReviewOut
    technician: TechnicianListItem
