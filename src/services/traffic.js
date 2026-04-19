/**
 * Traffic service: simple zone-based traffic modeling for Bangalore
 * Affects route duration but not signal strength
 */

// Traffic zones for Bangalore (approximate bounding boxes)
// Based on general traffic patterns: city center = high, outskirts = low
export const TRAFFIC_ZONES = [
  // High traffic: Central Bangalore (MG Road, Brigade Road area)
  {
    lat_min: 12.97,
    lat_max: 12.99,
    lon_min: 77.59,
    lon_max: 77.62,
    type: "high",
    description: "Central Bangalore (high traffic)"
  },
  // Medium traffic: Residential areas and ring roads
  {
    lat_min: 12.90,
    lat_max: 13.00,
    lon_min: 77.55,
    lon_max: 77.70,
    type: "medium",
    description: "Bangalore city area (medium traffic)"
  },
  // Low traffic: Outskirts and highways
  {
    lat_min: 12.85,
    lat_max: 13.10,
    lon_min: 77.40,
    lon_max: 77.80,
    type: "low",
    description: "Bangalore outskirts (low traffic)"
  }
];

/**
 * Get traffic intensity factor based on time of day
 * Returns multiplier for route duration (1.0 = no traffic, 1.5 = heavy traffic)
 */
export function getTimeBasedTrafficFactor(hour = new Date().getHours()) {
  if ((hour >= 8 && hour <= 11) || (hour >= 17 && hour <= 20)) {
    return 1.5; // Peak hours: 8-11 AM, 5-8 PM
  } else if (hour >= 12 && hour <= 16) {
    return 1.2; // Moderate: 12-4 PM
  } else {
    return 1.0; // Off-peak: 12 AM-7 AM, 9 PM-11 PM
  }
}

/**
 * Check if a coordinate is within a traffic zone
 */
function isInTrafficZone(lat, lon, zone) {
  return lat >= zone.lat_min && lat <= zone.lat_max &&
         lon >= zone.lon_min && lon <= zone.lon_max;
}

/**
 * Get traffic type for a location (high/medium/low)
 */
export function getTrafficTypeForLocation(lat, lon) {
  // Check zones in order: high first, then medium, then low
  for (const zone of TRAFFIC_ZONES) {
    if (isInTrafficZone(lat, lon, zone)) {
      return zone.type;
    }
  }
  return "low"; // Default to low traffic for areas outside defined zones
}

/**
 * Calculate traffic factor for a route based on sampled waypoints
 * Returns average traffic multiplier across the route
 */
export function getTrafficFactorForRoute(routeCoordinates = [], currentHour = new Date().getHours()) {
  if (!routeCoordinates.length) return 1.0;

  const timeFactor = getTimeBasedTrafficFactor(currentHour);

  // Sample waypoints: start, middle, and end
  const sampleIndices = [
    0,
    Math.floor(routeCoordinates.length / 3),
    Math.floor((routeCoordinates.length * 2) / 3),
    routeCoordinates.length - 1,
  ];
  const uniqueIndices = [...new Set(sampleIndices)].filter((i) => i < routeCoordinates.length);

  const trafficTypes = uniqueIndices.map((i) => {
    const [lat, lon] = routeCoordinates[i];
    return getTrafficTypeForLocation(lat, lon);
  });

  // Calculate average traffic intensity
  const typeWeights = { high: 1.3, medium: 1.15, low: 1.0 };
  const weights = trafficTypes.map(type => typeWeights[type] || 1.0);
  const averageWeight = weights.reduce((a, b) => a + b, 0) / weights.length;

  // Combine time and location factors
  return timeFactor * averageWeight;
}

/**
 * Apply traffic factor to route duration
 */
export function adjustDurationForTraffic(baseDuration, trafficFactor) {
  return Math.round(baseDuration * trafficFactor);
}

/**
 * Get traffic impact description for UI
 */
export function getTrafficImpactDescription(trafficFactor, baseDuration, adjustedDuration) {
  const delayMinutes = Math.round((adjustedDuration - baseDuration) / 60);

  if (delayMinutes <= 0) return "No traffic delay";
  if (delayMinutes <= 5) return `Light traffic → +${delayMinutes} min`;
  if (delayMinutes <= 15) return `Moderate traffic → +${delayMinutes} min`;
  return `Heavy traffic → +${delayMinutes} min`;
}

/**
 * Get traffic emoji for quick visual indication
 */
export function getTrafficEmoji(trafficFactor) {
  if (trafficFactor <= 1.1) return "🟢"; // Light
  if (trafficFactor <= 1.3) return "🟡"; // Moderate
  return "🔴"; // Heavy
}

/**
 * Calculate route score including traffic impact
 * score = (coverage * 0.4) + (speed * 0.3) + (reliability * 0.3)
 * where speed = 1 / adjusted_duration (higher is better)
 */
export function calculateRouteScore(coveragePercent, adjustedDuration, reliabilityPercent) {
  const coverageScore = (coveragePercent / 100) * 0.4;
  const speedScore = (1 / Math.max(adjustedDuration, 1)) * 100000 * 0.3; // Normalize speed
  const reliabilityScore = (reliabilityPercent / 100) * 0.3;

  return coverageScore + speedScore + reliabilityScore;
}