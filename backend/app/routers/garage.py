"""Append-only concept designs. No operational aircraft writes."""
import json
import re
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from ..database import get_db
from .. import config
from ..models import Aircraft
from ..security import get_current_user
from ..utils import new_id, now_iso

router = APIRouter(prefix="/api/garage", tags=["garage"])
PARTS = set("frame arms motors propellers esc battery controller navigation landing carrier rbc platelets sensors agitation".split())


def editor(user=Depends(get_current_user)):
    if config.AUTH_MODE == "development" and (user.id, user.username, user.role) == ("development-operator", "developer", "admin"):
        return user
    if (user.username, user.role) not in {("admin", "admin"), ("dr.majaliwa", "control_director")}:
        raise HTTPException(403, "Garage editor required")
    return user


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Component(Strict):
    installed: bool
    scale: float = Field(ge=.4, le=1.6)
    x: float = Field(ge=-2, le=2)
    y: float = Field(ge=-2, le=2)
    z: float = Field(ge=-2, le=2)
    angle: float = Field(ge=-180, le=180)
    color: str = Field(pattern="^#[0-9a-fA-F]{6}$")
    mass: float = Field(ge=0, le=100000)


class Review(Strict):
    checks: list[str] = Field(max_length=10)
    notes: str = Field(max_length=1500)
    disposition: Literal["Not reviewed", "Review noted", "Question raised"]


class Scenario(Strict):
    capacity: float = Field(gt=0, le=10000)
    draw: float = Field(gt=0, le=10000)
    duration: float = Field(gt=0, le=240)
    payload: float = Field(ge=0, le=100000)


class Study(Strict):
    mm: float = Field(ge=0.0001, le=100000)
    speed: float = Field(ge=0, le=100000)
    wind: float = Field(ge=0, le=100000)
    density: float = Field(ge=0.0001, le=100000)
    cd: float = Field(ge=0.0001, le=100000)
    area: float = Field(ge=0.0001, le=100000)
    span: float = Field(ge=0.0001, le=100000)
    width: float = Field(ge=0.0001, le=100000)
    height: float = Field(ge=0.0001, le=100000)
    force: float = Field(ge=0.0001, le=100000)
    modulus: float = Field(ge=0.0001, le=100000)
    yieldMPa: float = Field(ge=0.0001, le=100000)


class SolverSettings(Strict):
    phase: float = Field(default=0, ge=-360, le=360)
    station: int = Field(default=6, ge=0, le=6)
    armE: float = Field(default=45, gt=0, le=500)
    caseE: float = Field(default=3, gt=0, le=500)
    motorE: float = Field(default=110, gt=0, le=500)
    joint: float = Field(default=50000, ge=100, le=1000000)
    support: int = Field(default=0, ge=0, le=1)
    pad: float = Field(default=10000, ge=100, le=1000000)
    drawing: str = Field(default="", max_length=100)
    revision: str = Field(default="", max_length=100)
    instrument: str = Field(default="", max_length=100)
    calibration: str = Field(default="", max_length=100)
    datums: str = Field(default="", max_length=100)
    feature: str = Field(default="", max_length=100)
    reviewer: str = Field(default="", max_length=100)
    report: str = Field(default="", max_length=100)
    rpm: float = Field(default=1200, ge=0, le=100000)
    ct: float = Field(default=0.09, ge=0, le=2)
    imbalance: float = Field(default=1, ge=0, le=10)
    clearance: float = Field(default=1, ge=0, le=100000)
    tx: float = Field(default=0, ge=-100000, le=100000)
    ty: float = Field(default=0, ge=-100000, le=100000)
    zone: float = Field(default=0.2, ge=0, le=100000)
    guard: float = Field(default=0.01, ge=0, le=100000)
    points: str = Field(default="", max_length=6000)
    grid: Literal[24, 32, 40]
    steps: Literal[80, 160, 320]
    elements: Literal[4, 8, 12, 24]
    group: int = Field(ge=0, lt=len(PARTS))
    axis: int = Field(ge=0, le=2)
    dx: float = Field(ge=-100000, le=100000)
    dy: float = Field(ge=-100000, le=100000)
    dz: float = Field(ge=-100000, le=100000)
    nominal: float = Field(ge=0, le=100000)
    tolerance: float = Field(ge=0, le=100000)
    reading: float = Field(ge=0, le=100000)
    uncertainty: float = Field(ge=0, le=100000)


class PhysicalDimensions(Strict):
    armLength: float = Field(default=500, gt=0, le=5000)
    armWidth: float = Field(default=30, gt=0, le=5000)
    armWall: float = Field(default=2, gt=0, le=5000)
    frameWidth: float = Field(default=300, gt=0, le=5000)
    plateThickness: float = Field(default=3.5, gt=0, le=5000)
    mountWidth: float = Field(default=65, gt=0, le=5000)
    mountThickness: float = Field(default=4.5, gt=0, le=5000)
    landingLength: float = Field(default=350, gt=0, le=5000)
    landingHeight: float = Field(default=180, gt=0, le=5000)
    landingDiameter: float = Field(default=22, gt=0, le=5000)
    landingWall: float = Field(default=1.5, gt=0, le=5000)
    trayLength: float = Field(default=220, gt=0, le=5000)
    trayWidth: float = Field(default=160, gt=0, le=5000)
    trayThickness: float = Field(default=2, gt=0, le=5000)
    trayOffset: float = Field(default=0, ge=-5000, le=5000)
    payloadLength: float = Field(default=240, gt=0, le=5000)
    payloadWidth: float = Field(default=180, gt=0, le=5000)
    payloadHeight: float = Field(default=100, gt=0, le=5000)
    payloadWall: float = Field(default=2, gt=0, le=5000)
    housingLength: float = Field(default=120, gt=0, le=5000)
    housingWidth: float = Field(default=100, gt=0, le=5000)
    housingHeight: float = Field(default=50, gt=0, le=5000)
    housingWall: float = Field(default=2, gt=0, le=5000)
    fastenerMass: float = Field(default=10, gt=0, le=5000)
    padWidth: float = Field(default=25, gt=0, le=5000)
    padThickness: float = Field(default=5, gt=0, le=5000)
    tipForce: float = Field(default=40, gt=0, le=5000)
    tolerance: float = Field(default=0.5, gt=0, le=5000)
    propDiameter: float | None = Field(default=None, gt=0, le=5000)

    @model_validator(mode="after")
    def sections(self):
        if (2 * self.armWall >= self.armWidth or
                2 * self.landingWall >= self.landingDiameter or
                2 * self.housingWall >= min(self.housingLength, self.housingWidth, self.housingHeight) or
                2 * self.payloadWall >= min(self.payloadLength, self.payloadWidth, self.payloadHeight) or
                self.mountWidth < self.armWidth):
            raise ValueError("Invalid physical section geometry")
        return self


class PhysicalRecord(Strict):
    status: Literal["Planned", "In progress", "Assembled"]
    massG: float | None = Field(default=None, ge=0, le=1000000000)
    lengthMm: float | None = Field(default=None, ge=0, le=1000000000)
    priceMwk: float | None = Field(default=None, ge=0, le=1000000000)
    notes: str = Field(default="", max_length=500)


PHYSICAL_IDS = ({"tray", "housing", "payload"} |
                {f"{kind}-{i}" for kind in ("arm", "mount", "pad", "fastener") for i in range(6)} |
                {f"{kind}-{i}" for kind in ("plate", "skid") for i in range(2)} |
                {f"leg-{i}-{j}" for i in range(2) for j in range(2)})


class MotorMountPattern(Strict):
    enabled: bool = False
    pitchX: float = Field(default=25, gt=0, le=5000)
    pitchY: float = Field(default=25, gt=0, le=5000)
    diameter: float = Field(default=4, gt=0, le=5000)
    offsetX: float = Field(default=0, ge=-5000, le=5000)
    offsetY: float = Field(default=0, ge=-5000, le=5000)


class CuttingStock(Strict):
    squareLength: float = Field(default=6000, gt=0, le=100000)
    roundLength: float = Field(default=6000, gt=0, le=100000)
    sheetWidth: float = Field(default=1200, gt=0, le=100000)
    sheetLength: float = Field(default=2400, gt=0, le=100000)
    kerf: float = Field(default=3, ge=0, le=100000)
    trim: float = Field(default=5, ge=0, le=100000)


class ManufacturingInspection(Strict):
    nominal: float = Field(gt=0, le=5000)
    tolerance: float = Field(gt=0, le=5000)
    actual: float = Field(ge=0, le=100000)
    uncertainty: float = Field(ge=0, le=100000)
    instrument: str = Field(min_length=1, max_length=100)
    calibration: str = Field(min_length=1, max_length=100)
    reference: str = Field(min_length=1, max_length=100)
    reviewer: str = Field(min_length=1, max_length=100)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    notes: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def evidence(self):
        from datetime import date
        if not all(v.strip() for v in (self.instrument, self.calibration, self.reference, self.reviewer)):
            raise ValueError("Inspection evidence cannot be blank")
        date.fromisoformat(self.date)
        return self


class ManufacturingPlan(Strict):
    mount: MotorMountPattern = Field(default_factory=MotorMountPattern)
    stock: CuttingStock = Field(default_factory=CuttingStock)
    inspections: dict[str, ManufacturingInspection] = Field(default_factory=dict, max_length=250)

    @model_validator(mode="after")
    def known_features(self):
        for key in self.inspections:
            component, _, feature = key.partition(":")
            if component not in PHYSICAL_IDS or component.startswith("fastener-"):
                raise ValueError("Unknown inspection component")
            allowed = {"length", "width", "height"}
            if component.startswith(("arm-", "skid-", "leg-")) or component in {"housing", "payload"}:
                allowed.add("wall")
            if component.startswith("mount-"):
                allowed.update(("pitchX", "pitchY", "diameter"))
            if feature not in allowed:
                raise ValueError("Unknown inspection feature")
        return self


class CadPlan(Strict):
    mountGap: float = Field(default=0, ge=-50, le=50)
    boltDiameter: float = Field(default=3, gt=0, le=100)
    boltLength: float = Field(default=10, gt=0, le=500)
    fitTolerance: float = Field(default=0.1, gt=0, le=10)
    offsetX: float = Field(default=0, ge=-50, le=50)
    offsetY: float = Field(default=0, ge=-50, le=50)
    steps: dict[str, bool] = Field(default_factory=dict, max_length=8)

    @model_validator(mode="after")
    def known_steps(self):
        if not set(self.steps) <= {"stock", "cut", "frame", "mount", "gear", "tray", "inspect", "release"}:
            raise ValueError("Unknown assembly step")
        return self


class PrecisionInspection(Strict):
    x: float = Field(ge=-500, le=500)
    y: float = Field(ge=-500, le=500)
    u: float = Field(ge=0, le=50)
    datum: str = Field(min_length=1, max_length=200)
    instrument: str = Field(min_length=1, max_length=200)
    reference: str = Field(min_length=1, max_length=200)
    signature: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def evidence(self):
        if not all(v.strip() for v in (self.datum, self.instrument, self.reference, self.signature)):
            raise ValueError("Inspection evidence cannot be blank")
        return self


class PrecisionPlan(Strict):
    mount: int = Field(default=0, ge=0, le=5)
    hole: int = Field(default=0, ge=0, le=3)
    hardware: bool = False
    headAF: float = Field(default=5.5, ge=.01, le=200)
    headHeight: float = Field(default=2, ge=.01, le=100)
    washerOD: float = Field(default=7, ge=.01, le=200)
    washerID: float = Field(default=3.5, ge=.01, le=200)
    washerThickness: float = Field(default=.5, ge=.01, le=50)
    nutAF: float = Field(default=5.5, ge=.01, le=200)
    nutHeight: float = Field(default=2.4, ge=.01, le=100)
    threadPitch: float = Field(default=.5, ge=.01, le=50)
    torque: float = Field(default=0, ge=0, le=100)
    kMin: float = Field(default=.15, ge=.001, le=2)
    kMax: float = Field(default=.25, ge=.001, le=2)
    mu: float = Field(default=.2, ge=0, le=2)
    proofMPa: float = Field(default=0, ge=0, le=2000)
    stiffnessRatio: float = Field(default=.2, ge=0, le=1)
    axialLoad: float = Field(default=0, ge=0, le=100000)
    shearLoad: float = Field(default=0, ge=0, le=100000)
    positionTolerance: float = Field(default=.5, ge=.001, le=50)
    inspection: dict[str, PrecisionInspection] = Field(default_factory=dict, max_length=24)
    motion: Literal["fixed", "slide", "revolute", "cylindrical"] = "slide"
    travel: float = Field(default=30, ge=-500, le=500)
    rotation: float = Field(default=30, ge=-360, le=360)
    moving: Literal["plate", "bolt"] = "plate"

    @model_validator(mode="after")
    def known_records(self):
        allowed = {f"mount-{i}:hole-{h}" for i in range(6) for h in range(4)}
        if not set(self.inspection) <= allowed:
            raise ValueError("Unknown hole inspection")
        return self


class ContactLoadRecord(Strict):
    specimen: str = Field(min_length=1, max_length=200)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    instrument: str = Field(min_length=1, max_length=200)
    evidence: str = Field(min_length=1, max_length=200)
    normalN: float = Field(ge=-50000, le=50000)
    shearN: float = Field(ge=-50000, le=50000)
    measuredMm: float = Field(ge=-1000, le=1000)
    uncertaintyMm: float = Field(ge=0, le=1000)
    predictedMm: float = Field(ge=-1000000, le=1000000)
    limitMm: float = Field(gt=0, le=1000)
    signature: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def evidence_check(self):
        from datetime import date
        date.fromisoformat(self.date)
        if not all(v.strip() for v in (self.specimen, self.instrument, self.evidence, self.signature)):
            raise ValueError("Load test evidence cannot be blank")
        return self


class ContactPlan(Strict):
    kind: Literal["arm", "landing"] = "arm"
    flange: float = Field(default=15, ge=2, le=100)
    depth: float = Field(default=30, ge=2, le=200)
    thickness: float = Field(default=5, ge=.5, le=50)
    boltDiameter: float = Field(default=4, ge=.5, le=30)
    holeDiameter: float = Field(default=4.5, ge=.5, le=40)
    pitch: float = Field(default=.7, ge=.05, le=5)
    grip: float = Field(default=40, ge=1, le=300)
    plateE: float = Field(default=70000, ge=100, le=300000)
    poisson: float = Field(default=.33, ge=.01, le=.49)
    plateYield: float = Field(default=240, ge=0, le=2000)
    boltE: float = Field(default=200000, ge=100, le=300000)
    boltProof: float = Field(default=0, ge=0, le=2000)
    boltUltimate: float = Field(default=0, ge=0, le=3000)
    preload: float = Field(default=100, ge=0, le=50000)
    normalPenalty: float = Field(default=10000, ge=1, le=1000000)
    tangentPenalty: float = Field(default=1000, ge=1, le=1000000)
    boltShearK: float = Field(default=1000, ge=1, le=1000000)
    mu: float = Field(default=.2, ge=0, le=2)
    normalLoad: float = Field(default=40, ge=-50000, le=50000)
    shearLoad: float = Field(default=20, ge=-50000, le=50000)
    mesh: int = Field(default=2, ge=1, le=3)
    steps: int = Field(default=10, ge=2, le=40)
    cycleMin: float = Field(default=0, ge=0, le=1)
    fatigueStrength: float = Field(default=0, ge=0, le=2000)
    fatigueCycles: int = Field(default=100000, ge=1, le=1000000000)
    massKg: float = Field(default=.1, ge=.001, le=100)
    excitationHz: float = Field(default=0, ge=0, le=100000)
    damping: float = Field(default=.05, ge=.001, le=1)
    records: list[ContactLoadRecord] = Field(default_factory=list, max_length=30)


class DynamicsCalibrationRecord(Strict):
    specimen: str = Field(min_length=1, max_length=200)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    instrument: str = Field(min_length=1, max_length=200)
    evidence: str = Field(min_length=1, max_length=200)
    role: Literal["calibration", "verification"]
    measuredHz: float = Field(gt=0, le=1000000)
    uncertaintyHz: float = Field(gt=0, le=1000000)
    predictedHz: float = Field(gt=0, le=1000000000000)
    measuredMm: float = Field(ge=-1000, le=1000)
    uncertaintyMm: float = Field(ge=0, le=1000)
    predictedMm: float = Field(ge=-1000000, le=1000000)
    signature: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def evidence_check(self):
        from datetime import date
        date.fromisoformat(self.date)
        if not all(v.strip() for v in (self.specimen, self.instrument, self.evidence, self.signature)):
            raise ValueError("Calibration evidence cannot be blank")
        return self


class DynamicsPlan(Strict):
    upperE: float = Field(default=70000, ge=100, le=300000)
    upperNu: float = Field(default=.33, ge=.01, le=.49)
    upperYield: float = Field(default=240, ge=.01, le=2000)
    upperHardening: float = Field(default=1000, ge=0, le=100000)
    upperDensity: float = Field(default=2700, ge=100, le=20000)
    lowerE: float = Field(default=70000, ge=100, le=300000)
    lowerNu: float = Field(default=.33, ge=.01, le=.49)
    lowerYield: float = Field(default=240, ge=.01, le=2000)
    lowerHardening: float = Field(default=1000, ge=0, le=100000)
    lowerDensity: float = Field(default=2700, ge=100, le=20000)
    lowerThickness: float = Field(default=5, ge=.5, le=100)
    preload: float = Field(default=100, ge=0, le=50000)
    normalLoad: float = Field(default=40, ge=-50000, le=50000)
    shearLoad: float = Field(default=20, ge=-50000, le=50000)
    penalty: float = Field(default=10000, ge=1, le=1000000)
    boltAxialK: float = Field(default=40000, ge=1, le=1000000)
    boltLateralK: float = Field(default=1000, ge=1, le=1000000)
    mesh: int = Field(default=1, ge=1, le=2)
    steps: int = Field(default=5, ge=2, le=12)
    massScale: float = Field(default=1, ge=.01, le=100)
    addedMass: float = Field(default=0, ge=0, le=100)
    damping: float = Field(default=.03, ge=.001, le=1)
    excitationHz: float = Field(default=100, ge=0, le=100000)
    forceAmplitude: float = Field(default=10, ge=0, le=50000)
    duration: float = Field(default=.005, ge=.00001, le=10)
    records: list[DynamicsCalibrationRecord] = Field(default_factory=list, max_length=30)


class PhysicalPlan(Strict):
    dynamics3d: DynamicsPlan | None = None
    contact: ContactPlan | None = None
    precision: PrecisionPlan | None = None
    cad: CadPlan | None = None
    manufacturing: ManufacturingPlan | None = None
    dimensions: PhysicalDimensions
    records: dict[str, PhysicalRecord] = Field(max_length=len(PHYSICAL_IDS))

    @model_validator(mode="after")
    def known_parts(self):
        if not set(self.records) <= PHYSICAL_IDS:
            raise ValueError("Unknown physical component")
        if self.manufacturing and self.manufacturing.mount.enabled:
            m = self.manufacturing.mount
            half = self.dimensions.mountWidth / 2
            if (m.pitchX <= m.diameter or m.pitchY <= m.diameter or
                    abs(m.offsetX) + m.pitchX / 2 + m.diameter / 2 >= half or
                    abs(m.offsetY) + m.pitchY / 2 + m.diameter / 2 >= half):
                raise ValueError("Provisional mount pattern overlaps or crosses plate edge")
        return self


class VisualEdit(Strict):
    """Visual-only model override; does not modify the engineering solver inputs."""
    installed: bool
    scale: float = Field(ge=.4, le=1.6)
    x: float = Field(ge=-2, le=2)
    y: float = Field(ge=-2, le=2)
    z: float = Field(ge=-2, le=2)
    angle: float = Field(ge=-180, le=180)
    color: str = Field(pattern=r"^(?:#[0-9a-fA-F]{6})?$")


class Design(Strict):
    visualEdits: dict[str, VisualEdit] = Field(default_factory=dict, max_length=1500)
    physical: PhysicalPlan | None = None
    config: SolverSettings | None = None
    study: Study | None = None
    parts: dict[str, Component]
    scenario: Scenario
    reviews: dict[str, Review]

    @model_validator(mode="after")
    def valid_visual_ids(self):
        if any(not re.fullmatch(r"[a-zA-Z0-9:_.,-]{1,120}", key) for key in self.visualEdits):
            raise ValueError("Invalid visual component identifier")
        return self


class Save(Strict):
    project: str = Field(default="", max_length=100)
    base: int = Field(ge=0)
    aircraft: str = Field(max_length=100)
    title: str = Field(min_length=1, max_length=80)
    design: Design


@router.get("")
def history(aircraft: str, db: Session = Depends(get_db), user=Depends(editor)):
    return [dict(row) for row in db.execute(text(
        "SELECT project, revision, title, saved, author FROM garage_revisions "
        "WHERE aircraft=:a ORDER BY saved DESC, revision DESC"), {"a": aircraft}).mappings()]


@router.get("/{project}/{revision}")
def open_revision(project: str, revision: int, db: Session = Depends(get_db), user=Depends(editor)):
    data = db.execute(text("SELECT snapshot FROM garage_revisions WHERE project=:p AND revision=:r"),
                      {"p": project, "r": revision}).scalar()
    if not data:
        raise HTTPException(404, "Revision unavailable")
    return json.loads(data)


@router.post("")
def save(body: Save, db: Session = Depends(get_db), user=Depends(editor)):
    if (not body.title.strip() or set(body.design.parts) != PARTS or
            not set(body.design.reviews) <= PARTS or not db.get(Aircraft, body.aircraft)):
        raise HTTPException(422, "Invalid design or aircraft")
    data = body.design.model_dump()
    s = body.design.scenario
    data["results"] = {"mass_g": s.payload + sum(c.mass for c in body.design.parts.values() if c.installed),
                       "end_wh": max(0, s.capacity - s.duration * s.draw / 60),
                       "missing": sorted(k for k, c in body.design.parts.items() if not c.installed)}
    snapshot = json.dumps(data)
    if len(snapshot.encode()) > 120000 or "\x00" in body.title:
        raise HTTPException(422, "Invalid title or oversized design")
    project = body.project or new_id("lab")
    latest = db.execute(text("SELECT MAX(revision) FROM garage_revisions WHERE project=:p AND aircraft=:a"),
                        {"p": project, "a": body.aircraft}).scalar()
    if (body.project and latest is None) or body.base != (latest or 0):
        raise HTTPException(409, "Revision changed. Reload history or save a copy.")
    row = dict(project=project, revision=body.base + 1, aircraft=body.aircraft,
               title=body.title.strip(), author=user.username, saved=now_iso())
    try:
        db.execute(text("INSERT INTO garage_revisions (project,revision,aircraft,title,author,saved,snapshot) "
                        "VALUES (:project,:revision,:aircraft,:title,:author,:saved,:snapshot)"),
                   {**row, "snapshot": snapshot})
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Concurrent save. Reload history or save a copy.")
    return row

