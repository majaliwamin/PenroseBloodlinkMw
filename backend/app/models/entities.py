from __future__ import annotations
from datetime import datetime, date
from sqlalchemy import String, Integer, Float, Boolean, DateTime, Date, ForeignKey, Text, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from ..database import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(50))  # admin, hospital_ops, dispatcher, clinician, aviation_supervisor, viewer
    hospital: Mapped[str] = mapped_column(String(160), default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Hospital(Base):
    __tablename__ = "hospitals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(160), unique=True)
    district: Mapped[str] = mapped_column(String(120), default="")
    region: Mapped[str] = mapped_column(String(120), default="")
    latitude: Mapped[float] = mapped_column(Float, default=0.0)
    longitude: Mapped[float] = mapped_column(Float, default=0.0)
    contact_person: Mapped[str] = mapped_column(String(120), default="")
    contact_phone: Mapped[str] = mapped_column(String(60), default="")
    connected: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(40), default="active")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)


class BloodUnit(Base):
    __tablename__ = "blood_units"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    unit_code: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    product_type: Mapped[str] = mapped_column(String(40))  # PRBC, PLATELETS, PLASMA, WHOLE_BLOOD
    blood_group: Mapped[str] = mapped_column(String(10), default="O+")
    rh: Mapped[str] = mapped_column(String(5), default="+")
    volume_ml: Mapped[int] = mapped_column(Integer, default=450)
    status: Mapped[str] = mapped_column(String(40), default="available")  # available, reserved, in_transit, delivered, expired, quarantined
    hospital_id: Mapped[int | None] = mapped_column(ForeignKey("hospitals.id"), nullable=True)
    collected_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    hospital = relationship("Hospital")


class DeliveryRequest(Base):
    __tablename__ = "delivery_requests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_code: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    requesting_hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id"))
    source_hospital_id: Mapped[int | None] = mapped_column(ForeignKey("hospitals.id"), nullable=True)
    product_type: Mapped[str] = mapped_column(String(40))
    blood_group: Mapped[str] = mapped_column(String(10), default="Any")
    quantity_units: Mapped[int] = mapped_column(Integer, default=1)
    priority: Mapped[str] = mapped_column(String(20), default="routine")  # routine, urgent, emergency
    status: Mapped[str] = mapped_column(String(30), default="pending")  # pending, approved, assigned, fulfilled, cancelled
    requested_by: Mapped[str] = mapped_column(String(120), default="")
    needed_by: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    requesting_hospital = relationship("Hospital", foreign_keys=[requesting_hospital_id])
    source_hospital = relationship("Hospital", foreign_keys=[source_hospital_id])


class Aircraft(Base):
    __tablename__ = "aircraft"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    registration: Mapped[str] = mapped_column(String(60), unique=True)  # e.g. PB-001
    model: Mapped[str] = mapped_column(String(120), default="Demo Carrier Mk1")
    manufacturer: Mapped[str] = mapped_column(String(120), default="Unspecified (adapter-ready)")
    status: Mapped[str] = mapped_column(String(40), default="available")  # available, in_flight, charging, maintenance, grounded
    battery_percent: Mapped[float] = mapped_column(Float, default=100.0)
    max_payload_kg: Mapped[float] = mapped_column(Float, default=5.0)
    home_base: Mapped[str] = mapped_column(String(160), default="Blood Bank")
    last_maintenance_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")


class Mission(Base):
    __tablename__ = "missions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    mission_code: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    aircraft_id: Mapped[int | None] = mapped_column(ForeignKey("aircraft.id"), nullable=True)
    request_id: Mapped[int | None] = mapped_column(ForeignKey("delivery_requests.id"), nullable=True)
    origin_name: Mapped[str] = mapped_column(String(160))
    destination_name: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(40), default="planned")  # planned, authorized_ground_only, in_progress, completed, aborted, cancelled
    priority: Mapped[str] = mapped_column(String(20), default="routine")
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)
    eta_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    launched_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    payload_description: Mapped[str] = mapped_column(String(255), default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    aircraft = relationship("Aircraft")
    request = relationship("DeliveryRequest")


class ColdChainCompartment(Base):
    __tablename__ = "cold_chain_compartments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    aircraft_id: Mapped[int] = mapped_column(ForeignKey("aircraft.id"))
    compartment_number: Mapped[int] = mapped_column(Integer)  # 1 or 2
    name: Mapped[str] = mapped_column(String(120))
    product_type: Mapped[str] = mapped_column(String(40))  # PRBC, PLATELETS
    sensor_id: Mapped[str] = mapped_column(String(80))
    target_min_c: Mapped[float] = mapped_column(Float)
    target_max_c: Mapped[float] = mapped_column(Float)
    current_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="normal")  # normal, warning, breach, sensor_disconnected
    last_reading_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    aircraft = relationship("Aircraft")


class TemperatureReading(Base):
    __tablename__ = "temperature_readings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    compartment_id: Mapped[int] = mapped_column(ForeignKey("cold_chain_compartments.id"), index=True)
    sensor_id: Mapped[str] = mapped_column(String(80))
    temperature_c: Mapped[float] = mapped_column(Float)
    recorded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    compartment = relationship("ColdChainCompartment")


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    severity: Mapped[str] = mapped_column(String(20), default="info")  # info, warning, critical
    category: Mapped[str] = mapped_column(String(40), default="system")
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(120), default="system")
    related_entity_type: Mapped[str] = mapped_column(String(60), default="")
    related_entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open, acknowledged, resolved
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    username: Mapped[str] = mapped_column(String(120), default="system")
    action: Mapped[str] = mapped_column(String(120))
    entity_type: Mapped[str] = mapped_column(String(80), default="")
    entity_id: Mapped[str] = mapped_column(String(80), default="")
    details: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
