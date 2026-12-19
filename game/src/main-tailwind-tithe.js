// TAILWIND TITHE — a mail-pilot flight game over a seeded island archipelago.
// Every golden ring you thread banks a tailwind gust but steals climb from the
// next leg: dive through the low ring for speed, or spend altitude on the high
// ring to stay aloft. Deliver 24 mail contracts across 6 island chains, thread
// 48 rings, dodge 12 crosswind fronts, and land on 3 runway strips to refuel.
import { clamp, lerp, smoothstep, wrapAngle, formatClock, hashNoise, mulberry32 } from './seeded-random.js';
import { generateArchipelago, terrainHeightAt, isOverRunway, drawIslandTerrain, drawRunwayStrips } from './island-chains-terrain.js';
import { generateRingRoute, generateMailContracts, ringPlaneDistance, ringRadialMiss, drawGoldenRings } from './rings-and-contracts.js';
import { generateWeatherFronts, sampleCrosswind, drawWeatherFronts } from './weather-fronts.js';
import { createAircraftState, stepFlightPhysics, applyRingTithe } from './flight-physics.js';
import { createChaseCamera } from './chase-camera-projection.js';
import { LIVERIES, drawMailPlane, drawCockpitFrame } from './aircraft-render.js';
import { drawInstrumentPanel, drawCompassStrip, drawScoreAndObjective, drawMinimap, drawWarningBanner, drawHudPanel } from './hud-instruments.js';
import { createAudioEngine } from './audio-engine.js';
import { createInputControls } from './input-controls.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shotMode = params.get('shot'); // start | play | land | end — deterministic screenshot scenes
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let viewW = 1280;
let viewH = 720;
function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.resize(viewW, viewH);
}

const world = generateArchipelago(seed);
const rings = generateRingRoute(world, seed);
const contracts = generateMailContracts(world, seed);
const fronts = generateWeatherFronts(world, seed);
const camera = createChaseCamera(viewW, viewH);
const audio = createAudioEngine();

const homeRunway = world.runways[0];
// Start airborne over the home strip, already pointed at the first golden ring,
// high enough that no hillside can collect its tithe before the player acts.
const startPose = {
  x: homeRunway.x,
  y: 300,
  z: homeRunway.z,
  heading: Math.atan2(rings[0].x - homeRunway.x, -(rings[0].z - homeRunway.z)),
};

const game = {
  screen: 'start', // start | play | pause | help | end
  helpFrom: 'start',
  plane: createAircraftState(startPose),
  liveryIndex: 0,
  score: 0,
  displayScore: 0,
  combo: 1,
  comboSecondsLeft: 0,
  ringsThreaded: 0,
  delivered: 0,
  contractIndex: 0,
  elapsed: 0,
  dayT: 0.3, // 0 dawn … 0.5 noon … 1 night, wraps
  rain: 0,
  windX: 0,
  windZ: 0,
  endReason: '',
  endTitle: '',
  landedRunwayId: -1,
  stallWarnedAt: -9,
  message: '',
  messageSecondsLeft: 0,
  fps: 60,
  objectiveText: '',
};

const input = createInputControls(canvas, handleAction);

function currentContract() {
  return contracts[Math.min(game.contractIndex, contracts.length - 1)];
}
function nextRing() {
  return rings.find((ring) => !ring.threaded) || null;
}

function showMessage(text, seconds = 3.2) {
  game.message = text;
  game.messageSecondsLeft = seconds;
  statusLine.textContent = text;
}

function handleAction(action) {
  audio.ensureStarted();
  if (action === 'mute') {
    showMessage(audio.toggleMute() ? 'Sound off (M to unmute)' : 'Sound on');
    return;
  }
  if (action === 'camera') {
    camera.mode = camera.mode === 'chase' ? 'cockpit' : 'chase';
    showMessage(camera.mode === 'cockpit' ? 'Cockpit view — gauges lit, nose ahead' : 'Chase view');
    audio.click();
    return;
  }
  if (action === 'livery') {
    game.liveryIndex = (game.liveryIndex + 1) % LIVERIES.length;
    showMessage(`Livery ${game.liveryIndex + 1}/9: ${LIVERIES[game.liveryIndex].name}`);
    audio.click();
    return;
  }
  if (action === 'help') {
    if (game.screen === 'help') game.screen = game.helpFrom;
    else { game.helpFrom = game.screen === 'pause' ? 'pause' : game.screen; game.screen = 'help'; }
    audio.click();
    return;
  }
  if (action === 'pause') {
    if (game.screen === 'play') game.screen = 'pause';
    else if (game.screen === 'pause') game.screen = 'play';
    else if (game.screen === 'help') game.screen = game.helpFrom;
    audio.click();
    return;
  }
  if (action === 'restart') { resetRun(); return; }
  if (action === 'start' || action === 'pointer') {
    if (game.screen === 'start') {
      game.plane = createAircraftState(startPose); // leave the ambient circle behind
      camera.heading = game.plane.heading;
      trail.length = 0;
      startFlying();
    }
    else if (game.screen === 'end' && action === 'start') resetRun();
    else if (game.screen === 'pause' && action === 'start') game.screen = 'play';
  }
}

function startFlying() {
  game.screen = 'play';
  audio.click();
  const contract = currentContract();
  showMessage(`✉ First contract: ${contract.cargo} → ${contract.destination}. Thread the golden ring ahead!`, 4.5);
}

function resetRun() {
  game.plane = createAircraftState(startPose);
  for (const ring of rings) ring.threaded = false;
  game.score = 0;
  game.displayScore = 0;
  game.combo = 1;
  game.ringsThreaded = 0;
  game.delivered = 0;
  game.contractIndex = 0;
  game.elapsed = 0;
  game.landedRunwayId = -1;
  game.endReason = '';
  camera.mode = 'chase';
  camera.heading = game.plane.heading;
  trail.length = 0;
  startFlying();
}

function endRun(title, reason) {
  game.screen = 'end';
  game.endTitle = title;
  game.endReason = reason;
  audio.updateEngine(0, 0, false);
}

// ---------------------------------------------------------------- particles
const MAX_PARTICLES = 420;
const particles = Array.from({ length: MAX_PARTICLES }, () => ({ alive: false }));
let particleCursor = 0;
function spawnParticles(x, y, z, count, colour, speed = 26, life = 1.1) {
  const n = reducedMotion ? Math.ceil(count / 3) : count;
  for (let i = 0; i < n; i++) {
    const p = particles[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    const angle = Math.random() * Math.PI * 2;
    const up = (Math.random() - 0.3) * speed;
    p.alive = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = Math.cos(angle) * speed * Math.random();
    p.vy = up;
    p.vz = Math.sin(angle) * speed * Math.random();
    p.life = life * (0.6 + Math.random() * 0.7);
    p.maxLife = p.life;
    p.colour = colour;
    p.size = 2 + Math.random() * 3.4;
  }
}
const scoreFlyers = []; // screen-space bursts that fly into the score panel
const floaters = []; // rising score text
function spawnScoreFlyer(fromX, fromY, points) {
  if (!reducedMotion) {
    for (let i = 0; i < 10; i++) {
      scoreFlyers.push({ x: fromX, y: fromY, t: -i * 0.045, jx: (Math.random() - 0.5) * 60, jy: (Math.random() - 0.5) * 40 });
    }
  }
  floaters.push({ x: fromX, y: fromY - 14, text: `+${points}`, life: 1.25 });
}

const trail = []; // recent aircraft positions for the speed ribbon

// ---------------------------------------------------------------- sky & day
const SKY_KEYS = [
  { t: 0.0, top: [58, 74, 128], horizon: [255, 176, 102], light: 0.82 },
  { t: 0.22, top: [64, 140, 214], horizon: [196, 230, 246], light: 1.05 },
  { t: 0.5, top: [52, 132, 216], horizon: [205, 236, 250], light: 1.12 },
  { t: 0.74, top: [70, 92, 168], horizon: [255, 150, 84], light: 0.88 },
  { t: 0.9, top: [16, 24, 54], horizon: [70, 80, 120], light: 0.5 },
  { t: 1.0, top: [58, 74, 128], horizon: [255, 176, 102], light: 0.82 },
];
function skyAt(dayT) {
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    const a = SKY_KEYS[i];
    const b = SKY_KEYS[i + 1];
    if (dayT >= a.t && dayT <= b.t) {
      const f = (dayT - a.t) / (b.t - a.t);
      const mix = (ca, cb) => ca.map((v, k) => Math.round(lerp(v, cb[k], f)));
      return { top: mix(a.top, b.top), horizon: mix(a.horizon, b.horizon), light: lerp(a.light, b.light, f) };
    }
  }
  return SKY_KEYS[0];
}
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

const cloudRand = mulberry32(seed * 97 + 5);
const clouds = Array.from({ length: 72 }, () => ({
  x: (cloudRand() - 0.5) * 13000,
  y: 360 + cloudRand() * 220,
  z: (cloudRand() - 0.5) * 13000,
  size: 130 + cloudRand() * 260,
  puffs: 4 + Math.floor(cloudRand() * 4),
}));

function drawSkyAndClouds(time, sky) {
  const grad = ctx.createLinearGradient(0, 0, 0, viewH * 0.72);
  grad.addColorStop(0, rgb(sky.top));
  grad.addColorStop(1, rgb(sky.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewW, viewH);
  // Stars fade in at night.
  const night = smoothstep(0.82, 0.95, game.dayT) * (1 - smoothstep(0.98, 1.0, game.dayT)) + smoothstep(0.06, 0.0, game.dayT);
  if (night > 0.03) {
    ctx.fillStyle = `rgba(255,255,255,${0.85 * clamp(night, 0, 1)})`;
    for (let i = 0; i < 110; i++) {
      const sx = hashNoise(i, 3) * viewW;
      const sy = hashNoise(i, 11) * viewH * 0.5;
      ctx.fillRect(sx, sy, hashNoise(i, 7) > 0.85 ? 2.4 : 1.4, 1.4);
    }
  }
  // Sun disc, positioned by time of day relative to camera heading.
  const sunAngle = (game.dayT - 0.5) * Math.PI * 1.7;
  const sunHeading = 2.2;
  const rel = wrapAngle(sunHeading - camera.heading);
  if (Math.abs(rel) < 1.4 && game.dayT < 0.92) {
    const sx = viewW / 2 + Math.tan(rel) * camera.focal;
    const sy = viewH * 0.52 - Math.cos(sunAngle) * viewH * 0.42;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 130);
    glow.addColorStop(0, 'rgba(255,244,196,0.95)');
    glow.addColorStop(0.25, 'rgba(255,214,120,0.55)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(sx, sy, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  // Clouds drift slowly and wrap around the aircraft so the sky never empties.
  const sorted = clouds
    .map((cloud) => ({ cloud, p: camera.project(
      game.plane.x + wrapOffset(cloud.x - game.plane.x, 13000),
      cloud.y,
      game.plane.z + wrapOffset(cloud.z - game.plane.z, 13000)) }))
    .filter((entry) => entry.p && entry.p.depth < 7000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { cloud, p } of sorted) {
    const w = cloud.size * p.scale;
    if (w < 8) continue;
    ctx.fillStyle = `rgba(255,255,255,${clamp(0.5 * sky.light, 0.22, 0.62)})`;
    for (let puff = 0; puff < cloud.puffs; puff++) {
      const px = p.x + (hashNoise(cloud.size | 0, puff) - 0.5) * w * 1.15;
      const py = p.y + (hashNoise(puff, cloud.size | 0) - 0.5) * w * 0.22 + Math.sin(time * 0.2 + puff) * 1.5;
      ctx.beginPath();
      ctx.ellipse(px, py, w * (0.34 + hashNoise(puff, 9) * 0.22), w * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
function wrapOffset(value, span) {
  return ((value + span / 2) % span + span) % span - span / 2;
}

function drawBirdFlocks(time) {
  ctx.strokeStyle = 'rgba(24,32,44,0.75)';
  ctx.lineWidth = 2;
  for (let flock = 0; flock < 3; flock++) {
    const cx = game.plane.x + Math.sin(time * 0.05 + flock * 2.1) * 900;
    const cz = game.plane.z + Math.cos(time * 0.04 + flock * 1.7) * 900;
    for (let bird = 0; bird < 7; bird++) {
      const p = camera.project(cx + (bird % 3) * 26 - 26, 240 + flock * 40 + Math.sin(time * 2 + bird) * 4, cz + Math.floor(bird / 3) * 30);
      if (!p || p.depth > 2600) continue;
      const flap = Math.sin(time * 9 + bird * 1.3) * 4 * p.scale;
      const wing = 9 * p.scale;
      ctx.beginPath();
      ctx.moveTo(p.x - wing, p.y + flap);
      ctx.quadraticCurveTo(p.x, p.y - 3 * p.scale, p.x, p.y);
      ctx.quadraticCurveTo(p.x, p.y - 3 * p.scale, p.x + wing, p.y + flap);
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------- simulation
function threadRing(ring) {
  ring.threaded = true;
  game.ringsThreaded++;
  game.combo = game.comboSecondsLeft > 0 ? Math.min(9, game.combo + 1) : 1;
  game.comboSecondsLeft = 14;
  const points = Math.round((ring.tier === 'low' ? 160 : ring.tier === 'mid' ? 120 : 100) * game.combo);
  game.score += points;
  applyRingTithe(game.plane, ring);
  spawnParticles(ring.x, ring.y, ring.z, 46, '#ffd23e', 34, 1.3);
  const screen = camera.project(ring.x, ring.y, ring.z);
  if (screen) spawnScoreFlyer(screen.x, screen.y, points);
  audio.ringChime(game.combo);
  setTimeout(() => audio.titheThud(), 140);
  camera.addTrauma(0.16, reducedMotion);
  showMessage(`◎ ${ring.tier.toUpperCase()} ring threaded! +${ring.gust} m/s gust — but climb taxed −${Math.round(ring.climbTax * 100)}% for ${ring.taxSeconds}s`, 3.4);
}

function handleTouchdown(runway) {
  const plane = game.plane;
  plane.grounded = true;
  plane.y = runway.elevation + 3.2;
  plane.pitch = 0;
  plane.roll = 0;
  if (game.landedRunwayId === runway.id) return;
  game.landedRunwayId = runway.id;
  const wasEmpty = plane.fuel < 99;
  plane.fuel = 100;
  spawnParticles(plane.x, plane.y + 2, plane.z, 26, '#e8dcc0', 15, 0.9);
  const contract = currentContract();
  if (contract && contract.runwayId === runway.id && game.delivered < contracts.length) {
    game.delivered++;
    game.contractIndex++;
    game.score += contract.pay;
    audio.deliveryFanfare();
    const screen = camera.project(plane.x, plane.y + 14, plane.z);
    if (screen) spawnScoreFlyer(screen.x, screen.y, contract.pay);
    if (game.delivered >= contracts.length) {
      endRun('🏆 ALL 24 CONTRACTS DELIVERED', 'Every letter, cake and patient cat arrived. The archipelago owes you a tailwind.');
      return;
    }
    const next = currentContract();
    showMessage(`✉ Delivered ${contract.cargo} to ${runway.name}! +${contract.pay}. Next: ${next.cargo} → ${next.destination}. Throttle up + ↑ to take off.`, 5);
  } else {
    audio.deliveryFanfare();
    showMessage(`🛬 Landed at ${runway.name}${wasEmpty ? ' — refuelled to 100%' : ''}. Contract cargo goes to ${contract.destination}. Throttle up + ↑ to take off.`, 4.5);
  }
}

function crashInto(groundHeight) {
  const plane = game.plane;
  plane.crashed = true;
  spawnParticles(plane.x, plane.y + 4, plane.z, 90, '#ffab5e', 42, 1.6);
  spawnParticles(plane.x, plane.y + 4, plane.z, 50, '#5a5a5a', 24, 2.2);
  camera.addTrauma(0.9, reducedMotion);
  audio.crashThud();
  const inWater = groundHeight < 1.5;
  endRun(
    inWater ? '🌊 DITCHED IN THE SEA' : '💥 INTO THE HILLSIDE',
    inWater
      ? 'The mail floats. You mostly float. Thread rings for speed, but never spend altitude you cannot repay.'
      : 'The island always collects its tithe. Land slow, aligned and gentle on a marked strip — or stay aloft.');
}

function stepSimulation(dt) {
  const plane = game.plane;
  game.elapsed += dt;
  game.dayT = (game.dayT + dt / 460) % 1;
  if (game.comboSecondsLeft > 0) {
    game.comboSecondsLeft -= dt;
    if (game.comboSecondsLeft <= 0) game.combo = 1;
  }
  if (game.messageSecondsLeft > 0) game.messageSecondsLeft -= dt;

  const wind = sampleCrosswind(fronts, plane.x, plane.z, game.elapsed);
  game.windX = wind.windX;
  game.windZ = wind.windZ;
  game.rain = wind.rain;

  const before = { x: plane.x, y: plane.y, z: plane.z };
  const flightInput = input.readFlightInput();
  const events = stepFlightPhysics(plane, flightInput, wind, dt);
  for (const event of events) {
    if (event === 'stall-start') {
      camera.addTrauma(0.35, reducedMotion);
      if (game.elapsed - game.stallWarnedAt > 2.5) { audio.stallBuzzer(); game.stallWarnedAt = game.elapsed; }
    }
    if (event === 'tithe-lifted') { audio.titheLifted(); showMessage('Tithe lifted — full climb restored!', 2.2); }
    if (event === 'fuel-empty') showMessage('⛽ Fuel empty! Glide to a runway strip and land to refuel.', 4);
  }

  // Ring threading: plane-of-ring sign flip inside the rim.
  for (const ring of rings) {
    if (ring.threaded) continue;
    if (Math.abs(ring.x - plane.x) > 160 || Math.abs(ring.z - plane.z) > 160) continue;
    const d0 = ringPlaneDistance(ring, before.x, before.z);
    const d1 = ringPlaneDistance(ring, plane.x, plane.z);
    if (d0 < 0 && d1 >= 0 && ringRadialMiss(ring, plane.x, plane.y, plane.z) < ring.radius) threadRing(ring);
  }

  // Ground contact: runway landing, rollout, takeoff, or a crash.
  const ground = terrainHeightAt(world, plane.x, plane.z);
  if (plane.grounded) {
    const runway = isOverRunway(world, plane.x, plane.z, 26);
    plane.y = (runway ? runway.elevation : Math.max(ground, 0)) + 3.2;
    plane.speed = Math.max(0, plane.speed - dt * (plane.throttle > 0.55 ? -6.5 : 9));
    if (flightInput.pitchInput > 0.25 && plane.speed > 40) {
      plane.grounded = false;
      plane.y += 3;
      plane.pitch = 0.24;
      game.landedRunwayId = -1;
      showMessage('🛫 Airborne again — the next ring is already charging interest.', 2.6);
    } else if (!runway && ground < plane.y - 14) {
      plane.grounded = false; // rolled off the plateau edge
    } else if (plane.fuel <= 0 && plane.speed < 2 && !runway) {
      endRun('⛽ STRANDED WITHOUT FUEL', 'No strip, no fuel, no post. Land on a marked runway to refuel before the gauge reads E.');
    }
  } else if (plane.y <= Math.max(ground, 0) + 3.2) {
    const runway = isOverRunway(world, plane.x, plane.z, 4);
    const headingDiff = runway
      ? Math.min(Math.abs(wrapAngle(plane.heading - runway.heading)), Math.abs(wrapAngle(plane.heading - runway.heading - Math.PI)))
      : 9;
    const gentle = plane.verticalSpeed > -10.5 && plane.speed < 54 && Math.abs(plane.roll) < 0.5;
    if (runway && gentle && headingDiff < 0.55) handleTouchdown(runway);
    else crashInto(ground);
  }
  if (plane.y > ground + 30) game.landedRunwayId = plane.grounded ? game.landedRunwayId : game.landedRunwayId;

  // Trail ribbon points.
  trail.push({ x: plane.x, y: plane.y - 1, z: plane.z });
  if (trail.length > 42) trail.shift();

  audio.updateEngine(plane.throttle, plane.speed, game.screen === 'play');
}

// Ambient autopilot for start/end screens: a lazy circle over the home strip
// at safe altitude, so the scene stays alive and never clips a hillside.
function stepAmbient(dt, time) {
  const plane = game.plane;
  const orbitAngle = time * 0.11;
  const orbitRadius = 720;
  plane.x = homeRunway.x + Math.sin(orbitAngle) * orbitRadius;
  plane.z = homeRunway.z - Math.cos(orbitAngle) * orbitRadius;
  plane.heading = wrapAngle(orbitAngle + Math.PI / 2);
  plane.roll = 0.4;
  plane.pitch = 0.05 + Math.sin(time * 0.7) * 0.05;
  plane.speed = 62;
  plane.throttle = 0.66;
  plane.y = 330 + Math.sin(time * 0.45) * 24;
  plane.verticalSpeed = Math.cos(time * 0.45) * 11;
  trail.push({ x: plane.x, y: plane.y - 1, z: plane.z });
  if (trail.length > 42) trail.shift();
}

// ---------------------------------------------------------------- drawing
function drawTrailAndParticles(dt) {
  // Speed ribbon behind the aircraft.
  if (camera.mode === 'chase' && trail.length > 2) {
    for (let i = 1; i < trail.length; i++) {
      const a = camera.project(trail[i - 1].x, trail[i - 1].y, trail[i - 1].z);
      const b = camera.project(trail[i].x, trail[i].y, trail[i].z);
      if (!a || !b) continue;
      const f = i / trail.length;
      ctx.strokeStyle = game.plane.gustSecondsLeft > 0
        ? `rgba(255,210,62,${f * 0.75})`
        : `rgba(255,255,255,${f * 0.4})`;
      ctx.lineWidth = 1 + f * 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  for (const p of particles) {
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 22 * dt;
    const screen = camera.project(p.x, p.y, p.z);
    if (!screen) continue;
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, Math.max(1, p.size * screen.scale * 0.55), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSpeedLinesAndRain(time) {
  const plane = game.plane;
  if (!reducedMotion && (plane.gustSecondsLeft > 0 || plane.speed > 92) && game.screen === 'play') {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    const cx = viewW / 2;
    const cy = viewH / 2;
    for (let i = 0; i < 26; i++) {
      const angle = hashNoise(i, Math.floor(time * 14)) * Math.PI * 2;
      const r0 = Math.min(viewW, viewH) * (0.34 + hashNoise(i, 4) * 0.2);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
      ctx.lineTo(cx + Math.cos(angle) * (r0 + 46), cy + Math.sin(angle) * (r0 + 46));
      ctx.stroke();
    }
  }
  if (game.rain > 0.12 && game.screen === 'play') {
    ctx.strokeStyle = `rgba(205,228,250,${0.16 + game.rain * 0.4})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const drops = Math.floor(90 * game.rain);
    for (let i = 0; i < drops; i++) {
      const x = ((hashNoise(i, 21) * viewW + time * (140 + game.windX * 22)) % viewW + viewW) % viewW;
      const y = ((hashNoise(i, 33) * viewH + time * 620) % viewH + viewH) % viewH;
      ctx.moveTo(x, y);
      ctx.lineTo(x + game.windX * 1.6, y + 17);
    }
    ctx.stroke();
  }
}

function drawObjectiveArrow() {
  const ring = nextRing();
  if (!ring || game.screen !== 'play') return;
  const p = camera.project(ring.x, ring.y, ring.z);
  const margin = 96;
  const offscreen = !p || p.x < margin || p.x > viewW - margin || p.y < margin || p.y > viewH - 170;
  if (!offscreen) return;
  const bearing = Math.atan2(ring.x - game.plane.x, -(ring.z - game.plane.z));
  const rel = wrapAngle(bearing - camera.heading);
  const cx = viewW / 2 + Math.sin(rel) * (viewW / 2 - margin);
  const cy = clamp(viewH / 2 - Math.cos(rel) * 60 + (p ? clamp(p.y - viewH / 2, -160, 160) : 0), 120, viewH - 190);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffd23e';
  ctx.strokeStyle = '#0d131b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(13, 12);
  ctx.lineTo(0, 5);
  ctx.lineTo(-13, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#fff3d6';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const distance = Math.round(Math.hypot(ring.x - game.plane.x, ring.z - game.plane.z));
  ctx.fillText(`◎ ${distance} m`, cx, cy + 34);
}

function drawButtons() {
  const defs = [
    { action: 'pause', label: game.screen === 'pause' ? '▶' : '❚❚', hint: 'P' },
    { action: 'help', label: '?', hint: 'H' },
    { action: 'mute', label: audio.muted ? 'MUTE' : 'SND', hint: 'M' },
    { action: 'camera', label: 'CAM', hint: 'C' },
    { action: 'livery', label: 'LIV', hint: 'L' },
  ];
  input.buttons = [];
  defs.forEach((def, i) => {
    const x = viewW - 62;
    const y = 206 + i * 52;
    drawHudPanel(ctx, x, y, 50, 44, 11);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(def.label, x + 25, y + 21);
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,243,214,0.65)';
    ctx.fillText(def.hint, x + 25, y + 36);
    input.buttons.push({ x, y, w: 50, h: 44, action: def.action });
  });
}

function drawFloatersAndFlyers(dt) {
  for (let i = scoreFlyers.length - 1; i >= 0; i--) {
    const flyer = scoreFlyers[i];
    flyer.t += dt * 1.5;
    if (flyer.t < 0) continue;
    if (flyer.t >= 1) { scoreFlyers.splice(i, 1); continue; }
    const f = flyer.t * flyer.t;
    const x = lerp(flyer.x + flyer.jx, 92, f);
    const y = lerp(flyer.y + flyer.jy, 52, f) - Math.sin(flyer.t * Math.PI) * 70;
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(x, y, 4.5 - f * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  for (let i = floaters.length - 1; i >= 0; i--) {
    const floater = floaters[i];
    floater.life -= dt;
    floater.y -= dt * 44;
    if (floater.life <= 0) { floaters.splice(i, 1); continue; }
    ctx.globalAlpha = clamp(floater.life, 0, 1);
    ctx.fillStyle = '#ffe27a';
    ctx.strokeStyle = 'rgba(13,19,27,0.8)';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeText(floater.text, floater.x, floater.y);
    ctx.fillText(floater.text, floater.x, floater.y);
  }
  ctx.globalAlpha = 1;
}

function wrappedText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy + lineHeight;
}

function drawStartScreen(time) {
  const panelW = Math.min(640, viewW - 40);
  const panelX = (viewW - panelW) / 2;
  const panelY = viewH * 0.1;
  ctx.fillStyle = 'rgba(10,16,24,0.72)';
  ctx.strokeStyle = 'rgba(255,210,62,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, 300, 22);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText('TAILWIND TITHE', viewW / 2, panelY + 66);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 17.5px system-ui, sans-serif';
  let y = wrappedText(
    'Every ring you thread steals climb from your next leg — dive for speed, or spend altitude to stay aloft.',
    viewW / 2, panelY + 102, panelW - 70, 25);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#cfe6ff';
  y = wrappedText(
    '◎ 48 golden rings · 6 island chains · 12 crosswind fronts · 24 mail contracts · 3 runways · 9 liveries',
    viewW / 2, y + 8, panelW - 60, 23);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15.5px system-ui, sans-serif';
  y = wrappedText(
    'W/S or ↑/↓ pitch · A/D or ←/→ bank · Shift/Ctrl throttle · B brake · drag mouse to steer · wheel = throttle',
    viewW / 2, y + 8, panelW - 60, 23);
  const pulse = 1 + Math.sin(time * 3.4) * 0.035;
  ctx.save();
  ctx.translate(viewW / 2, panelY + 262);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath();
  ctx.roundRect(-168, -24, 336, 48, 14);
  ctx.fill();
  ctx.fillStyle = '#221a05';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('▶  PRESS ENTER / CLICK TO FLY', 0, 7);
  ctx.restore();
  input.buttons.push({ x: viewW / 2 - 168, y: panelY + 238, w: 336, h: 48, action: 'start' });
}

function drawHelpOverlay() {
  ctx.fillStyle = 'rgba(8,12,18,0.78)';
  ctx.fillRect(0, 0, viewW, viewH);
  const panelW = Math.min(680, viewW - 40);
  const x = (viewW - panelW) / 2;
  const y = Math.max(30, viewH * 0.08);
  drawHudPanel(ctx, x, y, panelW, Math.min(viewH - 60, 520), 20);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('✈ HOW TO FLY THE TITHE', x + 34, y + 48);
  const lines = [
    ['The dilemma', 'Threading a golden ring pays a tailwind gust instantly, then taxes your climb for seconds. ▼ low rings pay +17 m/s but steal 85% of climb; ▲ high rings pay +8 and steal 38%.'],
    ['Pitch & bank', 'W/S or ↑/↓ pitch, A/D or ←/→ bank into turns. Or hold-drag the mouse; wheel is throttle.'],
    ['Throttle & brake', 'Shift / Ctrl (or + / −) for throttle, B/F for air brake. Speed is altitude in the bank — diving spends it back.'],
    ['Stall', 'Below 26 m/s the wing lets go: nose drops, spin starts. Dive to regain speed, then climb gently.'],
    ['Mail & fuel', 'Land slow, aligned and gentle on a lit strip to deliver the contract cargo and refuel. Take off with throttle + ↑.'],
    ['Weather', '⛈ fronts shove you sideways with crosswind and rain. The label shows wind strength before you enter.'],
    ['Views & paint', 'C toggles chase/cockpit, L cycles 9 liveries, P pauses, M mutes, R restarts, H closes this help.'],
  ];
  let cy = y + 86;
  for (const [title, body] of lines) {
    ctx.fillStyle = '#ffe9b0';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(title, x + 34, cy);
    ctx.fillStyle = '#eaf2fb';
    ctx.font = '600 14.5px system-ui, sans-serif';
    cy = wrappedText(body, x + 34, cy + 21, panelW - 68, 20) + 10;
  }
}

function drawPauseOverlay() {
  ctx.fillStyle = 'rgba(8,12,18,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText('⏸ PAUSED', viewW / 2, viewH * 0.42);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('P or Enter to resume · H for help · R to restart', viewW / 2, viewH * 0.42 + 42);
}

function drawEndScreen() {
  const panelW = Math.min(620, viewW - 40);
  const x = (viewW - panelW) / 2;
  const y = viewH * 0.12;
  ctx.fillStyle = 'rgba(10,16,24,0.8)';
  ctx.strokeStyle = 'rgba(255,210,62,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, panelW, 330, 22);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 38px system-ui, sans-serif';
  ctx.fillText(game.endTitle, viewW / 2, y + 58);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '600 16px system-ui, sans-serif';
  let cy = wrappedText(game.endReason, viewW / 2, y + 94, panelW - 80, 24);
  const stats = [
    ['Final score', game.score.toLocaleString('en-US')],
    ['Rings threaded', `${game.ringsThreaded} / 48`],
    ['Contracts delivered', `${game.delivered} / 24`],
    ['Time aloft', formatClock(game.elapsed)],
  ];
  cy += 14;
  ctx.font = '700 17px system-ui, sans-serif';
  for (const [label, value] of stats) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText(label, x + 90, cy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x + panelW - 90, cy);
    cy += 32;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText('↻  PRESS ENTER / R TO FLY AGAIN', viewW / 2, y + 302);
  input.buttons.push({ x: viewW / 2 - 190, y: y + 272, w: 380, h: 46, action: 'start' });
}

function updateObjectiveText() {
  const contract = currentContract();
  const ring = nextRing();
  const plane = game.plane;
  if (plane.grounded) {
    game.objectiveText = `🛬 On the strip — refuelled. Next: ${contract.cargo} → ${contract.destination} · throttle + ↑ to take off`;
  } else if (ring) {
    const ringDist = Math.round(Math.hypot(ring.x - plane.x, ring.z - plane.z));
    game.objectiveText = `✉ ${contract.cargo} → ${contract.destination}   ·   ◎ next ${ring.tier} ring ${ringDist} m (+${ring.gust} gust, −${Math.round(ring.climbTax * 100)}% climb)`;
  } else {
    game.objectiveText = `✉ ${contract.cargo} → ${contract.destination} — all 48 rings threaded!`;
  }
}

function render(time, dt) {
  const sky = skyAt(game.dayT);
  drawSkyAndClouds(time, sky);
  camera.followAircraft(game.plane, Math.max(dt, 1 / 240), time, reducedMotion);
  drawIslandTerrain(ctx, world, camera, game.plane.x, game.plane.z, sky.light, time, sky.horizon);
  drawRunwayStrips(ctx, world, camera, time);
  drawWeatherFronts(ctx, fronts, camera, time);
  drawGoldenRings(ctx, rings, camera, time, nextRing() ? nextRing().id : -1);
  drawBirdFlocks(time);
  drawTrailAndParticles(dt);

  // The aircraft, large in frame; shadow blob on the ground below for height judgement.
  const plane = game.plane;
  if (camera.mode === 'chase') {
    const ground = Math.max(terrainHeightAt(world, plane.x, plane.z), 0);
    const shadow = camera.project(plane.x, ground + 1, plane.z);
    if (shadow && plane.y - ground < 420) {
      ctx.fillStyle = `rgba(10,20,30,${clamp(0.34 - (plane.y - ground) / 1400, 0.05, 0.34)})`;
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, 46 * shadow.scale * 8, 13 * shadow.scale * 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const size = clamp(viewH * 0.105, 50, 88);
    drawMailPlane(ctx, viewW / 2, viewH * 0.6, size, plane.roll * 0.82, plane.pitch, LIVERIES[game.liveryIndex], time, plane.throttle);
  } else {
    drawCockpitFrame(ctx, viewW, viewH, plane.roll, plane.pitch, LIVERIES[game.liveryIndex]);
  }

  drawSpeedLinesAndRain(time);
  updateObjectiveText();
  game.displayScore += (game.score - game.displayScore) * Math.min(1, dt * 5);
  if (Math.abs(game.score - game.displayScore) < 1) game.displayScore = game.score;

  drawCompassStrip(ctx, viewW, plane);
  drawScoreAndObjective(ctx, viewW, {
    displayScore: game.displayScore,
    ringsThreaded: game.ringsThreaded,
    delivered: game.delivered,
    combo: game.combo,
    objectiveText: game.objectiveText,
    hideObjective: game.screen === 'start' || game.screen === 'end' || game.screen === 'help',
  });
  drawMinimap(ctx, viewW, world, rings, plane, nextRing() ? nextRing().id : -1, currentContract().runwayId);
  drawInstrumentPanel(ctx, viewW, viewH, plane, { tax: plane.titheTax, secondsLeft: plane.titheSecondsLeft });
  drawObjectiveArrow();
  drawButtons();
  drawFloatersAndFlyers(dt);

  if (plane.stalled && game.screen === 'play') {
    drawWarningBanner(ctx, viewW, viewH, '⚠ STALL — WING LET GO', 'Push the nose DOWN (S / ↓), regain speed past 26 m/s, then climb gently');
  } else if (plane.fuel < 15 && plane.fuel > 0 && game.screen === 'play' && !plane.grounded) {
    drawWarningBanner(ctx, viewW, viewH, '⛽ FUEL CRITICAL', 'Land on a lit runway strip to refuel — glide, do not climb', '#ffb02e');
  }

  if (game.messageSecondsLeft > 0 && game.screen === 'play') {
    ctx.font = '700 15px system-ui, sans-serif';
    const w = Math.min(viewW - 40, ctx.measureText(game.message).width + 36);
    const y = viewH - 178;
    drawHudPanel(ctx, (viewW - w) / 2, y, w, 36, 12);
    ctx.fillStyle = '#fff3d6';
    ctx.textAlign = 'center';
    ctx.fillText(game.message, viewW / 2, y + 23);
  }

  if (game.screen === 'start') drawStartScreen(time);
  else if (game.screen === 'help') drawHelpOverlay();
  else if (game.screen === 'pause') drawPauseOverlay();
  else if (game.screen === 'end') drawEndScreen();

  // Controls hint, bottom-left, always honest about the keys.
  ctx.fillStyle = 'rgba(255,243,214,0.72)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('W/S pitch · A/D bank · Shift/Ctrl throttle · B brake · C camera · L livery · P pause · H help', 14, viewH - 14);
}

// ---------------------------------------------------------------- shot scenes
function applyShotScene(mode) {
  const plane = game.plane;
  game.dayT = 0.3;
  if (mode === 'play') {
    // Cover: banked chase view low over the sea, golden ring ahead, island coast
    // beyond it, tithe active. (Ring 25 is the seed-1 low ring over open water.)
    const ring = rings[25];
    for (let i = 0; i < 25; i++) rings[i].threaded = true;
    game.ringsThreaded = 25;
    game.score = 5180;
    game.displayScore = 5180;
    game.combo = 4;
    game.comboSecondsLeft = 11;
    game.delivered = 6;
    game.contractIndex = 6;
    plane.x = ring.x - ring.dirX * 400;
    plane.z = ring.z - ring.dirZ * 400;
    plane.y = ring.y - 14; // ring rides above the nose, clear of the wingspan
    plane.heading = Math.atan2(ring.dirX, -ring.dirZ);
    plane.roll = 0.3;
    plane.pitch = 0.1;
    plane.speed = 84;
    plane.throttle = 0.78;
    plane.fuel = 72;
    plane.verticalSpeed = 7;
    plane.titheTax = 0.85;
    plane.titheSecondsLeft = 6;
    plane.gustSecondsLeft = 1.8;
    game.screen = 'play';
    showMessage('◎ LOW ring threaded! +17 m/s gust — but climb taxed −85% for 7s', 30);
    spawnParticles(ring.x, ring.y, ring.z, 40, '#ffd23e', 30, 2.4);
    for (let i = 0; i < 26; i++) {
      trail.push({
        x: plane.x - Math.sin(plane.heading) * i * 9,
        y: plane.y - 1 - i * 0.4,
        z: plane.z + Math.cos(plane.heading) * i * 9,
      });
    }
  } else if (mode === 'land') {
    const runway = world.runways[2]; // Saffron Apron: cleanest sea approach on seed 1
    game.delivered = 5;
    game.contractIndex = contracts.findIndex((c) => c.runwayId === runway.id);
    game.score = 5120;
    game.displayScore = 5120;
    game.ringsThreaded = 14;
    for (let i = 0; i < 14; i++) rings[i].threaded = true;
    // Offset to the side, turning in, so the lit strip reads beside the airframe.
    plane.x = runway.x - Math.sin(runway.heading) * 520 + Math.cos(runway.heading) * 95;
    plane.z = runway.z + Math.cos(runway.heading) * 520 + Math.sin(runway.heading) * 95;
    plane.y = runway.elevation + 58;
    plane.heading = runway.heading - 0.16;
    plane.roll = -0.22;
    plane.pitch = -0.07;
    plane.speed = 46;
    plane.throttle = 0.34;
    plane.fuel = 38;
    plane.verticalSpeed = -4;
    game.screen = 'play';
    showMessage(`🛬 Final approach: ${runway.name} — slow, aligned, gentle. Flare with W just before touchdown.`, 30);
  } else if (mode === 'end') {
    game.score = 8940;
    game.displayScore = 8940;
    game.ringsThreaded = 31;
    game.delivered = 11;
    game.elapsed = 754;
    game.dayT = 0.72;
    plane.x = homeRunway.x;
    plane.z = homeRunway.z;
    plane.y = 210;
    plane.heading = homeRunway.heading + 0.7;
    game.screen = 'end';
    game.endTitle = '🌊 DITCHED IN THE SEA';
    game.endReason = 'The mail floats. You mostly float. Thread rings for speed, but never spend altitude you cannot repay.';
  } else {
    game.screen = 'start';
    plane.x = startPose.x;
    plane.z = startPose.z;
    plane.y = 205;
    plane.heading = startPose.heading;
    plane.roll = 0.3;
    plane.speed = 62;
  }
  camera.heading = plane.heading;
  camera.followAircraft(plane, 1, 0, true);
}

// ---------------------------------------------------------------- main loop
let lastTimestamp = performance.now();
let accumulator = 0;
const FIXED_STEP = 1 / 60;

function frame(timestamp) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (rawDt > 0) game.fps = lerp(game.fps, 1 / rawDt, 0.05);
  const time = timestamp / 1000;

  if (shotMode) {
    // Screenshot scenes hold their pose; ambient life (clouds, rings, prop) still moves.
    if (game.screen === 'start' || game.screen === 'end') stepAmbient(rawDt * 0.35, time);
    render(time, rawDt);
    return;
  }

  if (game.screen === 'play') {
    accumulator += rawDt;
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < 5) {
      stepSimulation(FIXED_STEP);
      accumulator -= FIXED_STEP;
      steps++;
      if (game.screen !== 'play') break;
    }
    if (steps === 5) accumulator = 0;
  } else if (game.screen === 'start' || game.screen === 'end') {
    stepAmbient(rawDt, time);
    game.dayT = (game.dayT + rawDt / 900) % 1;
  }
  render(time, rawDt);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
if (shotMode) applyShotScene(shotMode);
camera.heading = game.plane.heading;
statusLine.textContent = 'Tailwind Tithe: press Enter to fly. Thread golden rings for tailwind gusts, but each ring taxes your climb.';
requestAnimationFrame(frame);

// Handle for automated play-testing; harmless in normal play.
window.__tailwindTithe = {
  game, world, rings, contracts, fronts, camera,
  startFlying, resetRun, handleAction,
  counts: { rings: rings.length, contracts: contracts.length, fronts: fronts.length, chains: world.chainCenters.length, runways: world.runways.length, liveries: LIVERIES.length },
};
