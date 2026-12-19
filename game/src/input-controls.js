// Keyboard (by physical code, layout-proof) plus mouse steering: hold and drag
// to bank and pitch, wheel for throttle, clickable HUD buttons registered by main.
export function createInputControls(canvas, onAction) {
  const keys = new Set();
  const state = {
    keys,
    mouseSteer: null, // {dx, dy} while dragging, normalised -1..1
    wheelThrottle: 0,
    buttons: [], // {x,y,w,h,action,label} in CSS pixels, rebuilt each frame by main
  };

  const ACTION_KEYS = {
    Enter: 'start', Space: 'start',
    KeyP: 'pause', Escape: 'pause',
    KeyH: 'help', KeyM: 'mute', KeyR: 'restart',
    KeyC: 'camera', KeyL: 'livery',
  };

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    if (!event.repeat && ACTION_KEYS[event.code]) onAction(ACTION_KEYS[event.code]);
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => { keys.clear(); state.mouseSteer = null; });

  let dragStart = null;
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    for (const button of state.buttons) {
      if (px >= button.x && px <= button.x + button.w && py >= button.y && py <= button.y + button.h) {
        onAction(button.action);
        return;
      }
    }
    dragStart = { x: event.clientX, y: event.clientY };
    state.mouseSteer = { dx: 0, dy: 0 };
    onAction('pointer');
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragStart) return;
    const clampUnit = (v) => Math.max(-1, Math.min(1, v));
    state.mouseSteer = {
      dx: clampUnit((event.clientX - dragStart.x) / 170),
      dy: clampUnit((event.clientY - dragStart.y) / 170),
    };
  });
  const endDrag = () => { dragStart = null; state.mouseSteer = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.wheelThrottle += event.deltaY < 0 ? 0.09 : -0.09;
  }, { passive: false });

  // Translate held keys + mouse into one flight input for the physics step.
  state.readFlightInput = () => {
    let pitchInput = 0;
    let rollInput = 0;
    if (keys.has('ArrowUp') || keys.has('KeyW')) pitchInput += 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) pitchInput -= 1;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) rollInput -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) rollInput += 1;
    if (state.mouseSteer) {
      rollInput += state.mouseSteer.dx;
      pitchInput += -state.mouseSteer.dy; // drag up = climb
    }
    let throttleDelta = state.wheelThrottle;
    state.wheelThrottle = 0;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += 1;
    if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleDelta -= 1;
    return {
      pitchInput: Math.max(-1, Math.min(1, pitchInput)),
      rollInput: Math.max(-1, Math.min(1, rollInput)),
      throttleDelta,
      brake: keys.has('KeyB') || keys.has('KeyF'),
    };
  };

  return state;
}
