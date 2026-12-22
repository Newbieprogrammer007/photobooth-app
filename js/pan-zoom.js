// Pecahan ukuran kanvas menjaga kecepatan seret sama pada semua resolusi.
export function bindPanZoom(canvas, listen, getZoom, move, onStart) {
  const pointers = new Map(), center = { x: .5, y: .5 };
  function gesture() {
    const [a, b = a] = pointers.values();
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left) / rect.width,
      y: ((a.clientY + b.clientY) / 2 - rect.top) / rect.height,
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      angle: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX),
    };
  }
  listen(canvas, 'pointerdown', e => {
    if (canvas.getAttribute('aria-disabled') === 'true' || e.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) onStart?.(e);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  });
  listen(canvas, 'pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const from = gesture();
    pointers.set(e.pointerId, e);
    const to = gesture();
    move(getZoom() * to.distance / from.distance, from, to, to.angle - from.angle);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    listen(canvas, type, e => pointers.delete(e.pointerId));
  }
  listen(canvas, 'wheel', e => {
    if (canvas.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    move(getZoom() * Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0015)),
      { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  });
  listen(canvas, 'keydown', e => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!delta || canvas.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    const step = e.shiftKey ? .1 : .02;
    move(getZoom(), center, { x: .5 + delta[0] * step, y: .5 + delta[1] * step });
  });
  return () => pointers.clear();
}
