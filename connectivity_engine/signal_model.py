import math
from osm_environment import get_environment_at_location, get_adjusted_network_config

NETWORK_CONFIG = {
    "2G": {"base": 50, "decay": 4000},
    "3G": {"base": 70, "decay": 3000},
    "4G": {"base": 90, "decay": 2200},
    "5G": {"base": 110, "decay": 1200}
}

# Cache for environment-specific configs to avoid repeated OSM queries
_config_cache = {}

def calculate_distance(lat1, lon1, lat2, lon2):
    R = 6371000

    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)

    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))

    return R * c


def get_signal_strength(user_lat, user_lon, tower, use_osm=True):
    """
    Calculate signal strength with optional OSM environment adjustment
    use_osm=True: Query OSM data for dynamic environment adjustment
    use_osm=False: Use hardcoded NETWORK_CONFIG (faster, less accurate)
    """
    distance = calculate_distance(user_lat, user_lon, tower["lat"], tower["lon"])

    if use_osm:
        # Get environment-adjusted config
        cache_key = f"{user_lat:.4f},{user_lon:.4f}"
        
        if cache_key not in _config_cache:
            try:
                environment = get_environment_at_location(user_lat, user_lon)
                adjusted_config = get_adjusted_network_config(NETWORK_CONFIG, environment)
                _config_cache[cache_key] = adjusted_config
            except Exception as e:
                print(f"⚠️ OSM query failed, falling back to default config: {e}")
                _config_cache[cache_key] = NETWORK_CONFIG
        
        config = _config_cache[cache_key].get(tower["type"], {"base": 60, "decay": 2000})
    else:
        config = NETWORK_CONFIG.get(tower["type"], {"base": 60, "decay": 2000})
    
    base = config["base"]
    decay = config["decay"]

    return base * math.exp(-distance / decay)


# ✅ FIXED COMBINATION LOGIC
def get_total_signal(user_lat, user_lon, towers, use_osm=True):
    """
    Calculate total signal from multiple towers with OSM environment adjustment
    """
    signals = []

    for tower in towers:
        distance = calculate_distance(user_lat, user_lon, tower["lat"], tower["lon"])

        if distance > 5000:
            continue

        strength = get_signal_strength(user_lat, user_lon, tower, use_osm=use_osm)
        signals.append(strength)

    if not signals:
        return 0

    signals.sort(reverse=True)

    # 🔥 smoother blending
    top = signals[:5]

    return sum(top) / len(top)   # average, NOT damped sum


def classify_signal(signal):
    if signal > 60:
        return "Strong"
    elif signal > 25:
        return "Medium"
    else:
        return "Weak"