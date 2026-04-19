function RouteOptions({ routes, selectedIndex, onSelect, recommendedIndex, selectedISP }) {
  if (!routes || routes.length === 0) return null;

  return (
    <div className="route-options">
      <div className="route-options__title">Choose your route</div>
      <div className="route-options__list">
        {routes.map((route, index) => {
          const recommendationText =
            index === recommendedIndex ? "Recommended" : route.summary || "";
          const ispCoverage = route.coverages?.[selectedISP] || route.coverage;
          const weatherEmoji = route.weatherEmoji || "—";
          const trafficEmoji = route.trafficEmoji || "—";

          return (
            <button
              key={index}
              type="button"
              className={`route-option ${selectedIndex === index ? "selected" : ""}`}
              onClick={() => onSelect(index)}
            >
              <div className="route-option__header">
                <span>Route {index + 1}</span>
                <strong>{route.distance ? `${Math.round(route.distance / 1000)} km` : "—"}</strong>
              </div>
              <div className="route-option__meta">
                <span>{route.adjustedDuration ? `${Math.round(route.adjustedDuration / 60)} min` : route.duration ? `${Math.round(route.duration / 60)} min` : "—"}</span>
                <span>{recommendationText}</span>
              </div>
              <div className="route-option__coverage">
                <span>{selectedISP} coverage: {ispCoverage?.label || "No coverage"}</span>
                <span>{ispCoverage?.qualityLabel || "Unknown"}</span>
              </div>
              <div className="route-option__weather">
                <span>{weatherEmoji} Weather • {trafficEmoji} Traffic</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default RouteOptions;
