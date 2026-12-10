"""Cliente de la API de Pey. Con PEY_BASE_URL de producción, mueve dinero real."""

import json
import logging
from decimal import Decimal, InvalidOperation
from urllib.parse import quote

import httpx
from fastapi import Depends

from app.config import Settings, get_settings

QR_EXPIRATION_SECONDS = 600
MAX_PAGES = 10


logger = logging.getLogger("uvicorn.error")


class PeyError(Exception):
    def __init__(self, message: str, status: int | None = None, kind: str | None = None):
        super().__init__(message)
        self.status = status
        self.kind = kind


class PeyClient:
    def __init__(self, api_key: str, base_url: str = "https://api.pey.mx", transport=None):
        self._api_key = api_key
        self._http = httpx.Client(
            base_url=base_url,
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=10,
            transport=transport,
        )

    def close(self):
        self._http.close()

    def _request(self, method: str, path: str, **kwargs) -> dict:
        if not self._api_key:
            raise PeyError("PEY_API_KEY no configurada")
        try:
            response = self._http.request(method, path, **kwargs)
        except httpx.HTTPError as error:
            raise PeyError(f"Sin respuesta de Pey ({type(error).__name__})") from error
        status = response.status_code
        try:
            data = json.loads(response.content, parse_float=Decimal)
        except ValueError as error:
            raise PeyError(f"Respuesta ilegible de Pey ({status})", status) from error
        if not response.is_success or not isinstance(data, dict):
            detail = data.get("error") if isinstance(data, dict) else None
            kind = detail.get("type") if isinstance(detail, dict) else None
            raise PeyError(f"Pey respondió {status} {kind or ''}".strip(), status, kind)
        return data

    def create_qr(
        self,
        *,
        amount: Decimal,
        concept: str,
        num_ref: str,
        metadata: dict,
        bank_account_id: str | None = None,
    ) -> dict:
        body = {
            # float solo para serializar; los cálculos usan Decimal.
            "amount": float(amount),
            "concept": concept,
            "numRef": num_ref,
            "expiration": QR_EXPIRATION_SECONDS,
            "metadata": metadata,
        }
        # Sin bankAccountId el dinero llega a la cuenta de la API key.
        if bank_account_id:
            body["bankAccountId"] = bank_account_id
        data = self._request("POST", "/codi/qr", json=body)
        if not data.get("id") or not data.get("qrString"):
            raise PeyError("Pey no devolvió el QR")
        return {"id": data["id"], "qr_string": data["qrString"]}

    def get_bank_account_status(self, bank_account_id: str) -> str | None:
        data = self._request("GET", f"/bank-account/{quote(bank_account_id, safe='')}")
        return data.get("codiStatus")

    def get_qr_transactions(self, codi_qr_id: str) -> tuple[list[tuple[str, Decimal]], bool]:
        """Devuelve (pagos PAID, si hay alguno PENDING). PENDING no es dinero recibido."""
        path = f"/transaction/codi/qr/{quote(codi_qr_id, safe='')}"
        paid, pending, token = [], False, None
        for _ in range(MAX_PAGES):
            try:
                data = self._request("GET", path, params={"nextToken": token} if token else None)
            except PeyError as error:
                # Solo el "no existe" propio de Pey, y en la primera página. Un 404 de un
                # proxy no prueba que el QR esté sin pagar.
                if token or (error.status, error.kind) != (404, "NOT_FOUND"):
                    raise
                # El QR no existe para esta API key (p. ej. se creó en el Pey simulado).
                logger.warning("Pey no conoce el QR %s", codi_qr_id)
                break
            try:
                for item in data["items"]:
                    if item.get("status") == "PAID":
                        paid.append((str(item["id"]), Decimal(str(item["amount"]))))
                    elif item.get("status") == "PENDING":
                        pending = True
            except (KeyError, TypeError, AttributeError, InvalidOperation) as error:
                raise PeyError("Respuesta inesperada de Pey") from error
            token = data.get("nextToken")
            if not token:
                break
        return paid, pending


def get_pey(settings: Settings = Depends(get_settings)):
    client = PeyClient(settings.pey_api_key, settings.pey_base_url)
    try:
        yield client
    finally:
        client.close()
