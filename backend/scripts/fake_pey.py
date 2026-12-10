"""Pey simulado para ensayar sin llamar a producción ni mover dinero.

uv run uvicorn scripts.fake_pey:app --port 8001
"""

import uuid

from fastapi import FastAPI

app = FastAPI(title="Pey simulado")


@app.post("/codi/qr", status_code=201)
def create_qr(payload: dict):
    qr_id = uuid.uuid4().hex[:10]
    return {"id": qr_id, "qrString": f"QR-SIMULADO-{qr_id}"}


@app.get("/transaction/codi/qr/{qr_id}")
def transactions(qr_id: str):
    # Los pagos se simulan con scripts/simulate_webhook.py.
    return {"items": [], "nextToken": None}


@app.get("/bank-account/{account_id}")
def bank_account(account_id: str):
    # Un id que empiece por PENDING sirve para ensayar una cuenta sin activar.
    status = "PENDING" if account_id.startswith("PENDING") else "ACTIVE"
    return {"id": account_id, "codiStatus": status}
