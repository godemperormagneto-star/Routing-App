/**
 * Precomputed environment classification based on geographic coordinates
 * Returns environment factors for signal propagation calculations
 */

/**
 * Get environment factor based on lat/lon coordinates
 * Lower values = worse signal attenuation (urban areas)
 * Higher values = better signal propagation (rural areas)
 */
export function getEnvironmentFactor(lat, lon) {
  // Dense urban area (Bangalore city center)
  if (lat > 12.955 && lat < 12.965 && lon > 77.575 && lon < 77.585) {
    return 0.3; // dense urban
  }

  // Suburban area
  if (lat > 12.965 && lat < 12.975) {
    return 0.6; // suburban
  }

  // Rural areas (default)
  return 1.0; // rural
}

/**
 * Get decay factor adjustment based on environment
 * Higher decay = signal attenuates faster = urban with buildings
 * Lower decay = signal travels further = rural/open area
 */
export function getEnvironmentDecayMultiplier(environmentFactor) {
  // Multiplier ranges from 0.6 (rural, signal travels far) to 1.5 (urban, signal blocked)
  // Formula: scales from 0.6 to 1.5 based on environment factor
  return 0.6 + (1 - environmentFactor) * 0.9;
}

/**
 * Get base signal strength adjustment based on environment
 * Urban areas with buildings may have slightly lower base strength
 */
export function getEnvironmentBaseMultiplier(environmentFactor) {
  // Base multiplier ranges from 1.0 (rural, clear signal) to 0.85 (urban, obstacles)
  return 1.0 - (1 - environmentFactor) * 0.15;
}

/**
 * Get adjusted network config based on environment
 * This modifies the base NETWORK_CONFIG from signal_model
 */
export function getAdjustedNetworkConfig(baseConfig, environmentFactor) {
  const decayMultiplier = getEnvironmentDecayMultiplier(environmentFactor);
  const baseMultiplier = getEnvironmentBaseMultiplier(environmentFactor);

  const adjusted = {};

  for (const [networkType, config] of Object.entries(baseConfig)) {
    adjusted[networkType] = {
      base: Math.round(config.base * baseMultiplier),
      decay: Math.round(config.decay * decayMultiplier)
    };
  }

  return adjusted;
}

/**
 * Legacy function for backward compatibility
 * Returns a mock environment object
 */
export async function getEnvironmentAtLocation(lat, lon) {
  const factor = getEnvironmentFactor(lat, lon);

  return {
    buildingDensity: factor < 0.5 ? "VERY_DENSE" : factor < 0.8 ? "MODERATE" : "RURAL",
    buildingDensityValue: factor * 100,
    urbanScore: 1 - factor,
    landUse: "UNKNOWN",
    classification: factor < 0.5 ? "URBAN" : factor < 0.8 ? "SUBURBAN" : "RURAL",
    confidence: 1.0,
    location: "Precomputed"
  };
}

/**
 * Batch query for multiple points (returns factors for each coordinate)
 */
export async function getEnvironmentForRoute(coordinates) {
  return coordinates.map(([lat, lon]) => getEnvironmentFactor(lat, lon));
}

/**
 * Debug/monitoring functions
 */
export function getOSMDebugInfo() {
  return {
    mode: "precomputed",
    description: "Using hardcoded environment factors based on lat/lon coordinates"
  };
}

export function clearOSMCache() {
  // No-op for precomputed mode
  console.log("✅ Precomputed environment mode - no cache to clear");
}

export function resetOSMFailureCount() {
  // No-op for precomputed mode
  console.log("✅ Precomputed environment mode - no failures to reset");
}

export default {
  getEnvironmentFactor,
  getEnvironmentAtLocation,
  getAdjustedNetworkConfig,
  getEnvironmentDecayMultiplier,
  getEnvironmentBaseMultiplier,
  getEnvironmentForRoute,
  getOSMDebugInfo,
  clearOSMCache,
  resetOSMFailureCount
};
