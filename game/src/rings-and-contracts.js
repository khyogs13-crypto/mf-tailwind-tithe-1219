// The tithe itself: 48 golden rings threaded along the island-chain route, and
// 24 mail contracts (8 cargoes × 3 runway fields) that give every leg a destination.
// Threading a ring banks a tailwind gust now and taxes your climb on the next leg —
// low rings pay more speed and charge more climb, high rings are the thrifty choice.
import { mulberry32, clamp } from './seeded-random.js';
import { terrainHeightAt } from './island-chains-terrain.js';

export const RING_COUNT = 48;
export const CONTRACT_COUNT = 24;
export const CARGO_KINDS = [
  'love letters', 'brass chronometers', 'vaccines on ice', 'wedding cake',
  'tide tables', 'racing pigeons', 'saffron parcels', 'a very patient cat',
];

export function generateRingRoute(world, seed) {
  const rand = mulberry32(seed * 104729 + 7);
  // Route polyline visits every chain centre and loops home.
  const waypoints = world.chainCenters.map((c) => ({ x: c.x, z: c.z }));
  waypoints.push({ x: waypoints[0].x, z: waypoints[0].z });
  const segments = [];
  let totalLength = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segments.push({ a, b, len, start: totalLength });
    totalLength += len;
  }
  const rings = [];
  for (let i = 0; i < RING_COUNT; i++) {
    const target = (i / RING_COUNT) * totalLength;
    const seg = segments.find((s) => target >= s.start && target <= s.start + s.len) || segments[segments.length - 1];
    const t = seg.len === 0 ? 0 : (target - seg.start) / seg.len;
    const x = seg.a.x + (seg.b.x - seg.a.x) * t + (rand() - 0.5) * 260;
    const z = seg.a.z + (seg.b.z - seg.a.z) * t + (rand() - 0.5) * 260;
    // Alternate the dilemma: low rings hug the coast, high rings ask for altitude.
    const tier = i % 3 === 0 ? 'high' : i % 3 === 1 ? 'low' : 'mid';
    const ground = terrainHeightAt(world, x, z);
    const baseAlt = tier === 'low' ? 78 : tier === 'mid' ? 165 : 285;
    const y = Math.max(baseAlt + rand() * 40, ground + 58);
    const dirX = (seg.b.x - seg.a.x) / (seg.len || 1);
    const dirZ = (seg.b.z - seg.a.z) / (seg.len || 1);
    rings.push({
      id: i,
      x, y, z,
      dirX, dirZ,
      radius: tier === 'low' ? 30 : 34,
      tier,
      gust: tier === 'low' ? 17 : tier === 'mid' ? 12 : 8, // m/s of free tailwind
      climbTax: tier === 'low' ? 0.85 : tier === 'mid' ? 0.6 : 0.38, // fraction of climb stolen
      taxSeconds: tier === 'low' ? 7 : 5,
      threaded: false,
      pulsePhase: rand() * Math.PI * 2,
    });
  }
  return rings;
}

export function generateMailContracts(world, seed) {
  const rand = mulberry32(seed * 31337 + 3);
  const contracts = [];
  for (const cargo of CARGO_KINDS) {
    for (const runway of world.runways) {
      contracts.push({
        cargo,
        runwayId: runway.id,
        destination: runway.name,
        pay: 500 + Math.floor(rand() * 500),
        fragile: cargo.includes('cake') || cargo.includes('cat') || cargo.includes('vaccines'),
      });
    }
  }
  // Seeded shuffle so a run's delivery order is stable for a given seed.
  for (let i = contracts.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [contracts[i], contracts[j]] = [contracts[j], contracts[i]];
  }
  return contracts.slice(0, CONTRACT_COUNT);
}

// Signed distance from the aircraft to a ring's plane; a sign flip inside the
// radius means the ring was threaded this step.
export function ringPlaneDistance(ring, x, z) {
  return (x - ring.x) * ring.dirX + (z - ring.z) * ring.dirZ;
}

export function ringRadialMiss(ring, x, y, z) {
  const along = ringPlaneDistance(ring, x, z);
  const px = x - ring.dirX * along;
  const pz = z - ring.dirZ * along;
  return Math.hypot(px - ring.x, y - ring.y, pz - ring.z);
}

export function drawGoldenRings(ctx, rings, camera, time, nextRingId) {
  // Far to near so nearer rings paint over distant ones.
  const visible = [];
  for (const ring of rings) {
    const p = camera.project(ring.x, ring.y, ring.z);
    if (p) visible.push({ ring, p });
  }
  visible.sort((a, b) => b.p.depth - a.p.depth);
  for (const { ring, p } of visible) {
    if (p.depth > 5200) continue;
    const isNext = ring.id === nextRingId && !ring.threaded;
    const pulse = 1 + Math.sin(time * 3 + ring.pulsePhase) * 0.045;
    // Project the ring's rim so it foreshortens honestly as you approach off-axis.
    const rightX = -ring.dirZ;
    const rightZ = ring.dirX;
    ctx.beginPath();
    const rimSteps = 28;
    let started = false;
    for (let s = 0; s <= rimSteps; s++) {
      const a = (s / rimSteps) * Math.PI * 2;
      const wx = ring.x + rightX * Math.cos(a) * ring.radius * pulse;
      const wy = ring.y + Math.sin(a) * ring.radius * pulse;
      const wz = ring.z + rightZ * Math.cos(a) * ring.radius * pulse;
      const rp = camera.project(wx, wy, wz);
      if (!rp) { started = false; continue; }
      if (!started) { ctx.moveTo(rp.x, rp.y); started = true; }
      else ctx.lineTo(rp.x, rp.y);
    }
    const width = clamp(p.scale * 3.4, 1.6, 15);
    if (ring.threaded) {
      ctx.strokeStyle = 'rgba(150,220,190,0.5)';
    } else if (isNext) {
      ctx.strokeStyle = '#ffd23e';
      ctx.shadowColor = 'rgba(255,190,40,0.95)';
      ctx.shadowBlur = 22;
    } else {
      ctx.strokeStyle = ring.tier === 'low' ? 'rgba(255,170,60,0.9)' : 'rgba(255,210,90,0.75)';
    }
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Tier chevrons: ▼ low pays big, ▲ high is thrifty — shape, not colour alone.
    if (!ring.threaded && p.depth < 2400) {
      const glyph = ring.tier === 'low' ? '▼' : ring.tier === 'high' ? '▲' : '◆';
      ctx.fillStyle = isNext ? '#fff3c4' : 'rgba(255,240,200,0.85)';
      ctx.font = `700 ${clamp(p.scale * 15, 10, 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(glyph, p.x, p.y - ring.radius * p.scale * pulse - 8);
    }
    if (isNext && p.depth < 3200) {
      ctx.fillStyle = 'rgba(20,24,32,0.72)';
      const label = `NEXT RING · ${Math.round(p.depth)} m · +${ring.gust} m/s gust, −${Math.round(ring.climbTax * 100)}% climb`;
      ctx.font = '700 13px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 18;
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2, p.y - ring.radius * p.scale * pulse - 58, w, 24, 8);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(label, p.x, p.y - ring.radius * p.scale * pulse - 42);
    }
  }
}
