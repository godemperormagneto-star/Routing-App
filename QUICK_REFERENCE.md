# OSM Environment Integration - Quick Reference

## For Frontend Developers

### Using OSM Environment in React

```javascript
import { getEnvironmentAtLocation, getEnvironmentDecayMultiplier } from '../services/osmEnvironment';

// In your component
const handleLocationCheck = async (lat, lon) => {
  try {
    // Get environment classification
    const environment = await getEnvironmentAtLocation(lat, lon);
    
    console.log('Classification:', environment.classification);        // "URBAN", "SUBURBAN", "RURAL"
    console.log('Building Density:', environment.buildingDensityValue); // 0-150+ buildings/km²
    console.log('Urban Score:', environment.urbanScore);               // 0.0-1.0
    
    // This environment is automatically used in signal calculations
    // No need to pass it explicitly
  } catch (error) {
    console.error('Environment query failed:', error);
    // Falls back to hardcoded values automatically
  }
};
```

### Connectivity Functions (Updated)

All connectivity functions are now async:

```javascript
import { estimateRouteCoverage, estimateRouteCoveragesByISP } from '../services/connectivity';

// These are now async!
const coverage = await estimateRouteCoverage(routeCoordinates, weatherFactor);

const coverageByISP = await estimateRouteCoveragesByISP(routeCoordinates, weatherFactor);
// Returns: { Airtel: {...}, Jio: {...}, Vi: {...}, BSNL: {...} }
```

### Handling in Components

```javascript
function RouteInfo({ route }) {
  const [coverage, setCoverage] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCoverage = async () => {
      try {
        const cov = await estimateRouteCoverage(route.coordinates);
        setCoverage(cov);
      } finally {
        setLoading(false);
      }
    };
    
    fetchCoverage();
  }, [route.coordinates]);

  if (loading) return <Loader />;
  if (!coverage) return <Error />;
  
  return <div>{coverage.coveragePercent}% coverage</div>;
}
```

---

## For Backend Developers

### Using OSM Environment in Python

```python
from osm_environment import get_environment_at_location, get_adjusted_network_config
from signal_model import NETWORK_CONFIG, get_total_signal

# Method 1: Get environment info only
def analyze_location(lat, lon):
    env = get_environment_at_location(lat, lon)
    print(f"Classification: {env['classification']}")
    print(f"Urban Score: {env['urbanScore']:.2f}")
    return env

# Method 2: Get adjusted signal config
def get_signal_config_for_location(lat, lon):
    env = get_environment_at_location(lat, lon)
    adjusted_config = get_adjusted_network_config(NETWORK_CONFIG, env)
    return adjusted_config

# Method 3: Calculate signal with OSM adjustment (recommended)
def calculate_signal_at_location(user_lat, user_lon, towers):
    # Signal model automatically uses OSM if use_osm=True
    signal = get_total_signal(user_lat, user_lon, towers, use_osm=True)
    return signal

# Method 4: Calculate without OSM (fallback)
def calculate_signal_fast(user_lat, user_lon, towers):
    # Use default config (no OSM query)
    signal = get_total_signal(user_lat, user_lon, towers, use_osm=False)
    return signal
```

### Batch Processing Routes

```python
from osm_environment import get_environment_for_route

def analyze_route(route_coordinates):
    # Get environment for all points on route
    environments = get_environment_for_route(route_coordinates)
    
    # Analyze results
    urban_count = sum(1 for e in environments if e['classification'] == 'URBAN')
    suburban_count = sum(1 for e in environments if e['classification'] == 'SUBURBAN')
    rural_count = sum(1 for e in environments if e['classification'] == 'RURAL')
    
    return {
        'urban_percentage': (urban_count / len(environments)) * 100,
        'suburban_percentage': (suburban_count / len(environments)) * 100,
        'rural_percentage': (rural_count / len(environments)) * 100,
        'avg_urban_score': sum(e['urbanScore'] for e in environments) / len(environments)
    }
```

---

## Configuration & Tuning

### Thresholds (in osm_environment.js/py)

Adjust building density thresholds:

```javascript
// In osmEnvironment.js
const ENVIRONMENT_THRESHOLDS = {
  buildingDensity: {
    VERY_DENSE: 100,    // Increase for stricter urban classification
    DENSE: 30,
    MODERATE: 10,
    SPARSE: 1,
    RURAL: 0
  }
};
```

### Multiplier Range (for signal adjustment)

```javascript
// Decay multiplier range: 0.6 to 1.5
// 0.6 = rural (signal travels far)
// 1.5 = urban (signal blocked by buildings)
const multiplier = 0.6 + urbanScore * 0.9;

// Adjust this if you want different urban impact:
// const multiplier = 0.5 + urbanScore * 1.0; // More extreme
// const multiplier = 0.7 + urbanScore * 0.5; // Less extreme
```

### Cache Settings

```javascript
// In osmEnvironment.js
const CACHE_RADIUS_KM = 2; // Change this to adjust cache radius
const CACHE_MAX_ENTRIES = 1000; // Add max size if needed
```

---

## Debugging & Testing

### Check Environment Classification

```javascript
// Test if OSM queries are working
import { getEnvironmentAtLocation } from '../services/osmEnvironment';

async function testEnvironment() {
  const testCoords = [
    { name: 'Urban', lat: 12.97, lon: 77.59 },
    { name: 'Rural', lat: 12.95, lon: 77.57 }
  ];

  for (const coord of testCoords) {
    const env = await getEnvironmentAtLocation(coord.lat, coord.lon);
    console.log(`${coord.name}: ${env.classification}`);
  }
}

testEnvironment();
```

### Monitor Cache Performance

```javascript
// Add to osmEnvironment.js for debugging
export function getCacheStats() {
  console.log(`Cache entries: ${osmCache.size}`);
  console.log(`Cache keys:`, Array.from(osmCache.keys()));
}
```

### Test Signal Adjustment

```python
# In Python test
from osm_environment import get_environment_at_location, get_environment_decay_multiplier

env_urban = get_environment_at_location(12.97, 77.59)
env_rural = get_environment_at_location(12.95, 77.57)

mult_urban = get_environment_decay_multiplier(env_urban)
mult_rural = get_environment_decay_multiplier(env_rural)

print(f"Urban decay multiplier: {mult_urban:.2f}")
print(f"Rural decay multiplier: {mult_rural:.2f}")
print(f"Ratio: {mult_urban/mult_rural:.2f}x")  # Should be >1.0
```

---

## Fallback Behavior

When OSM query fails:

```javascript
// Automatic fallback in getEnvironmentFactor()

try {
  const environment = await getEnvironmentAtLocation(lat, lon);
  // Use environment-based adjustment
} catch (error) {
  console.warn(`OSM query failed for (${lat}, ${lon}), using defaults`);
  
  // Falls back to hardcoded values
  let factor = 1.0;
  if (lat > 12.955 && lat < 12.965 && lon > 77.575 && lon < 77.585) {
    factor = 0.3; // Dense urban
  } else if (lat > 12.965 && lat < 12.975) {
    factor = 0.6; // Suburban
  }
  
  return factor;
}
```

---

## Performance Tips

1. **Batch Queries**: Use `getEnvironmentForRoute()` for multiple points
2. **Cache Effectively**: Route coordinates cluster naturally within ~2 km
3. **Parallel Requests**: Frontend automatically handles async concurrency
4. **Timeouts**: 5 second default is reasonable for Overpass API
5. **Offline Fallback**: App continues with less accuracy if OSM unavailable

---

## Troubleshooting

### Issue: Getting "UNKNOWN" classification

**Cause**: OSM API failure or no buildings found in area
**Solution**: Check network connectivity, verify coordinates are valid

### Issue: All areas classified as RURAL

**Cause**: Overpass API queries timing out
**Solution**: Check API status at https://overpass-api.de, increase timeout

### Issue: Slow route analysis

**Cause**: Too many unique coordinates (bad route sampling)
**Solution**: Check if ROUTE_SAMPLE_SPACING_M is too small

### Issue: Cache not working

**Cause**: Coordinates have too many decimal places
**Solution**: Coordinates are rounded to 4 decimals (10m precision) - this is intentional

---

## API Documentation

### Frontend

```typescript
// getEnvironmentAtLocation(lat, lon)
// → Promise<Environment>
// Returns: { classification, buildingDensity, buildingDensityValue, urbanScore, confidence, osmCount }

// getEnvironmentDecayMultiplier(environment)
// → number (0.6 to 1.5)
// Lower = longer range, Higher = shorter range

// getEnvironmentBaseMultiplier(environment)
// → number (0.85 to 1.0)
// Lower = weaker signal, Higher = stronger signal

// getAdjustedNetworkConfig(baseConfig, environment)
// → { "2G": {base, decay}, "3G": {...}, "4G": {...}, "5G": {...} }

// getEnvironmentForRoute(coordinates)
// → Promise<Environment[]>
```

### Backend

```python
# get_environment_at_location(lat: float, lon: float) -> Dict
# Returns: environment classification dict

# get_environment_decay_multiplier(environment: Dict) -> float
# Returns: multiplier for signal decay

# get_environment_base_multiplier(environment: Dict) -> float
# Returns: multiplier for base signal strength

# get_adjusted_network_config(base_config: Dict, environment: Dict) -> Dict
# Returns: adjusted network config

# get_environment_for_route(coordinates: List[Tuple[float, float]]) -> List[Dict]
# Returns: list of environment classifications
```

---

## References

- Full documentation: [OSM_ENVIRONMENT.md](OSM_ENVIRONMENT.md)
- System design: [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md)
- Test script: `connectivity_engine/test_osm_environment.py`
- OSM API: https://overpass-api.de
