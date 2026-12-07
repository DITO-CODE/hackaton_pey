from decimal import Decimal

import pytest

from app.models import Review, ServiceOrder, Technician


def test_create_technician(client):
    response = client.post(
        "/api/technicians", json={"name": "  Juan Pérez ", "specialty": "Plomería"}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["id"] == 1
    assert body["name"] == "Juan Pérez"
    assert body["bio"] is None
    assert body["average_rating"] == "0.00"
    assert body["completed_jobs_count"] == 0


@pytest.mark.parametrize(
    "payload",
    [
        {"specialty": "Plomería"},
        {"name": "   ", "specialty": "Plomería"},
        {"name": "x" * 121, "specialty": "Plomería"},
        {"name": "Juan\u0000", "specialty": "Plomería"},
    ],
)
def test_create_technician_invalid(client, payload):
    assert client.post("/api/technicians", json=payload).status_code == 422


def test_client_cannot_set_reputation(client):
    response = client.post(
        "/api/technicians",
        json={"name": "Juan", "specialty": "Plomería", "completed_jobs_count": 99},
    )

    assert response.json()["completed_jobs_count"] == 0


@pytest.fixture
def technicians(db):
    rows = [
        ("Juan Pérez", "Plomería", "4.80", 12),
        ("Ana López", "Electricidad", "4.80", 30),
        ("Luis Pérez", "Plomería", "3.00", 2),
        ("100% Chambas", "Cerrajería", "0.00", 0),
    ]
    db.add_all(
        Technician(name=n, specialty=s, average_rating=Decimal(r), completed_jobs_count=j)
        for n, s, r, j in rows
    )
    db.commit()


def names(client, query=""):
    return [item["name"] for item in client.get(f"/api/technicians{query}").json()["items"]]


def test_list_shape_and_default_order(client, technicians):
    body = client.get("/api/technicians").json()

    assert (body["page"], body["page_size"], body["total"], body["total_pages"]) == (1, 10, 4, 1)
    assert "bio" not in body["items"][0]
    assert [i["name"] for i in body["items"]][:2] == ["Ana López", "Juan Pérez"]


@pytest.mark.parametrize(
    "query, expected",
    [
        ("?specialty=Plomería", ["Juan Pérez", "Luis Pérez"]),
        ("?q=pérez", ["Juan Pérez", "Luis Pérez"]),
        ("?q=%25", ["100% Chambas"]),
        ("?min_rating=4", ["Ana López", "Juan Pérez"]),
        ("?specialty=Plomería&min_rating=4", ["Juan Pérez"]),
        ("?sort=jobs", ["Ana López", "Juan Pérez", "Luis Pérez", "100% Chambas"]),
    ],
)
def test_list_filters(client, technicians, query, expected):
    assert names(client, query) == expected


def test_pages_do_not_repeat(client, technicians):
    seen = names(client, "?page_size=3&page=1") + names(client, "?page_size=3&page=2")

    assert len(seen) == len(set(seen)) == 4
    assert names(client, "?page=9") == []


@pytest.mark.parametrize("query", ["page=0", "page_size=51", "min_rating=6", "sort=precio"])
def test_list_invalid_params(client, technicians, query):
    assert client.get(f"/api/technicians?{query}").status_code == 422


def test_profile_limits_reviews_to_20_newest(client, db):
    technician = Technician(name="Juan", specialty="Plomería")
    db.add(technician)
    db.flush()
    for number in range(1, 23):
        order = ServiceOrder(num_ref=f"ORD-{number}", client_name="Ana", title="t", description="d")
        db.add(order)
        db.flush()
        db.add(Review(order_id=order.id, technician_id=technician.id, rating=5, comment=str(number)))
        db.flush()
    db.commit()

    reviews = client.get(f"/api/technicians/{technician.id}").json()["reviews"]

    assert len(reviews) == 20
    assert reviews[0]["comment"] == "22"


def test_profile_not_found(client):
    assert client.get("/api/technicians/999").status_code == 404


@pytest.mark.parametrize("technician_id", [0, 2_147_483_648])
def test_profile_id_out_of_range(client, technician_id):
    assert client.get(f"/api/technicians/{technician_id}").status_code == 422
