const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'src', 'data');
const towersPath = path.join(dataDir, 'towers.json');
const allPath = path.join(dataDir, 'all_towers.json');

const towers = JSON.parse(fs.readFileSync(towersPath, 'utf8'));
fs.writeFileSync(allPath, JSON.stringify(towers, null, 2), 'utf8');
console.log('wrote all_towers.json', towers.length, 'towers');

function hashTower(tower) {
  const key = `${tower.lat},${tower.lon},${tower.type}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

const sorted = [...towers].sort((a, b) => hashTower(a) - hashTower(b));
const sample = sorted.slice(0, 500);
fs.writeFileSync(towersPath, JSON.stringify(sample, null, 2), 'utf8');
console.log('wrote towers.json', sample.length, 'towers');
