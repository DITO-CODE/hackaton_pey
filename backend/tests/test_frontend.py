import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.frontend import mount_frontend


@pytest.fixture
def site(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")
    (tmp_path / "index.html").write_text("<html>Chambitas</html>")
    (tmp_path.parent / "secreto.txt").write_text("no")
    app = FastAPI()

    @app.get("/api/ping")
    def ping():
        return {"ok": True}

    mount_frontend(app, tmp_path)
    return TestClient(app)


@pytest.mark.parametrize("path", ["/", "/demo", "/trabajos/7", "/tecnicos"])
def test_browser_routes_return_the_app(site, path):
    assert "Chambitas" in site.get(path).text


def test_assets_and_api(site):
    assert site.get("/assets/app.js").text == "console.log(1)"
    assert site.get("/api/ping").json() == {"ok": True}
    assert site.get("/api/nada").status_code == 404
    assert site.get("/assets/nada.js").status_code == 404


@pytest.mark.parametrize("path", ["/../secreto.txt", "/%2e%2e/secreto.txt", "/assets/%2e%2e/%2e%2e/secreto.txt"])
def test_files_outside_are_not_served(site, path):
    assert site.get(path).text != "no"


def test_without_build_nothing_changes(tmp_path):
    app = FastAPI()
    mount_frontend(app, tmp_path)

    assert TestClient(app).get("/").status_code == 404
