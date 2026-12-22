// Pakai sebagian area yang biasanya terpotong oleh mode cover. Hanya tepi
// yang dipadatkan, sehingga proporsi di tengah tetap sama pada kedua sumbu.
export function fishEyeExtent(filter, sourceAspect, slotAspect) {
  if (filter?.id !== 'fisheye' || filter.intensity === 0) return null;
  const amount = (filter.intensity ?? 100) / 100;
  const ratio = sourceAspect / slotAspect;
  const extra = r => amount * Math.min(.24, Math.max(0, r - 1));
  return { x: extra(ratio), y: extra(1 / ratio) };
}

// Sedikit lebih besar di bagian atas untuk kesan kamera dari atas.
const BEND = .13, TILT = .09, FLASH = .23, SHADE = .28;
function scaleAt(r2, y, amount) {
  return 1 - amount * (BEND - TILT * y) * (1 - r2);
}
function axis(q, k, extra) {
  return q * (k + extra * q * q) / (1 + extra);
}

export function fishEyePoint(point, w, h, amount, extent) {
  const x = 2 * point.x - 1, y = 2 * point.y - 1;
  const r2 = Math.min(1, ((x * w) ** 2 + (y * h) ** 2) / (w * w + h * h));
  const k = scaleAt(r2, y, amount);
  return { x: .5 + .5 * axis(x, k, extent?.x ?? 0), y: .5 + .5 * axis(y, k, extent?.y ?? 0) };
}

// Satu tekstur untuk seluruh slot. Jangan buat konteks GPU untuk thumbnail menu.
let gpu;
function createLens() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, premultipliedAlpha: false });
  if (!gl) return null;
  const program = gl.createProgram();
  function attach(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, `
    attribute vec2 position;
    void main() { gl_Position = vec4(position, 0., 1.); }
  `);
  attach(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform sampler2D photo;
    uniform vec2 size;
    uniform vec2 extra;
    uniform float amount;
    void main() {
      vec2 q = (2. * gl_FragCoord.xy / size - 1.) * vec2(1., -1.);
      float r2 = dot(q * size, q * size) / dot(size, size);
      float k = 1. - amount * (${BEND} - ${TILT} * q.y) * (1. - r2);
      vec2 uv = .5 + .5 * q * (k + extra * q * q) / (1. + extra);
      vec4 color = texture2D(photo, uv);
      float edge = smoothstep(.22, 1., r2);
      color.rgb += ${FLASH} * amount * (1. - edge) * color.rgb * (1. - color.rgb);
      color.rgb *= 1. - ${SHADE} * amount * edge;
      gl_FragColor = color;
    }
  `);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const size = gl.getUniformLocation(program, 'size');
  const strength = gl.getUniformLocation(program, 'amount');
  const extra = gl.getUniformLocation(program, 'extra');
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  return (ctx, w, h, amount, ex, ey) => {
    if (gl.isContextLost() || w > limit || h > limit) return false;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) return false;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
    gl.uniform2f(size, w, h);
    gl.uniform2f(extra, ex, ey);
    gl.uniform1f(strength, amount);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(canvas, 0, 0);
    return true;
  };
}

// Cadangan untuk perangkat tanpa WebGL. Interpolasi bilinear menghaluskan
// pembesaran di pusat lensa tanpa menurunkan resolusi foto yang diunduh.
function warpPixels(ctx, w, h, amount, ex, ey) {
  const src = ctx.getImageData(0, 0, w, h).data;
  const result = ctx.createImageData(w, h), dst = result.data;
  const cx = (w - 1) / 2, cy = (h - 1) / 2, norm = 4 / (w * w + h * h);
  for (let y = 0, i = 0; y < h; y++) {
    const dy = y - cy, qy = 2 * dy / h;
    for (let x = 0; x < w; x++, i += 4) {
      const dx = x - cx, r2 = (dx * dx + dy * dy) * norm;
      const k = scaleAt(r2, qy, amount);
      const u = cx + w * .5 * axis(2 * dx / w, k, ex);
      const v = cy + h * .5 * axis(qy, k, ey);
      const left = Math.floor(u), top = Math.floor(v);
      const a = u - left, b = v - top;
      const tl = 4 * (top * w + left), tr = tl + (left + 1 < w ? 4 : 0);
      const row = top + 1 < h ? w * 4 : 0;
      const t = Math.max(0, (r2 - .22) / .78);
      const edge = t * t * (3 - 2 * t);
      const light = 1 - SHADE * amount * edge;
      const flash = FLASH * amount * (1 - edge);
      for (let c = 0; c < 4; c++) {
        const upper = src[tl + c] * (1 - a) + src[tr + c] * a;
        const lower = src[tl + row + c] * (1 - a) + src[tr + row + c] * a;
        const value = upper * (1 - b) + lower * b;
        dst[i + c] = c === 3 ? value : value * (1 + flash * (1 - value / 255)) * light;
      }
    }
  }
  ctx.putImageData(result, 0, 0);
}

export function fishEye(ctx, amount, extent) {
  const { width: w, height: h } = ctx.canvas;
  const ex = extent?.x ?? 0, ey = extent?.y ?? 0;
  if (Math.max(w, h) > 200) {
    try {
      if (gpu === undefined) gpu = createLens();
      if (gpu && gpu(ctx, w, h, amount, ex, ey)) return;
    } catch { gpu = null; }
  }
  warpPixels(ctx, w, h, amount, ex, ey);
}
