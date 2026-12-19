"""Append-only concept designs. No operational aircraft writes."""
import json
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Aircraft
from ..security import get_current_user
from ..utils import new_id, now_iso

router = APIRouter(prefix="/api/garage", tags=["garage"])
PARTS = set("frame arms motors propellers esc battery controller navigation landing carrier rbc platelets sensors agitation".split())


def editor(user=Depends(get_current_user)):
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
    frameNu: float = Field(default=0.3, ge=0, le=0.49)
    armNu: float = Field(default=0.28, ge=0, le=0.49)
    motorNu: float = Field(default=0.31, ge=0, le=0.49)
    caseNu: float = Field(default=0.35, ge=0, le=0.49)
    bolt: int = Field(default=0, ge=0, le=1)
    boltE: float = Field(default=200, ge=1, le=500)
    areaNode: float = Field(default=2, ge=0.01, le=1000)
    grip: float = Field(default=8, ge=0.1, le=500)
    boltNu: float = Field(default=0.3, ge=0, le=0.49)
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


class Design(Strict):
    config: SolverSettings | None = None
    study: Study | None = None
    parts: dict[str, Component]
    scenario: Scenario
    reviews: dict[str, Review]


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
