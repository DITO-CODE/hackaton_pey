import os
from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class Settings:
    database_url: str = "postgresql+psycopg://localhost/chambitas"
    pey_base_url: str = "https://api.pey.mx"
    pey_api_key: str = ""
    pey_webhook_secret: str = ""
    pey_test_amount: Decimal | None = None
    platform_fee_rate: Decimal = Decimal("0.10")

    def __post_init__(self):
        if not 0 <= self.platform_fee_rate <= 1:
            raise ValueError("PLATFORM_FEE_RATE debe estar entre 0 y 1")
        # El navegador redondea la tasa a 4 decimales; con más, mostraría otra comisión.
        if self.platform_fee_rate != self.platform_fee_rate.quantize(Decimal("0.0001")):
            raise ValueError("PLATFORM_FEE_RATE admite máximo 4 decimales")
        amount = self.pey_test_amount
        # Pey interpreta 0 como "el pagador elige el monto".
        if amount is not None and (amount <= 0 or amount != amount.quantize(Decimal("0.01"))):
            raise ValueError("PEY_TEST_AMOUNT debe ser mayor a 0 y con máximo 2 decimales")


def normalize_database_url(url: str) -> str:
    # Railway entrega postgresql://; SQLAlchemy necesita indicar el driver psycopg.
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


def get_settings() -> Settings:
    env = os.environ.get
    test_amount = env("PEY_TEST_AMOUNT", "").strip()
    return Settings(
        pey_base_url=env("PEY_BASE_URL") or Settings.pey_base_url,
        pey_api_key=env("PEY_API_KEY", ""),
        pey_test_amount=Decimal(test_amount) if test_amount else None,
        database_url=normalize_database_url(env("DATABASE_URL") or Settings.database_url),
        pey_webhook_secret=env("PEY_WEBHOOK_SECRET", ""),
        platform_fee_rate=Decimal(env("PLATFORM_FEE_RATE") or "0.10"),
    )
