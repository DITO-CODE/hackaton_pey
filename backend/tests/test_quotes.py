import pytest

from app.models import OrderStatus, ServiceOrder


@pytest.fixture
def setup(client):
    for name in ("Juan", "Luis"):
        client.post("/api/technicians", json={"name": name, "specialty": "Plomería"})
    client.post(
        "/api/orders", json={"client_name": "Ana", "title": "Fuga", "description": "En tarja"}
    )


def quote(client, technician_id=1, order_id=1, **extra):
    payload = {"technician_id": technician_id, "amount": "650.00", "estimated_time": "1 hora"}
    return client.post(f"/api/orders/{order_id}/quotes", json=payload | extra)


def status_of(client, order_id=1):
    # El estado real solo lo ve el dueño.
    return client.get(f"/api/orders/{order_id}?client_name=Ana").json()["status"]


def test_quotes_move_order_to_received(client, setup):
    assert quote(client, 1).status_code == 201
    assert quote(client, 2).status_code == 201
    assert status_of(client) == "QUOTES_RECEIVED"


def test_same_technician_cannot_quote_twice(client, setup):
    quote(client, 1)

    assert quote(client, 1).status_code == 409


@pytest.mark.parametrize("amount", ["0", "-1", "10.001", "100000000"])
def test_invalid_amount(client, setup, amount):
    assert quote(client, amount=amount).status_code == 422


def test_unknown_technician_or_order(client, setup):
    assert quote(client, technician_id=99).status_code == 404
    assert quote(client, order_id=99).status_code == 404
    assert quote(client, technician_id=2_147_483_648).status_code == 422


def test_closed_order_rejects_quotes(client, db, setup):
    db.get(ServiceOrder, 1).status = OrderStatus.IN_PROGRESS
    db.commit()

    assert quote(client).status_code == 409


def accept(client, quote_id, order_id=1):
    return client.post(f"/api/orders/{order_id}/quotes/{quote_id}/accept")


def test_accept_rejects_the_others(client, setup):
    quote(client, 1)
    quote(client, 2)

    body = accept(client, 2).json()

    assert body["status"] == "IN_PROGRESS"
    assert body["accepted_quote_id"] == 2
    assert {q["id"]: q["status"] for q in body["quotes"]} == {1: "REJECTED", 2: "ACCEPTED"}


def test_cannot_accept_twice(client, setup):
    quote(client, 1)
    quote(client, 2)
    accept(client, 1)

    assert accept(client, 2).status_code == 409


def test_quote_of_another_order(client, setup):
    client.post("/api/orders", json={"client_name": "Eva", "title": "Luz", "description": "Corto"})
    quote(client, 1, order_id=1)
    quote(client, 2, order_id=2)

    assert accept(client, 2, order_id=1).status_code == 404
    assert status_of(client) == "QUOTES_RECEIVED"


@pytest.mark.parametrize("amount", ["NaN", "Infinity"])
def test_non_finite_amount_is_422(client, setup, amount):
    response = client.post(
        "/api/orders/1/quotes",
        content=f'{{"technician_id": 1, "amount": {amount}}}',
        headers={"content-type": "application/json"},
    )

    assert response.status_code == 422
