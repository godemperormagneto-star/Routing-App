const express = require("express");
const { MongoClient } = require("mongodb");
const cors = require("cors");

const app = express();
app.use(cors());

const uri = "mongodb://localhost:27017";
const client = new MongoClient(uri);

const OSRM_PROVIDERS = [
  process.env.OSRM_PROVIDER || "https://router.project-osrm.org",
  "https://routing.openstreetmap.de/routed-car",
];

let db;

async function connectDB() {
  await client.connect();
  db = client.db("towersDB");
  console.log("MongoDB connected");
}

connectDB();

async function proxyRouteRequest(points, alternatives = true, overview = "full", geometries = "geojson") {
  const encodedPoints = points
    .map(([lat, lon]) => `${parseFloat(lon)},${parseFloat(lat)}`)
    .join(";");
  const alternativeFlag = alternatives ? "true" : "false";
  const query = `overview=${overview}&geometries=${geometries}&alternatives=${alternativeFlag}`;

  let lastError;

  for (const provider of OSRM_PROVIDERS) {
    const url = `${provider}/route/v1/driving/${encodedPoints}?${query}`;
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`OSRM provider ${provider} returned status ${response.status}: ${text}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      console.warn(`OSRM provider failed: ${provider}`, error.message || error);
    }
  }

  throw lastError;
}

app.get("/route", async (req, res) => {
  const { start, end, coordinates, alternatives = "true", overview = "full", geometries = "geojson" } = req.query;

  if (!coordinates && (!start || !end)) {
    return res.status(400).json({ error: "Missing start and/or end coordinates" });
  }

  try {
    let points;

    if (coordinates) {
      points = coordinates.split(";").map((pair) => pair.split(",").map(Number));
      if (points.some((pt) => pt.length !== 2 || pt.some(Number.isNaN))) {
        return res.status(400).json({ error: "Invalid coordinates parameter" });
      }
    } else {
      const startCoords = start.split(",").map(Number);
      const endCoords = end.split(",").map(Number);

      if (startCoords.length !== 2 || endCoords.length !== 2 || startCoords.some(Number.isNaN) || endCoords.some(Number.isNaN)) {
        return res.status(400).json({ error: "Invalid start or end coordinates" });
      }

      points = [startCoords, endCoords];
    }

    const data = await proxyRouteRequest(points, alternatives === "true", overview, geometries);
    return res.json(data);
  } catch (error) {
    console.error("Error proxying route request:", error);
    return res.status(502).json({ error: error.message || "Routing proxy error" });
  }
});

// API: get all towers, nearby towers, or towers inside a bounding box
app.get("/towers", async (req, res) => {
  const { lat, lon, maxDistance = 5000, limit = 200, minLat, minLon, maxLat, maxLon } = req.query;

  try {
    let query = {};
    const options = { limit: Math.min(parseInt(limit, 10) || 200, 5000) };

    if (lat && lon) {
      query = {
        location: {
          $near: {
            $geometry: {
              type: "Point",
              coordinates: [parseFloat(lon), parseFloat(lat)],
            },
            $maxDistance: Math.min(parseInt(maxDistance, 10) || 5000, 20000),
          },
        },
      };
    } else if (minLat && minLon && maxLat && maxLon) {
      query = {
        location: {
          $geoWithin: {
            $box: [
              [parseFloat(minLon), parseFloat(minLat)],
              [parseFloat(maxLon), parseFloat(maxLat)],
            ],
          },
        },
      };
    }

    let towers = await db.collection("towers").find(query, options).toArray();

    const simplifiedTowers = towers
      .map((tower) => {
        const coords = tower?.location?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) {
          return null;
        }
        return {
          lat: coords[1],
          lon: coords[0],
          type: tower.type || tower.net_type || "4G",
          range: tower.range || 2000,
        };
      })
      .filter((tower) => tower !== null);

    res.json(simplifiedTowers);
  } catch (error) {
    console.error("Error fetching towers:", error);
    res.status(500).json({ error: error.message });
  }
});

app.listen(5000, () => console.log("Server running on port 5000"));