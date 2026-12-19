"""Tracking helpers: route geometry on the illustrative demo map and live position of a drone."""
from ..sites import get_site


def _bezier(p0: tuple[float, float], p1: tuple[float, float], t: float) -> tuple[float, float]:
    """Quadratic Bezier from p0 to p1 that bows to the upper-left, like the reference map."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    mx, my = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
    # Control point offset makes the route bow up-left for a left-bottom to right-top route (screen coordinates: y down).
    cx, cy = mx + dy * 0.22, my - dx * 0.22
    u = 1 - t
    return (u * u * p0[0] + 2 * u * t * cx + t * t * p1[0], u * u * p0[1] + 2 * u * t * cy + t * t * p1[1])


def route_geometry(db, origin_id: str, destination_id: str, progress: float = 0.0) -> dict | None:
    origin = get_site(db, origin_id)
    dest = get_site(db, destination_id)
    if not origin or not dest:
        return None
    t = max(0.0, min(1.0, progress))
    mx, my = _bezier((origin["map_x"], origin["map_y"]), (dest["map_x"], dest["map_y"]), t)
    lat = origin["lat"] + (dest["lat"] - origin["lat"]) * t
    lng = origin["lng"] + (dest["lng"] - origin["lng"]) * t
    return {
        "origin": origin,
        "destination": dest,
        "drone": {"map_x": round(mx, 4), "map_y": round(my, 4), "lat": round(lat, 5), "lng": round(lng, 5)},
        "curve": 0.22,
    }
