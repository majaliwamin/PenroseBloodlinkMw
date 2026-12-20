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


def test_physical_plan_roundtrip_and_validation(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    plan = dict(dimensions=dict(armLength=500, armWidth=30, armWall=2),
                records={"arm-0": dict(status="Assembled", massG=155, lengthMm=500.2, priceMwk=4000)})
    design = dict(parts={k: part for k in PARTS}, reviews={},
                  scenario=dict(capacity=100, draw=50, duration=20, payload=200), physical=plan)
    body = dict(title="Physical plan", aircraft="PB001", base=0, design=design)
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    project = saved.json()["project"]
    actual = client.get(f"{api}/{project}/1", headers=headers).json()["physical"]
    assert actual["records"]["arm-0"]["massG"] == 155
    assert actual["dimensions"]["propDiameter"] is None
    plan["dimensions"]["armWall"] = 15
    assert client.post(api, headers=headers, json=body).status_code == 422
    plan["dimensions"]["armWall"] = 2
    plan["records"]["unknown"] = plan["records"]["arm-0"]
    assert client.post(api, headers=headers, json=body).status_code == 422
