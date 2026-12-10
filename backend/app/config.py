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
    # Protege la vinculación de cuentas de cobro.
    admin_key: str = ""
    # Permite registrar cuentas simuladas para que los jueces recorran el flujo.
    demo_payouts: bool = False

    def __post_init__(self):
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
        admin_key=env("ADMIN_KEY", "").strip(),
        demo_payouts=env("DEMO_PAYOUTS", "").strip().lower() == "true",
    )
