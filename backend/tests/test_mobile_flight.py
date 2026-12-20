from urllib.parse import parse_qs, urlsplit

from conftest import auth


def test_flight_pairing_isolated_from_gps_and_replay(client):
    root = "/api/mobile-pairing"
    admin = auth(client, "admin")
    other = auth(client, "auditor")
    created = client.post(root + "/create", headers=admin, json={"purpose": "flight"})
    assert created.status_code == 200, created.text
    data = created.json()
    pair = data["pair_id"]
    fragment = parse_qs(urlsplit(data["connect_url"]).fragment)
    assert fragment["mode"] == ["flight"]
    body = {"pairing_code": fragment["code"][0], "device_label": "Test phone"}
    reply = client.post(root + "/connect", json=body)
    assert reply.status_code == 200, reply.text
    assert reply.json()["purpose"] == "flight"
    assert client.post(root + "/connect", json=body).status_code == 410
    phone = {"Authorization": "Bearer " + reply.json()["device_token"]}
    frame = {"captured_at_ms": 1000, "pitch": .5, "roll": -.25, "climb": .7, "yaw": -.8, "sequence": 2, "command_id": 1, "command": "start"}
    assert client.post(root + "/control", headers=phone, json=frame).json()["accepted"]
    assert not client.post(root + "/control", headers=phone, json={**frame, "sequence": 1, "yaw": 1}).json()["accepted"]
    status = client.get(root + "/" + pair, headers=admin).json()
    assert status["control"]["yaw"] == -.8
    assert status["control_age_ms"] >= 0
    assert "latest" not in status
    assert client.get(root + "/" + pair, headers=other).status_code == 404
    assert client.delete(root + "/" + pair, headers=other).status_code == 404
    assert client.post(root + "/telemetry", headers=phone, json={"latitude": 0, "longitude": 0, "horizontal_accuracy_m": 10, "captured_at_ms": 1000}).status_code == 400
    assert client.post(root + "/control", json=frame).status_code == 401
    assert client.delete(root + "/" + pair, headers=admin).status_code == 200
    assert client.post(root + "/control", headers=phone, json={**frame, "sequence": 3}).status_code == 401


def test_field_pairing_retains_sensor_mode(client):
    root = "/api/mobile-pairing"
    admin = auth(client, "admin")
    created = client.post(root + "/create", headers=admin, json={}).json()
    fragment = parse_qs(urlsplit(created["connect_url"]).fragment)
    assert "mode" not in fragment
    reply = client.post(root + "/connect", json={"pairing_code": fragment["code"][0]}).json()
    assert reply["purpose"] == "field"
    phone = {"Authorization": "Bearer " + reply["device_token"]}
    assert client.post(root + "/telemetry", headers=phone, json={"latitude": 0, "longitude": 0, "horizontal_accuracy_m": 5, "captured_at_ms": 1}).status_code == 200
    status = client.get(root + "/" + created["pair_id"], headers=admin).json()
    assert status["latest"]["latitude"] == 0
    assert status["sample_count"] == 1
    client.delete(root + "/" + created["pair_id"], headers=admin)
