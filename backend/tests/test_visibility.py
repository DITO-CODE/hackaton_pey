"""Cada quien ve solo lo suyo."""

import pytest

from app.models import Technician


@pytest.fixture
def two_quotes(client, db):
    for name in ("Juan", "María", "Luis"):
        db.add(Technician(name=name, specialty="Plomería", payout_account=f"CUENTA{name}"))
    db.commit()
    client.post("/api/orders", json={"client_name": "Ana", "title": "Fuga", "description": "x"})
    client.post("/api/orders/1/quotes", json={"technician_id": 1, "amount": "611.00"})
    client.post("/api/orders/1/quotes", json={"technician_id": 2, "amount": "722.00"})


def detail(client, query=""):
    return client.get(f"/api/orders/1{query}")


def test_owner_sees_every_quote(client, two_quotes):
    body = detail(client, "?client_name=Ana").json()

    assert [q["amount"] for q in body["quotes"]] == ["611.00", "722.00"]
    assert body["quotes_count"] == 2


def test_another_client_gets_not_found(client, two_quotes):
    assert detail(client, "?client_name=Eva").status_code == 404


def test_both_identities_are_rejected(client, two_quotes):
    assert detail(client, "?client_name=Ana&technician_id=1").status_code == 422


@pytest.mark.parametrize("query, visible", [("?technician_id=2", ["722.00"]), ("?technician_id=3", []), ("", [])])
def test_quotes_of_others_are_never_sent(client, two_quotes, query, visible):
    response = detail(client, query)

    assert [q["amount"] for q in response.json()["quotes"]] == visible
    assert response.json()["quotes_count"] == len(visible)
    assert "611.00" not in response.text


def test_winning_price_stays_between_client_and_chosen_technician(client, two_quotes):
    accepted = client.post("/api/orders/1/quotes/1/accept").json()
    assert len(accepted["quotes"]) == 2
    client.post("/api/orders/1/request-payment")

    for query in ("?technician_id=2", "?technician_id=3", ""):
        response = detail(client, query)
        body = response.json()
        assert (body["accepted_quote_id"], body["breakdown"], body["qr"]) == (None, None, None)
        assert "611" not in response.text.replace(body["created_at"], "")
    for query in ("?client_name=Ana", "?technician_id=1"):
        body = detail(client, query).json()
        assert body["breakdown"]["total"] == "611.00"
        assert body["qr"] is not None


def test_open_only_list_hides_closed_jobs_and_competition(client, two_quotes):
    client.post("/api/orders", json={"client_name": "Eva", "title": "Luz", "description": "x"})
    client.post("/api/orders/1/quotes/1/accept")

    items = client.get("/api/orders?open_only=true").json()["items"]

    assert [(item["title"], item["quotes_count"]) for item in items] == [("Luz", 0)]
    mine = client.get("/api/orders?technician_id=2").json()["items"]
    assert [item["quotes_count"] for item in mine] == [0]
    assert client.get("/api/orders?client_name=Ana").json()["items"][0]["quotes_count"] == 2


def test_only_the_owner_learns_that_quotes_arrived(client, two_quotes):
    assert detail(client, "?client_name=Ana").json()["status"] == "QUOTES_RECEIVED"
    for query in ("?technician_id=3", "?technician_id=1", ""):
        assert detail(client, query).json()["status"] == "OPEN_FOR_QUOTES"

    for query in ("", "?open_only=true", "?technician_id=1", "?status=OPEN_FOR_QUOTES", "?status=QUOTES_RECEIVED"):
        items = client.get(f"/api/orders{query}").json()["items"]
        assert [(i["status"], i["quotes_count"]) for i in items] == [("OPEN_FOR_QUOTES", 0)], query
