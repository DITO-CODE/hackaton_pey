from decimal import Decimal

CENT = Decimal("0.01")


def build_concept(num_ref: str, title: str) -> str:
    # Pey admite máximo 40 caracteres.
    return f"Servicio #{num_ref} - {title}"[:40].rstrip()


def pey_num_ref(order_id: int) -> str:
    # Pey solo admite de 1 a 7 dígitos.
    reference = str(order_id)
    if order_id < 1 or len(reference) > 7:
        raise ValueError("El id de la orden no cabe en numRef")
    return reference
