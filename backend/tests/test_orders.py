from decimal import Decimal

import pytest
from sqlalchemy import inspect, text

from app.db import init_schema
from app.models import OrderStatus, Quote, Review, ServiceOrder, Technician

ORDER = {"client_name": "Ana", "title": "Fuga de agua", "description": "Fuga en tarja"}


def test_create_order(client):
    response = client.post("/api/orders", json=ORDER)

    assert response.status_code == 201
    body = response.json()
    assert body["num_ref"] == "ORD-1"
    assert body["status"] == "OPEN_FOR_QUOTES"
    assert body["description"] == "Fuga en tarja"


@pytest.mark.parametrize("field", ["client_name", "title", "description"])
def test_create_order_requires_fields(client, field):
    assert client.post("/api/orders", json=ORDER | {field: " "}).status_code == 422


def test_client_cannot_set_status(client):
    response = client.post("/api/orders", json=ORDER | {"status": "PAID_DELIVERED"})

    assert response.json()["status"] == "OPEN_FOR_QUOTES"


@pytest.fixture
def many_orders(db):
    statuses = [OrderStatus.OPEN_FOR_QUOTES, OrderStatus.IN_PROGRESS, OrderStatus.COMPLETED_RATED]
    for number, status in enumerate(statuses, start=1):
        db.add(
            ServiceOrder(
                num_ref=f"ORD-{number}", client_name="Ana", title="t", description="d", status=status
            )
        )
        db.flush()
    db.commit()


def refs(client, query=""):
    return [item["num_ref"] for item in client.get(f"/api/orders{query}").json()["items"]]


def test_list_hides_rated_by_default(client, many_orders):
    assert refs(client) == ["ORD-2", "ORD-1"]


def test_list_filters_by_status(client, many_orders):
    assert refs(client, "?status=COMPLETED_RATED") == ["ORD-3"]


def test_list_paginates(client, many_orders):
    body = client.get("/api/orders?page_size=1&page=2").json()

    assert (body["total"], body["total_pages"]) == (2, 2)
    assert [item["num_ref"] for item in body["items"]] == ["ORD-1"]
    assert body["items"][0]["description"] == "d"


@pytest.mark.parametrize("query", ["page=0", "page_size=51", "status=OTRO"])
def test_list_invalid_params(client, query):
    assert client.get(f"/api/orders?{query}").status_code == 422


def test_detail_includes_quotes_with_reputation(client, db):
    technician = Technician(name="Juan", specialty="Plomería")
    order = ServiceOrder(num_ref="ORD-1", client_name="Ana", title="t", description="d")
    db.add_all([technician, order])
    db.flush()
    for number in range(2, 7):
        old = ServiceOrder(num_ref=f"ORD-{number}", client_name="Ana", title="t", description="d")
        db.add(old)
        db.flush()
        db.add(Review(order_id=old.id, technician_id=technician.id, rating=5, comment=str(number)))
        db.flush()
    db.add(Quote(order_id=order.id, technician_id=technician.id, amount=Decimal("650.00")))
    db.commit()

    body = client.get(f"/api/orders/{order.id}?client_name=Ana").json()

    quote = body["quotes"][0]
    assert quote["amount"] == "650.00"
    assert quote["technician"]["name"] == "Juan"
    assert [r["comment"] for r in quote["technician"]["recent_reviews"]] == ["6", "5", "4"]
    assert body["breakdown"] is None
    assert body["qr"] is None


def test_detail_of_pending_payment_estimates_breakdown(client, pending_order):
    body = client.get(f"/api/orders/{pending_order[0].id}?client_name=Ana").json()

    assert body["breakdown"] == {
        "total": "650.00",
        "platform_fee": "65.00",
        "technician_payout": "585.00",
        "confirmed": False,
    }
    assert body["qr"]["codi_qr_id"] == "QR-1"


def test_detail_not_found(client):
    assert client.get("/api/orders/999").status_code == 404


@pytest.fixture
def feed(client):
    for name in ("Juan", "Luis"):
        client.post("/api/technicians", json={"name": name, "specialty": "Plomería"})
    rows = [
        ("Ana", "Fuga de agua", "En la tarja", "Plomería"),
        ("Eva", "Sin luz", "Corto en la cocina", "Electricidad"),
        ("Ana", "Chapa trabada", "La puerta no abre", "Cerrajería"),
    ]
    for client_name, title, description, category in rows:
        client.post(
            "/api/orders",
            json={
                "client_name": client_name,
                "title": title,
                "description": description,
                "category": category,
            },
        )
    for technician_id, order_id in ((1, 1), (2, 1), (1, 2)):
        client.post(
            f"/api/orders/{order_id}/quotes",
            json={"technician_id": technician_id, "amount": "100"},
        )


@pytest.mark.parametrize(
    "query, expected",
    [
        ("?category=Electricidad", ["ORD-2"]),
        ("?q=cocina", ["ORD-2"]),
        ("?q=FUGA", ["ORD-1"]),
        ("?q=%25", []),
        ("?client_name=Ana", ["ORD-3", "ORD-1"]),
        ("?technician_id=1", ["ORD-2", "ORD-1"]),
        ("?technician_id=2&category=Electricidad", []),
    ],
)
def test_feed_filters(client, feed, query, expected):
    assert refs(client, query) == expected


def test_feed_counts_quotes(client, feed):
    items = client.get("/api/orders?client_name=Ana").json()["items"]

    assert {item["num_ref"]: item["quotes_count"] for item in items} == {"ORD-1": 2, "ORD-3": 0}
    assert client.get("/api/orders/1?client_name=Ana").json()["quotes_count"] == 2


def test_my_jobs_include_rated(client, db, feed):
    db.get(ServiceOrder, 1).status = OrderStatus.COMPLETED_RATED
    db.commit()

    assert refs(client, "?client_name=Ana") == ["ORD-3", "ORD-1"]
    assert refs(client) == ["ORD-3", "ORD-2"]


@pytest.mark.parametrize("query", ["?client_name=%20Eva%20", "?category=Electricidad%20"])
def test_filters_ignore_extra_spaces(client, feed, query):
    assert refs(client, query) == ["ORD-2"]


def test_init_schema_adds_missing_column(engine, db):
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE service_orders DROP COLUMN category"))

    init_schema(engine)
    init_schema(engine)  # repetirlo no falla

    columns = [column["name"] for column in inspect(engine).get_columns("service_orders")]
    assert "category" in columns


@pytest.mark.parametrize("settings_overrides", [{"platform_fee_rate": Decimal("0.15")}])
def test_detail_reports_the_configured_fee_rate(client):
    client.post("/api/orders", json=ORDER)

    assert client.get("/api/orders/1").json()["platform_fee_rate"] == "0.15"
