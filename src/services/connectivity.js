import { getEnvironmentDecayMultiplier, getEnvironmentBaseMultiplier } from "./osmEnvironment";

const TOWERS_CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
const TOWERS_API_BASE = "http://localhost:5000/towers";
const MAX_TOWER_FETCH_LIMIT = 5000;
const towersCache = new Map();

function createCacheKey(url) {
  return url;
}

function mapTowerDocument(tower) {
  let lat;
  let lon;
  const type = tower.net_type || tower.type || '4G';
  const range = tower.range || 2000;

  if (tower?.location?.coordinates && Array.isArray(tower.location.coordinates)) {
    [lon, lat] = tower.location.coordinates;
  } else if (Array.isArray(tower)) {
    [lon, lat] = tower;
  } else if (tower.coordinates && Array.isArray(tower.coordinates)) {
    [lon, lat] = tower.coordinates;
  } else {
    lat = tower.lat || tower.latitude;
    lon = tower.lon || tower.longitude;
  }

  if (lat === undefined || lon === undefined || Number.isNaN(Number(lat)) || Number.isNaN(Number(lon))) {
    console.warn('Invalid tower data:', tower);
    return null;
  }

  return {
    lat: parseFloat(lat),
    lon: parseFloat(lon),
    type,
    range: parseFloat(range),
  };
}

async function fetchTowersFromApi(url) {
  const cacheKey = createCacheKey(url);
  const now = Date.now();

  if (towersCache.has(cacheKey)) {
    const cached = towersCache.get(cacheKey);
    if (now - cached.time < TOWERS_CACHE_DURATION) {
      return cached.data;
    }
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();

  const mappedTowers = Array.isArray(data)
    ? data.map(mapTowerDocument).filter((tower) => tower !== null)
    : [];

  console.log('Fetched towers from MongoDB:', mappedTowers.length, 'valid towers');

  towersCache.set(cacheKey, {
    time: now,
    data: mappedTowers,
  });

  return mappedTowers;
}

function isValidCoordinateValue(value) {
  return value !== undefined && value !== null && !Number.isNaN(Number(value));
}

async function fetchNearbyTowers(lat, lon, maxDistance = 5000, limit = 500) {
  const url = `${TOWERS_API_BASE}?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&maxDistance=${encodeURIComponent(maxDistance)}&limit=${encodeURIComponent(Math.min(limit, MAX_TOWER_FETCH_LIMIT))}`;
  return fetchTowersFromApi(url);
}

async function fetchBoxTowers(minLat, minLon, maxLat, maxLon, limit = MAX_TOWER_FETCH_LIMIT) {
  if (!isValidCoordinateValue(minLat) || !isValidCoordinateValue(minLon) || !isValidCoordinateValue(maxLat) || !isValidCoordinateValue(maxLon)) {
    throw new Error("Invalid bbox coordinates");
  }

  const url = `${TOWERS_API_BASE}?minLat=${encodeURIComponent(minLat)}&minLon=${encodeURIComponent(minLon)}&maxLat=${encodeURIComponent(maxLat)}&maxLon=${encodeURIComponent(maxLon)}&limit=${encodeURIComponent(Math.min(limit, MAX_TOWER_FETCH_LIMIT))}`;
  return fetchTowersFromApi(url);
}

function getRouteCenter(routeCoordinates = []) {
  if (!routeCoordinates.length) {
    return null;
  }
  const centerIndex = Math.floor(routeCoordinates.length / 2);
  return routeCoordinates[centerIndex];
}

async function fetchTowersForRoute(routeCoordinates = [], bufferMeters = 2500, limit = MAX_TOWER_FETCH_LIMIT) {
  const validRouteCoordinates = routeCoordinates.filter(
    (point) => Array.isArray(point) && point.length === 2 && isValidCoordinateValue(point[0]) && isValidCoordinateValue(point[1])
  );

  if (!validRouteCoordinates.length) {
    return [];
  }

  const routeBox = getRouteBoundingBox(validRouteCoordinates, bufferMeters);
  if (!routeBox) {
    return [];
  }

  try {
    const towers = await fetchBoxTowers(routeBox.minLat, routeBox.minLon, routeBox.maxLat, routeBox.maxLon, limit);
    if (towers.length > 0) {
      return towers;
    }
    console.warn("Route bbox query returned no towers, falling back to a point query.");
  } catch (error) {
    console.warn("Route bbox tower fetch failed, falling back to nearby point query:", error);
  }

  const center = getRouteCenter(validRouteCoordinates);
  if (center) {
    return fetchNearbyTowers(center[0], center[1], bufferMeters + 1500, Math.min(limit, 500));
  }

  return [];
}

const NETWORK_STRENGTH = {
  "2G": 100,
  "3G": 80,
  "4G": 60,
  "5G": 40,
};

const DECAY_FACTORS = {
  "2G": 1500,
  "3G": 1200,
  "4G": 1000,
  "5G": 600,
};

export const ISPS = ["Airtel", "Jio", "Vi", "BSNL"];

const ISP_PREF = {
  Airtel: {
    "2G": 0.1,
    "3G": 0.0,
    "4G": 1.1,
    "5G": 1.0,
  },
  Jio: {
    "2G": 0.0,
    "3G": 0.0,
    "4G": 1.0,
    "5G": 1.2,
  },
  Vi: {
    "2G": 0.8,
    "3G": 0.5,
    "4G": 0.9,
    "5G": 0.6,
  },
  BSNL: {
    "2G": 1.2,
    "3G": 1.0,
    "4G": 0.6,
    "5G": 0.0,
  },
};

const MIN_USABLE_SIGNAL = 8;
const WEAK_ZONE_DISTANCE_M = 300;
const DEAD_ZONE_DISTANCE_M = 500;
const ROUTE_SAMPLE_SPACING_M = 30;
const MAX_ROUTE_SAMPLES = 1000;
const MAX_ROUTE_SIGNAL = 70;

// Environment factor cache to avoid repeated OSM queries
const environmentCache = new Map();

/**
 * Calculate environment factor for a coordinate with caching
 * Uses precomputed environment factors with signal multipliers
 */
async function calculateEnvironmentFactor(lat, lon) {
  const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;

  if (environmentCache.has(cacheKey)) {
    return environmentCache.get(cacheKey);
  }

  try {
    // Use precomputed environment factor based on lat/lon
    let factor;
    if (lat > 12.955 && lat < 12.965 && lon > 77.575 && lon < 77.585) {
      factor = 0.3; // dense urban
    } else if (lat > 12.965 && lat < 12.975) {
      factor = 0.6; // suburban
    } else {
      factor = 1.0; // rural
    }

    // Apply decay and base multipliers for signal calculation
    const decayMult = getEnvironmentDecayMultiplier(factor);
    const baseMult = getEnvironmentBaseMultiplier(factor);

    // Combined factor: lower decay multiplier = longer range = higher factor (less attenuation)
    const combinedFactor = (1.0 / decayMult) * baseMult;

    environmentCache.set(cacheKey, combinedFactor);
    return combinedFactor;
  } catch (error) {
    // Fallback to default values if calculation fails
    console.warn(`Environment factor calculation failed for (${lat}, ${lon}), using default:`, error);
    return 1.0; // Default rural factor
  }
}



function interpolatePoint(lat1, lon1, lat2, lon2, fraction) {
  return [lat1 + (lat2 - lat1) * fraction, lon1 + (lon2 - lon1) * fraction];
}

function resampleRouteCoordinates(routeCoordinates = [], spacingMeters = ROUTE_SAMPLE_SPACING_M, maxPoints = MAX_ROUTE_SAMPLES) {
  if (!routeCoordinates.length) {
    return [];
  }

  const resampled = [routeCoordinates[0]];

  for (let i = 0; i < routeCoordinates.length - 1; i += 1) {
    const [lat1, lon1] = routeCoordinates[i];
    const [lat2, lon2] = routeCoordinates[i + 1];
    const segmentLength = calculateDistance(lat1, lon1, lat2, lon2);
    const steps = Math.max(1, Math.ceil(segmentLength / spacingMeters));

    for (let step = 1; step <= steps; step += 1) {
      const fraction = step / steps;
      const point = interpolatePoint(lat1, lon1, lat2, lon2, fraction);
      const lastPoint = resampled[resampled.length - 1];
      if (point[0] === lastPoint[0] && point[1] === lastPoint[1]) {
        continue;
      }
      resampled.push(point);
      if (resampled.length >= maxPoints) {
        return resampled;
      }
    }
  }

  if (resampled.length > maxPoints) {
    const step = Math.ceil(resampled.length / maxPoints);
    return resampled.filter((_, index) => index % step === 0);
  }

  return resampled;
}

export function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlambda = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dphi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const METERS_PER_DEGREE_LAT = 111320;
const DEG_TO_RAD = Math.PI / 180;

function calculateLonDegreeDistance(lat) {
  return METERS_PER_DEGREE_LAT * Math.cos(lat * DEG_TO_RAD);
}

function getRouteBoundingBox(routeCoordinates = [], bufferMeters = 2000) {
  if (!routeCoordinates.length) {
    return null;
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const [lat, lon] of routeCoordinates) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  const centerLat = (minLat + maxLat) / 2;
  const latBuffer = bufferMeters / METERS_PER_DEGREE_LAT;
  const lonBuffer = bufferMeters / calculateLonDegreeDistance(centerLat);

  return {
    minLat: minLat - latBuffer,
    maxLat: maxLat + latBuffer,
    minLon: minLon - lonBuffer,
    maxLon: maxLon + lonBuffer,
  };
}

function isInBoundingBox(tower, box) {
  if (!box) return false;
  return (
    tower.lat >= box.minLat &&
    tower.lat <= box.maxLat &&
    tower.lon >= box.minLon &&
    tower.lon <= box.maxLon
  );
}

export async function getSignalStrength(userLat, userLon, tower, isp = "Airtel", weatherFactor = 1.0) {
  const distance = calculateDistance(userLat, userLon, tower.lat, tower.lon);
  const base = NETWORK_STRENGTH[tower.type] ?? 50;
  const decayFactor = DECAY_FACTORS[tower.type] ?? 1000;
  
  // Use tower.range to adjust effective decay factor if available
  const effectiveDecay = tower.range ? (decayFactor * (tower.range / 1000)) : decayFactor;
  
  const envFactor = await calculateEnvironmentFactor(userLat, userLon);
  const ispFactor = ISP_PREF[isp]?.[tower.type] ?? 0.8;
  return base * Math.exp(-distance / effectiveDecay) * envFactor * ispFactor * weatherFactor;
}

export async function getTotalSignal(userLat, userLon, towerList = null, isp = "Airtel", weatherFactor = 1.0) {
  // Fetch nearby towers from MongoDB if not provided
  const towers = towerList || await fetchNearbyTowers(userLat, userLon, 5000, 500);
  
  const latDelta = 4000 / METERS_PER_DEGREE_LAT;
  const lonDelta = 4000 / Math.max(1, calculateLonDegreeDistance(userLat));
  const signals = [];

  for (const tower of towers) {
    if (Math.abs(tower.lat - userLat) > latDelta || Math.abs(tower.lon - userLon) > lonDelta) {
      continue;
    }

    const distance = calculateDistance(userLat, userLon, tower.lat, tower.lon);
    if (distance > 4000) {
      continue;
    }
    const strength = await getSignalStrength(userLat, userLon, tower, isp, weatherFactor);
    signals.push(strength);
  }

  if (!signals.length) {
    return 0;
  }

  signals.sort((a, b) => b - a);
  const topSignals = signals.slice(0, 3);

  return topSignals.reduce((sum, value, index) => {
    const weight = index === 0 ? 1.0 : index === 1 ? 0.8 : 0.6;
    return sum + value * weight;
  }, 0);
}

export function classifySignal(signal) {
  // Raw signal thresholds for visual contrast
  if (signal > 40) {
    return "Strong";
  }
  if (signal > 12) {
    return "Medium";
  }
  if (signal > 2) {
    return "Weak";
  }
  return "No Coverage";
}

function getRouteCoverageStatuses(routeCoordinates = [], candidateTowers, isp = "Airtel", weatherFactor = 1.0) {
  // Returns promises that resolve to coverage status objects
  return routeCoordinates.map(([lat, lon]) => {
    return getTotalSignal(lat, lon, candidateTowers, isp, weatherFactor).then(signal => ({
      point: [lat, lon],
      signal,
      quality: classifySignal(signal),
    }));
  });
}

export async function estimateRouteCoverageByISP(routeCoordinates = [], isp = "Airtel", weatherFactor = 1.0) {
  if (!routeCoordinates.length) {
    return {
      coveragePercent: 0,
      quality: "No Coverage",
      label: "No coverage",
      qualityLabel: "No signal",
      breakdown: {
        strong: 0,
        medium: 0,
        weak: 0,
        none: 0,
      },
      weatherFactor,
    };
  }

  const candidateTowers = await fetchTowersForRoute(routeCoordinates, 2500, MAX_TOWER_FETCH_LIMIT);
  const sampledCoordinates = resampleRouteCoordinates(routeCoordinates, ROUTE_SAMPLE_SPACING_M, MAX_ROUTE_SAMPLES);
  const statusPromises = getRouteCoverageStatuses(sampledCoordinates, candidateTowers, isp, weatherFactor);
  const statuses = await Promise.all(statusPromises);

  const breakdown = {
    strong: 0,
    medium: 0,
    weak: 0,
    none: 0,
  };

  for (const status of statuses) {
    if (status.quality === "Strong") {
      breakdown.strong += 1;
    } else if (status.quality === "Medium") {
      breakdown.medium += 1;
    } else if (status.quality === "Weak") {
      breakdown.weak += 1;
    } else {
      breakdown.none += 1;
    }
  }

  const totalPoints = sampledCoordinates.length;
  const totalSignal = statuses.reduce((sum, status) => sum + status.signal, 0);
  const averageSignal = totalPoints ? totalSignal / totalPoints : 0;
  
  // Calculate realistic coverage using weighted contribution
  // Strong = 100%, Medium = 60%, Weak = 20%, No Coverage = 0%
  const weightedCoverage = (breakdown.strong * 100 + breakdown.medium * 60 + breakdown.weak * 20) / (totalPoints * 100);
  let coveragePercent = totalPoints ? Math.round(weightedCoverage * 100) : 0;

  const allWeakZones = buildWeakZones(sampledCoordinates, statuses);
  const weakZones = allWeakZones.filter((zone) => zone.length >= WEAK_ZONE_DISTANCE_M);
  const deadZones = weakZones.filter((zone) => zone.length >= DEAD_ZONE_DISTANCE_M);
  const deadZoneCount = deadZones.length;
  const weakPatchCount = weakZones.length;
  const longestDeadZone = deadZones.length ? Math.max(...deadZones.map((zone) => zone.length)) : 0;
  const disruptionSeverity = longestDeadZone >= 3000 ? "major" : "minor";

  let quality;
  let qualityLabel;
  if (coveragePercent >= 80) {
    quality = "Strong";
    qualityLabel = "Strong signal";
  } else if (coveragePercent >= 40) {
    quality = "Medium";
    qualityLabel = "Medium signal";
  } else if (coveragePercent > 0) {
    quality = "Weak";
    qualityLabel = "Weak signal";
  } else {
    quality = "No Coverage";
    qualityLabel = "No signal";
  }

  if (deadZoneCount > 0) {
    coveragePercent = Math.min(coveragePercent, 99);
  }

  return {
    coveragePercent,
    quality,
    label: coveragePercent > 0
      ? `${coveragePercent}% coverage`
      : breakdown.strong + breakdown.medium + breakdown.weak > 0
      ? "<10% coverage"
      : "No coverage",
    qualityLabel,
    breakdown,
    weakPatchCount,
    deadZoneCount,
    longestDeadZone,
    disruptionSeverity,
    statuses,
    weatherFactor,
  };
}

export async function estimateRouteCoveragesByISP(routeCoordinates = [], weatherFactor = 1.0) {
  const promises = ISPS.map(isp => 
    estimateRouteCoverageByISP(routeCoordinates, isp, weatherFactor).then(coverage => ({ isp, coverage }))
  );
  const results = await Promise.all(promises);
  return results.reduce((result, { isp, coverage }) => {
    result[isp] = coverage;
    return result;
  }, {});
}

function isWeakSignal(signal) {
  // Weak signal is anything below medium threshold (signal <= 10)
  return signal <= 10;
}

function buildWeakZones(routeCoordinates = [], statuses = []) {
  const zones = [];
  let currentZone = null;

  for (let i = 0; i < statuses.length; i += 1) {
    const status = statuses[i];
    const point = routeCoordinates[i];

    if (!status || !isWeakSignal(status.signal)) {
      if (currentZone) {
        zones.push(currentZone);
        currentZone = null;
      }
      continue;
    }

    if (!currentZone) {
      currentZone = {
        startIndex: i,
        endIndex: i,
        length: 0,
        points: [point],
      };
      continue;
    }

    const prevPoint = routeCoordinates[currentZone.endIndex];
    const distance = calculateDistance(prevPoint[0], prevPoint[1], point[0], point[1]);
    currentZone.length += distance;
    currentZone.endIndex = i;
    currentZone.points.push(point);
  }

  if (currentZone) {
    zones.push(currentZone);
  }

  return zones.map((zone) => {
    const centerIndex = Math.floor((zone.startIndex + zone.endIndex) / 2);
    return {
      ...zone,
      length: Math.min(zone.length, 5000),
      center: routeCoordinates[centerIndex],
    };
  });
}

export async function estimateRouteCoverage(routeCoordinates = [], weatherFactor = 1.0) {
  if (!routeCoordinates.length) {
    return {
      coveragePercent: 0,
      quality: "No Coverage",
      label: "No coverage",
      qualityLabel: "No signal",
      breakdown: {
        strong: 0,
        medium: 0,
        weak: 0,
        none: 0,
      },
      weatherFactor,
    };
  }

  const candidateTowers = await fetchTowersForRoute(routeCoordinates, 2500, MAX_TOWER_FETCH_LIMIT);
  const sampledCoordinates = resampleRouteCoordinates(routeCoordinates, ROUTE_SAMPLE_SPACING_M, MAX_ROUTE_SAMPLES);

  const statusPromises = sampledCoordinates.map(([lat, lon]) => {
    return getTotalSignal(lat, lon, candidateTowers, "Airtel", weatherFactor).then(signal => ({
      point: [lat, lon],
      signal,
      quality: classifySignal(signal),
    }));
  });

  const statuses = await Promise.all(statusPromises);

  const breakdown = {
    strong: 0,
    medium: 0,
    weak: 0,
    none: 0,
  };

  for (const status of statuses) {
    if (status.quality === "Strong") {
      breakdown.strong += 1;
    } else if (status.quality === "Medium") {
      breakdown.medium += 1;
    } else if (status.quality === "Weak") {
      breakdown.weak += 1;
    } else {
      breakdown.none += 1;
    }
  }

  const totalPoints = sampledCoordinates.length;
  const totalSignal = statuses.reduce((sum, status) => sum + status.signal, 0);
  const averageSignal = totalPoints ? totalSignal / totalPoints : 0;
  
  // Calculate realistic coverage using weighted contribution
  // Strong = 100%, Medium = 60%, Weak = 20%, No Coverage = 0%
  const weightedCoverage = (breakdown.strong * 100 + breakdown.medium * 60 + breakdown.weak * 20) / (totalPoints * 100);
  let coveragePercent = totalPoints ? Math.round(weightedCoverage * 100) : 0;

  const allWeakZones = buildWeakZones(sampledCoordinates, statuses);
  const weakZones = allWeakZones.filter((zone) => zone.length >= WEAK_ZONE_DISTANCE_M);
  const deadZones = weakZones.filter((zone) => zone.length >= DEAD_ZONE_DISTANCE_M);
  const deadZoneCount = deadZones.length;
  const weakPatchCount = weakZones.length;
  const longestDeadZone = deadZones.length ? Math.max(...deadZones.map((zone) => zone.length)) : 0;
  const disruptionSeverity = longestDeadZone >= 3000 ? "major" : "minor";

  if (deadZoneCount > 0) {
    coveragePercent = Math.min(coveragePercent, 99);
  }

  let quality = "Good";
  let qualityLabel = "Good connectivity (stable route)";

  if (deadZoneCount > 0) {
    quality = "Dead Zone";
    qualityLabel = deadZoneCount === 1
      ? `1 ${disruptionSeverity} disruption`
      : `${deadZoneCount} ${disruptionSeverity} disruptions`;
  } else if (coveragePercent === 0 && breakdown.strong + breakdown.medium + breakdown.weak > 0) {
    quality = "Very Poor";
    qualityLabel = "<10% coverage";
  } else if (weakPatchCount > 0) {
    quality = "Moderate";
    qualityLabel = "Moderate connectivity (weak patches)";
  } else if (coveragePercent === 0) {
    quality = "No Coverage";
    qualityLabel = "No connectivity";
  }

  return {
    coveragePercent,
    quality,
    label: coveragePercent > 0
      ? `${coveragePercent}% coverage`
      : breakdown.strong + breakdown.medium + breakdown.weak > 0
      ? "<10% coverage"
      : "No coverage",
    qualityLabel,
    breakdown,
    weakPatchCount,
    deadZoneCount,
    longestDeadZone,
    disruptionSeverity,
    weakZones,
    deadZones,
    statuses,
  };
}

function projectPointToSegment(lat, lon, lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const x = (lon - lon1) * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = lat - lat1;
  const dx = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * rad);
  const dy = lat2 - lat1;
  const segmentLength2 = dx * dx + dy * dy;

  if (segmentLength2 === 0) {
    return [lat1, lon1];
  }

  const t = Math.max(0, Math.min(1, (x * dx + y * dy) / segmentLength2));
  return [lat1 + t * dy, lon1 + t * dx / Math.cos(((lat1 + lat2) / 2) * rad)];
}

function getPointToRouteDistance(lat, lon, routeCoordinates) {
  if (!routeCoordinates.length) {
    return Infinity;
  }

  let minDistance = Infinity;

  for (let i = 0; i < routeCoordinates.length - 1; i += 1) {
    const [latA, lonA] = routeCoordinates[i];
    const [latB, lonB] = routeCoordinates[i + 1];
    const [closestLat, closestLon] = projectPointToSegment(lat, lon, latA, lonA, latB, lonB);
    const distance = calculateDistance(lat, lon, closestLat, closestLon);
    if (distance < minDistance) {
      minDistance = distance;
    }
  }

  if (routeCoordinates.length === 1) {
    const [latA, lonA] = routeCoordinates[0];
    minDistance = Math.min(minDistance, calculateDistance(lat, lon, latA, lonA));
  }

  return minDistance;
}

export async function getNearbyRouteTowers(routeCoordinates = [], thresholdMeters = 1000) {
  if (!routeCoordinates.length) {
    return [];
  }

  const allTowers = await fetchTowersForRoute(routeCoordinates, thresholdMeters + 1500, MAX_TOWER_FETCH_LIMIT);
  const routeBox = getRouteBoundingBox(routeCoordinates, thresholdMeters);
  return allTowers.filter((tower) => {
    if (!isInBoundingBox(tower, routeBox)) {
      return false;
    }
    const distance = getPointToRouteDistance(tower.lat, tower.lon, routeCoordinates);
    return distance <= thresholdMeters;
  });
}
