from decimal import Decimal

import pytest

from app.config import Settings, normalize_database_url
from app.money import build_concept, pey_num_ref, split_amount


@pytest.mark.parametrize(
    "gross, fee, payout",
    [("650.00", "65.00", "585.00"), ("0.05", "0.01", "0.04"), ("333.33", "33.33", "300.00")],
)
def test_split_amount_rounds_and_adds_up(gross, fee, payout):
    assert split_amount(Decimal(gross), Decimal("0.10")) == (Decimal(fee), Decimal(payout))


def test_fee_rate_out_of_range():
    with pytest.raises(ValueError):
        Settings(platform_fee_rate=Decimal("1.5"))


@pytest.mark.parametrize("url", ["postgresql://u:p@host/db", "postgres://u:p@host/db"])
def test_railway_database_url(url):
    assert normalize_database_url(url) == "postgresql+psycopg://u:p@host/db"


def test_concept_is_cut_to_40_characters():
    concept = build_concept("ORD-204", "Fuga de agua en la tarja de la cocina")

    assert concept.startswith("Servicio #ORD-204 - Fuga")
    assert len(concept) <= 40


def test_num_ref_is_numeric_and_short():
    assert pey_num_ref(204) == "204"
    with pytest.raises(ValueError):
        pey_num_ref(10_000_000)


@pytest.mark.parametrize("amount", ["0", "-1", "0.001"])
def test_invalid_test_amount(amount):
    with pytest.raises(ValueError):
        Settings(pey_test_amount=Decimal(amount))


def test_fee_rate_with_more_than_four_decimals_is_rejected():
    with pytest.raises(ValueError):
        Settings(platform_fee_rate=Decimal("0.033333"))
