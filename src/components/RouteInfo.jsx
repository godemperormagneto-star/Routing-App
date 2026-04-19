import { calculateConfidence } from "../utils/confidenceScore";
import { formatDistance, formatDuration } from "../utils/mapHelpers";

function RouteInfo({ destinationLabel, distance, duration, coverage, recommendedReason, explanation, weatherEmoji, weatherDesc, trafficEmoji, trafficDesc, adjustedDuration }) {
  const zoneLabel = coverage
    ? coverage.deadZoneCount > 0
      ? `${coverage.deadZoneCount} disruption segment${coverage.deadZoneCount > 1 ? "s" : ""}${coverage.longestDeadZone ? ` · ${(coverage.longestDeadZone / 1000).toFixed(1)} km` : ""}`
      : coverage.weakPatchCount > 0
      ? `${coverage.weakPatchCount} weak patch${coverage.weakPatchCount > 1 ? "es" : ""}`
      : "No significant disruptions"
    : "—";

  const confidence = coverage
    ? calculateConfidence({ coverage })
    : null;

  return (
    <div className="route-info">
      <div className="route-info__row">
        <span className="route-info__label">Destination</span>
        <strong>{destinationLabel || "Tap the map or search an address."}</strong>
      </div>
      <div className="route-info__row">
        <span className="route-info__label">Distance</span>
        <strong>{distance ? formatDistance(distance) : "—"}</strong>
      </div>
      <div className="route-info__row">
        <span className="route-info__label">Duration</span>
        <strong>{adjustedDuration ? formatDuration(adjustedDuration) : duration ? formatDuration(duration) : "—"}</strong>
      </div>
      <div className="route-info__row">
        <span className="route-info__label">Net coverage</span>
        <strong>{coverage ? `${coverage.label}` : "—"}</strong>
      </div>
      {weatherEmoji && weatherDesc && (
        <div className="route-info__row">
          <span className="route-info__label">Weather impact</span>
          <strong>{weatherEmoji} {weatherDesc}</strong>
        </div>
      )}
      {trafficEmoji && trafficDesc && (
        <div className="route-info__row">
          <span className="route-info__label">Traffic impact</span>
          <strong>{trafficEmoji} {trafficDesc}</strong>
        </div>
      )}
      <div className="route-info__row">
        <span className="route-info__label">Signal disruption</span>
        <strong>{zoneLabel}</strong>
      </div>
      <div className="route-info__row route-info__row--note">
        <div>
          <span className="route-info__label">Reliability</span>
          <div className="route-info__note">Based on signal strength, dead zones, and route stability</div>
        </div>
        <strong>{confidence !== null ? `${confidence}%` : "—"}</strong>
      </div>
      {recommendedReason && (
        <div className="route-info__row">
          <span className="route-info__label">Recommended</span>
          <strong>{recommendedReason}</strong>
        </div>
      )}
      {explanation && explanation.length > 0 && (
        <div className="route-info__row route-info__row--explanation">
          <span className="route-info__label">Why this route</span>
          <div className="route-info__explanation">
            {explanation.map((line, i) => (
              <span key={i} className="route-info__explanation-line">
                {line}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default RouteInfo;
