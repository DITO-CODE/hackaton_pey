from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app import models  # noqa: F401  (registra las tablas)
from app.config import Settings, get_settings
from app.db import get_engine, init_schema, unlink_demo_accounts
from app.frontend import mount_frontend, static_dir
from app.routers import orders, technicians, webhooks


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()  # una variable inválida debe impedir el arranque
    init_schema(get_engine())
    if not settings.demo_payouts:
        unlink_demo_accounts(get_engine())
    yield


app = FastAPI(title="Chambitas", lifespan=lifespan)
app.include_router(technicians.router)
app.include_router(orders.router)
app.include_router(webhooks.router)


@app.exception_handler(RequestValidationError)
def validation_error(_: Request, error: RequestValidationError):
    # No devolver el valor recibido: NaN o Infinity harían fallar la respuesta con 500.
    detail = [{key: item[key] for key in ("type", "loc", "msg")} for item in error.errors()]
    return JSONResponse({"detail": detail}, status_code=422)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/config")
def public_config(settings: Settings = Depends(get_settings)):
    return {"demo_payouts": settings.demo_payouts}


# Al final: captura todo lo que no sea API, /health o /docs.
mount_frontend(app, static_dir())
