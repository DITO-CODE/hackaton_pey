"""Carga datos de EJEMPLO para la demo: personas, pagos y reseñas son ficticios.

Se ejecuta solo al arrancar el contenedor (ver Dockerfile) y carga una única vez.
Para desactivarlo: SEED_DEMO_DATA=false.

uv run --env-file ../.env python -m scripts.seed
"""

import os
import random
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_engine, init_schema
from app.models import OrderStatus, Quote, QuoteStatus, Review, ServiceOrder, Technician
from app.money import CENT, split_amount

# Distingue los perfiles ficticios y evita cargarlos dos veces.
MARK = "Perfil de demostración."

TECHNICIANS = {
    "Plomería": ["Juan Pérez", "María Gómez", "Héctor Salinas", "Norma Ibarra", "Raúl Cordero"],
    "Electricidad": ["Carlos Ruiz", "Sofía Medina", "Iván Robles", "Patricia Lozano", "Omar Fuentes"],
    "Cerrajería": ["Lucía Torres", "Ernesto Vidal", "Gabriela Ponce", "Julio Arriaga"],
    "Carpintería": ["Miguel Ángel Soto", "Rosa Benítez", "Fernando Ochoa", "Alicia Cárdenas"],
    "Pintura": ["Diego Navarro", "Verónica Rangel", "Samuel Trejo", "Mónica Zepeda"],
    "Electrodomésticos": ["Andrés Quiroga", "Leticia Bravo", "Hugo Marín", "Claudia Espino"],
}

# (título, descripción, precio de referencia en MXN)
JOBS = {
    "Plomería": [
        ("Fuga de agua en la tarja", "Gotea la tubería bajo el fregadero.", 450),
        ("Boiler que no enciende", "El piloto se apaga a los pocos segundos.", 700),
        ("WC que no deja de tirar agua", "Se escucha el agua corriendo toda la noche.", 380),
        ("Coladera tapada en el baño", "El agua de la regadera no baja.", 420),
        ("Instalar tinaco nuevo", "Ya tengo el tinaco de 1100 litros en la azotea.", 1600),
        ("Cambiar llaves del lavabo", "Las llaves están duras y gotean.", 350),
        ("Humedad en la pared", "Apareció una mancha junto a la regadera.", 900),
        ("Bomba de agua con ruido", "La bomba suena fuerte y casi no sube agua.", 1100),
    ],
    "Electricidad": [
        ("Se fue la luz en la cocina", "Salta el interruptor al usar el horno.", 550),
        ("Instalar ventilador de techo", "Tengo el ventilador en caja; hay salida de luz.", 480),
        ("Contactos que sacan chispas", "Dos contactos de la sala echan chispas.", 650),
        ("Cambiar centro de carga", "Los fusibles son muy antiguos.", 2200),
        ("Lámparas LED en la sala", "Quiero cambiar seis lámparas empotradas.", 800),
        ("Timbre descompuesto", "El timbre dejó de sonar.", 300),
        ("Tierra física para la lavadora", "La lavadora da toques al tocarla.", 750),
        ("Cableado para aire acondicionado", "Necesito una línea dedicada de 220 V.", 1800),
    ],
    "Cerrajería": [
        ("Chapa trabada", "La llave entra pero no gira.", 400),
        ("Me quedé fuera de casa", "Cerré la puerta con las llaves adentro.", 500),
        ("Cambiar combinación de la puerta", "Me acabo de mudar y quiero llaves nuevas.", 650),
        ("Instalar cerradura de seguridad", "Quiero una chapa extra en la puerta principal.", 1200),
        ("Llave rota dentro de la chapa", "Se partió la llave del portón.", 450),
        ("Duplicar llaves de auto", "Solo tengo una llave y no es con control.", 900),
        ("Cerrojo del portón atorado", "El cerrojo está oxidado y no recorre.", 380),
    ],
    "Carpintería": [
        ("Puerta del clóset descuadrada", "La puerta corrediza se sale del riel.", 500),
        ("Repisas para la oficina", "Cuatro repisas de pino de 1.20 m.", 1400),
        ("Reparar cajones de la cocina", "Dos cajones perdieron la corredera.", 600),
        ("Barnizar mesa de comedor", "Mesa de madera para seis personas.", 1300),
        ("Mueble para la televisión", "Necesito uno a la medida de 1.80 m.", 3500),
        ("Puerta que rechina y roza", "La puerta de la recámara roza el piso.", 350),
        ("Cambiar bisagras de alacena", "Las puertas quedaron colgando.", 300),
    ],
    "Pintura": [
        ("Pintar recámara", "Cuarto de 3 x 4 metros, color blanco.", 1200),
        ("Impermeabilizar azotea", "Unos 60 metros cuadrados antes de las lluvias.", 4800),
        ("Pintar fachada", "Casa de dos plantas, ya tengo la pintura.", 3800),
        ("Resanar y pintar sala", "Hay grietas en dos muros.", 1700),
        ("Pintar reja y portón", "Quitar óxido y aplicar esmalte negro.", 1500),
        ("Quitar salitre de un muro", "El muro del patio se está descarapelando.", 1100),
        ("Pintar departamento completo", "Dos recámaras, sala y cocina.", 5500),
    ],
    "Electrodomésticos": [
        ("Lavadora que no centrifuga", "Se queda llena de agua al final.", 700),
        ("Refrigerador que no enfría", "El congelador funciona pero abajo no.", 950),
        ("Estufa con olor a gas", "Huele al encender el quemador grande.", 500),
        ("Microondas que no calienta", "Enciende y gira, pero la comida sale fría.", 450),
        ("Secadora muy ruidosa", "Hace un golpeteo al girar.", 650),
        ("Mantenimiento de minisplit", "Gotea agua y enfría poco.", 800),
        ("Instalar lavavajillas", "Es nuevo y la toma de agua ya existe.", 600),
    ],
}

CLIENTS = [
    "Ana", "Roberto", "Daniela", "Luis", "Fernanda", "Jorge", "Mariana", "Pablo",
    "Itzel", "Ricardo", "Karla", "Esteban", "Paulina", "Arturo", "Ximena",
]

COMMENTS = {
    5: ["Excelente trabajo, quedó como nuevo.", "Llegó puntual y dejó todo limpio.",
        "Resolvió el problema a la primera.", "Muy amable y explicó todo.",
        "Lo volvería a contratar sin dudar."],
    4: ["Buen trabajo, solo tardó un poco más.", "Quedó bien y a buen precio.",
        "Cumplió con lo acordado.", "Recomendable."],
    3: ["Cumplió, aunque llegó tarde.", "Quedó bien después de un ajuste."],
}

TIMES = ["Hoy mismo", "1 hora", "2 horas", "3 horas", "Mañana", "2 días"]
NOTES = ["Incluye materiales.", "Mano de obra; materiales aparte.", "Con 30 días de garantía.",
         "Puedo pasar hoy en la tarde.", None]

# Cuántas órdenes de ejemplo hay en cada estado, por oficio. No se crean cobros
# pendientes: sus QR serían falsos y se consultarían a Pey.
PER_CATEGORY = [
    (OrderStatus.OPEN_FOR_QUOTES, 3),
    (OrderStatus.QUOTES_RECEIVED, 4),
    (OrderStatus.IN_PROGRESS, 2),
    (OrderStatus.PAID_DELIVERED, 1),
    (OrderStatus.COMPLETED_RATED, 14),
]


def _price(rng: random.Random, reference: int) -> Decimal:
    return Decimal(round(reference * rng.uniform(0.85, 1.25) / 10) * 10).quantize(CENT)


def seed(session: Session, fee_rate: Decimal, now: datetime | None = None) -> int:
    """Agrega los datos de ejemplo. Devuelve las órdenes creadas (0 si ya estaban)."""
    # Evita que dos arranques simultáneos carguen los datos dos veces.
    session.execute(text("SELECT pg_advisory_xact_lock(7203001)"))
    if session.scalar(select(Technician.id).where(Technician.bio.endswith(MARK)).limit(1)):
        return 0

    rng = random.Random(2026)  # Siempre los mismos datos.
    now = now or datetime.now(timezone.utc)

    technicians = {}
    for specialty, names in TECHNICIANS.items():
        technicians[specialty] = [
            Technician(
                name=name,
                specialty=specialty,
                bio=f"{rng.randint(3, 18)} años de experiencia en {specialty.lower()}. {MARK}",
                created_at=now - timedelta(days=rng.randint(90, 400)),
            )
            for name in names
        ]
        session.add_all(technicians[specialty])
    session.flush()

    pending = []
    for specialty, jobs in JOBS.items():
        statuses = [status for status, count in PER_CATEGORY for _ in range(count)]
        for index, status in enumerate(statuses):
            title, description, reference = jobs[index % len(jobs)]
            recent = status != OrderStatus.COMPLETED_RATED
            age = timedelta(minutes=rng.randint(10, 4000 if recent else 100_000))
            if not recent:
                age += timedelta(days=4)
            pending.append((now - age, specialty, status, title, description, reference))

    ratings: dict[int, list[int]] = {}
    paid_jobs: dict[int, int] = {}
    # En orden de fecha para que las referencias crezcan con el tiempo.
    for position, row in enumerate(sorted(pending, key=lambda row: row[0])):
        created, specialty, status, title, description, reference = row
        order = ServiceOrder(
            num_ref=f"DEMO-{position}",
            # "Ana" es la identidad inicial: así "Mis trabajos" no sale vacío.
            client_name="Ana" if position % 7 == 0 else rng.choice(CLIENTS[1:]),
            title=title,
            description=description,
            category=specialty,
            status=status,
            created_at=created,
        )
        session.add(order)
        session.flush()
        order.num_ref = f"ORD-{order.id}"
        if status == OrderStatus.OPEN_FOR_QUOTES:
            continue

        bidders = rng.sample(technicians[specialty], rng.randint(2, 4))
        quotes = [
            Quote(
                order_id=order.id,
                technician_id=technician.id,
                amount=_price(rng, reference),
                estimated_time=rng.choice(TIMES),
                notes=rng.choice(NOTES),
                created_at=created + timedelta(minutes=rng.randint(1, 9)),
            )
            for technician in bidders
        ]
        session.add_all(quotes)
        session.flush()
        if status == OrderStatus.QUOTES_RECEIVED:
            continue

        accepted = quotes[0]
        for quote in quotes:
            quote.status = QuoteStatus.ACCEPTED if quote is accepted else QuoteStatus.REJECTED
        order.accepted_quote_id = accepted.id
        if status == OrderStatus.IN_PROGRESS:
            continue

        order.gross_amount = accepted.amount
        order.platform_fee, order.technician_payout = split_amount(accepted.amount, fee_rate)
        technician_id = accepted.technician_id
        paid_jobs[technician_id] = paid_jobs.get(technician_id, 0) + 1
        if status == OrderStatus.PAID_DELIVERED:
            continue

        rating = rng.choices([5, 4, 3], weights=[65, 28, 7])[0]
        ratings.setdefault(technician_id, []).append(rating)
        session.add(
            Review(
                order_id=order.id,
                technician_id=technician_id,
                rating=rating,
                comment=rng.choice(COMMENTS[rating]),
                created_at=created + timedelta(days=rng.randint(1, 3)),
            )
        )

    for group in technicians.values():
        for technician in group:
            technician.completed_jobs_count = paid_jobs.get(technician.id, 0)
            stars = ratings.get(technician.id)
            if stars:
                average = Decimal(sum(stars)) / len(stars)
                technician.average_rating = average.quantize(CENT, rounding=ROUND_HALF_UP)
    session.commit()
    return len(pending)


def main():
    if os.environ.get("SEED_DEMO_DATA", "").strip().lower() == "false":
        print("Datos de ejemplo desactivados (SEED_DEMO_DATA=false).")
        return
    init_schema(get_engine())
    with Session(get_engine()) as session:
        created = seed(session, get_settings().platform_fee_rate)
    if created:
        total = sum(len(names) for names in TECHNICIANS.values())
        print(f"Cargados {total} técnicos y {created} trabajos de ejemplo.")
    else:
        print("Los datos de ejemplo ya estaban cargados.")


if __name__ == "__main__":
    main()
