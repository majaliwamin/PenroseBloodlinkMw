"""SQLAlchemy ORM models. The schema itself is created only by versioned SQL migrations."""
from sqlalchemy import Float, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    username: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, default="")
    role: Mapped[str] = mapped_column(Text, nullable=False)
    hospital_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    active: Mapped[int] = mapped_column(Integer, default=1)
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    oidc_issuer: Mapped[str | None] = mapped_column(Text, nullable=True)
    oidc_subject: Mapped[str | None] = mapped_column(Text, nullable=True)
    initials: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class Hospital(Base):
    __tablename__ = "hospitals"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    district: Mapped[str] = mapped_column(Text, default="")
    level: Mapped[str] = mapped_column(Text, default="")
    contact_name: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(Text, default="")
    email: Mapped[str] = mapped_column(Text, default="")
    lat: Mapped[float] = mapped_column(Float, default=0.0)
    lng: Mapped[float] = mapped_column(Float, default=0.0)
    map_x: Mapped[float] = mapped_column(Float, default=0.5)
    map_y: Mapped[float] = mapped_column(Float, default=0.5)
    has_cold_storage: Mapped[int] = mapped_column(Integer, default=0)
    cold_storage_note: Mapped[str] = mapped_column(Text, default="")
    services: Mapped[str] = mapped_column(Text, default="")
    connected: Mapped[int] = mapped_column(Integer, default=1)
    registered_at: Mapped[str] = mapped_column(Text, nullable=False)


class BloodUnit(Base):
    __tablename__ = "blood_units"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    unit_code: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    product: Mapped[str] = mapped_column(Text, nullable=False)  # PRBC | PLATELETS | PLASMA | WHOLE_BLOOD
    blood_group: Mapped[str] = mapped_column(Text, nullable=False)  # O+, A-, ...
    volume_ml: Mapped[int] = mapped_column(Integer, default=0)
    collected_at: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="AVAILABLE")
    location_type: Mapped[str] = mapped_column(Text, default="BANK")  # BANK | HOSPITAL | AIRCRAFT
    location_id: Mapped[str] = mapped_column(Text, default="BANK-BT")
    location_name: Mapped[str] = mapped_column(Text, default="Blood Bank (Blantyre)")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    note: Mapped[str] = mapped_column(Text, default="")
    donation_id: Mapped[str] = mapped_column(Text, default="")
    component_id: Mapped[str] = mapped_column(Text, default="")
    collection_site_id: Mapped[str] = mapped_column(Text, default="")
    collection_method: Mapped[str] = mapped_column(Text, default="")
    processing_details: Mapped[str] = mapped_column(Text, default="")
    screening_status: Mapped[str] = mapped_column(Text, default="NOT_RECORDED")
    quality_control_status: Mapped[str] = mapped_column(Text, default="NOT_RECORDED")
    release_status: Mapped[str] = mapped_column(Text, default="NOT_RELEASED")
    released_by: Mapped[str] = mapped_column(Text, default="")
    released_at: Mapped[str] = mapped_column(Text, default="")
    quarantine_reason: Mapped[str] = mapped_column(Text, default="")
    final_disposition: Mapped[str] = mapped_column(Text, default="")


class UnitEvent(Base):
    __tablename__ = "unit_events"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    unit_id: Mapped[str] = mapped_column(Text, nullable=False)
    at: Mapped[str] = mapped_column(Text, nullable=False)
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    actor: Mapped[str] = mapped_column(Text, default="")
    location: Mapped[str] = mapped_column(Text, default="")
    note: Mapped[str] = mapped_column(Text, default="")


class DeliveryRequest(Base):
    __tablename__ = "delivery_requests"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    ref: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    hospital_id: Mapped[str] = mapped_column(Text, nullable=False)
    product: Mapped[str] = mapped_column(Text, nullable=False)
    units_requested: Mapped[int] = mapped_column(Integer, nullable=False)
    urgency: Mapped[str] = mapped_column(Text, default="ROUTINE")
    needed_by: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(Text, default="REQUESTED")
    notes: Mapped[str] = mapped_column(Text, default="")
    requested_by: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    reviewed_by: Mapped[str] = mapped_column(Text, default="")
    reviewed_at: Mapped[str] = mapped_column(Text, default="")
    review_note: Mapped[str] = mapped_column(Text, default="")


class Aircraft(Base):
    __tablename__ = "aircraft"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    name: Mapped[str] = mapped_column(Text, default="")
    model: Mapped[str] = mapped_column(Text, default="")
    manufacturer: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(Text, default="STANDBY")
    battery_pct: Mapped[int] = mapped_column(Integer, default=0)
    firmware: Mapped[str] = mapped_column(Text, default="")
    adapter: Mapped[str] = mapped_column(Text, default="demo")
    total_flight_minutes: Mapped[int] = mapped_column(Integer, default=0)
    cycles: Mapped[int] = mapped_column(Integer, default=0)
    last_maintenance: Mapped[str] = mapped_column(Text, default="")
    next_maintenance_due: Mapped[str] = mapped_column(Text, default="")
    payload_serial: Mapped[str] = mapped_column(Text, default="")
    approvals_json: Mapped[str] = mapped_column(Text, default="{}")
    lat: Mapped[float] = mapped_column(Float, default=0.0)
    lng: Mapped[float] = mapped_column(Float, default=0.0)
    altitude_m: Mapped[float] = mapped_column(Float, default=0.0)
    speed_kmh: Mapped[float] = mapped_column(Float, default=0.0)
    heading_deg: Mapped[float] = mapped_column(Float, default=0.0)
    last_seen: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="")
    registration_number: Mapped[str] = mapped_column(Text, default="")
    approval_status: Mapped[str] = mapped_column(Text, default="NOT_VERIFIED")
    maintenance_status: Mapped[str] = mapped_column(Text, default="NOT_VERIFIED")
    battery_health_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_payload_g: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_range_km: Mapped[float | None] = mapped_column(Float, nullable=True)
    registration_evidence_ref: Mapped[str] = mapped_column(Text, default="")
    approval_evidence_ref: Mapped[str] = mapped_column(Text, default="")
    maintenance_evidence_ref: Mapped[str] = mapped_column(Text, default="")
    battery_health_evidence_ref: Mapped[str] = mapped_column(Text, default="")
    payload_limit_evidence_ref: Mapped[str] = mapped_column(Text, default="")


class Compartment(Base):
    __tablename__ = "compartments"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    aircraft_id: Mapped[str] = mapped_column(Text, nullable=False)
    code: Mapped[str] = mapped_column(Text, nullable=False)  # C1 | C2
    label: Mapped[str] = mapped_column(Text, nullable=False)
    product: Mapped[str] = mapped_column(Text, nullable=False)
    sensor_id: Mapped[str] = mapped_column(Text, nullable=False)
    sensor_model: Mapped[str] = mapped_column(Text, default="")
    min_c: Mapped[float] = mapped_column(Float, nullable=False)
    max_c: Mapped[float] = mapped_column(Float, nullable=False)
    target_c: Mapped[float] = mapped_column(Float, default=0.0)
    current_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    sensor_connected: Mapped[int] = mapped_column(Integer, default=1)
    last_reading_at: Mapped[str] = mapped_column(Text, default="")
    agitation: Mapped[int] = mapped_column(Integer, default=0)
    note: Mapped[str] = mapped_column(Text, default="")
    sensor_manufacturer: Mapped[str] = mapped_column(Text, default="")
    sensor_serial: Mapped[str] = mapped_column(Text, default="")
    sensor_firmware: Mapped[str] = mapped_column(Text, default="")
    calibration_status: Mapped[str] = mapped_column(Text, default="NOT_VERIFIED")
    calibration_certificate: Mapped[str] = mapped_column(Text, default="")
    calibrated_at: Mapped[str] = mapped_column(Text, default="")
    calibration_due_at: Mapped[str] = mapped_column(Text, default="")
    last_sequence: Mapped[int | None] = mapped_column(Integer, nullable=True)
    power_status: Mapped[str] = mapped_column(Text, default="NOT_VERIFIED")
    agitation_status: Mapped[str] = mapped_column(Text, default="NOT_VERIFIED")


class CompartmentReading(Base):
    __tablename__ = "compartment_readings"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    compartment_id: Mapped[str] = mapped_column(Text, nullable=False)
    at: Mapped[str] = mapped_column(Text, nullable=False)
    temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    sensor_connected: Mapped[int] = mapped_column(Integer, default=1)
    source: Mapped[str] = mapped_column(Text, default="demo")
    sensor_sequence: Mapped[int | None] = mapped_column(Integer, nullable=True)
    device_timestamp: Mapped[str] = mapped_column(Text, default="")
    server_received_at: Mapped[str] = mapped_column(Text, default="")
    quality_flag: Mapped[str] = mapped_column(Text, default="UNVERIFIED")


class Mission(Base):
    __tablename__ = "missions"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    ref: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    request_id: Mapped[str] = mapped_column(Text, default="")
    aircraft_id: Mapped[str] = mapped_column(Text, default="")
    origin_id: Mapped[str] = mapped_column(Text, nullable=False)
    destination_id: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, default="PLANNED")
    priority: Mapped[str] = mapped_column(Text, default="ROUTINE")
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)
    eta_min: Mapped[int] = mapped_column(Integer, default=0)
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    approved_by: Mapped[str] = mapped_column(Text, default="")
    dispatched_at: Mapped[str] = mapped_column(Text, default="")
    launched_at: Mapped[str] = mapped_column(Text, default="")
    completed_at: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[int] = mapped_column(Integer, default=1)
    notes: Mapped[str] = mapped_column(Text, default="")


class MissionUnit(Base):
    __tablename__ = "mission_units"
    mission_id: Mapped[str] = mapped_column(Text, primary_key=True)
    unit_id: Mapped[str] = mapped_column(Text, primary_key=True)
    compartment_code: Mapped[str] = mapped_column(Text, default="C1")


class MissionEvent(Base):
    __tablename__ = "mission_events"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    mission_id: Mapped[str] = mapped_column(Text, nullable=False)
    at: Mapped[str] = mapped_column(Text, nullable=False)
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    note: Mapped[str] = mapped_column(Text, default="")
    actor: Mapped[str] = mapped_column(Text, default="")


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    at: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, default="info")  # info | success | warning | critical
    category: Mapped[str] = mapped_column(Text, default="system")
    title: Mapped[str] = mapped_column(Text, nullable=False)
    message: Mapped[str] = mapped_column(Text, default="")
    source_ref: Mapped[str] = mapped_column(Text, default="")
    read: Mapped[int] = mapped_column(Integer, default=0)
    acknowledged_by: Mapped[str] = mapped_column(Text, default="")
    acknowledged_at: Mapped[str] = mapped_column(Text, default="")


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    at: Mapped[str] = mapped_column(Text, nullable=False)
    actor_id: Mapped[str] = mapped_column(Text, default="")
    actor_name: Mapped[str] = mapped_column(Text, default="")
    role: Mapped[str] = mapped_column(Text, default="")
    action: Mapped[str] = mapped_column(Text, nullable=False)
    entity: Mapped[str] = mapped_column(Text, default="")
    entity_id: Mapped[str] = mapped_column(Text, default="")
    detail: Mapped[str] = mapped_column(Text, default="")
    previous_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    entry_hash: Mapped[str | None] = mapped_column(Text, nullable=True)


class AuditChainState(Base):
    __tablename__ = "audit_chain_state"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_hash: Mapped[str] = mapped_column(Text, nullable=False, default="")


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    ip_fingerprint: Mapped[str] = mapped_column(Text, primary_key=True)
    window_started: Mapped[float] = mapped_column(Float, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")


class AiAcknowledgement(Base):
    __tablename__ = "ai_acknowledgements"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    insight_key: Mapped[str] = mapped_column(Text, nullable=False)
    at: Mapped[str] = mapped_column(Text, nullable=False)
    actor: Mapped[str] = mapped_column(Text, default="")
    note: Mapped[str] = mapped_column(Text, default="")



class CustodyEvent(Base):
    __tablename__ = "custody_events"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    unit_id: Mapped[str] = mapped_column(Text, nullable=False)
    mission_id: Mapped[str] = mapped_column(Text, default="")
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    actor_id: Mapped[str] = mapped_column(Text, default="")
    actor_name: Mapped[str] = mapped_column(Text, default="")
    facility_id: Mapped[str] = mapped_column(Text, default="")
    seal_id: Mapped[str] = mapped_column(Text, default="")
    evidence_json: Mapped[str] = mapped_column(Text, default="{}")
    occurred_at: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_at: Mapped[str] = mapped_column(Text, nullable=False)
    note: Mapped[str] = mapped_column(Text, default="")


class HardwareDevice(Base):
    __tablename__ = "hardware_devices"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    device_type: Mapped[str] = mapped_column(Text, nullable=False)
    manufacturer: Mapped[str] = mapped_column(Text, default="")
    model: Mapped[str] = mapped_column(Text, default="")
    serial_number: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    firmware: Mapped[str] = mapped_column(Text, default="")
    owner_ref: Mapped[str] = mapped_column(Text, default="")
    adapter_name: Mapped[str] = mapped_column(Text, default="")
    connection_status: Mapped[str] = mapped_column(Text, default="NOT_CONNECTED")
    data_source: Mapped[str] = mapped_column(Text, default="SIMULATED")
    last_seen_at: Mapped[str] = mapped_column(Text, default="")
    last_sequence: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fault_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class SensorCalibration(Base):
    __tablename__ = "sensor_calibrations"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    device_id: Mapped[str] = mapped_column(Text, nullable=False)
    certificate_ref: Mapped[str] = mapped_column(Text, default="")
    calibrated_at: Mapped[str] = mapped_column(Text, nullable=False)
    due_at: Mapped[str] = mapped_column(Text, nullable=False)
    result: Mapped[str] = mapped_column(Text, default="NOT_VERIFIED")
    performed_by: Mapped[str] = mapped_column(Text, default="")
    evidence_ref: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class TemperatureExcursion(Base):
    __tablename__ = "temperature_excursions"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    compartment_id: Mapped[str] = mapped_column(Text, nullable=False)
    started_at: Mapped[str] = mapped_column(Text, nullable=False)
    ended_at: Mapped[str] = mapped_column(Text, default="")
    min_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    cumulative_minutes: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(Text, default="OPEN")
    acknowledged_by: Mapped[str] = mapped_column(Text, default="")
    acknowledged_at: Mapped[str] = mapped_column(Text, default="")
    disposition: Mapped[str] = mapped_column(Text, default="PENDING_CLINICAL_REVIEW")
    reviewed_by: Mapped[str] = mapped_column(Text, default="")
    reviewed_at: Mapped[str] = mapped_column(Text, default="")
    evidence_json: Mapped[str] = mapped_column(Text, default="{}")


class ReadinessAssessment(Base):
    __tablename__ = "readiness_assessments"
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    mission_id: Mapped[str] = mapped_column(Text, nullable=False)
    assessed_at: Mapped[str] = mapped_column(Text, nullable=False)
    assessed_by: Mapped[str] = mapped_column(Text, default="")
    overall_status: Mapped[str] = mapped_column(Text, nullable=False)
    checks_json: Mapped[str] = mapped_column(Text, nullable=False)
    data_basis: Mapped[str] = mapped_column(Text, default="SOFTWARE_RECORDS_ONLY")
    explicitly_not_authorisation: Mapped[int] = mapped_column(Integer, default=1)
