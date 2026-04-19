import json
from signal_model import get_total_signal, classify_signal

with open("towers.json") as f:
    towers = json.load(f)

user_lat, user_lon = 12.97, 77.59

total_signal = get_total_signal(user_lat, user_lon, towers)
signal_type = classify_signal(total_signal)

print("Total Signal:", total_signal)
print("Signal Quality:", signal_type)