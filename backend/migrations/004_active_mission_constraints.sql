CREATE UNIQUE INDEX uq_missions_active_aircraft
ON missions (aircraft_id)
WHERE aircraft_id <> '' AND status IN ('PLANNED', 'APPROVED', 'DISPATCHED', 'IN_FLIGHT');

CREATE UNIQUE INDEX uq_missions_active_request
ON missions (request_id)
WHERE request_id <> '' AND status IN ('PLANNED', 'APPROVED', 'DISPATCHED', 'IN_FLIGHT');
