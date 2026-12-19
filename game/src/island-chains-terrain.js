// The archipelago: 6 seeded island chains of gaussian peaks over a living sea,
// with 3 flattened runway plateaus where mail is delivered and fuel is taken on.
import { mulberry32, clamp, smoothstep, hashNoise } from './seeded-random.js';

export const CHAIN_COUNT = 6;
export const RUNWAY_COUNT = 3;
export const CHAIN_NAMES = ['Gullrest', 'Tithewater', 'Brass Shoals', 'Low Lantern', 'Saffron Reach', 'Widow’s Elbow'];
export const RUNWAY_NAMES = ['Gullrest Strip', 'Lantern Field', 'Saffron Apron'];

export function generateArchipelago(seed) {
  const rand = mulberry32(seed * 7919 + 13);
  const peaks = [];
  const chainCenters = [];
  for (let c = 0; c < CHAIN_COUNT; c++) {
    const baseAngle = (c / CHAIN_COUNT) * Math.PI * 2 + rand() * 0.5;
    const baseRadius = c === 0 ? 900 : 2100 + rand() * 2600;
    const cx = Math.sin(baseAngle) * baseRadius;
    const cz = -Math.cos(baseAngle) * baseRadius;
    chainCenters.push({ x: cx, z: cz, name: CHAIN_NAMES[c] });
    const peakCount = 5 + Math.floor(rand() * 3); // 5–7 peaks per chain
    const arcDir = baseAngle + Math.PI / 2 + (rand() - 0.5);
    for (let p = 0; p < peakCount; p++) {
      const along = (p - (peakCount - 1) / 2) * (520 + rand() * 260);
      const side = (rand() - 0.5) * 620;
      peaks.push({
        chain: c,
        x: cx + Math.sin(arcDir) * along + Math.cos(arcDir) * side,
        z: cz - Math.cos(arcDir) * along + Math.sin(arcDir) * side,
        height: 90 + rand() * 300,
        radius: 420 + rand() * 520,
        seedPhase: rand() * Math.PI * 2,
      });
    }
  }
  // Three runway plateaus: home strip on chain 0, then two delivery fields.
  const runwayAnchors = [chainCenters[0], chainCenters[3], chainCenters[4]];
  const runways = runwayAnchors.map((anchor, i) => {
    const heading = rand() * Math.PI * 2;
    return {
      id: i,
      name: RUNWAY_NAMES[i],
      x: anchor.x + (rand() - 0.5) * 300,
      z: anchor.z + (rand() - 0.5) * 300,
      heading,
      length: 460,
      width: 44,
      elevation: 7,
    };
  });
  return { peaks, chainCenters, runways, seed };
}

// Terrain height in metres; sea level is 0, open water floors at about -16.
export function terrainHeightAt(world, x, z) {
  // Soft-max of peak contributions: overlapping peaks raise a ridge a little,
  // never stack into a 700 m spike.
  let top = 0;
  let rest = 0;
  for (const peak of world.peaks) {
    const dx = x - peak.x;
    const dz = z - peak.z;
    const reach = peak.radius * 2.6;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    const d2 = (dx * dx + dz * dz) / (peak.radius * peak.radius);
    if (d2 >= 6.8) continue;
    const contribution = peak.height * Math.exp(-d2 * 1.35);
    if (contribution > top) { rest += top; top = contribution; }
    else rest += contribution;
  }
  let h = -16 + top + rest * 0.16;
  // Flatten a smooth plateau under each runway so landings have somewhere honest to happen.
  for (const rw of world.runways) {
    const dx = x - rw.x;
    const dz = z - rw.z;
    if (dx > 560 || dx < -560 || dz > 560 || dz < -560) continue;
    const d = Math.hypot(dx, dz);
    if (d < 560) {
      const t = smoothstep(560, 240, d);
      h = h * (1 - t) + rw.elevation * t;
    }
  }
  return h;
}

export function runwayLocalCoords(runway, x, z) {
  const dx = x - runway.x;
  const dz = z - runway.z;
  const fx = Math.sin(runway.heading);
  const fz = -Math.cos(runway.heading);
  return {
    along: dx * fx + dz * fz, // metres past threshold along the strip
    across: dx * -fz + dz * fx, // metres right of centreline
  };
}

export function isOverRunway(world, x, z, margin = 0) {
  for (const rw of world.runways) {
    const local = runwayLocalCoords(rw, x, z);
    if (Math.abs(local.along) < rw.length / 2 + margin && Math.abs(local.across) < rw.width / 2 + margin) return rw;
  }
  return null;
}

// Colour ramp by altitude with a slope shade, so coasts, jungle, rock and snow read at a glance.
export function terrainColour(height, slope, dayLight, cellHash) {
  let shade = clamp(1 - slope * 0.34, 0.68, 1.1) * dayLight;
  let r, g, b;
  if (height < 1.5) { // sea, deep to shallow; flat shading so water reads as water
    shade = dayLight;
    const t = clamp((height + 16) / 17.5, 0, 1);
    r = 12 + 22 * t; g = 78 + 80 * t; b = 128 + 72 * t;
    if (cellHash > 0.96) { r += 18; g += 24; b += 20; } // sun glitter flecks
  } else if (height < 9) { r = 232; g = 205; b = 140; } // sand fringe
  else if (height < 90) { r = 76; g = 160; b = 86; } // low jungle
  else if (height < 200) { r = 48; g = 126; b = 72; } // high jungle
  else if (height < 310) { r = 116; g = 108; b = 96; } // rock
  else { r = 238; g = 242; b = 246; } // snow cap
  return [clamp(r * shade, 0, 255), clamp(g * shade, 0, 255), clamp(b * shade, 0, 255)];
}

// Draw the terrain as a painter-sorted quad grid centred on the aircraft.
// Vertices are sampled once per frame into reused arrays; quads draw far to near.
const GRID = 56;
const CELL = 106;
const heights = new Float32Array((GRID + 1) * (GRID + 1));
const screenX = new Float32Array((GRID + 1) * (GRID + 1));
const screenY = new Float32Array((GRID + 1) * (GRID + 1));
const screenZ = new Float32Array((GRID + 1) * (GRID + 1));
const quadOrder = new Int32Array(GRID * GRID);
const quadDepthByIndex = new Float32Array(GRID * GRID);

export function drawIslandTerrain(ctx, world, camera, centreX, centreZ, dayLight, time, fogRgb = [196, 230, 246]) {
  const originX = Math.round(centreX / CELL) * CELL - (GRID / 2) * CELL;
  const originZ = Math.round(centreZ / CELL) * CELL - (GRID / 2) * CELL;
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      const idx = j * (GRID + 1) + i;
      const wx = originX + i * CELL;
      const wz = originZ + j * CELL;
      const h = terrainHeightAt(world, wx, wz);
      heights[idx] = h;
      const p = camera.project(wx, Math.max(h, 0), wz);
      if (p) { screenX[idx] = p.x; screenY[idx] = p.y; screenZ[idx] = p.depth; }
      else { screenX[idx] = -9999; screenY[idx] = -9999; screenZ[idx] = -1; }
    }
  }
  let quadCount = 0;
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const a = j * (GRID + 1) + i;
      const depth = Math.max(screenZ[a], screenZ[a + 1], screenZ[a + GRID + 1], screenZ[a + GRID + 2]);
      if (depth <= 0) continue;
      quadOrder[quadCount] = j * GRID + i;
      quadDepthByIndex[j * GRID + i] = depth;
      quadCount++;
    }
  }
  const order = Array.from(quadOrder.subarray(0, quadCount));
  order.sort((p, q) => quadDepthByIndex[q] - quadDepthByIndex[p]);
  for (const quad of order) {
    const i = quad % GRID;
    const j = (quad / GRID) | 0;
    const a = j * (GRID + 1) + i;
    const b = a + 1;
    const c = a + GRID + 2;
    const d = a + GRID + 1;
    if (screenZ[a] <= 0 || screenZ[b] <= 0 || screenZ[c] <= 0 || screenZ[d] <= 0) continue;
    const hAvg = (heights[a] + heights[b] + heights[c] + heights[d]) / 4;
    const slope = clamp(Math.abs(heights[b] - heights[a]) / CELL + Math.abs(heights[d] - heights[a]) / CELL, 0, 1.4);
    const cellHash = hashNoise(i + Math.round(originX / CELL), j + Math.round(originZ / CELL) + Math.floor(time * 0.7));
    const [cr, cg, cb] = terrainColour(hAvg, slope, dayLight, cellHash);
    const fog = smoothstep(2400, 5600, quadDepthByIndex[quad]); // melt the grid edge into the horizon
    ctx.fillStyle = `rgb(${Math.round(cr + (fogRgb[0] - cr) * fog)},${Math.round(cg + (fogRgb[1] - cg) * fog)},${Math.round(cb + (fogRgb[2] - cb) * fog)})`;
    ctx.beginPath();
    ctx.moveTo(screenX[a], screenY[a]);
    ctx.lineTo(screenX[b], screenY[b]);
    ctx.lineTo(screenX[c], screenY[c]);
    ctx.lineTo(screenX[d], screenY[d]);
    ctx.closePath();
    ctx.fill();
  }
}

// Runway strips with threshold bars, centreline dashes and edge lights, projected in 3D.
export function drawRunwayStrips(ctx, world, camera, time) {
  for (const rw of world.runways) {
    const fx = Math.sin(rw.heading);
    const fz = -Math.cos(rw.heading);
    const rx = -fz;
    const rz = fx;
    const corner = (along, across) => camera.project(
      rw.x + fx * along + rx * across, rw.elevation + 2.6, rw.z + fz * along + rz * across);
    const c1 = corner(-rw.length / 2, -rw.width / 2);
    const c2 = corner(rw.length / 2, -rw.width / 2);
    const c3 = corner(rw.length / 2, rw.width / 2);
    const c4 = corner(-rw.length / 2, rw.width / 2);
    if (!c1 || !c2 || !c3 || !c4) continue;
    ctx.fillStyle = '#2c3138';
    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.lineTo(c4.x, c4.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, c1.scale * 1.6);
    ctx.beginPath();
    for (let s = -rw.length / 2 + 30; s < rw.length / 2 - 20; s += 56) {
      const p1 = corner(s, 0);
      const p2 = corner(s + 30, 0);
      if (p1 && p2) { ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); }
    }
    ctx.stroke();
    // Edge lights blink in sequence toward the far threshold — a landing cue that is not colour alone.
    for (let s = -rw.length / 2; s <= rw.length / 2; s += 58) {
      for (const side of [-1, 1]) {
        const p = corner(s, side * (rw.width / 2 + 4));
        if (!p) continue;
        const lit = ((time * 2 + s / 58) % 4) < 1.4;
        ctx.fillStyle = lit ? '#ffe27a' : 'rgba(255,226,122,0.35)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 2.2), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
