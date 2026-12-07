import json
import logging
import math
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from standardwebhooks.webhooks import Webhook, WebhookVerificationError

from app.config import Settings, get_settings
from app.db import get_session
from app.payments import apply_payment

router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])
logger = logging.getLogger("uvicorn.error")

PAYMENT_EVENTS = {"codi.qr.payment_received", "codi.pn.payment_received"}


async def raw_body(request: Request) -> bytes:
    return await request.body()


def _clean(value):
    """Quita lo que PostgreSQL no admite, para no perder un pago por un campo extra."""
    if isinstance(value, str):
        return value.replace("\x00", "").encode("utf-8", "ignore").decode()
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {_clean(key): _clean(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_clean(item) for item in value]
    return value


def _text(value, max_length: int) -> str | None:
    if value is None:
        return None
    # Un identificador no se altera: si trae caracteres inválidos, se rechaza.
    if not isinstance(value, str) or len(value) > max_length or _clean(value) != value:
        raise HTTPException(400, "Campo de texto inválido")
    return value


@router.post("/pey")
def pey_webhook(
    request: Request,
    body: bytes = Depends(raw_body),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    if not settings.pey_webhook_secret:
        raise HTTPException(503, "Webhook sin secreto configurado")
    verifier = Webhook(settings.pey_webhook_secret)
    try:
        # La firma se valida sobre el cuerpo crudo.
        verifier.verify(body, dict(request.headers))
        payload = json.loads(body)
        exact = json.loads(body, parse_float=Decimal)
    except WebhookVerificationError:
        raise HTTPException(401, "Firma inválida")
    except ValueError:
        raise HTTPException(400, "JSON inválido")

    if not isinstance(payload, dict):
        raise HTTPException(400, "Se esperaba un objeto JSON")
    event_type = payload.get("type")
    if not isinstance(event_type, str) or event_type not in PAYMENT_EVENTS:
        return {"outcome": "IGNORED"}

    transaction_id = _text(payload.get("transactionId"), 64)
    amount = exact.get("amount")
    if (
        not transaction_id
        or isinstance(amount, bool)
        or not isinstance(amount, (int, Decimal))
        or not 0 < amount < 10**8
    ):
        raise HTTPException(400, "Falta transactionId o el monto es inválido")

    # numRef es informativo: si viene mal formado no se pierde el pago.
    num_ref = payload.get("numRef")
    if not isinstance(num_ref, str) or len(num_ref) > 40 or _clean(num_ref) != num_ref:
        num_ref = None

    outcome = apply_payment(
        session,
        transaction_id=transaction_id,
        event_type=event_type,
        amount=Decimal(amount),
        codi_qr_id=_text(payload.get("codiQrId"), 64),
        num_ref=num_ref,
        raw_payload=_clean(payload),
        fee_rate=settings.platform_fee_rate,
    )
    logger.info("Webhook Pey %s: %s", transaction_id, outcome)
    return {"outcome": outcome}
