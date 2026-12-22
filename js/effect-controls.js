import { FILTERS, LAYERS, ADJUSTMENTS, photoSettings } from './filters.js';
import { renderFrame } from './render.js';

const $ = id => document.getElementById(id);

// Satu ilustrasi yang sama untuk membandingkan warna, termasuk saat belum ada foto.
function landscape() {
  const c = document.createElement('canvas'); c.width = 180; c.height = 96;
  const t = c.getContext('2d'), sky = t.createLinearGradient(0, 0, 0, 74);
  sky.addColorStop(0, '#5086c2'); sky.addColorStop(.62, '#fdab7b'); sky.addColorStop(1, '#ffe896');
  t.fillStyle = sky; t.fillRect(0, 0, 180, 96);
  t.fillStyle = '#fff0c0'; t.beginPath(); t.arc(115, 39, 17, 0, 2 * Math.PI); t.fill();
  t.fillStyle = '#697ea5'; t.beginPath(); t.moveTo(0, 60); t.lineTo(45, 24);
  t.lineTo(81, 53); t.lineTo(150, 37); t.lineTo(180, 60); t.fill();
  t.fillStyle = '#499fb0'; t.fillRect(0, 60, 180, 36);
  t.fillStyle = '#ffcf85';
  for (let i = 0; i < 7; i++) t.fillRect(97 + i * 2, 62 + i * 4, 36 - i * 4, 2);
  t.fillStyle = '#1f4252'; t.beginPath(); t.moveTo(0, 35); t.lineTo(83, 96); t.lineTo(0, 96); t.fill();
  t.beginPath(); t.moveTo(180, 48); t.lineTo(142, 96); t.lineTo(180, 96); t.fill();
  return c;
}

export function setupEffectControls(initial, onChange, onCompare) {
  const controls = [], buttons = [], remembered = new Map();
  let current = initial;
  function change(key, value) {
    sync(key ? { ...current, [key]: value } : photoSettings());
    onChange(current);
  }
  function slider(parent, item, layer = false) {
    const { id, name, min = 0, max = 100, step = 1 } = item;
    const row = document.createElement('div'), input = document.createElement('input');
    const label = document.createElement(layer ? 'button' : 'label'), output = document.createElement('output');
    row.className = 'fx-row';
    input.type = 'range'; input.id = id + 'In'; input.min = min; input.max = max; input.step = step;
    input.setAttribute('aria-label', name);
    label.textContent = name; output.htmlFor.add(input.id);
    if (layer) {
      label.type = 'button';
      label.onclick = () => {
        if (current[id]) remembered.set(id, current[id]);
        change(id, current[id] ? 0 : remembered.get(id) ?? item.initial);
      };
    } else label.htmlFor = input.id;
    input.oninput = () => change(id, +input.value);
    input.ondblclick = () => change(id, layer ? 0 : item.initial);
    row.append(label, input, output); parent.append(row);
    controls.push(() => {
      const value = current[id];
      input.value = value;
      if (layer) label.setAttribute('aria-pressed', String(value > 0));
      output.textContent = id === 'exposure' ? value.toFixed(2) + ' EV'
        : id === 'temperature' ? (value > 0 ? '+' : '') + value
        : Math.round(id === 'bright' ? value * 100 : value) + '%';
      input.setAttribute('aria-valuetext', output.textContent);
    });
  }
  slider($('strengthRow'), { id: 'intensity', name: 'Intensitas', initial: 100 });
  LAYERS.forEach(item => slider($('layers'), item, true));
  ADJUSTMENTS.forEach(item => slider($('manual'), item));

  const sample = landscape();
  const frame = { w: 180, h: 96, slots: [{ x: 0, y: 0, w: 180, h: 96 }] };
  for (const f of FILTERS) {
    const b = document.createElement('button'), sw = document.createElement('canvas');
    b.type = 'button'; b.className = 'filter-chip'; b.dataset.filter = f.id;
    sw.width = 180; sw.height = 96; sw.setAttribute('aria-hidden', 'true');
    renderFrame(sw.getContext('2d'), frame, 1, { sources: [sample], filter: photoSettings(f) });
    b.append(sw, document.createTextNode(f.name));
    b.onclick = () => change('id', f.id);
    buttons.push(b); $('filterChips').append(b);
  }
  function sync(value) {
    current = value;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.filter === value.id));
    for (const update of controls) update();
    $('intensityIn').disabled = value.id === 'normal';
    const layers = LAYERS.filter(item => value[item.id]).length;
    $('fxSummary').textContent = FILTERS.find(f => f.id === value.id).name + (layers ? ' + ' + layers : '');
    $('fxTabs').querySelector('[data-panel="layers"]').textContent = layers ? 'Lapisan (' + layers + ')' : 'Lapisan';
  }
  for (const btn of $('fxTabs').children) btn.onclick = () => {
    for (const b of $('fxTabs').children) {
      $(b.dataset.panel).hidden = b !== btn;
      b.setAttribute('aria-pressed', String(b === btn));
    }
    document.querySelector('.fx-scroll').scrollTop = 0;
  };
  $('fxReset').onclick = () => { remembered.clear(); change(); };
  $('fxBefore').onclick = () => onCompare(true);
  $('fxAfter').onclick = () => onCompare(false);
  sync(initial);
  return sync;
}
