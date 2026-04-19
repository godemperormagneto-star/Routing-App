const ROUTING_BACKEND = "http://localhost:5000/route";

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians) {
  return (radians * 180) / Math.PI;
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const dphi = toRadians(lat2 - lat1);
  const dlambda = toRadians(lon2 - lon1);
  const a = Math.sin(dphi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function destinationPoint([lat, lon], bearing, distance) {
  const R = 6371000;
  const angularDistance = distance / R;
  const bearingRad = toRadians(bearing);
  const phi1 = toRadians(lat);
  const lambda1 = toRadians(lon);

  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(angularDistance) +
      Math.cos(phi1) * Math.sin(angularDistance) * Math.cos(bearingRad)
  );

  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(phi1),
      Math.cos(angularDistance) - Math.sin(phi1) * Math.sin(phi2)
    );

  return [toDegrees(phi2), toDegrees(lambda2)];
}

function getPointAtFraction(routeCoords, fraction) {
  if (!routeCoords.length) return null;
  const target = Math.max(0, Math.min(1, fraction));
  let accumulated = 0;
  let total = 0;

  for (let i = 0; i < routeCoords.length - 1; i += 1) {
    total += calculateDistance(...routeCoords[i], ...routeCoords[i + 1]);
  }

  const targetDistance = total * target;

  for (let i = 0; i < routeCoords.length - 1; i += 1) {
    const [lat1, lon1] = routeCoords[i];
    const [lat2, lon2] = routeCoords[i + 1];
    const segment = calculateDistance(lat1, lon1, lat2, lon2);
    if (accumulated + segment >= targetDistance) {
      const remaining = targetDistance - accumulated;
      const ratio = segment === 0 ? 0 : remaining / segment;
      return [lat1 + (lat2 - lat1) * ratio, lon1 + (lon2 - lon1) * ratio];
    }
    accumulated += segment;
  }

  return routeCoords[routeCoords.length - 1];
}

async function fetchRouteFromBackend(start, end) {
  const startParam = `${start[0]},${start[1]}`;
  const endParam = `${end[0]},${end[1]}`;
  const url = `${ROUTING_BACKEND}?start=${encodeURIComponent(startParam)}&end=${encodeURIComponent(endParam)}&alternatives=true&overview=full&geometries=geojson`;
  const response = await fetch(url, { cache: "no-store" });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Routing backend error: ${response.status} ${text}`);
  }

  const data = await response.json();

  if (!data.routes || data.routes.length === 0) {
    throw new Error("No route found from routing backend.");
  }

  return data.routes.map((route) => ({
    coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distance: route.distance,
    duration: route.duration,
    summary: route.legs?.[0]?.summary || "",
  }));
}

async function fetchRouteWithWaypoints(points) {
  const encodedPoints = points.map(([lat, lon]) => `${lat},${lon}`).join(";");
  const url = `${ROUTING_BACKEND}?start=${encodeURIComponent(points[0].join(","))}&end=${encodeURIComponent(points[points.length - 1].join(","))}&alternatives=false&overview=full&geometries=geojson`;
  const response = await fetch(`${url}&coordinates=${encodeURIComponent(encodedPoints)}`, { cache: "no-store" });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Routing backend error: ${response.status} ${text}`);
  }

  const data = await response.json();

  if (!data.routes || data.routes.length === 0) {
    throw new Error("No route found from routing backend.");
  }

  const route = data.routes[0];
  return {
    coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distance: route.distance,
    duration: route.duration,
    summary: route.legs?.[0]?.summary || "",
  };
}

function isDistinctRoute(existingRoutes, candidate) {
  const threshold = 0.05;
  return !existingRoutes.some((route) => {
    const distDiff = Math.abs(route.distance - candidate.distance) / Math.max(route.distance, candidate.distance);
    return distDiff < threshold;
  });
}

function routeCandidates(baseRoute) {
  const totalDistance = baseRoute.distance;
  const offsetMeters = Math.max(2000, Math.min(5000, totalDistance * 0.08));
  const midPoint = getPointAtFraction(baseRoute.coordinates, 0.35);
  const secondPoint = getPointAtFraction(baseRoute.coordinates, 0.65);

  if (!midPoint || !secondPoint) return [];

  return [
    destinationPoint(midPoint, 45, offsetMeters),
    destinationPoint(midPoint, 315, offsetMeters),
    destinationPoint(secondPoint, 135, offsetMeters),
    destinationPoint(secondPoint, 225, offsetMeters),
  ];
}

export async function fetchRoute(start, end) {
  if (!start || !end) {
    throw new Error("Start and destination coordinates are required.");
  }

  return await fetchRouteFromBackend(start, end);
}

export async function fetchRoutesWithVariants(start, end) {
  const baseRoutes = await fetchRoute(start, end);
  if (!baseRoutes.length) return [];

  const bestRoute = baseRoutes[0];
  const maxDistance = bestRoute.distance * 1.25;
  const candidates = routeCandidates(bestRoute);
  const routes = [...baseRoutes];

  for (const waypoint of candidates) {
    try {
      const variant = await fetchRouteWithWaypoints([start, waypoint, end]);
      if (variant.distance <= maxDistance && isDistinctRoute(routes, variant)) {
        routes.push(variant);
      }
    } catch {
      // ignore failed variant generation
    }

    if (routes.length >= 5) break;
  }

  return routes.sort((a, b) => a.distance - b.distance);
}
