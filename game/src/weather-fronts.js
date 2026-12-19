// Twelve seeded weather fronts: rain cells that shove the aircraft sideways with
// crosswind, drawn as translucent curtains with falling streaks so the hazard is
// visible before it is felt.
import { mulberry32, clamp, hashNoise } from './seeded-random.js';

export const FRONT_COUNT = 12;

export function generateWeatherFronts(world, seed) {
  const rand = mulberry32(seed * 65599 + 29);
  const fronts = [];
  for (let i = 0; i < FRONT_COUNT; i++) {
    const anchor = world.chainCenters[i % world.chainCenters.length];
    const windAngle = rand() * Math.PI * 2;
    fronts.push({
      id: i,
      x: anchor.x + (rand() - 0.5) * 2600,
      z: anchor.z + (rand() - 0.5) * 2600,
      radius: 520 + rand() * 620,
      windX: Math.sin(windAngle) * (6 + rand() * 9),
      windZ: -Math.cos(windAngle) * (6 + rand() * 9),
      strength: 0.5 + rand() * 0.5,
      driftPhase: rand() * Math.PI * 2,
    });
  }
  return fronts;
}

// Total crosswind at a point, plus how deep inside rain the aircraft is (0..1).
export function sampleCrosswind(fronts, x, z, time) {
  let windX = 0;
  let windZ = 0;
  let rain = 0;
  for (const front of fronts) {
    const cx = front.x + Math.sin(time * 0.02 + front.driftPhase) * 160;
    const cz = front.z + Math.cos(time * 0.017 + front.driftPhase) * 160;
    const d = Math.hypot(x - cx, z - cz);
    if (d < front.radius) {
      const t = 1 - d / front.radius;
      windX += front.windX * t * front.strength;
      windZ += front.windZ * t * front.strength;
      rain = Math.max(rain, t);
    }
  }
  return { windX, windZ, rain: clamp(rain, 0, 1) };
}

export function drawWeatherFronts(ctx, fronts, camera, time) {
  for (const front of fronts) {
    const cx = front.x + Math.sin(time * 0.02 + front.driftPhase) * 160;
    const cz = front.z + Math.cos(time * 0.017 + front.driftPhase) * 160;
    const base = camera.project(cx, 0, cz);
    if (!base || base.depth > 6000) continue;
    const top = camera.project(cx, 430, cz);
    if (!top) continue;
    const halfWidth = front.radius * base.scale;
    if (halfWidth < 14) continue;
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(70,84,104,0.34)');
    grad.addColorStop(0.75, 'rgba(86,104,128,0.20)');
    grad.addColorStop(1, 'rgba(120,140,165,0.05)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(base.x, (top.y + base.y) / 2, halfWidth, Math.max(20, (base.y - top.y) / 2), 0, 0, Math.PI * 2);
    ctx.fill();
    // Rain streaks lean with the wind so its direction reads before entry.
    ctx.strokeStyle = 'rgba(205,225,245,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const streaks = Math.min(46, Math.floor(halfWidth / 9));
    for (let s = 0; s < streaks; s++) {
      const frac = hashNoise(front.id * 131 + s, 7);
      const fall = (hashNoise(s, front.id * 17) + time * 0.55) % 1;
      const sx = base.x + (frac - 0.5) * halfWidth * 1.7 + front.windX * fall * 2.2;
      const sy = top.y + fall * (base.y - top.y);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + front.windX * 0.9, sy + 13 + front.strength * 10);
    }
    ctx.stroke();
    if (base.depth < 2800) {
      ctx.fillStyle = 'rgba(235,244,255,0.9)';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const windKnots = Math.round(Math.hypot(front.windX, front.windZ) * 1.94);
      ctx.fillText(`⛈ CROSSWIND ${windKnots} kt`, base.x, top.y - 8);
    }
  }
}
