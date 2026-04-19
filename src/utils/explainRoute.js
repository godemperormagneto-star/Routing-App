function formatRouteLength(meters) {
  return `${(meters / 1000).toFixed(1)} km`;
}

export function generateExplanation(routes, selectedIndex) {
  if (!routes || routes.length < 2) return ["Only one route available"];

  const selected = routes[selectedIndex];
  const other = routes.find((_, i) => i !== selectedIndex);
  const lines = [];

  const coverageDiff =
    (selected.coverage?.coveragePercent || 0) -
    (other.coverage?.coveragePercent || 0);

  const selectedLongest = selected.coverage?.longestDeadZone || 0;
  const otherLongest = other.coverage?.longestDeadZone || 0;
  const selectedStable =
    (selected.coverage?.breakdown?.strong || 0) +
    (selected.coverage?.breakdown?.medium || 0);
  const otherStable =
    (other.coverage?.breakdown?.strong || 0) +
    (other.coverage?.breakdown?.medium || 0);

  if (coverageDiff > 5)
    lines.push(`+ ${coverageDiff.toFixed(0)}% better coverage`);
  else if (coverageDiff < -5)
    lines.push(`- ${Math.abs(coverageDiff).toFixed(0)}% worse coverage`);

  if (selectedLongest < otherLongest - 200) {
    lines.push(
      `Shorter disruption (${formatRouteLength(selectedLongest)} vs ${formatRouteLength(otherLongest)})`
    );
  } else if (selectedLongest > otherLongest + 200) {
    lines.push(
      `Longer disruption (${formatRouteLength(selectedLongest)} vs ${formatRouteLength(otherLongest)})`
    );
  }

  if (selectedStable > otherStable + 2) {
    lines.push("More stable signal overall");
  } else if (selectedStable < otherStable - 2) {
    lines.push("Less stable signal overall");
  }

  if (lines.length === 0)
    lines.push("Balanced route with similar performance");

  return lines;
}
