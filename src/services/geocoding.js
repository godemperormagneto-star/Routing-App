const geocoderUrl = process.env.REACT_APP_GEOCODER_BASE_URL || "https://nominatim.openstreetmap.org";

export async function geocodeAddress(query) {
  if (!query) {
    throw new Error("Search query is required.");
  }

  const url = `${geocoderUrl}/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error("Unable to resolve destination.");
  }

  const results = await response.json();

  if (!results || results.length === 0) {
    throw new Error("Destination not found.");
  }

  const { lat, lon, display_name } = results[0];
  return {
    lat: Number(lat),
    lng: Number(lon),
    label: display_name,
  };
}
