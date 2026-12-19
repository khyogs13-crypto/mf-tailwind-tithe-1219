// Fixed-timestep flight model: energy trading between speed and altitude, stall
// and spin behaviour, the climb tax a threaded ring leaves behind, fuel burn and
// crosswind drift. Pure state in, events out — rendering never touches this.
import { clamp, wrapAngle } from './seeded-random.js';

export const STALL_SPEED = 26; // m/s — below this the wing lets go
export const MAX_SPEED = 118;

export function createAircraftState(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading, // radians, 0 = north
    pitch: 0, // radians, positive = nose up
    roll: 0, // radians, positive = banked right
    speed: 58, // m/s
    throttle: 0.62, // 0..1
    verticalSpeed: 0,
    fuel: 100, // percent
    titheTax: 0, // 0..0.85 fraction of climb currently stolen
    titheSecondsLeft: 0,
    gustSecondsLeft: 0,
    stalled: false,
    grounded: false,
    crashed: false,
    spinRate: 0,
  };
}

// input: { pitchInput -1..1, rollInput -1..1, throttleDelta, brake }
// env: { windX, windZ, rain }
export function stepFlightPhysics(plane, input, env, dt) {
  const events = [];
  if (plane.crashed) return events;

  // --- the tithe clock -------------------------------------------------------
  if (plane.titheSecondsLeft > 0) {
    plane.titheSecondsLeft -= dt;
    if (plane.titheSecondsLeft <= 0) {
      plane.titheTax = 0;
      events.push('tithe-lifted');
    }
  }
  if (plane.gustSecondsLeft > 0) plane.gustSecondsLeft -= dt;
  const climbFactor = 1 - plane.titheTax; // the stolen climb, made literal

  // --- controls --------------------------------------------------------------
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) plane.throttle = Math.max(0, plane.throttle - dt * 0.8);

  const authority = clamp(plane.speed / 52, 0.25, 1.15) * (plane.stalled ? 0.35 : 1);
  const pitchTarget = input.pitchInput * 0.52;
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, dt * 3.2 * authority + dt * 0.6);
  const rollTarget = input.rollInput * 1.05;
  plane.roll += (rollTarget - plane.roll) * Math.min(1, dt * 3.6);

  // Banked lift turns the aircraft; a stalled wing yaws it into a spin instead.
  if (!plane.grounded) {
    plane.heading = wrapAngle(plane.heading + Math.sin(plane.roll) * dt * 0.62 * authority + plane.spinRate * dt);
  } else {
    plane.heading = wrapAngle(plane.heading + input.rollInput * dt * 0.35);
    plane.roll *= Math.max(0, 1 - dt * 4);
    plane.pitch *= Math.max(0, 1 - dt * 3);
  }

  // --- energy: throttle adds, drag and climbing subtract, diving pays back ---
  const engineAccel = plane.fuel > 0 ? plane.throttle * 15.5 : 0;
  const drag = 0.0016 * plane.speed * plane.speed + (input.brake ? 7.5 : 0);
  const gravityTrade = Math.sin(plane.pitch) * 21;
  const gustAccel = plane.gustSecondsLeft > 0 ? 9 : 0;
  plane.speed = clamp(plane.speed + (engineAccel - drag - gravityTrade + gustAccel) * dt, 0, MAX_SPEED);

  // --- stall and spin ----------------------------------------------------------
  const wasStalled = plane.stalled;
  plane.stalled = !plane.grounded && plane.speed < STALL_SPEED;
  if (plane.stalled && !wasStalled) events.push('stall-start');
  if (!plane.stalled && wasStalled) events.push('stall-recovered');
  if (plane.stalled) {
    plane.pitch -= dt * 0.85; // nose drops whether you like it or not
    plane.spinRate = clamp(plane.spinRate + Math.sign(plane.roll || 1) * dt * 0.9, -1.1, 1.1);
    plane.roll += plane.spinRate * dt * 1.6;
  } else {
    plane.spinRate *= Math.max(0, 1 - dt * 2.4);
  }

  // --- motion ------------------------------------------------------------------
  const forwardX = Math.sin(plane.heading);
  const forwardZ = -Math.cos(plane.heading);
  const horizontal = Math.cos(plane.pitch) * plane.speed;
  plane.x += (forwardX * horizontal + env.windX) * dt;
  plane.z += (forwardZ * horizontal + env.windZ) * dt;
  if (plane.grounded) {
    plane.verticalSpeed = 0;
  } else {
    const liftClimb = Math.sin(plane.pitch) * plane.speed * climbFactor;
    const sink = plane.stalled ? 17 : clamp((34 - plane.speed) * 0.16, 0, 6);
    plane.verticalSpeed = liftClimb - sink;
    plane.y += plane.verticalSpeed * dt;
    plane.y = Math.min(plane.y, 640); // service ceiling, softly enforced
  }

  // --- fuel ----------------------------------------------------------------------
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.32 + plane.throttle * 0.85));
    if (plane.fuel === 0) events.push('fuel-empty');
  }
  return events;
}

// Threading a ring: instant tailwind gust, then the climb tax for the next leg.
export function applyRingTithe(plane, ring) {
  plane.speed = clamp(plane.speed + ring.gust, 0, MAX_SPEED);
  plane.gustSecondsLeft = 2.6;
  plane.titheTax = Math.max(plane.titheTax, ring.climbTax);
  plane.titheSecondsLeft = Math.max(plane.titheSecondsLeft, ring.taxSeconds);
}

export function headingDegrees(plane) {
  return ((plane.heading * 180) / Math.PI % 360 + 360) % 360;
}

export function compassPoint(degrees) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(degrees / 45) % 8];
}
