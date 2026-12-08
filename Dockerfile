# Un solo servicio para Railway: API + frontend compilado.
FROM node:22-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY backend/pyproject.toml .
RUN pip install --no-cache-dir uv && uv pip install --system -r pyproject.toml
COPY backend/app ./app
COPY backend/scripts ./scripts
COPY --from=frontend /build/dist ./static
USER nobody
# Carga los datos de ejemplo (una sola vez) y arranca aunque eso falle.
CMD ["sh", "-c", "python -m scripts.seed || echo 'No se cargaron los datos de ejemplo'; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
