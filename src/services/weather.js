/**
 * Weather service: fetch and convert weather data to signal impact factor
 * Uses Open-Meteo API (completely free, no API key required)
 */
const weatherCache = new Map();
export const WEATHER_FACTORS = {
  Clear: 1.0,
  Clouds: 0.95,
  Drizzle: 0.88,
  Rain: 0.85,
  Thunderstorm: 0.75,
  Snow: 0.80,
  Mist: 0.92,
  Smoke: 0.90,
  Haze: 0.91,
  Dust: 0.88,
  Fog: 0.90,
  Sand: 0.87,
  Ash: 0.85,
  Squall: 0.78,
  Tornado: 0.60,
};

/**
 * Map WMO weather codes to weather description
 * Based on: https://www.open-meteo.com/en/docs
 */
function getWeatherDescriptionFromCode(code) {
  if (code === 0 || code === 1) return "Clear";
  if (code === 2) return "Clouds"; // Partly cloudy
  if (code === 3) return "Clouds"; // Overcast
  if (code === 45 || code === 48) return "Fog";
  if (code === 51 || code === 53 || code === 55) return "Drizzle";
  if (code === 61 || code === 63 || code === 65) return "Rain";
  if (code === 71 || code === 73 || code === 75 || code === 77 || code === 80 || code === 81 || code === 82) return "Snow";
  if (code === 80 || code === 81 || code === 82) return "Rain";
  if (code === 85 || code === 86) return "Snow";
  if (code === 95 || code === 96 || code === 99) return "Thunderstorm";
  return "Clouds"; // Default
}

/**
 * Get weather factor (0.0 - 1.0 multiplier) for a location
 * Lower values = worse signal attenuation
 */
export function getWeatherFactor(weatherMain) {
  if (!weatherMain) return 1.0;
  return WEATHER_FACTORS[weatherMain] ?? 0.95;
}

/**
 * Fetch weather data for a coordinate from Open-Meteo API
 * Returns: { weather: string, temp: number, humidity: number, visibility: number }
 * No API key required - completely free
 */
export async function fetchWeatherForLocation(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`; // rounded cache key

  // ✅ CHECK CACHE FIRST
  if (weatherCache.has(key)) {
    return weatherCache.get(key);
  }

  const defaultWeather = {
    weather: "Clear",
    temp: 20,
    humidity: 50,
    visibility: 10000,
    windSpeed: 0,
    cloudiness: 0,
  };

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,temperature_2m,relative_humidity_2m,wind_speed_10m,cloud_cover&timezone=auto`;

    const response = await fetch(url);

    if (!response.ok) {
      console.warn(`Weather API error: ${response.status}`);
      return defaultWeather;
    }

    const data = await response.json();
    const current = data.current;

    const weatherDescription = getWeatherDescriptionFromCode(current.weather_code);

    const result = {
      weather: weatherDescription,
      temp: current.temperature_2m ?? 20,
      humidity: current.relative_humidity_2m ?? 50,
      visibility: 10000,
      windSpeed: current.wind_speed_10m ?? 0,
      cloudiness: current.cloud_cover ?? 0,
    };

    // ✅ STORE IN CACHE
    weatherCache.set(key, result);

    return result;

  } catch (error) {
    console.warn("Weather API failed:", error.message);
    return defaultWeather;
  }
}

/**
 * Fetch weather data for multiple route points and average the factors
 * Samples key waypoints along the route to estimate overall weather impact
 */
export async function getWeatherFactorForRoute(routeCoordinates = []) {
  if (!routeCoordinates.length) {
    return 1.0; // No weather impact if no route
  }

  // Sample waypoints: start, middle, and end
  const sampleIndices = [
    Math.floor(routeCoordinates.length / 2), // only midpoint
  ];
  const uniqueIndices = [...new Set(sampleIndices)].filter((i) => i < routeCoordinates.length);

  const weatherDataList = await Promise.all(
    uniqueIndices.map(async (i) => {
      const [lat, lon] = routeCoordinates[i];
      return fetchWeatherForLocation(lat, lon);
    })
  );

  // Filter out null results and get factors
  const validWeatherData = weatherDataList.filter((w) => w !== null);

  if (!validWeatherData.length) {
    return 1.0; // Default if all API calls fail
  }

  // Average the weather factors
  const factors = validWeatherData.map((w) => getWeatherFactor(w.weather));
  const averageFactor = factors.reduce((a, b) => a + b, 0) / factors.length;

  return Math.max(0.5, Math.min(1.0, averageFactor)); // Clamp to [0.5, 1.0]
}

/**
 * Get weather impact description for UI
 */
export function getWeatherImpactDescription(weatherFactor) {
  if (weatherFactor >= 0.98) return "Clear weather - no impact";
  if (weatherFactor >= 0.90) return "Light clouds - minimal impact (~5-10%)";
  if (weatherFactor >= 0.85) return "Cloudy/drizzle - minor impact (~10-15%)";
  if (weatherFactor >= 0.75) return "Rain detected - signal reduced (~15-25%)";
  if (weatherFactor >= 0.60) return "Heavy rain/storm - major impact (~25-40%)";
  return "Severe weather - signal highly attenuated (>40%)";
}

/**
 * Get weather emoji for quick visual indication
 */
export function getWeatherEmoji(weatherFactor) {
  if (weatherFactor >= 0.95) return "☀️";
  if (weatherFactor >= 0.85) return "⛅";
  if (weatherFactor >= 0.75) return "🌧️";
  if (weatherFactor >= 0.60) return "⛈️";
  return "🌪️";
}
