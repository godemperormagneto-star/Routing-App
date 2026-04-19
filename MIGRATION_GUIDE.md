# Migration Guide: Hardcoded to OSM Environment

This guide helps you migrate existing code that uses hardcoded environment factors to the new OSM-based system.

## Overview of Changes

| Aspect | Before | After |
|--------|--------|-------|
| Environment | Hardcoded zones | Dynamic OSM data |
| Coverage API | Synchronous | **Async** |
| Signal model | Fixed decay/base | Adjusted per location |
| Availability | Predefined areas | Anywhere in world |
| Accuracy | Low | High |

## Key Breaking Changes

### 1. Async/Await Required

**Before** (synchronous):
```javascript
const coverage = estimateRouteCoverage(route.coordinates);
return { coverage };
```

**After** (asynchronous):
```javascript
const coverage = await estimateRouteCoverage(route.coordinates);
return { coverage };
```

### 2. Hook Adjustments

**Before** (useRoute.js):
```javascript
const coverages = estimateRouteCoveragesByISP(route.coordinates, weatherFactor);
const coverage = coverages.Airtel || estimateRouteCoverage(route.coordinates, weatherFactor);
```

**After**:
```javascript
const coverages = await estimateRouteCoveragesByISP(route.coordinates, weatherFactor);
const coverage = coverages.Airtel || await estimateRouteCoverage(route.coordinates, weatherFactor);
```

### 3. Component Updates

**Before** (synchronous rendering):
```javascript
function RouteCard({ route }) {
  const coverage = estimateRouteCoverage(route.coordinates);
  
  return <div>{coverage.coveragePercent}%</div>;
}
```

**After** (async with loading state):
```javascript
function RouteCard({ route }) {
  const [coverage, setCoverage] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    estimateRouteCoverage(route.coordinates)
      .then(setCoverage)
      .finally(() => setLoading(false));
  }, [route.coordinates]);

  if (loading) return <Loader />;
  return <div>{coverage?.coveragePercent}%</div>;
}
```

## Step-by-Step Migration

### Step 1: Update Imports

Add OSM environment import:

```javascript
// src/services/connectivity.js
import { getEnvironmentAtLocation, getEnvironmentDecayMultiplier } from "./osmEnvironment";
```

### Step 2: Make Functions Async

Find all functions that call `estimateRouteCoverage`:

```javascript
// Before
function MyComponent() {
  const coverage = estimateRouteCoverage(route.coordinates);
}

// After
async function MyComponent() {
  const coverage = await estimateRouteCoverage(route.coordinates);
}
```

### Step 3: Update Hooks

**Before**:
```javascript
export function useRouteCoverage(route) {
  const [coverage, setCoverage] = useState(null);

  useEffect(() => {
    // Synchronous call
    const cov = estimateRouteCoverage(route.coordinates);
    setCoverage(cov);
  }, [route.coordinates]);

  return coverage;
}
```

**After**:
```javascript
export function useRouteCoverage(route) {
  const [coverage, setCoverage] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    // Async call with proper cleanup
    let isMounted = true;

    estimateRouteCoverage(route.coordinates)
      .then(cov => {
        if (isMounted) setCoverage(cov);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false; // Cleanup
    };
  }, [route.coordinates]);

  return { coverage, loading };
}
```

### Step 4: Update Backend (Python)

**Before**:
```python
def analyze_route(route_points):
    for lat, lon in route_points:
        signal = get_total_signal(lat, lon, towers)
        # Uses hardcoded environment
```

**After**:
```python
def analyze_route(route_points):
    for lat, lon in route_points:
        signal = get_total_signal(lat, lon, towers, use_osm=True)
        # Queries OSM for environment
```

### Step 5: Remove Old Code

Delete hardcoded environment logic:

```javascript
// REMOVE THIS:
function getEnvironmentFactor(lat, lon) {
  if (lat > 12.955 && lat < 12.965 && lon > 77.575 && lon < 77.585) {
    return 0.3;
  }
  if (lat > 12.965 && lat < 12.975) {
    return 0.6;
  }
  return 1.0;
}

// It's now handled automatically by getEnvironmentFactor() in connectivity.js
```

## Common Migration Patterns

### Pattern 1: Simple Route Analysis

```javascript
// Before
const coverage = estimateRouteCoverage(route.coordinates);
displayResults(coverage);

// After
estimateRouteCoverage(route.coordinates)
  .then(coverage => displayResults(coverage))
  .catch(error => console.error('Coverage analysis failed:', error));
```

### Pattern 2: Multiple Routes (Parallel)

```javascript
// Before
const coverages = routes.map(r => estimateRouteCoverage(r.coordinates));

// After (better - concurrent)
const coverages = await Promise.all(
  routes.map(r => estimateRouteCoverage(r.coordinates))
);
```

### Pattern 3: ISP Comparison

```javascript
// Before
const coverageByISP = estimateRouteCoveragesByISP(route.coordinates);
const airtelCoverage = coverageByISP.Airtel;

// After
const coverageByISP = await estimateRouteCoveragesByISP(route.coordinates);
const airtelCoverage = coverageByISP.Airtel;
```

### Pattern 4: Conditional Rendering

```javascript
// Before (incorrect - no loading state)
function Coverage({ route }) {
  const coverage = estimateRouteCoverage(route.coordinates);
  return <div>{coverage?.coveragePercent}%</div>;
}

// After (correct)
function Coverage({ route }) {
  const { coverage, loading } = useRouteCoverage(route);
  
  if (loading) return <Skeleton />;
  if (!coverage) return <Error />;
  
  return <div>{coverage.coveragePercent}%</div>;
}
```

## Handling Errors

**Add proper error handling**:

```javascript
async function analyzeRoute(route) {
  try {
    const coverage = await estimateRouteCoverage(route.coordinates);
    return coverage;
  } catch (error) {
    // OSM query failed, but app continues with fallback
    console.error('Coverage analysis error:', error);
    
    // Return null or default value
    return null;
    
    // OR show user feedback
    // showNotification('Using cached coverage data');
    // return getCachedCoverage(route.id);
  }
}
```

## Testing Migration

### Test 1: Verify Async Calls

```javascript
// Ensure all connectivity functions are awaited
import { estimateRouteCoverage } from '../services/connectivity';

async function testAsync() {
  const result = await estimateRouteCoverage([[12.97, 77.59]]);
  console.assert(result.coveragePercent !== undefined, 'Coverage not calculated');
}
```

### Test 2: Environment Classification

```javascript
import { getEnvironmentAtLocation } from '../services/osmEnvironment';

async function testEnvironment() {
  const env = await getEnvironmentAtLocation(12.97, 77.59);
  console.assert(env.classification, 'Missing classification');
  console.assert(env.urbanScore >= 0 && env.urbanScore <= 1, 'Invalid urban score');
}
```

### Test 3: Fallback Behavior

Simulate OSM failure:
1. Disconnect network
2. Verify app still calculates coverage with fallback values
3. Check console for warning messages

## Checklist

- [ ] Install/update `osmEnvironment.js`
- [ ] Install/update `osm_environment.py` (backend)
- [ ] Update connectivity service imports
- [ ] Make `estimateRouteCoverage` functions async
- [ ] Update all callers to use `await`
- [ ] Add loading states to components
- [ ] Remove old hardcoded `getEnvironmentFactor()`
- [ ] Test with network connected
- [ ] Test fallback behavior (network disconnected)
- [ ] Check console for warnings/errors
- [ ] Verify signal calculations are different from before
- [ ] Update any documentation or comments

## Reverting Changes

If you need to revert to hardcoded environment:

```javascript
// In connectivity.js, replace getEnvironmentFactor with:
async function getEnvironmentFactor(lat, lon) {
  // Return hardcoded values (non-OSM)
  if (lat > 12.955 && lat < 12.965 && lon > 77.575 && lon < 77.585) {
    return 0.3;
  }
  if (lat > 12.965 && lat < 12.975) {
    return 0.6;
  }
  return 1.0;
}
```

But first, try the fallback mode:

```javascript
// Use hardcoded config without OSM query
const signal = await get_total_signal(lat, lon, towers, use_osm=False);
```

## Performance Considerations

### Before
- Instant calculations
- Limited accuracy
- Hardcoded zones

### After
- 2-3 second overhead for full route (cached after first point)
- Higher accuracy
- Global coverage (any location)

**Optimization**: Cache results aggressively
```javascript
const environments = await Promise.all(
  route.coordinates.map(c => getEnvironmentAtLocation(c[0], c[1]))
);
// First 50 points: ~25 API calls
// Same route again: 0 API calls (all cached)
```

## Support & Debugging

### Enable Debug Logging

```javascript
// Add to osmEnvironment.js
export function setDebugMode(enabled) {
  GLOBAL_DEBUG = enabled;
}

// Usage
setDebugMode(true);
const env = await getEnvironmentAtLocation(12.97, 77.59);
// Logs detailed info about API call, cache, classification
```

### API Status Check

```python
import requests

def check_osm_api():
    try:
        response = requests.get('https://overpass-api.de/api/status', timeout=5)
        print(f"OSM API Status: {response.text}")
    except:
        print("OSM API is down or unreachable")
```

## Questions & Answers

**Q: Will this slow down my app?**
A: Minimal impact due to caching. First location: 0-1 second. Subsequent nearby locations: instant.

**Q: What if OSM API is down?**
A: App gracefully falls back to hardcoded values with reduced accuracy.

**Q: Can I use this offline?**
A: With fallback mode only. To enable offline: download OSM tiles or use preprocessed data.

**Q: How do I test locally?**
A: Use the test script: `python3 test_osm_environment.py`

**Q: Do I need to change my database schema?**
A: No. Environment data is computed on-demand, not stored.

---

For detailed documentation, see:
- [OSM_ENVIRONMENT.md](OSM_ENVIRONMENT.md)
- [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md)
- [QUICK_REFERENCE.md](QUICK_REFERENCE.md)
