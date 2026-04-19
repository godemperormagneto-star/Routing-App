import { Polyline } from "react-leaflet";

function RoutePolyline({ positions }) {
  if (!positions || positions.length === 0) return null;

  return (
    <Polyline
      positions={positions}
      pathOptions={{ color: "#1976d2", weight: 6, opacity: 0.8 }}
    />
  );
}

export default RoutePolyline;
