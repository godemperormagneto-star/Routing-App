import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents, Polyline } from "react-leaflet";
import UserMarker from "./UserMarker";
import DestinationMarker from "./DestinationMarker";
import TowerMarker from "./TowerMarker";
import { getNearbyRouteTowers } from "../../services/connectivity";

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlambda = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dphi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getDivergingSegment(mainRoute = [], suggestedRoute = [], currentIndex = 0) {
  if (!mainRoute?.length || !suggestedRoute?.length) return null;

  const mainRemaining = mainRoute.slice(currentIndex);
  const isOnMain = (point) =>
    mainRemaining.some((mainPoint) => calculateDistance(point[0], point[1], mainPoint[0], mainPoint[1]) < 40);

  let start = 0;
  while (start < suggestedRoute.length && isOnMain(suggestedRoute[start])) {
    start += 1;
  }

  if (start >= suggestedRoute.length) return null;

  let end = start;
  while (end < suggestedRoute.length && !isOnMain(suggestedRoute[end])) {
    end += 1;
  }

  return suggestedRoute.slice(start, end + 1);
}

function ClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      onMapClick([e.latlng.lat, e.latlng.lng]);
    },
  });

  return null;
}

function ManualNavigationHandler({ onManualInteraction, navStarted, followMode }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !navStarted || !followMode) return;

    const disableFollow = () => {
      onManualInteraction();
    };

    map.on("movestart", disableFollow);
    map.on("zoomstart", disableFollow);
    map.on("dragstart", disableFollow);
    map.on("touchstart", disableFollow);
    map.on("wheel", disableFollow);

    return () => {
      map.off("movestart", disableFollow);
      map.off("zoomstart", disableFollow);
      map.off("dragstart", disableFollow);
      map.off("touchstart", disableFollow);
      map.off("wheel", disableFollow);
    };
  }, [map, navStarted, followMode, onManualInteraction]);

  return null;
}

function MapFollower({ userLocation, navStarted, followMode }) {
  const map = useMap();

  useEffect(() => {
    if (!navStarted || !userLocation) return;
    
    // Initial zoom to user location with reasonable zoom level
    map.flyTo(userLocation, 19, {
      duration: 1.5,
    });
  }, [map, navStarted]);

  // Recenter every 2 seconds during navigation, regardless of manual interaction
  useEffect(() => {
    if (!navStarted || !userLocation) return;
    
    // Set immediately first
    map.setView(userLocation, 19, {
      animate: true,
      duration: 0.3,
    });
    
    // Then every 2 seconds
    const interval = setInterval(() => {
      map.setView(userLocation, 19, {
        animate: true,
        duration: 0.3,
      });
    }, 2000);

    return () => clearInterval(interval);
  }, [map, userLocation, navStarted]);

  return null;
}

function MapView({ userLocation, destination, routeCoords, routeCoverage, suggestedRouteCoords, setDestination, navStarted, followMode, onManualInteraction, onRecenter, currentIndex = 0 }) {
  const [initialCenter, setInitialCenter] = useState(userLocation || [20, 0]);
  const [initialZoom, setInitialZoom] = useState(userLocation ? 13 : 2);
  const [visibleTowers, setVisibleTowers] = useState([]);

  // Fetch nearby towers when route changes
  useEffect(() => {
    if (routeCoords) {
      getNearbyRouteTowers(routeCoords, 1000).then(towers => {
        setVisibleTowers(towers || []);
      }).catch(error => {
        console.error('Failed to fetch nearby towers:', error);
        setVisibleTowers([]);
      });
    } else {
      setVisibleTowers([]);
    }
  }, [routeCoords]);

  const routeStatusSegments = useMemo(() => {
    const statuses = routeCoverage?.statuses;
    const fullRoute = routeCoords;
    
    if (!statuses || statuses.length < 2 || !fullRoute || fullRoute.length < 2) {
      return [];
    }

    // Map each full route point to nearest sampled coverage
    const pointQualityMap = fullRoute.map(point => {
      let nearestStatus = statuses[0];
      let minDist = Infinity;
      
      for (const status of statuses) {
        const dist = Math.pow(point[0] - status.point[0], 2) + Math.pow(point[1] - status.point[1], 2);
        if (dist < minDist) {
          minDist = dist;
          nearestStatus = status;
        }
      }
      return nearestStatus.quality;
    });

    // Build segments from full route based on quality grouping
    const segments = [];
    let currentSegment = {
      quality: pointQualityMap[0],
      positions: [fullRoute[0]],
      startIndex: 0,
    };

    for (let i = 1; i < fullRoute.length; i += 1) {
      const quality = pointQualityMap[i];
      if (quality === currentSegment.quality) {
        currentSegment.positions.push(fullRoute[i]);
      } else {
        segments.push(currentSegment);
        currentSegment = {
          quality,
          positions: [fullRoute[i]],
          startIndex: i,
        };
      }
    }

    segments.push(currentSegment);
    return segments;
  }, [routeCoverage, routeCoords]);

  const routeQualityColor = useMemo(() => {
    const quality = routeCoverage?.quality;
    if (quality === "Strong") return "#22c55e";
    if (quality === "Medium") return "#eab308";
    if (quality === "Weak") return "#f97316";
    return "#ef4444";
  }, [routeCoverage]);

  const divergingRouteSegment = useMemo(() => getDivergingSegment(routeCoords, suggestedRouteCoords, currentIndex), [routeCoords, suggestedRouteCoords, currentIndex]);

  useEffect(() => {
    if (!userLocation) return;
    if (initialCenter[0] === 20 && initialCenter[1] === 0) {
      setInitialCenter(userLocation);
      setInitialZoom(13);
    }
  }, [userLocation, initialCenter]);

  return (
    <div className="map-wrapper">
      <MapContainer
        center={initialCenter}
        zoom={initialZoom}
        preferCanvas={true}
        style={{ height: "100vh", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://carto.com/attributions">CARTO</a> &copy; OpenStreetMap contributors'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          maxZoom={19}
          keepBuffer={3}
          updateWhenIdle={true}
          updateWhenZooming={false}
        />

        <ClickHandler onMapClick={setDestination} />
        <ManualNavigationHandler onManualInteraction={onManualInteraction} navStarted={navStarted} followMode={followMode} />
        <MapFollower userLocation={userLocation} navStarted={navStarted} followMode={followMode} />

        {userLocation && <UserMarker position={userLocation} />}
        {destination && <DestinationMarker position={destination} />}

        {/* Recommended diverging route preview */}
        {divergingRouteSegment && divergingRouteSegment.length > 1 && (
          <Polyline
            positions={divergingRouteSegment}
            pathOptions={{ color: "#9ca3af", weight: 6, opacity: 0.35, dashArray: "8,12" }}
          />
        )}

        {/* Base route line using overall route quality so the full route is always visible */}
        {routeCoords && routeCoords.length > 1 && (
          <Polyline
            positions={routeCoords}
            pathOptions={{ color: routeQualityColor, weight: 8, opacity: 0.55, lineCap: "round" }}
          />
        )}

        {/* 🟢 COVERAGE OVERLAY */}
        {routeStatusSegments.length > 0 &&
          routeStatusSegments
            .map((segment, index) => {
              const color =
                segment.quality === "No Coverage"
                  ? "#ef4444"
                  : segment.quality === "Weak"
                  ? "#f97316"
                  : segment.quality === "Medium"
                  ? "#eab308"
                  : segment.quality === "Strong"
                  ? "#22c55e"
                  : "#ef4444"; // Default to red for unknown or bad coverage

              return (
                <Polyline
                  key={`route-status-${index}`}
                  positions={segment.positions}
                  pathOptions={{ color, weight: 6, opacity: 0.9 }}
                />
              );
            })}

        {visibleTowers.map((tower, index) => (
          <TowerMarker key={`${tower.lat}-${tower.lon}-${index}`} tower={tower} />
        ))}
      </MapContainer>

      <div className="coverage-legend">
        <div className="coverage-legend__item">
          <span className="coverage-legend__swatch swatch-strong" /> Strong Signal
        </div>
        <div className="coverage-legend__item">
          <span className="coverage-legend__swatch swatch-medium" /> Medium Signal
        </div>
        <div className="coverage-legend__item">
          <span className="coverage-legend__swatch swatch-weak" /> Weak Signal 
        </div>
        <div className="coverage-legend__item">
          <span className="coverage-legend__swatch swatch-dead" /> Major disruption (No/ Very weak signal)
        </div>
      </div>

      {navStarted && !followMode && userLocation && (
        <button className="recenter-button" type="button" onClick={onRecenter}>
          Recenter
        </button>
      )}
    </div>
  );
}

export default MapView;