// Lit instrument panel and HUD: altimeter, airspeed, artificial horizon, vertical
// speed, fuel, compass strip, tithe meter, minimap, score and objective banner.
// Every gauge carries a text label and number — colour is never the only signal.
import { clamp, lerp } from './seeded-random.js';
import { headingDegrees, compassPoint, STALL_SPEED } from './flight-physics.js';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.fillStyle = 'rgba(13,19,27,0.78)';
  ctx.strokeStyle = 'rgba(255,226,150,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
}

function dialFace(ctx, cx, cy, r, label, fill = true) {
  if (fill) {
    ctx.fillStyle = '#10161f';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,240,210,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r + 13);
}

function needle(ctx, cx, cy, r, fraction, colour = '#ffd23e') {
  const angle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
}

function tickLabels(ctx, cx, cy, r, labels) {
  ctx.fillStyle = 'rgba(255,244,214,0.9)';
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  labels.forEach((text, i) => {
    const angle = Math.PI * 0.75 + (i / (labels.length - 1)) * Math.PI * 1.5;
    ctx.fillText(text, cx + Math.cos(angle) * r * 0.8, cy + Math.sin(angle) * r * 0.8 + 3);
  });
}

export function drawInstrumentPanel(ctx, width, height, plane, tithe) {
  const panelH = 118;
  const panelY = height - panelH - 12;
  const panelW = Math.min(width - 24, 760);
  const panelX = (width - panelW) / 2;
  panel(ctx, panelX, panelY, panelW, panelH, 18);
  const cy = panelY + 50;
  const slot = panelW / 6;
  const centre = (i) => panelX + slot * (i + 0.5);

  // Airspeed with a marked stall band.
  dialFace(ctx, centre(0), cy, 42, 'AIRSPEED m/s');
  ctx.strokeStyle = '#ff5a4d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(centre(0), cy, 36, Math.PI * 0.75, Math.PI * 0.75 + (STALL_SPEED / 120) * Math.PI * 1.5);
  ctx.stroke();
  tickLabels(ctx, centre(0), cy, 42, ['0', '30', '60', '90', '120']);
  needle(ctx, centre(0), cy, 42, plane.speed / 120, plane.stalled ? '#ff5a4d' : '#ffd23e');

  // Altimeter.
  dialFace(ctx, centre(1), cy, 42, 'ALTITUDE m');
  tickLabels(ctx, centre(1), cy, 42, ['0', '150', '300', '450', '600']);
  needle(ctx, centre(1), cy, 42, plane.y / 600, '#9fd8ff');
  ctx.fillStyle = '#eaf6ff';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText(`${Math.max(0, Math.round(plane.y))}`, centre(1), cy + 16);

  // Artificial horizon.
  const hx = centre(2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, cy, 42, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * 52;
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-60, -60 + pitchPx, 120, 60);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-60, pitchPx, 120, 60);
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-60, pitchPx);
  ctx.lineTo(60, pitchPx);
  ctx.stroke();
  ctx.restore();
  dialFace(ctx, hx, cy, 42, 'HORIZON', false);
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 24, cy); ctx.lineTo(hx - 7, cy); ctx.lineTo(hx, cy + 6);
  ctx.lineTo(hx + 7, cy); ctx.lineTo(hx + 24, cy);
  ctx.stroke();

  // Vertical speed.
  dialFace(ctx, centre(3), cy, 42, 'CLIMB m/s');
  tickLabels(ctx, centre(3), cy, 42, ['−20', '−10', '0', '+10', '+20']);
  needle(ctx, centre(3), cy, 42, (clamp(plane.verticalSpeed, -20, 20) + 20) / 40,
    plane.verticalSpeed >= 0 ? '#7be495' : '#ffab5e');
  ctx.fillStyle = '#fff3d6';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText(`${plane.verticalSpeed >= 0 ? '+' : ''}${plane.verticalSpeed.toFixed(0)}`, centre(3), cy + 16);

  // Fuel gauge with ghost drain.
  dialFace(ctx, centre(4), cy, 42, 'FUEL %');
  tickLabels(ctx, centre(4), cy, 42, ['E', '¼', '½', '¾', 'F']);
  needle(ctx, centre(4), cy, 42, plane.fuel / 100, plane.fuel < 18 ? '#ff5a4d' : '#7be495');
  if (plane.fuel < 18) {
    ctx.fillStyle = '#ff8a7a';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText('⚠ LOW', centre(4), cy - 24);
  }

  // The tithe meter: how much climb the last ring stole, and for how long.
  const tx = centre(5);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CLIMB TITHE', tx, panelY + 22);
  const barW = slot - 26;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(tx - barW / 2, panelY + 32, barW, 16, 7);
  ctx.fill();
  if (tithe.tax > 0) {
    ctx.fillStyle = '#ffab5e';
    ctx.beginPath();
    ctx.roundRect(tx - barW / 2, panelY + 32, barW * tithe.tax, 16, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(
    tithe.tax > 0 ? `−${Math.round(tithe.tax * 100)}% climb · ${tithe.secondsLeft.toFixed(0)}s` : 'no tax — climb free',
    tx, panelY + 66);
  ctx.fillStyle = plane.gustSecondsLeft > 0 ? '#7be495' : 'rgba(255,243,214,0.55)';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText(plane.gustSecondsLeft > 0 ? '» TAILWIND GUST!' : 'gust: —', tx, panelY + 88);
  ctx.fillStyle = 'rgba(255,243,214,0.75)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(`throttle ${Math.round(plane.throttle * 100)}%`, tx, panelY + 106);
}

export function drawCompassStrip(ctx, width, plane) {
  const w = Math.min(460, width - 40);
  const x = (width - w) / 2;
  panel(ctx, x, 12, w, 40, 12);
  const heading = headingDegrees(plane);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, 14, w - 8, 36, 10);
  ctx.clip();
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const baseDeg = Math.round(heading / 15) * 15;
  for (let k = -5; k <= 5; k++) {
    const worldDeg = ((baseDeg + k * 15) % 360 + 360) % 360;
    const offset = ((worldDeg - heading + 540) % 360) - 180;
    const sx = width / 2 + offset * (w / 150);
    const major = worldDeg % 45 === 0;
    ctx.fillStyle = major ? '#ffe9b0' : 'rgba(255,243,214,0.6)';
    ctx.fillText(major ? compassPoint(worldDeg) : `${worldDeg}`, sx, major ? 38 : 36);
    ctx.fillRect(sx - 1, 44, 2, major ? 7 : 4);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, 12);
  ctx.lineTo(width / 2 + 7, 12);
  ctx.lineTo(width / 2, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0d131b';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
}

export function drawScoreAndObjective(ctx, width, state) {
  panel(ctx, 12, 12, 252, 104, 14);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('TAILWIND TITHE POST', 26, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillText(`${Math.round(state.displayScore).toLocaleString('en-US')}`, 26, 64);
  ctx.font = '700 12.5px system-ui, sans-serif';
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText(`◎ rings ${state.ringsThreaded}/48    delivered ${state.delivered}/24`, 26, 86);
  ctx.fillStyle = state.combo > 1 ? '#ffd23e' : 'rgba(255,243,214,0.6)';
  ctx.fillText(state.combo > 1 ? `» combo ×${state.combo}` : 'combo ×1 — thread rings back-to-back', 26, 104);

  // Objective banner under the compass (hidden behind title/debrief panels).
  if (state.hideObjective) return;
  const label = state.objectiveText;
  ctx.font = '700 14px system-ui, sans-serif';
  const w = Math.min(width - 32, ctx.measureText(label).width + 34);
  panel(ctx, (width - w) / 2, 60, w, 32, 10);
  ctx.fillStyle = '#fff3d6';
  ctx.textAlign = 'center';
  ctx.fillText(label, width / 2, 81);
}

export function drawMinimap(ctx, width, world, rings, plane, nextRingId, contractRunwayId) {
  const size = 148;
  const x = width - size - 12;
  const y = 12;
  panel(ctx, x, y, size, size + 24, 14);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ARCHIPELAGO', x + size / 2, y + 17);
  const mapY = y + 24;
  const scale = size / 12500;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, mapY + size / 2 + wz * scale];
  // Island blobs.
  for (const peak of world.peaks) {
    const [mx, my] = toMap(peak.x, peak.z);
    if (mx < x + 3 || mx > x + size - 3 || my < mapY + 3 || my > mapY + size - 3) continue;
    ctx.fillStyle = peak.height > 300 ? 'rgba(223,233,239,0.9)' : 'rgba(63,158,95,0.85)';
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(1.8, peak.radius * scale * 0.52), 0, Math.PI * 2);
    ctx.fill();
  }
  // Rings as dots, next ring ringed.
  for (const ring of rings) {
    const [mx, my] = toMap(ring.x, ring.z);
    if (mx < x + 2 || mx > x + size - 2 || my < mapY + 2 || my > mapY + size - 2) continue;
    ctx.fillStyle = ring.threaded ? 'rgba(140,220,180,0.8)' : '#ffd23e';
    ctx.beginPath();
    ctx.arc(mx, my, ring.id === nextRingId ? 3.4 : 2, 0, Math.PI * 2);
    ctx.fill();
    if (ring.id === nextRingId) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Runways as labelled strips; contract target gets an envelope.
  ctx.font = '800 10px system-ui, sans-serif';
  for (const rw of world.runways) {
    const [mx, my] = toMap(rw.x, rw.z);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(rw.heading);
    ctx.fillStyle = '#e8edf2';
    ctx.fillRect(-2, -8, 4, 16);
    ctx.restore();
    if (rw.id === contractRunwayId) {
      ctx.fillStyle = '#ffd23e';
      ctx.fillText('MAIL', mx + 14, my - 6);
    }
  }
  // Aircraft arrow.
  const [ax, ay] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(clamp(ax, x + 8, x + size - 8), clamp(ay, mapY + 8, mapY + size - 8));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0d131b';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawWarningBanner(ctx, width, height, text, subtext, colour = '#ff5a4d') {
  const w = Math.min(width - 40, 520);
  const x = (width - w) / 2;
  const y = height * 0.2;
  ctx.fillStyle = 'rgba(30,10,10,0.82)';
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 64, 14);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = colour;
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillText(text, width / 2, y + 30);
  ctx.fillStyle = '#ffe9e2';
  ctx.font = '700 13.5px system-ui, sans-serif';
  ctx.fillText(subtext, width / 2, y + 52);
}

export { panel as drawHudPanel, lerp as hudLerp };
