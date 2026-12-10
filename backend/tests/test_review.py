import pytest

from app.models import Technician


@pytest.fixture
def technician(client, db):
    db.add(Technician(name="Juan", specialty="Plomería", payout_account="OWN"))
    db.commit()


def paid_order(client, send, number):
    """Recorre el flujo completo hasta dejar la orden pagada."""
    order = client.post(
        "/api/orders", json={"client_name": "Ana", "title": "Fuga", "description": "x"}
    ).json()
    quote = client.post(
        f"/api/orders/{order['id']}/quotes", json={"technician_id": 1, "amount": "650.00"}
    ).json()
    client.post(f"/api/orders/{order['id']}/quotes/{quote['id']}/accept")
    qr = client.post(f"/api/orders/{order['id']}/request-payment").json()["qr"]
    send(codiQrId=qr["codi_qr_id"], transactionId=f"TX-{number}")
    return order["id"]


def review(client, order_id, rating=5, comment="Excelente"):
    return client.post(
        f"/api/orders/{order_id}/review", json={"rating": rating, "comment": comment}
    )


def test_review_updates_reputation_and_closes_order(client, send, technician):
    response = review(client, paid_order(client, send, 1))

    assert response.status_code == 201
    body = response.json()
    assert body["order_status"] == "COMPLETED_RATED"
    assert body["technician"]["average_rating"] == "5.00"
    assert body["technician"]["completed_jobs_count"] == 1


def test_average_over_several_reviews(client, send, technician):
    for number, rating in enumerate((5, 4, 4), start=1):
        response = review(client, paid_order(client, send, number), rating)

    assert response.json()["technician"]["average_rating"] == "4.33"


def test_only_one_review(client, send, technician):
    order_id = paid_order(client, send, 1)
    review(client, order_id)

    assert review(client, order_id).status_code == 409


def test_unpaid_order_cannot_be_reviewed(client, technician):
    client.post("/api/orders", json={"client_name": "Ana", "title": "t", "description": "d"})

    assert review(client, 1).status_code == 409
    assert review(client, 99).status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {"rating": 0, "comment": "x"},
        {"rating": 6, "comment": "x"},
        {"rating": 4.5, "comment": "x"},
        {"rating": 5, "comment": "  "},
        {"rating": 5},
    ],
)
def test_invalid_review(client, payload):
    assert client.post("/api/orders/1/review", json=payload).status_code == 422
