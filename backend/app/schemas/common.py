from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel, Field
from typing import Optional, Any

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut

class LoginRequest(BaseModel):
    username: str
    password: str

class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    hospital: str
    is_active: bool
    class Config:
        from_attributes = True

class HospitalIn(BaseModel):
    name: str
    district: str = ""
    region: str = ""
    latitude: float = 0.0
    longitude: float = 0.0
    contact_person: str = ""
    contact_phone: str = ""
    connected: bool = True
    status: str = "active"
    is_demo: bool = True

class HospitalOut(HospitalIn):
    id: int
    class Config:
        from_attributes = True

class BloodUnitIn(BaseModel):
    unit_code: str
    product_type: str
    blood_group: str = "O+"
    rh: str = "+"
    volume_ml: int = 450
    status: str = "available"
    hospital_id: Optional[int] = None
    expires_at: Optional[datetime] = None
    is_demo: bool = True
    notes: str = ""

class BloodUnitOut(BloodUnitIn):
    id: int
    collected_at: Optional[datetime] = None
    class Config:
        from_attributes = True

class DeliveryRequestIn(BaseModel):
    requesting_hospital_id: int
    source_hospital_id: Optional[int] = None
    product_type: str
    blood_group: str = "Any"
    quantity_units: int = 1
    priority: str = "routine"
    status: str = "pending"
    requested_by: str = ""
    needed_by: Optional[datetime] = None
    notes: str = ""
    is_demo: bool = True

class DeliveryRequestOut(DeliveryRequestIn):
    id: int
    request_code: str
    created_at: datetime
    requesting_hospital_name: Optional[str] = None
    source_hospital_name: Optional[str] = None
    class Config:
        from_attributes = True

class AircraftIn(BaseModel):
    registration: str
    model: str = "Demo Carrier Mk1"
    manufacturer: str = "Unspecified (adapter-ready)"
    status: str = "available"
    battery_percent: float = 100.0
    max_payload_kg: float = 5.0
    home_base: str = "Blood Bank"
    is_demo: bool = True
    notes: str = ""

class AircraftOut(AircraftIn):
    id: int
    last_maintenance_at: Optional[datetime] = None
    class Config:
        from_attributes = True

class MissionIn(BaseModel):
    aircraft_id: Optional[int] = None
    request_id: Optional[int] = None
    origin_name: str
    destination_name: str
    status: str = "planned"
    priority: str = "routine"
    distance_km: float = 0.0
    eta_minutes: Optional[int] = None
    payload_description: str = ""
    is_demo: bool = True

class MissionOut(MissionIn):
    id: int
    mission_code: str
    launched_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    aircraft_registration: Optional[str] = None
    class Config:
        from_attributes = True

class CompartmentOut(BaseModel):
    id: int
    aircraft_id: int
    compartment_number: int
    name: str
    product_type: str
    sensor_id: str
    target_min_c: float
    target_max_c: float
    current_temp_c: Optional[float] = None
    status: str
    last_reading_at: Optional[datetime] = None
    is_demo: bool
    aircraft_registration: Optional[str] = None
    class Config:
        from_attributes = True

class TemperatureReadingOut(BaseModel):
    id: int
    compartment_id: int
    sensor_id: str
    temperature_c: float
    recorded_at: datetime
    is_demo: bool
    class Config:
        from_attributes = True

class AlertOut(BaseModel):
    id: int
    severity: str
    category: str
    title: str
    message: str
    source: str
    related_entity_type: str
    related_entity_id: Optional[int] = None
    status: str
    created_at: datetime
    is_demo: bool
    class Config:
        from_attributes = True

class AlertIn(BaseModel):
    severity: str = "info"
    category: str = "system"
    title: str
    message: str
    source: str = "system"
    status: str = "open"
    is_demo: bool = True

class AuditOut(BaseModel):
    id: int
    timestamp: datetime
    username: str
    action: str
    entity_type: str
    entity_id: str
    details: str
    is_demo: bool
    class Config:
        from_attributes = True
