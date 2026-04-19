export function calculateConfidence({ coverage }) {
  if (!coverage) return 0;

  const {
    coveragePercent = 0,
    deadZoneCount = 0,
    weakPatchCount = 0,
    longestDeadZone = 0,
  } = coverage;

  // 🧠 Start with base coverage
  let score = coveragePercent;

  // ⚖️ Core penalties
  score -= deadZoneCount * 5;
  score -= weakPatchCount * 2;
  score -= (longestDeadZone / 1000) * 0.8;

  // 🚨 HARD SAFETY LOGIC (important)
  if (deadZoneCount > 0) {
    score = Math.min(score, 75); // cap reliability if any dead zone exists
  }

  if (longestDeadZone > 3000) {
    score -= 15; // strong penalty for long blackout
  }

  // 🧠 Prevent misleading ultra-low collapse
  if (coveragePercent > 0 && score < 10) {
    score = 10 + coveragePercent * 0.3;
  }

  // 🔒 Clamp final value
  score = Math.max(5, Math.min(100, score));

  return Math.round(score);
}
