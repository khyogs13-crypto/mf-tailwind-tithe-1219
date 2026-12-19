// The mail plane itself: 9 liveries, drawn large in frame from behind with a
// spinning prop, banking wings, mail sacks in the open cockpit and a speed trail.
// Cockpit mode swaps the airframe for a glareshield, stick and lit gauges.
import { clamp } from './seeded-random.js';

export const LIVERIES = [
  { name: 'Gullrest Cream', body: '#f2e3c2', wing: '#c8452c', trim: '#274156', stripe: '#e9a13b' },
  { name: 'Tithewater Teal', body: '#bfe6dd', wing: '#14666b', trim: '#0d2f38', stripe: '#ffd23e' },
  { name: 'Saffron Post', body: '#f7c948', wing: '#8a4b12', trim: '#40260a', stripe: '#fff3c4' },
  { name: 'Lantern Red', body: '#e4572e', wing: '#f2e3c2', trim: '#571f10', stripe: '#ffe27a' },
  { name: 'Widow’s Violet', body: '#cdb4e8', wing: '#4b2e6b', trim: '#241239', stripe: '#f2b8d8' },
  { name: 'Brass & Bottle', body: '#9fc5a8', wing: '#b07d2b', trim: '#1e3a2a', stripe: '#f7e7b4' },
  { name: 'Storm Grey', body: '#cfd6dd', wing: '#54626e', trim: '#20272e', stripe: '#ff7847' },
  { name: 'Coral Runner', body: '#ffb4a2', wing: '#b23a48', trim: '#4a1420', stripe: '#fff1e6' },
  { name: 'Midnight Mail', body: '#33415c', wing: '#e9a13b', trim: '#0c1220', stripe: '#9fd8ff' },
];

// Draw the aircraft centred at (cx, cy), size s, banked by roll, pitched by pitch.
// Rear three-quarter view: wings, tail, fuselage, prop disc ahead of the nose.
export function drawMailPlane(ctx, cx, cy, s, roll, pitch, livery, time, throttle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  const squash = 1 - Math.abs(roll) * 0.12; // banking foreshortens the wingspan
  ctx.scale(squash, 1);
  const noseY = -s * (0.62 + pitch * 0.55);
  const tailY = s * 0.78;

  // Propeller disc, blurred by speed, ahead of the nose.
  ctx.save();
  ctx.translate(0, noseY - s * 0.1);
  ctx.scale(1, 0.34 + Math.abs(pitch) * 0.2);
  const propGrad = ctx.createRadialGradient(0, 0, s * 0.08, 0, 0, s * 0.86);
  propGrad.addColorStop(0, 'rgba(40,36,30,0.08)');
  propGrad.addColorStop(0.82, 'rgba(40,36,30,0.20)');
  propGrad.addColorStop(1, 'rgba(40,36,30,0.02)');
  ctx.fillStyle = propGrad;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.86, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(time * (14 + throttle * 26));
  ctx.fillStyle = 'rgba(46,38,28,0.75)';
  for (let blade = 0; blade < 2; blade++) {
    ctx.rotate(Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.44, s * 0.075, s * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Main wing (low-wing monoplane), slight dihedral, rounded tips, stripe + roundels.
  const wingY = -s * 0.06 + pitch * s * 0.3;
  const halfSpan = s * 2.05;
  const wingGrad = ctx.createLinearGradient(-halfSpan, 0, halfSpan, 0);
  wingGrad.addColorStop(0, shade(livery.wing, 0.72));
  wingGrad.addColorStop(0.5, livery.wing);
  wingGrad.addColorStop(1, shade(livery.wing, 0.72));
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-halfSpan, wingY + s * 0.34);
  ctx.quadraticCurveTo(-halfSpan * 1.02, wingY - s * 0.02, -halfSpan * 0.86, wingY - s * 0.1);
  ctx.lineTo(-s * 0.34, wingY - s * 0.2);
  ctx.lineTo(s * 0.34, wingY - s * 0.2);
  ctx.lineTo(halfSpan * 0.86, wingY - s * 0.1);
  ctx.quadraticCurveTo(halfSpan * 1.02, wingY - s * 0.02, halfSpan, wingY + s * 0.34);
  ctx.quadraticCurveTo(0, wingY + s * 0.52, -halfSpan, wingY + s * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,10,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.stroke();
  // Aileron hinge lines + mail roundels with an envelope glyph (shape, not colour alone).
  ctx.strokeStyle = 'rgba(20,16,10,0.4)';
  ctx.beginPath();
  ctx.moveTo(-halfSpan * 0.94, wingY + s * 0.16);
  ctx.lineTo(-s * 0.5, wingY + s * 0.05);
  ctx.moveTo(halfSpan * 0.94, wingY + s * 0.16);
  ctx.lineTo(s * 0.5, wingY + s * 0.05);
  ctx.stroke();
  for (const side of [-1, 1]) {
    const rx = side * halfSpan * 0.68;
    const ry = wingY + s * 0.1;
    ctx.fillStyle = livery.stripe;
    ctx.beginPath();
    ctx.arc(rx, ry, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = livery.trim;
    ctx.lineWidth = Math.max(1, s * 0.045);
    ctx.beginPath();
    ctx.rect(rx - s * 0.17, ry - s * 0.11, s * 0.34, s * 0.22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rx - s * 0.17, ry - s * 0.11);
    ctx.lineTo(rx, ry + s * 0.05);
    ctx.lineTo(rx + s * 0.17, ry - s * 0.11);
    ctx.stroke();
    // Wingtip navigation lights: red left, green right, each labelled by position.
    ctx.fillStyle = side < 0 ? '#ff4d4d' : '#3dff7a';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(side * halfSpan * 0.99, wingY + s * 0.3, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Fuselage: tapered body from tail to nose with a cheatline stripe.
  const bodyGrad = ctx.createLinearGradient(-s * 0.42, 0, s * 0.42, 0);
  bodyGrad.addColorStop(0, shade(livery.body, 0.68));
  bodyGrad.addColorStop(0.42, livery.body);
  bodyGrad.addColorStop(1, shade(livery.body, 0.6));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, noseY - s * 0.16);
  ctx.quadraticCurveTo(s * 0.4, noseY + s * 0.34, s * 0.34, wingY + s * 0.1);
  ctx.quadraticCurveTo(s * 0.22, tailY - s * 0.3, s * 0.1, tailY);
  ctx.lineTo(-s * 0.1, tailY);
  ctx.quadraticCurveTo(-s * 0.22, tailY - s * 0.3, -s * 0.34, wingY + s * 0.1);
  ctx.quadraticCurveTo(-s * 0.4, noseY + s * 0.34, 0, noseY - s * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,10,0.4)';
  ctx.stroke();
  ctx.fillStyle = livery.stripe;
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, wingY + s * 0.24);
  ctx.quadraticCurveTo(0, wingY + s * 0.36, s * 0.3, wingY + s * 0.24);
  ctx.lineTo(s * 0.2, tailY - s * 0.34);
  ctx.quadraticCurveTo(0, tailY - s * 0.24, -s * 0.2, tailY - s * 0.34);
  ctx.closePath();
  ctx.fill();

  // Open cockpit with pilot helmet, scarf flutter and two mail sacks.
  const cockpitY = wingY + s * 0.34;
  ctx.fillStyle = '#1d2733';
  ctx.beginPath();
  ctx.ellipse(0, cockpitY, s * 0.27, s * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a6b45'; // mail sacks
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * s * 0.3, cockpitY + s * 0.34, s * 0.17, s * 0.22, side * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2e3c2';
    ctx.font = `700 ${Math.max(8, s * 0.2)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('✉', side * s * 0.3, cockpitY + s * 0.42);
    ctx.fillStyle = '#8a6b45';
  }
  ctx.fillStyle = livery.trim; // helmet
  ctx.beginPath();
  ctx.arc(0, cockpitY - s * 0.04, s * 0.19, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#e8b58c'; // face
  ctx.beginPath();
  ctx.arc(0, cockpitY + s * 0.02, s * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = livery.stripe; // scarf, fluttering with throttle
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s * 0.1, cockpitY + s * 0.1);
  ctx.quadraticCurveTo(
    s * (0.42 + Math.sin(time * 9) * 0.08), cockpitY + s * (0.3 + throttle * 0.2),
    s * (0.3 + Math.sin(time * 11 + 1) * 0.12), cockpitY + s * (0.62 + throttle * 0.3));
  ctx.stroke();

  // Tailplane + fin with registration letters.
  ctx.fillStyle = livery.wing;
  ctx.beginPath();
  ctx.moveTo(-s * 0.92, tailY + s * 0.1);
  ctx.quadraticCurveTo(0, tailY - s * 0.16, s * 0.92, tailY + s * 0.1);
  ctx.quadraticCurveTo(0, tailY + s * 0.34, -s * 0.92, tailY + s * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,10,0.35)';
  ctx.stroke();
  ctx.fillStyle = livery.trim;
  ctx.beginPath();
  ctx.moveTo(0, tailY - s * 0.62);
  ctx.quadraticCurveTo(s * 0.3, tailY - s * 0.2, s * 0.14, tailY + s * 0.16);
  ctx.lineTo(-s * 0.14, tailY + s * 0.16);
  ctx.quadraticCurveTo(-s * 0.3, tailY - s * 0.2, 0, tailY - s * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff8e6';
  ctx.font = `800 ${Math.max(8, s * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('TT', 0, tailY - s * 0.08);

  // Fixed landing gear with spats.
  ctx.strokeStyle = '#2a2f36';
  ctx.lineWidth = Math.max(2, s * 0.07);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * s * 0.24, wingY + s * 0.34);
    ctx.lineTo(side * s * 0.52, wingY + s * 0.86);
    ctx.stroke();
    ctx.fillStyle = livery.wing;
    ctx.beginPath();
    ctx.ellipse(side * s * 0.54, wingY + s * 0.94, s * 0.13, s * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#171a1f';
    ctx.beginPath();
    ctx.ellipse(side * s * 0.54, wingY + s * 1.06, s * 0.1, s * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Cockpit view furniture: glareshield, gunsight ring and stick, gauges live in HUD.
export function drawCockpitFrame(ctx, width, height, roll, pitch, livery) {
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(roll * 0.25);
  ctx.translate(-width / 2, -height / 2);
  const dashY = height * (0.8 + pitch * 0.12);
  ctx.fillStyle = '#141a21';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, dashY + 40);
  ctx.quadraticCurveTo(width / 2, dashY - 70, width, dashY + 40);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = livery.trim;
  ctx.fillRect(0, dashY + 34, width, 5);
  // Nose cowling + prop blur at centre.
  ctx.fillStyle = shade(livery.body, 0.85);
  ctx.beginPath();
  ctx.ellipse(width / 2, dashY + 26, width * 0.09, 44, 0, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,200,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width / 2, height * 0.46, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(width / 2 - 40, height * 0.46);
  ctx.lineTo(width / 2 - 14, height * 0.46);
  ctx.moveTo(width / 2 + 14, height * 0.46);
  ctx.lineTo(width / 2 + 40, height * 0.46);
  ctx.stroke();
  ctx.restore();
}

export function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}
