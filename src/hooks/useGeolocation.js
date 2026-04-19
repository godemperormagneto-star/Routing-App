import { useEffect, useState } from "react";

function useGeolocation() {
  const [location, setLocation] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by this browser.");
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setLocation([position.coords.latitude, position.coords.longitude]);
        setError(null);
      },
      (geoError) => {
        if (geoError.code === 3) {
          // Ignore timeout errors while the browser is still trying to acquire a fix.
          return;
        }

        if (geoError.code === 1) {
          setError("Location permission denied.");
        } else if (geoError.code === 2) {
          setError("Position unavailable.");
        } else {
          setError(geoError.message || "Unable to determine location.");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 15000,
        timeout: 30000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, []);

  return { location, error };
}

export default useGeolocation;

