import json
from signal_model import get_total_signal, classify_signal, calculate_distance

with open("towers.json") as f:
    towers = json.load(f)

route_points = [
    (12.97, 77.59),
    (12.965, 77.585),
    (12.96, 77.58),
    (12.955, 77.575),
    (12.95, 77.57)
]

signals = []

for lat, lon in route_points:
    s = get_total_signal(lat, lon, towers)

    signals.append({
        "lat": lat,
        "lon": lon,
        "signal": s,
        "quality": classify_signal(s)
    })


# ✅ NEW COVERAGE (REALISTIC)
def calculate_coverage(signals):
    good_points = sum(1 for s in signals if s["signal"] > 25)
    return (good_points / len(signals)) * 100


# ✅ FIXED DEAD ZONE LOGIC
def detect_dead_zones(signals, threshold=20):
    dead_zones = []
    current_length = 0

    for i in range(1, len(signals)):
        prev = signals[i-1]
        curr = signals[i]

        dist = calculate_distance(prev["lat"], prev["lon"], curr["lat"], curr["lon"])

        if curr["signal"] < threshold:
            current_length += dist
        else:
            if current_length > 800:   # 🔥 increased threshold
                dead_zones.append(min(current_length, 4000))
            current_length = 0

    if current_length > 800:
        dead_zones.append(min(current_length, 4000))

    return dead_zones


def classify_dead_zone(length):
    if length > 3000:
        return "Critical"
    elif length > 1500:
        return "Major"
    elif length > 800:
        return "Moderate"
    else:
        return "Minor"


coverage = calculate_coverage(signals)
dead_zones = detect_dead_zones(signals)

print("Coverage:", coverage)

if dead_zones:
    longest = max(dead_zones)
    severity = classify_dead_zone(longest)

    print(f"Disruptions: {len(dead_zones)}")
    print(f"Longest disruption: {int(longest)} m ({severity})")
else:
    print("No disruptions")