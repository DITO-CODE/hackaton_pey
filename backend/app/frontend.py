"""Entrega el frontend compilado: un solo servicio y un solo dominio."""

import os
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

DEFAULT_DIR = Path(__file__).resolve().parent.parent / "static"


def static_dir() -> Path:
    return Path(os.environ.get("STATIC_DIR") or DEFAULT_DIR)


def mount_frontend(app: FastAPI, directory: Path) -> None:
    """Llamar después de registrar las rutas de la API."""
    index = directory / "index.html"
    if not index.is_file():
        return  # En desarrollo el frontend lo sirve Vite.
    app.mount("/assets", StaticFiles(directory=directory / "assets"), name="assets")

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def single_page_app(path: str, request: Request):
        # Esta ruta atrapa todo, así que la barra final se corrige aquí.
        if path.endswith("/"):
            # Una sola "/" al inicio y el resto codificado: nunca redirige a otro dominio.
            target = "/" + quote(path.strip("/"))
            if request.url.query:
                target += "?" + request.url.query
            return RedirectResponse(target, status_code=307)
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "No encontrado")
        # Las rutas del navegador las resuelve React.
        return FileResponse(index, headers={"cache-control": "no-cache"})
