// Chase / cockpit camera with lead, trauma-based shake and a hand-rolled
// perspective projection. Every 3D thing in the game funnels through project().
import { clamp, angleLerp } from './seeded-random.js';

export function createChaseCamera(width, height) {
  return {
    width, height,
    x: 0, y: 0, z: 0,
    heading: 0, pitch: 0, roll: 0,
    trauma: 0,
    mode: 'chase', // 'chase' | 'cockpit'
    focal: height * 0.92,
    // basis vectors, rebuilt each frame
    fwdX: 0, fwdY: 0, fwdZ: -1,
    rightX: 1, rightY: 0, rightZ: 0,
    upX: 0, upY: 1, upZ: 0,
    shakeX: 0, shakeY: 0, shakeRoll: 0,

    resize(w, h) {
      this.width = w;
      this.height = h;
      this.focal = h * 0.92;
    },

    addTrauma(amount, reducedMotion) {
      if (!reducedMotion) this.trauma = clamp(this.trauma + amount, 0, 1);
    },

    followAircraft(plane, dt, time, reducedMotion) {
      // Camera heading lags the aircraft so turns swing the world past you.
      this.heading = angleLerp(this.heading, plane.heading, Math.min(1, dt * 4.2));
      const targetPitch = clamp(plane.pitch * 0.55 - 0.055, -0.5, 0.42);
      this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 3.4);
      this.roll += (plane.roll * 0.42 - this.roll) * Math.min(1, dt * 3.8);

      const fx = Math.sin(this.heading);
      const fz = -Math.cos(this.heading);
      if (this.mode === 'cockpit') {
        this.x = plane.x + fx * 2.2;
        this.y = plane.y + 2.1;
        this.z = plane.z + fz * 2.2;
        this.pitch = plane.pitch * 0.92;
        this.roll = plane.roll * 0.9;
        this.heading = plane.heading;
      } else {
        const back = 34 + plane.speed * 0.1;
        const lead = reducedMotion ? 0 : clamp(plane.speed - 55, 0, 40) * 0.14;
        this.x = plane.x - fx * back + fx * lead;
        this.y = plane.y + 11.5 - Math.sin(plane.pitch) * 9;
        this.z = plane.z - fz * back + fz * lead;
      }

      // Trauma shake: smooth-ish noise, scaled by trauma squared, decays alone.
      this.trauma = Math.max(0, this.trauma - dt * 1.7);
      const shake = this.trauma * this.trauma;
      this.shakeX = Math.sin(time * 47.3) * shake * 13;
      this.shakeY = Math.cos(time * 39.1) * shake * 11;
      this.shakeRoll = Math.sin(time * 31.7) * shake * 0.035;

      // Build the camera basis from heading / pitch / roll.
      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      this.fwdX = fx * cp;
      this.fwdY = sp;
      this.fwdZ = fz * cp;
      // right = forward × world-up, then roll it around forward
      let rx = -fz;
      let rz = fx;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl; rz /= rl;
      const cr = Math.cos(this.roll + this.shakeRoll);
      const sr = Math.sin(this.roll + this.shakeRoll);
      // Clean basis: right0 and up0 from yaw+pitch, then rotate both by roll.
      const right0 = { x: rx, y: 0, z: rz };
      const up0 = { // right0 × forward, so up really points up
        x: right0.y * this.fwdZ - right0.z * this.fwdY,
        y: right0.z * this.fwdX - right0.x * this.fwdZ,
        z: right0.x * this.fwdY - right0.y * this.fwdX,
      };
      const upLen = Math.hypot(up0.x, up0.y, up0.z) || 1;
      up0.x /= upLen; up0.y /= upLen; up0.z /= upLen;
      this.rightX = right0.x * cr + up0.x * sr;
      this.rightY = right0.y * cr + up0.y * sr;
      this.rightZ = right0.z * cr + up0.z * sr;
      this.upX = up0.x * cr - right0.x * sr;
      this.upY = up0.y * cr - right0.y * sr;
      this.upZ = up0.z * cr - right0.z * sr;
    },

    // World point -> screen point, or null when behind the near plane.
    project(wx, wy, wz) {
      const dx = wx - this.x;
      const dy = wy - this.y;
      const dz = wz - this.z;
      const depth = dx * this.fwdX + dy * this.fwdY + dz * this.fwdZ;
      if (depth < 2.5) return null;
      const cx = dx * this.rightX + dy * this.rightY + dz * this.rightZ;
      const cy = dx * this.upX + dy * this.upY + dz * this.upZ;
      const scale = this.focal / depth;
      return {
        x: this.width / 2 + cx * scale + this.shakeX,
        y: this.height / 2 - cy * scale + this.shakeY,
        depth,
        scale,
      };
    },
  };
}
