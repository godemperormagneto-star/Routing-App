import { CircleMarker, Popup } from "react-leaflet";

function TowerMarker({ tower }) {
  return (
    <CircleMarker
      center={[tower.lat, tower.lon]}
      pathOptions={{ color: "#555", fillColor: "#555", fillOpacity: 0.55 }}
      radius={1.5}
    >
      <Popup>
        <strong>{tower.type}</strong>
        <div>Cell tower</div>
        <div>{tower.lat.toFixed(6)}, {tower.lon.toFixed(6)}</div>
      </Popup>
    </CircleMarker>
  );
}

export default TowerMarker;
