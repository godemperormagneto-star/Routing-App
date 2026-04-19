import { estimateRouteCoverage, estimateRouteCoveragesByISP } from "../services/connectivity";
import { getWeatherFactorForRoute, getWeatherImpactDescription, getWeatherEmoji } from "../services/weather";
import { getTrafficFactorForRoute, adjustDurationForTraffic, getTrafficImpactDescription, getTrafficEmoji, calculateRouteScore } from "../services/traffic";
import { useState } from "react";
import { fetchRoutesWithVariants } from "../services/routing";

function filterUnrealisticRoutes(routesWithCoverage) {
  if (routesWithCoverage.length <= 1) return routesWithCoverage;

  // Sort by distance to find the shortest
  const sorted = [...routesWithCoverage].sort((a, b) => a.distance - b.distance);
  const shortestDistance = sorted[0].distance;
  const filtered = [sorted[0]];
  
  // For each route, only keep it if it offers meaningful improvement
  for (let i = 1; i < sorted.length; i += 1) {
    const route = sorted[i];
    const coverage = route.coverage?.coveragePercent || 0;
    const distanceRatio = route.distance / shortestDistance;

    // Check if this route is worth keeping
    let shouldKeep = false;

    // Keep if it's not significantly longer (within 15% of shortest)
    if (distanceRatio <= 1.15) {
      shouldKeep = true;
    } else {
      // If it IS longer, check if it has meaningfully better coverage (>15% improvement)
      const bestCoverageInFiltered = Math.max(...filtered.map((r) => r.coverage?.coveragePercent || 0));
      if (coverage > bestCoverageInFiltered + 15) {
        shouldKeep = true;
      }
    }

    if (shouldKeep) {
      filtered.push(route);
    }
  }

  return filtered.sort((a, b) => {
  const aScore = a.distance - ((a.networkScore || 0) * 5000);
  const bScore = b.distance - ((b.networkScore || 0) * 5000);

  return aScore - bScore;
});
}

function useRoute() {
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchRoutes = async (userLocation, destination) => {
    if (!userLocation || !destination) {
      throw new Error("Start and destination coordinates are required.");
    }

    setLoading(true);
    setError(null);

    try {
      const result = await fetchRoutesWithVariants(userLocation, destination);
      const currentHour = new Date().getHours();
      const weatherFactorGlobal = await getWeatherFactorForRoute([userLocation]);

      const routesWithCoverage = await Promise.all(result.map(async (route) => {
        // Fetch weather impact for this route
        const weatherFactor = weatherFactorGlobal;
        const weatherDesc = getWeatherImpactDescription(weatherFactor);
        const weatherEmoji = getWeatherEmoji(weatherFactor);

        // Calculate traffic impact
        const trafficFactor = getTrafficFactorForRoute(route.coordinates, currentHour);
        const adjustedDuration = adjustDurationForTraffic(route.duration, trafficFactor);
        const trafficDesc = getTrafficImpactDescription(trafficFactor, route.duration, adjustedDuration);
        const trafficEmoji = getTrafficEmoji(trafficFactor);

        // Estimate coverage with weather impact (now async)
        const coverages = await estimateRouteCoveragesByISP(route.coordinates, weatherFactor);
        const coverage = coverages.Airtel || await estimateRouteCoverage(route.coordinates, weatherFactor);
        const networkScore = (coverage.coveragePercent || 0) / 100;

        // Calculate overall route score
        const reliabilityPercent = coverage.coveragePercent || 0; // Simplified
        const routeScore = calculateRouteScore(coverage.coveragePercent || 0, adjustedDuration, reliabilityPercent);

        return {
          ...route,
          coverage,
          coverages,
          networkScore,
          weatherFactor,
          weatherDesc,
          weatherEmoji,
          trafficFactor,
          adjustedDuration,
          trafficDesc,
          trafficEmoji,
          routeScore,
        };
      }));

      // Filter out unrealistic routes (long with poor coverage)
      const filteredRoutes = filterUnrealisticRoutes(routesWithCoverage);

      setRoutes(filteredRoutes);
      return filteredRoutes;
    } catch (routeError) {
      setError(routeError.message || "Unable to calculate routes.");
      setRoutes([]);
      return [];
    } finally {
      setLoading(false);
    }
  };

  const clearRoutes = () => {
    setRoutes([]);
    setError(null);
  };

  return { routes, loading, error, fetchRoutes, clearRoutes, setRoutes };
}

export default useRoute;
