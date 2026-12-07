"""Entrega el frontend compilado: un solo servicio y un solo dominio."""

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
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

    @app.get("/{path:path}", include_in_schema=False)
    def single_page_app(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "No encontrado")
        # Las rutas del navegador las resuelve React.
        return FileResponse(index, headers={"cache-control": "no-cache"})
