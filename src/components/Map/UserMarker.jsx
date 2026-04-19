import { CircleMarker, Popup } from "react-leaflet";

function UserMarker({ position }) {
  return (
    <CircleMarker
      center={position}
      pathOptions={{ color: "#0b72ff", fillColor: "#0b72ff", fillOpacity: 0.8 }}
      radius={10}
    >
      <Popup>You are here</Popup>
    </CircleMarker>
  );
}

export default UserMarker;
