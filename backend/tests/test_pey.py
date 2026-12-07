import json
from decimal import Decimal

import httpx
import pytest

from app.pey import PeyClient, PeyError


def client_for(handler):
    return PeyClient("test-key", transport=httpx.MockTransport(handler))


def create(client):
    return client.create_qr(
        amount=Decimal("650.00"), concept="Servicio", num_ref="1", metadata={"orderId": "1"}
    )


def test_create_qr_sends_contract():
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(201, json={"id": "IDC", "qrString": "abc"})

    assert create(client_for(handler)) == {"id": "IDC", "qr_string": "abc"}
    request = seen[0]
    assert str(request.url) == "https://api.pey.mx/codi/qr"
    assert request.headers["authorization"] == "Bearer test-key"
    assert json.loads(request.content) == {
        "amount": 650.0,
        "concept": "Servicio",
        "numRef": "1",
        "expiration": 600,
        "metadata": {"orderId": "1"},
    }


@pytest.mark.parametrize("status", [400, 429, 500, 503])
def test_error_status(status):
    handler = lambda request: httpx.Response(status, json={"error": {"type": "X"}})

    with pytest.raises(PeyError, match=str(status)):
        create(client_for(handler))


def test_timeout_and_unreadable_response():
    def timeout(request):
        raise httpx.ConnectTimeout("tarde", request=request)

    for handler in (timeout, lambda request: httpx.Response(200, text="<html>")):
        with pytest.raises(PeyError):
            create(client_for(handler))


def test_paid_transactions_follow_pages_and_skip_pending():
    def handler(request):
        if "nextToken" in request.url.params:
            return httpx.Response(
                200, json={"items": [{"id": "B", "status": "PAID", "amount": 0.01}]}
            )
        items = [{"id": "A", "status": "PENDING", "amount": 650}]
        return httpx.Response(200, json={"items": items, "nextToken": "n"})

    assert client_for(handler).get_qr_transactions("IDC") == ([("B", Decimal("0.01"))], True)


def test_missing_api_key_never_calls_pey():
    def handler(request):
        raise AssertionError("no debe llamar a Pey")

    with pytest.raises(PeyError):
        create(PeyClient("", transport=httpx.MockTransport(handler)))


def test_unknown_qr_has_no_transactions():
    handler = lambda request: httpx.Response(404, json={"error": {"type": "NOT_FOUND"}})

    assert client_for(handler).get_qr_transactions("IDC") == ([], False)


def test_error_page_keeps_status():
    handler = lambda request: httpx.Response(503, text="<html>")

    with pytest.raises(PeyError, match="503"):
        create(client_for(handler))


def test_other_404_is_an_error():
    def later_page(request):
        if "nextToken" in request.url.params:
            return httpx.Response(404, json={"error": {"type": "NOT_FOUND"}})
        return httpx.Response(200, json={"items": [], "nextToken": "n"})

    for handler in (
        lambda request: httpx.Response(404, text="<html>"),
        lambda request: httpx.Response(404, json={"message": "no route"}),
        later_page,
    ):
        with pytest.raises(PeyError):
            client_for(handler).get_qr_transactions("IDC")
