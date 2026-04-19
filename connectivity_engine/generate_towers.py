import random
import json

LAT_MIN, LAT_MAX = 12.85, 13.05
LON_MIN, LON_MAX = 77.50, 77.70

towers = []

for _ in range(120):
    lat = random.uniform(LAT_MIN, LAT_MAX)
    lon = random.uniform(LON_MIN, LON_MAX)

    # Dead zone region
    if 12.96 < lat < 12.98 and 77.58 < lon < 77.60:
        continue

    tower = {
        "lat": lat,
        "lon": lon,
        "type": random.choices(
            ["2G", "3G", "4G", "5G"],
            weights=[0.2, 0.3, 0.4, 0.1]
        )[0]
    }

    towers.append(tower)

with open("towers.json", "w") as f:
    json.dump(towers, f, indent=2)

print("Generated towers:", len(towers))