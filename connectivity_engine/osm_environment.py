"""
OSM-based environment classification for signal model
Analyzes building density, land use, and urban vs rural characteristics
to dynamically adjust signal propagation factors
"""

import json
import math
import requests
import time
from functools import lru_cache
from typing import Dict, List, Tuple, Optional

OVERPASS_API = "https://overpass-api.de/api/interpreter"
CACHE_RADIUS_KM = 5  # Increased: Consider cache hit for coordinates within 5km

# Rate limiting
REQUEST_INTERVAL_S = 0.5  # Minimum 500ms between requests
LAST_REQUEST_TIME = {"time": 0}
FAILURE_COUNT = {"count": 0, "threshold": 5}

# Environment classification thresholds
ENVIRONMENT_THRESHOLDS = {
    "buildingDensity": {
        "VERY_DENSE": 100,   # > 100 buildings per km²
        "DENSE": 30,         # 30-100 buildings per km²
        "MODERATE": 10,      # 10-30 buildings per km²
        "SPARSE": 1,         # 1-10 buildings per km²
        "RURAL": 0           # < 1 building per km²
    }
}


def calculate_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate distance between two coordinates in km"""
    R = 6371  # Earth's radius in km
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    
    a = (math.sin(delta_phi / 2) ** 2 + 
         math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    
    return R * c


def query_overpass_api(lat: float, lon: float, radius_m: int = 1000) -> Optional[Dict]:
    """
    Query Overpass API for buildings and land use in a given area
    With rate limiting and better error handling
    """
    # Check failure count
    if FAILURE_COUNT["count"] > FAILURE_COUNT["threshold"]:
        print(f"⚠️ Too many OSM API failures ({FAILURE_COUNT['count']}), using cached data only")
        return None
    
    try:
        # Rate limiting: Wait until minimum interval has passed
        now = time.time()
        time_since_last = now - LAST_REQUEST_TIME["time"]
        if time_since_last < REQUEST_INTERVAL_S:
            time.sleep(REQUEST_INTERVAL_S - time_since_last)
        
        LAST_REQUEST_TIME["time"] = time.time()
        
        # Convert meters to degrees (approximate)
        delta_deg = radius_m / 111000.0
        
        bbox = f"{lat - delta_deg},{lon - delta_deg},{lat + delta_deg},{lon + delta_deg}"
        
        # Query for buildings and landuse only (faster query)
        query = f"""
[bbox:{bbox}];
(
  way["building"];
  relation["building"];
  way["landuse"];
  relation["landuse"];
);
out count;
"""
        
        response = requests.post(OVERPASS_API, data=query, timeout=3)
        
        if response.status_code == 429:
            # Rate limited
            FAILURE_COUNT["count"] += 1
            print(f"⚠️ Overpass API rate limited (429), attempt {FAILURE_COUNT['count']}/{FAILURE_COUNT['threshold']}")
            return None
        elif response.status_code != 200:
            FAILURE_COUNT["count"] += 1
            print(f"⚠️ Overpass API failed ({response.status_code}), using default environment")
            return None
        
        # Parse the count from response
        text = response.text
        for line in text.split('\n'):
            if 'Count:' in line:
                count_str = line.split('Count:')[1].strip()
                FAILURE_COUNT["count"] = 0  # Reset on success
                return {"count": int(count_str)}
        
        return None
        
    except requests.Timeout:
        FAILURE_COUNT["count"] += 1
        print(f"⚠️ OSM query timeout, using default environment")
        return None
    except Exception as e:
        FAILURE_COUNT["count"] += 1
        print(f"⚠️ OSM query error: {e}")
        return None


def classify_environment(osm_data: Optional[Dict]) -> Dict:
    """
    Classify environment based on OSM data
    """
    if not osm_data:
        # Default to moderate if no data available
        return {
            "buildingDensity": "MODERATE",
            "buildingDensityValue": 15,
            "urbanScore": 0.5,
            "classification": "SUBURBAN",
            "confidence": 0.3
        }
    
    count = osm_data.get("count", 0)
    
    # Estimate building density (buildings per km²)
    # Query was for ~1 km² area, so count ≈ buildings per km²
    building_density = max(0, count * 0.8)  # Conservative estimate
    
    # Classify density level
    density_level = "RURAL"
    if building_density > ENVIRONMENT_THRESHOLDS["buildingDensity"]["VERY_DENSE"]:
        density_level = "VERY_DENSE"
    elif building_density > ENVIRONMENT_THRESHOLDS["buildingDensity"]["DENSE"]:
        density_level = "DENSE"
    elif building_density > ENVIRONMENT_THRESHOLDS["buildingDensity"]["MODERATE"]:
        density_level = "MODERATE"
    elif building_density > ENVIRONMENT_THRESHOLDS["buildingDensity"]["SPARSE"]:
        density_level = "SPARSE"
    
    # Calculate urban score (0-1, where 1 is very urban)
    urban_score = min(1.0, building_density / ENVIRONMENT_THRESHOLDS["buildingDensity"]["VERY_DENSE"])
    
    # Classify overall environment
    classification = "RURAL"
    if urban_score > 0.7:
        classification = "URBAN"
    elif urban_score > 0.4:
        classification = "SUBURBAN"
    
    return {
        "buildingDensity": density_level,
        "buildingDensityValue": building_density,
        "urbanScore": urban_score,
        "classification": classification,
        "confidence": 0.7,
        "osmCount": count
    }


def get_environment_decay_multiplier(environment: Dict) -> float:
    """
    Get decay factor adjustment based on environment
    Higher decay = signal attenuates faster = urban with buildings
    Lower decay = signal travels further = rural/open area
    """
    urban_score = environment.get("urbanScore", 0.5)
    
    # Multiplier ranges from 0.6 (rural) to 1.5 (urban)
    multiplier = 0.6 + urban_score * 0.9
    
    return multiplier


def get_environment_base_multiplier(environment: Dict) -> float:
    """
    Get base signal strength adjustment based on environment
    """
    urban_score = environment.get("urbanScore", 0.5)
    
    # Base multiplier ranges from 1.0 (rural) to 0.85 (urban)
    multiplier = 1.0 - urban_score * 0.15
    
    return multiplier


# Simple in-memory cache
_environment_cache = {}


def get_environment_at_location(lat: float, lon: float) -> Dict:
    """
    Get environment classification for a coordinate
    Uses caching to avoid repeated API calls
    """
    # Check cache
    cache_key = f"{lat:.4f},{lon:.4f}"
    
    if cache_key in _environment_cache:
        return _environment_cache[cache_key].copy()
    
    # Query OSM data
    osm_data = query_overpass_api(lat, lon, 1000)
    
    # Classify environment
    environment = classify_environment(osm_data)
    
    # Cache the result
    _environment_cache[cache_key] = environment
    
    return environment


def get_adjusted_network_config(base_config: Dict, environment: Dict) -> Dict:
    """
    Get adjusted network config based on environment
    Modifies base NETWORK_CONFIG from signal_model
    """
    decay_multiplier = get_environment_decay_multiplier(environment)
    base_multiplier = get_environment_base_multiplier(environment)
    
    adjusted = {}
    
    for network_type, config in base_config.items():
        adjusted[network_type] = {
            "base": int(config["base"] * base_multiplier),
            "decay": int(config["decay"] * decay_multiplier)
        }
    
    return adjusted


def get_environment_for_route(coordinates: List[Tuple[float, float]]) -> List[Dict]:
    """
    Batch query environment for multiple points (route analysis)
    """
    environments = []
    
    for lat, lon in coordinates:
        env = get_environment_at_location(lat, lon)
        environments.append(env)
    
    return environments


def clear_osm_cache():
    """Clear all cached environment data and reset failure count"""
    global _environment_cache, FAILURE_COUNT, LAST_REQUEST_TIME
    _environment_cache.clear()
    FAILURE_COUNT["count"] = 0
    LAST_REQUEST_TIME["time"] = 0
    print("✅ OSM cache and state cleared")


def get_osm_debug_info():
    """Get debug information about OSM cache and API state"""
    return {
        "cache_size": len(_environment_cache),
        "failure_count": FAILURE_COUNT["count"],
        "failure_threshold": FAILURE_COUNT["threshold"],
        "cache_keys": list(_environment_cache.keys())
    }


if __name__ == "__main__":
    # Test with sample coordinates (Bangalore area)
    test_coords = [
        (12.97, 77.59),   # Urban
        (12.95, 77.57),   # Suburban
        (12.90, 77.50),   # Rural
    ]
    
    print("🌍 Testing OSM Environment Classification\n")
    
    for lat, lon in test_coords:
        print(f"Location: ({lat}, {lon})")
        env = get_environment_at_location(lat, lon)
        print(f"  Classification: {env['classification']}")
        print(f"  Building Density: {env['buildingDensity']} ({env['buildingDensityValue']:.1f}/km²)")
        print(f"  Urban Score: {env['urbanScore']:.2f}")
        print()
