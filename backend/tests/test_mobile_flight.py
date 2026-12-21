from urllib.parse import parse_qs, urlsplit
import time

from conftest import auth
from app.database import SessionLocal
from sqlalchemy import text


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
    frame = {"captured_at_ms": int(time.time() * 1000), "sequence": 1000, "pitch": .5, "roll": -.25, "climb": .7, "yaw": -.8, "sequence": 2, "command_id": 1, "command": "start"}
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
    timestamp = int(time.time() * 1000)
    assert client.post(root + "/telemetry", headers=phone, json={"latitude": 0, "longitude": 0, "horizontal_accuracy_m": 5, "captured_at_ms": timestamp}).status_code == 200
    assert client.post(root + "/telemetry", headers=phone, json={"latitude": 1, "longitude": 1, "horizontal_accuracy_m": 5, "captured_at_ms": timestamp, "sequence": 0}).status_code == 409
    assert client.post(root + "/telemetry", headers=phone, json={"latitude": 1, "longitude": 1, "horizontal_accuracy_m": 5, "captured_at_ms": timestamp - 180_000, "sequence": 2}).status_code == 422
    status = client.get(root + "/" + created["pair_id"], headers=admin).json()
    assert status["latest"]["latitude"] == 0
    assert status["sample_count"] == 1
    client.delete(root + "/" + created["pair_id"], headers=admin)


def test_field_pairing_is_owner_scoped_for_read_and_revoke(client):
    root = "/api/mobile-pairing"
    owner = auth(client, "admin")
    other = auth(client, "auditor")
    created = client.post(root + "/create", headers=owner, json={}).json()
    pair_id = created["pair_id"]
    assert client.get(root + "/" + pair_id, headers=other).status_code == 404
    assert client.delete(root + "/" + pair_id, headers=other).status_code == 404
    assert client.get(root + "/" + pair_id, headers=owner).status_code == 200
    assert client.delete(root + "/" + pair_id, headers=owner).status_code == 200


def test_field_telemetry_rejects_future_timestamp_and_duplicate_sequence(client):
    root = "/api/mobile-pairing"
    owner = auth(client, "admin")
    created = client.post(root + "/create", headers=owner, json={}).json()
    fragment = parse_qs(urlsplit(created["connect_url"]).fragment)
    connected = client.post(root + "/connect", json={"pairing_code": fragment["code"][0]}).json()
    phone = {"Authorization": "Bearer " + connected["device_token"]}
    base = {"latitude": 0, "longitude": 0, "horizontal_accuracy_m": 5}
    future = int(time.time() * 1000) + 60_000
    assert client.post(root + "/telemetry", headers=phone, json={**base, "captured_at_ms": future, "sequence": 1}).status_code == 422
    payload = {**base, "captured_at_ms": int(time.time() * 1000), "sequence": 1}
    assert client.post(root + "/telemetry", headers=phone, json=payload).status_code == 200
    assert client.post(root + "/telemetry", headers=phone, json=payload).status_code == 409

def test_pairing_session_is_persisted_without_plaintext_tokens(client):
    root = "/api/mobile-pairing"
    owner = auth(client, "admin")
    created = client.post(root + "/create", headers=owner, json={}).json()
    owner_id = client.get("/api/auth/me", headers=owner).json()["id"]
    code = parse_qs(urlsplit(created["connect_url"]).fragment)["code"][0]
    connected = client.post(root + "/connect", json={"pairing_code": code})
    assert connected.status_code == 200
    token = connected.json()["device_token"]

    # A separate database session sees the record: it is not held in process memory.
    with SessionLocal() as db:
        row = db.execute(text("""
            SELECT owner_id, purpose, pair_hash, device_hash, device_expires_at
            FROM mobile_pairing_sessions WHERE pair_id = :pair_id
        """), {"pair_id": created["pair_id"]}).mappings().one()
        assert row["owner_id"] == owner_id
        assert row["purpose"] == "field"
        assert row["pair_hash"] is None
        assert row["device_hash"] != token
        assert len(row["device_hash"]) == 64
        assert row["device_expires_at"] > time.time()

    status = client.get(root + "/" + created["pair_id"], headers=owner)
    assert status.status_code == 200 and status.json()["connected"] is True
    assert client.delete(root + "/" + created["pair_id"], headers=owner).json()["revoked"] is True



def test_field_remote_control_rejects_stale_future_and_replayed_frames(client):
    root = "/api/mobile-pairing"
    owner = auth(client, "admin")
    created = client.post(root + "/create", headers=owner, json={}).json()
    code = parse_qs(urlsplit(created["connect_url"]).fragment)["code"][0]
    connected = client.post(root + "/connect", json={"pairing_code": code}).json()
    phone = {"Authorization": "Bearer " + connected["device_token"]}
    base = {"pitch": 0.2, "roll": 0, "climb": 0, "captured_at_ms": int(time.time() * 1000), "sequence": 1}
    assert client.post(root + "/control", headers=phone, json={**base, "captured_at_ms": base["captured_at_ms"] - 180_000}).status_code == 422
    assert client.post(root + "/control", headers=phone, json={**base, "captured_at_ms": int(time.time() * 1000) + 60_000}).status_code == 422
    accepted = client.post(root + "/control", headers=phone, json=base)
    assert accepted.status_code == 200 and accepted.json()["accepted"] is True
    replay = client.post(root + "/control", headers=phone, json={**base, "pitch": -0.9})
    assert replay.status_code == 200 and replay.json()["accepted"] is False
    status = client.get(root + "/" + created["pair_id"], headers=owner).json()
    assert status["latest"]["pitch_deg"] == 6
    assert status["latest"]["field_control_sequence"] == 1
    client.delete(root + "/" + created["pair_id"], headers=owner)


def test_flight_dashboard_ack_and_expired_input(client):
    root = "/api/mobile-pairing"
    owner, other = auth(client, "admin"), auth(client, "auditor")
    pair = client.post(root+"/create", headers=owner, json={"purpose":"flight"}).json()
    code = parse_qs(urlsplit(pair["connect_url"]).fragment)["code"][0]
    connected = client.post(root+"/connect", json={"pairing_code":code}).json()
    assert abs(connected["server_time_ms"]-int(time.time()*1000)) < 3000
    phone = {"Authorization":"Bearer "+connected["device_token"]}
    sync = root+"/"+pair["pair_id"]+"/flight-sync"
    state = {"enabled":True,"phase":"OFF","message":"Enabled","command_id":0}
    assert client.post(sync, headers=other, json=state).status_code == 404
    assert client.post(sync, headers=owner, json=state).status_code == 200
    frame = {"sequence":1,"command_id":1,"command":"start","captured_at_ms":int(time.time()*1000)}
    result = client.post(root+"/control", headers=phone, json=frame).json()
    assert result["dashboard"]["enabled"] and result["dashboard"]["phase"] == "OFF"
    assert result["dashboard"]["command_id"] == 0
    assert client.post(sync, headers=owner, json={**state,"phase":"STARTING","command_id":1}).json()["control"]["command"] == "start"
    ack = client.post(root+"/control",headers=phone,json={**frame,"sequence":2}).json()["dashboard"]
    assert ack["command_id"] == 1 and ack["phase"] == "STARTING" and ack["age_ms"] >= 0
    assert client.post(root+"/control",headers=phone,json={**frame,"sequence":3,"captured_at_ms":frame["captured_at_ms"]-9000}).status_code == 422
    client.delete(root+"/"+pair["pair_id"], headers=owner)


def test_active_pairing_renews_and_resume_neutralizes_prior_command(client):
    root = "/api/mobile-pairing"
    owner = auth(client, "admin")
    pair = client.post(root+"/create", headers=owner, json={"purpose":"flight"}).json()
    code = parse_qs(urlsplit(pair["connect_url"]).fragment)["code"][0]
    connected = client.post(root+"/connect", json={"pairing_code":code}).json()
    phone = {"Authorization":"Bearer "+connected["device_token"]}
    with SessionLocal() as db:
        db.execute(text("UPDATE mobile_pairing_sessions SET device_expires_at=:expiry WHERE pair_id=:id"),
                   {"expiry":time.time()+60,"id":pair["pair_id"]})
        db.commit()
    frame = {"sequence":1,"command_id":1,"command":"start","captured_at_ms":int(time.time()*1000)}
    assert client.post(root+"/control",headers=phone,json=frame).json()["accepted"]
    with SessionLocal() as db:
        expiry=db.execute(text("SELECT device_expires_at FROM mobile_pairing_sessions WHERE pair_id=:id"),{"id":pair["pair_id"]}).scalar_one()
        assert expiry > time.time()+7*3600
    resumed=client.post(root+"/resume",headers=phone).json()
    assert resumed["sequence"]>1 and resumed["command_id"]>1
    status=client.get(root+"/"+pair["pair_id"],headers=owner).json()
    assert status["control"]["command"]=="stop" and status["control"]["pitch"]==0
    assert not client.post(root+"/control",headers=phone,json={**frame,"sequence":2}).json()["accepted"]
    assert client.post(root+"/control",headers=phone,json={**frame,"sequence":resumed["sequence"]+1,"command_id":resumed["command_id"],"command":"stop"}).json()["accepted"]
    client.delete(root+"/"+pair["pair_id"],headers=owner)
    assert client.post(root+"/resume",headers=phone).status_code==401


def test_field_resume_preserves_history_and_rejects_old_frames(client):
    root="/api/mobile-pairing"
    owner=auth(client,"admin")
    pair=client.post(root+"/create",headers=owner,json={"purpose":"field"}).json()
    code=parse_qs(urlsplit(pair["connect_url"]).fragment)["code"][0]
    reply=client.post(root+"/connect",json={"pairing_code":code}).json()
    phone={"Authorization":"Bearer "+reply["device_token"]}
    stamp=int(time.time()*1000)
    frame={"latitude":0,"longitude":0,"horizontal_accuracy_m":5,"captured_at_ms":stamp,"sequence":1}
    assert client.post(root+"/telemetry",headers=phone,json=frame).status_code==200
    resumed=client.post(root+"/resume",headers=phone).json()
    assert resumed["telemetry_sequence"]>1
    assert client.post(root+"/telemetry",headers=phone,json={**frame,"sequence":2}).status_code==409
    assert client.post(root+"/telemetry",headers=phone,json={**frame,"sequence":resumed["telemetry_sequence"]+1}).status_code==200
    status=client.get(root+"/"+pair["pair_id"],headers=owner).json()
    assert status["sample_count"]==2
    client.delete(root+"/"+pair["pair_id"],headers=owner)
