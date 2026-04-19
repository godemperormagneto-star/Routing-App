import json
from signal_model import get_total_signal, calculate_distance

with open("towers.json") as f:
    towers = json.load(f)


def analyze_route(route):
    signals = []
    dead_lengths = []
    current = 0

    for i in range(len(route)):
        lat, lon = route[i]
        s = get_total_signal(lat, lon, towers)
        signals.append(s)

        if i > 0:
            dist = calculate_distance(route[i-1][0], route[i-1][1], lat, lon)
        else:
            dist = 0

        if s < 20:
            current += dist
        else:
            if current > 800:
                dead_lengths.append(min(current, 4000))
            current = 0

    if current > 800:
        dead_lengths.append(min(current, 4000))

    avg_signal = sum(signals) / len(signals)
    coverage = sum(1 for s in signals if s > 25) / len(signals) * 100
    longest_dead = max(dead_lengths) if dead_lengths else 0

    return avg_signal, coverage, longest_dead


def route_score(route):
    avg, cov, dead = analyze_route(route)

    if dead > 3000:
        penalty = 35
    elif dead > 1500:
        penalty = 20
    elif dead > 800:
        penalty = 10
    else:
        penalty = 0

    score = (avg * 0.6) + (cov * 0.4) - penalty

    return score, avg, cov, dead