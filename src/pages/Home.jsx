import { generateExplanation } from "../utils/explainRoute";
import { useEffect, useState } from "react";
import MapView from "../components/Map/MapView";
import DestinationInput from "../components/Controls/DestinationInput";
import StartButton from "../components/Controls/StartButton";
import Loader from "../components/UI/Loader";
import ErrorBanner from "../components/UI/ErrorBanner";
import RouteInfo from "../components/RouteInfo";
import RouteOptions from "../components/UI/RouteOptions";
import useGeolocation from "../hooks/useGeolocation";
import useRoute from "../hooks/useRoute";
import { geocodeAddress } from "../services/geocoding";
import { ISPS } from "../services/connectivity";
import { calculateConfidence } from "../utils/confidenceScore";

function parseLatLng(value) {
  const parts = value.split(",").map((part) => Number(part.trim()));
  if (parts.length === 2 && parts.every((item) => Number.isFinite(item))) {
    return [parts[0], parts[1]];
  }
  return null;
}

function getRouteReliability(route, selectedISP = "Airtel") {
  const coverage = route.coverages?.[selectedISP] ?? route.coverage;
  return calculateConfidence({ coverage });
}

function getRouteCoveragePercent(route, selectedISP = "Airtel") {
  return route.coverages?.[selectedISP]?.coveragePercent ?? route.coverage?.coveragePercent ?? 0;
}

function getRecommendedRouteIndex(routes = [], mode = "balanced", selectedISP = "Airtel") {
  if (!routes.length) return null;

  const augmentedRoutes = routes.map((route, index) => {
    const coveragePercent = getRouteCoveragePercent(route, selectedISP);
    const adjustedDuration = route.adjustedDuration || route.duration || 0;
    const reliability = getRouteReliability(route, selectedISP);
    return {
      index,
      coveragePercent,
      adjustedDuration,
      reliability,
    };
  });

  if (mode === "fastest") {
    augmentedRoutes.sort((a, b) => {
      if (a.adjustedDuration !== b.adjustedDuration) {
        return a.adjustedDuration - b.adjustedDuration;
      }
      return b.coveragePercent - a.coveragePercent;
    });
    return augmentedRoutes[0].index;
  }

  if (mode === "coverage") {
    augmentedRoutes.sort((a, b) => {
      if (a.coveragePercent !== b.coveragePercent) {
        return b.coveragePercent - a.coveragePercent;
      }
      return a.adjustedDuration - b.adjustedDuration;
    });
    return augmentedRoutes[0].index;
  }

  // Balanced: prioritize reliability, then coverage, then duration
  augmentedRoutes.sort((a, b) => {
    if (a.reliability !== b.reliability) {
      return b.reliability - a.reliability;
    }
    if (a.coveragePercent !== b.coveragePercent) {
      return b.coveragePercent - a.coveragePercent;
    }
    return a.adjustedDuration - b.adjustedDuration;
  });

  return augmentedRoutes[0].index;
}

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

function snapToRoute(lat, lon, routePoints) {
  let closest = 0;
  let minDist = Infinity;
  routePoints.forEach((p, i) => {
    const d = calculateDistance(lat, lon, p[0], p[1]);
    if (d < minDist) {
      minDist = d;
      closest = i;
    }
  });
  return closest;
}

function getRouteImprovement(current, alternative, selectedISP = "Airtel") {
  if (!current || !alternative) return null;

  const currentCoverage = current.coverages?.[selectedISP]?.coveragePercent ?? current.coverage?.coveragePercent ?? 0;
  const alternativeCoverage = alternative.coverages?.[selectedISP]?.coveragePercent ?? alternative.coverage?.coveragePercent ?? 0;

  const coverageGain = alternativeCoverage - currentCoverage;
  const currentDuration = current.adjustedDuration || current.duration || 0;
  const alternativeDuration = alternative.adjustedDuration || alternative.duration || 0;
  const timeDiff = alternativeDuration - currentDuration;
  const distanceDiff = (alternative.distance || 0) - (current.distance || 0);

  return {
    coverageGain,
    timeDiff,
    distanceDiff,
  };
}

function getDistanceAlongRoute(route, startIndex, endIndex) {
let dist = 0;
for (let i = startIndex + 1; i <= endIndex; i++) {
dist += calculateDistance(...route[i - 1], ...route[i]);
}
return dist;
}

function Home() {
  const [destination, setDestination] = useState(null);
  const [destinationLabel, setDestinationLabel] = useState("");
  const [stage, setStage] = useState("landing");
  const [selectDestinationOnMap, setSelectDestinationOnMap] = useState(false);
  const [navStarted, setNavStarted] = useState(false);
  const [followMode, setFollowMode] = useState(false);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(null);
  const [mode, setMode] = useState("balanced");
  const [selectedISP, setSelectedISP] = useState("Airtel");
  const [searchError, setSearchError] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [rerouteAlert, setRerouteAlert] = useState(null);
  const [ignoredReroutes, setIgnoredReroutes] = useState(new Set());
  const [simulatedLocation, setSimulatedLocation] = useState(null);
  const [simulationMode, setSimulationMode] = useState(false);

  const { location, error: geoError } = useGeolocation();
  const { routes, loading, error: routeError, fetchRoutes, clearRoutes } = useRoute();
  const selectedRoute = selectedRouteIndex !== null ? routes[selectedRouteIndex] : null;

  // Now use the functions
  const recommendedIndex = getRecommendedRouteIndex(routes, mode, selectedISP);
  // Show the diverging segment of the recommended route if user hasn't selected it
  const alternativeRoute = (recommendedIndex >= 0 && selectedRouteIndex !== recommendedIndex) ? routes[recommendedIndex] : null;
  const suggestedRouteCoords = alternativeRoute?.coordinates ?? null;
  useEffect(() => {
    // Simple check: are we running nav/sim with a non-recommended route selected?
    const isRunning = navStarted || simulationMode;
    const isNonRecommended = selectedRouteIndex !== null && selectedRouteIndex !== recommendedIndex && recommendedIndex !== null;
    
    console.log("=== ROUTE ALERT EFFECT ===");
    console.log({ 
      isRunning, 
      isNonRecommended, 
      selectedRouteIndex, 
      recommendedIndex,
      routes: routes.length,
      currentIndex,
      navStarted,
      simulationMode
    });

    if (!isRunning || !isNonRecommended || !selectedRoute || routes.length < 2) {
      console.log("Early return: conditions not met");
      return;
    }

    console.log("Starting divergence check interval...");

    const interval = setInterval(() => {
      const currentLocation = simulationMode ? simulatedLocation : location;
      if (!currentLocation) {
        console.log("No current location");
        return;
      }

      const recommendedRoute = routes[recommendedIndex];
      if (!recommendedRoute) {
        console.log("No recommended route");
        return;
      }

      const currentRoute = selectedRoute;

      if (rerouteAlert && rerouteAlert.betterRouteIndex === recommendedIndex) {
        console.log("Alert already shown");
        return;
      }

      const recommendedCoords = recommendedRoute.coordinates;
      const currentCoords = currentRoute.coordinates;

      const isOnRecommended = (point) =>
        recommendedCoords.some(
          (recPoint) => calculateDistance(point[0], point[1], recPoint[0], recPoint[1]) < 80
        );

      let divergenceIndex = -1;
      let consecutiveMismatch = 0;
      for (let i = currentIndex; i < currentCoords.length; i += 1) {
        if (!isOnRecommended(currentCoords[i])) {
          consecutiveMismatch += 1;
          if (consecutiveMismatch >= 2) {
            divergenceIndex = Math.max(currentIndex, i - 1);
            break;
          }
        } else {
          consecutiveMismatch = 0;
        }
      }

      if (divergenceIndex < 0) {
        console.log("No divergence found yet");
        return;
      }

      if (divergenceIndex < currentIndex) {
        console.log("Divergence already passed or invalid", { divergenceIndex, currentIndex });
        return;
      }

      const distanceToDivergence = getDistanceAlongRoute(
        currentCoords,
        currentIndex,
        divergenceIndex
      );

      const distanceInKm = (distanceToDivergence / 1000).toFixed(2);
      console.log("Distance to divergence:", {
        distanceInMeters: distanceToDivergence,
        distanceInKm,
        currentIndex,
        divergenceIndex,
      });

      if (distanceToDivergence < 0 || distanceToDivergence > 5000) {
        console.log("Divergence too far or invalid", { distanceToDivergence });
        return;
      }

      const improvement = getRouteImprovement(currentRoute, recommendedRoute, selectedISP);
      console.log("✅ SHOWING NOTIFICATION", { distanceToDivergence, improvement, currentIndex, divergenceIndex, selectedISP });
      
      // Skip if this route has been ignored
      if (ignoredReroutes.has(recommendedIndex)) {
        console.log("Route already ignored by user");
        return;
      }
      
      setRerouteAlert({
        betterRouteIndex: recommendedIndex,
        distance: distanceToDivergence,
        ...(improvement || { coverageGain: 0, timeDiff: 0 }),
      });
    }, 500);

    return () => clearInterval(interval);
  }, [
    navStarted,
    simulationMode,
    selectedRouteIndex,
    recommendedIndex,
    currentIndex,
    routes,
    selectedRoute,
    location,
    simulatedLocation,
    rerouteAlert,
    selectedISP,
    ignoredReroutes,
  ]);

  useEffect(() => {
    if (!routes.length) return;
    const idx = getRecommendedRouteIndex(routes, mode, selectedISP);
    setSelectedRouteIndex(idx);
    setCurrentIndex(0); // Reset progress when routes change
  }, [mode, routes, selectedISP]);

  useEffect(() => {
    if (!routes.length || navStarted || simulationMode) return;
    
  }, [routes, recommendedIndex, selectedRouteIndex, navStarted, simulationMode]);

  useEffect(() => {
    // Clear reroute alert when user manually switches routes (unless it's from the reroute handler)
    setRerouteAlert((prev) => {
      if (prev && prev.betterRouteIndex !== selectedRouteIndex) {
        return null;
      }
      return prev;
    });
  }, [selectedRouteIndex]);

  useEffect(() => {
    if (!selectedRoute || (!navStarted && !simulationMode)) return;

    const currentLocation = simulationMode ? simulatedLocation : location;
    if (!currentLocation) return;

    const idx = snapToRoute(
      currentLocation[0],
      currentLocation[1],
      selectedRoute.coordinates
    );

    setCurrentIndex(idx);
  }, [location, simulatedLocation, selectedRoute, navStarted, simulationMode]);

  useEffect(() => {
    if (!simulationMode || !selectedRoute) return undefined;

    const simulationInterval = window.setInterval(() => {
      setCurrentIndex((prevIndex) => {
        const nextIndex = prevIndex + 1;
        if (nextIndex >= selectedRoute.coordinates.length) {
          setSimulationMode(false);
          return 0;
        }
        setSimulatedLocation(selectedRoute.coordinates[nextIndex]);
        return nextIndex;
      });
    }, 500); // Advance every 500ms for smooth simulation

    return () => window.clearInterval(simulationInterval);
  }, [simulationMode, selectedRoute]);

  const handleDestinationSearch = async (query) => {
    if (!query) return;
    const coords = parseLatLng(query);
    if (coords) {
      setDestination(coords);
      setDestinationLabel("Manual coordinates");
      setSelectedRouteIndex(null);
      setSearchError(null);
      clearRoutes();
      return;
    }

    try {
      const result = await geocodeAddress(query);
      setDestination([result.lat, result.lng]);
      setDestinationLabel(result.label || query);
      setSelectedRouteIndex(null);
      setSearchError(null);
      clearRoutes();
    } catch (error) {
      setSearchError(error.message || "Could not locate destination.");
    }
  };

  const handleMapClick = (coords) => {
    setDestination(coords);
    setDestinationLabel("Selected on map");
    setSelectedRouteIndex(null);
    setSearchError(null);
    clearRoutes();
  };

  const handleEnterMap = () => {
    if (!destination) {
      setSearchError("Enter a destination or choose map selection.");
      return;
    }
    setSelectDestinationOnMap(false);
    setStage("map");
  };

  const handleSelectOnMap = () => {
    setDestination(null);
    setDestinationLabel("");
    setSearchError(null);
    setSelectDestinationOnMap(true);
    setStage("map");
  };

  const handleBackToHome = () => {
    setStage("landing");
    setSelectDestinationOnMap(false);
  };

  const handleCalculateRoutes = async () => {
    if (!location || !destination) return;

    const loaded = await fetchRoutes(location, destination);

    if (loaded.length > 0) {
      const idx = getRecommendedRouteIndex(loaded, mode, selectedISP);
      setSelectedRouteIndex(idx);
    }
  };

  const handleStart = async () => {
    if (!location) return alert("Location not available");
    if (!destination) return alert("Select destination");

    let routeSet = routes;

    if (!routeSet.length) {
      routeSet = await fetchRoutes(location, destination);
      // Only set to recommended if routes were just fetched and none selected yet
      if (routeSet.length > 0 && selectedRouteIndex === null) {
        setSelectedRouteIndex(getRecommendedRouteIndex(routeSet, mode, selectedISP));
      }
    }

    if (!routeSet.length) return alert("No routes found");

    setCurrentIndex(0); // Reset progress
    setSimulatedLocation(null); // Reset simulation
    setRerouteAlert(null); // Clear any pending alerts
    setIgnoredReroutes(new Set()); // Reset ignored routes
    setNavStarted(true);
    setFollowMode(true);
  };

  const handleStopNavigation = () => {
    setNavStarted(false);
    setFollowMode(false);
    setCurrentIndex(0);
    setSimulatedLocation(null);
    setIgnoredReroutes(new Set()); // Reset ignored routes when stopping
  };

  const handleRecenter = () => {
    if (!location || selectedRoute === null) return;
    setNavStarted(true);
    setFollowMode(true);
  };

  const handleManualMapInteraction = () => {
    setFollowMode(false);
  };

  const handleSliderChange = (e) => {
    const index = parseInt(e.target.value, 10);
    setCurrentIndex(index);
    if (selectedRoute && selectedRoute.coordinates[index]) {
      setSimulatedLocation(selectedRoute.coordinates[index]);
    }
  };

  const handleSwitchToBetterRoute = () => {
    if (rerouteAlert?.betterRouteIndex == null || rerouteAlert.betterRouteIndex === selectedRouteIndex) return;
    const currentLocation = simulationMode ? simulatedLocation : location;
    const newRouteCoords = routes[rerouteAlert.betterRouteIndex]?.coordinates || [];
    
    if (currentLocation) {
      const newIndex = snapToRoute(
        currentLocation[0],
        currentLocation[1],
        newRouteCoords
      );
      setCurrentIndex(newIndex);
    } else {
      setCurrentIndex(0);
    }
    
    // Switch to the recommended route while keeping simulation mode if it was active
    setSelectedRouteIndex(rerouteAlert.betterRouteIndex);
    setRerouteAlert(null);
  };

  const handleDismissReroute = () => {
    if (rerouteAlert?.betterRouteIndex != null) {
      setIgnoredReroutes(prev => new Set(prev).add(rerouteAlert.betterRouteIndex));
    }
    setRerouteAlert(null);
  };

  const handleStartSimulation = () => {
    if (!selectedRoute) return alert("Select a route first");
    setSimulationMode(true);
    setCurrentIndex(0);
    setSimulatedLocation(selectedRoute.coordinates[0]);
    setIgnoredReroutes(new Set()); // Reset ignored routes for new simulation
  };

  const handleStopSimulation = () => {
    setSimulationMode(false);
    setCurrentIndex(0);
    setSimulatedLocation(null);
    setRerouteAlert(null);
  };

  const explanation =
    selectedRouteIndex !== null
      ? generateExplanation(routes, selectedRouteIndex)
      : [];

  const currentError = searchError || geoError || routeError;

  return (
    <div className="app-shell">
      {stage === "landing" ? (
        <div className="landing-screen">
          <div className="landing-card">
            <h1>Plan your route</h1>
            <p className="landing-subtitle">Enter a destination or choose it directly on the map.</p>

            <DestinationInput onSearch={handleDestinationSearch} />

            <div className="landing-fields">
              <div className="landing-field">
                <span className="landing-label">Preferred route</span>
                <div className="top-bar__mode-selector landing-mode-selector">
                  {['fastest', 'balanced', 'coverage'].map((m) => (
                    <button
                      key={m}
                      className={`top-bar__tab ${mode === m ? 'active' : ''}`}
                      onClick={() => setMode(m)}
                      type="button"
                    >
                      {m.charAt(0).toUpperCase() + m.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="landing-field">
                <span className="landing-label">Network</span>
                <div className="isp-selector landing-isp-selector">
                  <select
                    id="isp-select"
                    value={selectedISP}
                    onChange={(event) => setSelectedISP(event.target.value)}
                  >
                    {ISPS.map((isp) => (
                      <option key={isp} value={isp}>{isp}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {destinationLabel && (
              <div className="landing-summary">
                <strong>Selected destination:</strong> {destinationLabel}
              </div>
            )}

            <div className="landing-actions">
              <button
                type="button"
                className="primary-button"
                onClick={handleEnterMap}
                disabled={!destination}
              >
                Continue to map
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={handleSelectOnMap}
              >
                Select destination on map
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {!navStarted && (
            <div className="map-top-chip">
              <button type="button" className="back-link" onClick={handleBackToHome}>
                ← Edit trip
              </button>
              <span className="map-top-chip__text">
                {destination
                  ? `Destination: ${destinationLabel || 'Selected location'}`
                  : selectDestinationOnMap
                  ? 'Tap the map to select your destination.'
                  : 'No destination selected.'}
              </span>
            </div>
          )}

          <MapView
            userLocation={simulatedLocation || location}
            destination={destination}
            routeCoords={selectedRoute?.coordinates}
            routeCoverage={selectedRoute?.coverage}
            suggestedRouteCoords={suggestedRouteCoords}
            setDestination={handleMapClick}
            navStarted={navStarted}
            followMode={followMode}
            onManualInteraction={handleManualMapInteraction}
            onRecenter={handleRecenter}
            currentIndex={currentIndex}
          />

          {navStarted && !simulationMode && (
            <div className="navigation-panel">
              <button
                type="button"
                className="stop-navigation-button"
                onClick={handleStopNavigation}
              >
                Stop Navigation
              </button>
            </div>
          )}

          {!simulationMode && !navStarted && (
            <>
              <div className="info-panel">
                <RouteInfo
                  destinationLabel={destinationLabel}
                  distance={selectedRoute?.distance}
                  duration={selectedRoute?.duration}
                  coverage={selectedRoute?.coverages?.[selectedISP] ?? selectedRoute?.coverage}
                  explanation={explanation}
                  weatherEmoji={selectedRoute?.weatherEmoji}
                  weatherDesc={selectedRoute?.weatherDesc}
                  trafficEmoji={selectedRoute?.trafficEmoji}
                  trafficDesc={selectedRoute?.trafficDesc}
                  adjustedDuration={selectedRoute?.adjustedDuration}
                />
                <div className="map-action-panel">
                  <button
                    type="button"
                    className="route-button"
                    onClick={handleCalculateRoutes}
                    disabled={!location || !destination || loading}
                  >
                    {routes.length > 0 ? 'Recalculate routes' : 'Calculate routes'}
                  </button>
                  <StartButton onStart={handleStart} disabled={!location || !destination || selectedRoute === null} />
                  <button
                    type="button"
                    className="simulate-button"
                    onClick={simulationMode ? handleStopSimulation : handleStartSimulation}
                    disabled={!selectedRoute}
                  >
                    {simulationMode ? 'Stop Simulation' : 'Simulate Route'}
                  </button>
                </div>
              </div>

              <div className="route-panel">
                <RouteOptions
                  routes={routes}
                  selectedIndex={selectedRouteIndex}
                  onSelect={setSelectedRouteIndex}
                  recommendedIndex={recommendedIndex}
                  selectedISP={selectedISP}
                />
              </div>
            </>
          )}

          {simulationMode && selectedRoute && (
            <div className="progress-slider">
              <label>Simulation Progress: {Math.round((currentIndex / (selectedRoute.coordinates.length - 1)) * 100)}%</label>
              <input
                type="range"
                min="0"
                max={selectedRoute.coordinates.length - 1}
                value={currentIndex}
                onChange={handleSliderChange}
              />
              <button onClick={handleStopSimulation} style={{ marginTop: "8px", padding: "4px 8px" }}>Stop Simulation</button>
            </div>
          )}

          {rerouteAlert && (
            <div className="reroute-banner">
              <p style={{ fontWeight: "600", marginBottom: "4px" }}>
                🎯 Recommended route ahead in ~{Math.round(rerouteAlert.distance / 1000 * 10) / 10} km
              </p>
              <p style={{ fontSize: "0.85rem", color: "#374151" }}>
                You picked a different route. Switch to the recommended one?
              </p>
              <p style={{ marginTop: "6px" }}>
                {rerouteAlert.coverageGain > 0 && (
                  <>📶 {rerouteAlert.coverageGain > 0 ? "+" : ""}{rerouteAlert.coverageGain.toFixed(1)}% coverage • </>
                )}
                {rerouteAlert.timeDiff > 0
                  ? `⏱️ +${Math.round(rerouteAlert.timeDiff / 60)} min`
                  : `⏱️ ${Math.abs(Math.round(rerouteAlert.timeDiff / 60))} min faster`}
              </p>
              <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                <button
                  onClick={handleSwitchToBetterRoute}
                  style={{
                    background: "#2563eb",
                    color: "white",
                    padding: "6px 10px",
                    border: "none",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontWeight: "600",
                    fontSize: "0.875rem",
                    flex: 1,
                  }}
                >
                  Switch to Recommended
                </button>
                <button
                  onClick={handleDismissReroute}
                  style={{
                    background: "#f3f4f6",
                    color: "#111827",
                    padding: "6px 10px",
                    border: "none",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontWeight: "600",
                    fontSize: "0.875rem",
                    flex: 1,
                  }}
                >
                  Ignore
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {loading && <Loader message="Drawing route..." />}
      <ErrorBanner message={currentError} onClose={() => setSearchError(null)} />
    </div>
  );
}

export default Home;