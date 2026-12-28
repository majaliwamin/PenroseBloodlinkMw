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


def test_manufacturing_revision_preserves_inspection_and_rejects_invalid_mount(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    record = dict(nominal=500, tolerance=.5, actual=500.2, uncertainty=.1, instrument="CAL-01",
                  calibration="CAL-REF", reference="DRAFT-1", reviewer="Inspector A", date="2026-12-20", notes="")
    manufacturing = dict(mount=dict(enabled=True, pitchX=25, pitchY=25, diameter=4),
                         stock=dict(squareLength=6000, kerf=3, trim=5),
                         inspections={"arm-0:length": record})
    body = dict(title="Manufacturing", aircraft="PB001", base=0,
                design=dict(parts={k: part for k in PARTS}, reviews={},
                            scenario=dict(capacity=100, draw=50, duration=20, payload=200),
                            physical=dict(dimensions={}, records={}, manufacturing=manufacturing)))
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    actual = client.get(f"{api}/{saved.json()['project']}/1", headers=headers).json()["physical"]["manufacturing"]
    assert actual["inspections"]["arm-0:length"] == record
    assert actual["stock"]["squareLength"] == 6000
    manufacturing["mount"]["offsetX"] = 30
    assert client.post(api, headers=headers, json=body).status_code == 422
    manufacturing["mount"]["offsetX"] = 0
    manufacturing["inspections"]["fake:length"] = record
    assert client.post(api, headers=headers, json=body).status_code == 422
    del manufacturing["inspections"]["fake:length"]
    record["date"] = "2026-02-31"
    assert client.post(api, headers=headers, json=body).status_code == 422


def test_advanced_cad_revision_roundtrip(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    cad = dict(mountGap=-1, boltDiameter=3, boltLength=10, fitTolerance=.1,
               offsetX=.1, offsetY=0, steps={"stock": True})
    plan = dict(dimensions={}, records={}, cad=cad)
    body = dict(title="CAD draft", aircraft="PB001", base=0,
                design=dict(parts={k: part for k in PARTS}, reviews={},
                            scenario=dict(capacity=100, draw=50, duration=20, payload=200), physical=plan))
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    assert client.get(f"{api}/{saved.json()['project']}/1", headers=headers).json()["physical"]["cad"] == cad
    cad["steps"]["unknown"] = True
    assert client.post(api, headers=headers, json=body).status_code == 422
    del cad["steps"]["unknown"]
    cad["boltDiameter"] = -1
    assert client.post(api, headers=headers, json=body).status_code == 422


def test_precision_revision_inspection_validation(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    inspection = dict(x=.1, y=-.2, u=.01, datum="A B C", instrument="CAL-01",
                      reference="measured", signature="draft-1")
    precision = dict(mount=1, hole=2, motion="cylindrical", travel=20,
                     inspection={"mount-1:hole-2": inspection})
    body = dict(title="Precision joint", aircraft="PB001", base=0,
                design=dict(parts={k: part for k in PARTS}, reviews={},
                            scenario=dict(capacity=100, draw=50, duration=20, payload=200),
                            physical=dict(dimensions={}, records={}, precision=precision)))
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    actual = client.get(f"{api}/{saved.json()['project']}/1", headers=headers).json()["physical"]["precision"]
    assert actual["inspection"]["mount-1:hole-2"] == inspection
    assert actual["motion"] == "cylindrical" and actual["torque"] == 0
    precision["inspection"]["mount-6:hole-0"] = inspection
    assert client.post(api, headers=headers, json=body).status_code == 422
    del precision["inspection"]["mount-6:hole-0"]
    inspection["datum"] = " "
    assert client.post(api, headers=headers, json=body).status_code == 422


def test_contact_revision_and_physical_evidence(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    record = dict(specimen="CLAMP-A", date="2026-12-20", instrument="CAL-01",
                  evidence="test-log", normalN=40, shearN=20, measuredMm=.1,
                  uncertaintyMm=.01, predictedMm=.09, limitMm=.05, signature="draft-1")
    contact = dict(kind="landing", mesh=2, records=[record])
    body = dict(title="Contact test", aircraft="PB001", base=0,
                design=dict(parts={k: part for k in PARTS}, reviews={},
                            scenario=dict(capacity=100, draw=50, duration=20, payload=200),
                            physical=dict(dimensions={}, records={}, contact=contact)))
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    actual = client.get(f"{api}/{saved.json()['project']}/1", headers=headers).json()["physical"]["contact"]
    assert actual["records"] == [record]
    assert actual["kind"] == "landing" and actual["boltProof"] == 0
    record["instrument"] = " "
    assert client.post(api, headers=headers, json=body).status_code == 422
    record["instrument"] = "CAL-01"
    record["uncertaintyMm"] = -1
    assert client.post(api, headers=headers, json=body).status_code == 422
    record["uncertaintyMm"] = .01
    contact["mesh"] = 4
    assert client.post(api, headers=headers, json=body).status_code == 422


def test_dynamics_calibration_revision(client):
    api = "/api/garage"
    headers = auth(client, "admin")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    record = dict(specimen="joint-A", date="2026-12-20", instrument="CAL-1",
                  evidence="raw-data", role="verification", measuredHz=90, uncertaintyHz=1,
                  predictedHz=100, measuredMm=.1, uncertaintyMm=.01, predictedMm=.09,
                  signature="draft-v1")
    dynamics = dict(mesh=2, massScale=1.2, records=[record])
    body = dict(title="3D dynamics", aircraft="PB001", base=0,
                design=dict(parts={k: part for k in PARTS}, reviews={},
                            scenario=dict(capacity=100, draw=50, duration=20, payload=200),
                            physical=dict(dimensions={}, records={}, dynamics3d=dynamics)))
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    actual = client.get(f"{api}/{saved.json()['project']}/1", headers=headers).json()["physical"]["dynamics3d"]
    assert actual["records"] == [record]
    assert actual["massScale"] == 1.2
    record["uncertaintyHz"] = 0
    assert client.post(api, headers=headers, json=body).status_code == 422
    record["uncertaintyHz"] = 1
    record["role"] = "invalid"
    assert client.post(api, headers=headers, json=body).status_code == 422
    record["role"] = "verification"
    dynamics["mesh"] = 3
    assert client.post(api, headers=headers, json=body).status_code == 422



def test_visual_component_overrides_roundtrip(client):
    api = '/api/garage'
    headers = auth(client, 'admin')
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color='#123456', mass=20)
    visual = dict(installed=False, scale=1.2, x=.1, y=0, z=0, angle=15, color='')
    design = dict(parts={k: part for k in PARTS}, reviews={}, scenario=dict(capacity=100, draw=50, duration=20, payload=200), visualEdits={'motors:station-3': visual})
    body = dict(title='Visual component revision', aircraft='PB001', base=0, design=design)
    saved = client.post(api, headers=headers, json=body)
    assert saved.status_code == 200, saved.text
    snapshot = client.get(f"{api}/{saved.json()['project']}/1", headers=headers).json()
    assert snapshot['visualEdits']['motors:station-3'] == visual
    assert snapshot['parts']['motors']['installed'] is True
    visual['scale'] = 2
    assert client.post(api, headers=headers, json=body).status_code == 422
    visual['scale'] = 1
    design['visualEdits'] = {'invalid component key': visual}
    assert client.post(api, headers=headers, json=body).status_code == 422



def test_development_garage_save_and_read(client, monkeypatch):
    from app import config, security
    monkeypatch.setattr(config, "AUTH_MODE", "development")
    monkeypatch.setattr(security, "AUTH_MODE", "development")
    part = dict(installed=True, scale=1, x=0, y=0, z=0, angle=0, color="#123456", mass=20)
    design = dict(parts={k: part for k in PARTS}, reviews={},
                  scenario=dict(capacity=100, draw=50, duration=20, payload=200))
    r = client.post("/api/garage", json=dict(title="Development check", aircraft="PB001", base=0, design=design))
    assert r.status_code == 200, r.text
    project = r.json()["project"]
    assert client.get("/api/garage", params={"aircraft": "PB001"}).status_code == 200
    assert client.get(f"/api/garage/{project}/1").status_code == 200
