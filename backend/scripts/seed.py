"""Carga datos de EJEMPLO para la demo: la reputación que crea no es real.

uv run --env-file ../.env python -m scripts.seed
"""

from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_engine, init_schema
from app.models import OrderStatus, Quote, QuoteStatus, Review, ServiceOrder, Technician
from app.money import CENT, split_amount

TECHNICIANS = [
    ("Juan Pérez", "Plomería", [(5, "Rápido y limpio"), (4, "Buen trabajo")]),
    ("María Gómez", "Plomería", [(5, "Resolvió la fuga a la primera")]),
    ("Carlos Ruiz", "Electricidad", [(4, "Puntual"), (5, "Muy recomendable")]),
    ("Lucía Torres", "Cerrajería", []),
]


OPEN_JOBS = [
    ("Ana", "Fuga de agua en la tarja", "Gotea la tubería bajo el fregadero.", "Plomería"),
    ("Roberto", "Se fue la luz en la cocina", "Salta el interruptor al usar el horno.", "Electricidad"),
    ("Daniela", "Chapa trabada", "La llave entra pero no gira.", "Cerrajería"),
]


def main():
    init_schema(get_engine())
    fee_rate = get_settings().platform_fee_rate
    with Session(get_engine()) as session:
        if session.scalar(select(Technician.id).limit(1)):
            print("Ya hay técnicos; no se cargó nada.")
            return
        for name, specialty, reviews in TECHNICIANS:
            technician = Technician(
                name=name, specialty=specialty, completed_jobs_count=len(reviews)
            )
            if reviews:
                average = Decimal(sum(r for r, _ in reviews)) / len(reviews)
                technician.average_rating = average.quantize(CENT, rounding=ROUND_HALF_UP)
            session.add(technician)
            session.flush()
            for number, (rating, comment) in enumerate(reviews, start=1):
                order = ServiceOrder(
                    num_ref=f"EJ-{technician.id}-{number}",
                    client_name="Cliente de ejemplo",
                    title=f"Trabajo de ejemplo de {specialty}",
                    category=specialty,
                    description="Dato de ejemplo para la demo",
                    status=OrderStatus.COMPLETED_RATED,
                    gross_amount=Decimal("500.00"),
                )
                order.platform_fee, order.technician_payout = split_amount(
                    order.gross_amount, fee_rate
                )
                session.add(order)
                session.flush()
                quote = Quote(
                    order_id=order.id,
                    technician_id=technician.id,
                    amount=order.gross_amount,
                    status=QuoteStatus.ACCEPTED,
                )
                session.add(quote)
                session.flush()
                order.accepted_quote_id = quote.id
                session.add(
                    Review(
                        order_id=order.id,
                        technician_id=technician.id,
                        rating=rating,
                        comment=comment,
                    )
                )
        for number, (client_name, title, description, category) in enumerate(OPEN_JOBS, start=1):
            session.add(
                ServiceOrder(
                    num_ref=f"EJ-A{number}",
                    client_name=client_name,
                    title=title,
                    description=description,
                    category=category,
                )
            )
        session.commit()
        print(f"Cargados {len(TECHNICIANS)} técnicos y {len(OPEN_JOBS)} trabajos de ejemplo.")


if __name__ == "__main__":
    main()
