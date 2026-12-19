from conftest import auth
from app.routers.garage import PARTS


def test_garage_revisions(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    design = dict(parts={k: part for k in PARTS}, reviews={},
                  scenario=dict(capacity=100, draw=50, duration=20, payload=200))
    body = dict(title="Test", aircraft="PB001", base=0, design=design)
    assert client.post(api, headers=auth(client, "auditor"), json=body).status_code == 403
    a = client.post(api, headers=headers, json=body)
    assert a.status_code == 200, a.text
    project = a.json()["project"]
    body.update(project=project, base=1)
    design["scenario"]["duration"] = 30
    assert client.post(api, headers=auth(client, "dr.majaliwa"), json=body).json()["revision"] == 2
    assert client.post(api, headers=headers, json=body).status_code == 409
    assert client.get(f"{api}/{project}/1", headers=headers).json()["scenario"]["duration"] == 20
    assert client.get(f"{api}/{project}/1", headers=auth(client, "auditor")).status_code == 403
    part["scale"] = -1
    assert client.post(api, headers=headers, json=body).status_code == 422
