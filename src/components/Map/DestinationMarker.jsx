import { CircleMarker, Popup } from "react-leaflet";

function DestinationMarker({ position }) {
  return (
    <CircleMarker
      center={position}
      pathOptions={{ color: "#d32f2f", fillColor: "#d32f2f", fillOpacity: 0.8 }}
      radius={10}
    >
      <Popup>Destination</Popup>
    </CircleMarker>
  );
}

export default DestinationMarker;
