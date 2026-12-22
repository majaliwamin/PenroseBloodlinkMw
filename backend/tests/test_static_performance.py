from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.middleware.gzip import GZipMiddleware
from app.main import FingerprintedAssets


def test_fingerprinted_assets_are_compressed_and_cached(tmp_path):
    payload = "const repeated = 'performance';\n" * 1000
    (tmp_path / "flight-AbCD1234.js").write_bytes(payload.encode("utf-8"))
    (tmp_path / "manifest.json").write_bytes(b"{}")
    app = FastAPI()
    app.mount("/assets", GZipMiddleware(FingerprintedAssets(directory=tmp_path), minimum_size=1024, compresslevel=4))
    with TestClient(app) as client:
        r = client.get("/assets/flight-AbCD1234.js", headers={"Accept-Encoding": "gzip"})
        assert r.status_code == 200
        assert r.headers["content-encoding"] == "gzip"
        assert r.headers["cache-control"] == "public, max-age=31536000, immutable"
        assert r.text == payload
        assert client.get("/assets/flight-AbCD1234.js", headers={"If-None-Match": r.headers["etag"]}).status_code == 304
        assert "cache-control" not in client.get("/assets/manifest.json").headers
