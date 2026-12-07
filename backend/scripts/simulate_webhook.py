"""Envía un webhook firmado como el de Pey. No mueve dinero.

uv run --env-file ../.env python -m scripts.simulate_webhook --qr-id ABC --amount 650
"""

import argparse
import json
import os
import uuid
from datetime import datetime, timezone

import httpx
from standardwebhooks.webhooks import Webhook

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:8000")
parser.add_argument("--qr-id", required=True)
parser.add_argument("--amount", type=float, required=True)
parser.add_argument("--transaction-id", default=None, help="repetirlo simula un reintento")
args = parser.parse_args()

body = json.dumps(
    {
        "type": "codi.qr.payment_received",
        "transactionId": args.transaction_id or f"SIM-{uuid.uuid4().hex[:20]}",
        "codiQrId": args.qr_id,
        "amount": args.amount,
        "numRef": "0",
        "datePaid": int(datetime.now(timezone.utc).timestamp()),
    }
)
message_id = f"msg_{uuid.uuid4().hex}"
now = datetime.now(timezone.utc)
signature = Webhook(os.environ["PEY_WEBHOOK_SECRET"]).sign(message_id, now, body)
response = httpx.post(
    f"{args.url.rstrip('/')}/api/webhooks/pey",
    content=body,
    headers={
        "content-type": "application/json",
        "webhook-id": message_id,
        "webhook-timestamp": str(int(now.timestamp())),
        "webhook-signature": signature,
    },
    timeout=15,
)
print(response.status_code, response.text)
