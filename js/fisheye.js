// Petakan titik di layar ke sumber foto. Radius dihitung dalam piksel agar
// pembesaran di pusat tetap sama pada sumbu X dan Y, termasuk di slot potret.
const BEND = .56;
function scaleAt(r2, amount) {
  return 1 - BEND * amount * (1 - r2) ** 2;
}

export function fishEyePoint(point, w, h, amount) {
  const x = point.x - .5, y = point.y - .5;
  const r2 = Math.min(1, 4 * ((x * w) ** 2 + (y * h) ** 2) / (w * w + h * h));
  const k = scaleAt(r2, amount);
  return { x: .5 + x * k, y: .5 + y * k };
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
    uniform float amount;
    void main() {
      vec2 p = gl_FragCoord.xy - .5 * size;
      float r2 = 4. * dot(p, p) / dot(size, size);
      float k = 1. - ${BEND} * amount * (1. - r2) * (1. - r2);
      vec2 uv = .5 + p * k / size;
      vec4 color = texture2D(photo, vec2(uv.x, 1. - uv.y));
      color.rgb *= 1. - .65 * amount * smoothstep(.52, 1., r2);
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
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  return (ctx, w, h, amount) => {
    if (gl.isContextLost() || w > limit || h > limit) return false;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) return false;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
    gl.uniform2f(size, w, h);
    gl.uniform1f(strength, amount);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(canvas, 0, 0);
    return true;
  };
}

// Cadangan untuk perangkat tanpa WebGL. Interpolasi bilinear menghaluskan
// pembesaran di pusat lensa tanpa menurunkan resolusi foto yang diunduh.
function warpPixels(ctx, w, h, amount) {
  const src = ctx.getImageData(0, 0, w, h).data;
  const result = ctx.createImageData(w, h), dst = result.data;
  const cx = (w - 1) / 2, cy = (h - 1) / 2, norm = 4 / (w * w + h * h);
  for (let y = 0, i = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++, i += 4) {
      const dx = x - cx, r2 = (dx * dx + dy * dy) * norm;
      const k = scaleAt(r2, amount);
      const u = cx + dx * k, v = cy + dy * k;
      const left = Math.floor(u), top = Math.floor(v);
      const a = u - left, b = v - top;
      const tl = 4 * (top * w + left), tr = tl + (left + 1 < w ? 4 : 0);
      const row = top + 1 < h ? w * 4 : 0;
      const t = Math.max(0, (r2 - .52) / .48);
      const light = 1 - .65 * amount * t * t * (3 - 2 * t);
      for (let c = 0; c < 4; c++) {
        const upper = src[tl + c] * (1 - a) + src[tr + c] * a;
        const lower = src[tl + row + c] * (1 - a) + src[tr + row + c] * a;
        dst[i + c] = (upper * (1 - b) + lower * b) * (c === 3 ? 1 : light);
      }
    }
  }
  ctx.putImageData(result, 0, 0);
}

export function fishEye(ctx, amount) {
  const { width: w, height: h } = ctx.canvas;
  if (Math.max(w, h) > 200) {
    try {
      if (gpu === undefined) gpu = createLens();
      if (gpu && gpu(ctx, w, h, amount)) return;
    } catch { gpu = null; }
  }
  warpPixels(ctx, w, h, amount);
}
