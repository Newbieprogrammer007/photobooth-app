// Video tanpa audio. Stempel waktu ditentukan oleh urutan gambar, sehingga
// kecepatan pemrosesan efek tidak memengaruhi durasi MP4.
export const FPS = 24;
const bitrate = 12_000_000;
const timestamp = i => Math.round(i * 1_000_000 / FPS);

async function encodeMP4(canvas, count, loops, draw, progress, signal) {
  const { width, height } = canvas;
  const config = {
    codec: 'avc1.42E028', width, height, bitrate, framerate: FPS,
    avc: { format: 'avc' }, latencyMode: 'quality',
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error('H.264 tidak tersedia');
  const { Muxer, ArrayBufferTarget } = await import('./mp4-muxer.js');
  const chunks = [];
  let failure;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => chunks.push({ chunk, meta }),
    error: err => { failure = err; },
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < count; i++) {
      if (signal.aborted) throw signal.reason;
      await draw(i);
      if (failure) throw failure;
      const frame = new VideoFrame(canvas, { timestamp: timestamp(i), duration: timestamp(i + 1) - timestamp(i) });
      try { encoder.encode(frame, { keyFrame: i === 0 }); } finally { frame.close(); }
      if (encoder.encodeQueueSize > 6) await encoder.flush();
      progress((i + 1) / count * .95);
    }
    await encoder.flush();
    if (failure || chunks.length !== count || chunks[0].chunk.type !== 'key') {
      throw failure || new Error('Gambar video tidak lengkap');
    }
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (signal.aborted) throw signal.reason;
  // Ulangi data terkompresi, tanpa menahan puluhan kanvas Full HD di memori.
  const target = new ArrayBufferTarget();
  const mux = new Muxer({ target, video: { codec: 'avc', width, height, frameRate: FPS }, fastStart: 'in-memory' });
  for (let i = 0; i < count * loops; i++) {
    const { chunk, meta } = chunks[i % count];
    mux.addVideoChunk(chunk, meta, timestamp(i));
  }
  mux.finalize();
  progress(1);
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
}

// Cadangan untuk browser tanpa VideoEncoder H.264.
async function record(canvas, count, loops, draw, progress, signal) {
  if (!window.MediaRecorder || !canvas.captureStream) throw new Error('Perekam video tidak tersedia');
  const type = ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    .find(t => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('Format video tidak didukung');
  await draw(0);
  const stream = canvas.captureStream(FPS);
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate });
    const parts = [];
    let failure;
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    recorder.onerror = e => { failure = e.error || new Error('Perekaman gagal'); };
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    const start = performance.now();
    let i = 0;
    while (i < count * loops) {
      if (signal.aborted) throw signal.reason;
      if (failure || recorder.state === 'inactive') throw failure || new Error('Perekaman terhenti');
      await draw(i % count);
      progress(i / (count * loops));
      const wait = start + (i + 1) * 1000 / FPS - performance.now();
      await new Promise(r => setTimeout(r, Math.max(1, wait)));
      i = Math.max(i + 1, Math.floor((performance.now() - start) * FPS / 1000));
    }
    recorder.stop();
    await stopped;
    if (failure || !parts.length) throw failure || new Error('Video kosong');
    const mime = recorder.mimeType.split(';')[0] || type.split(';')[0];
    progress(1);
    return { blob: new Blob(parts, { type: mime }), ext: mime === 'video/mp4' ? 'mp4' : 'webm' };
  } finally {
    if (recorder?.state === 'recording') recorder.stop();
    stream.getTracks().forEach(track => track.stop());
  }
}

export async function encodeVideo(canvas, count, loops, draw, progress, signal) {
  if (window.VideoEncoder && window.VideoFrame) {
    try { return await encodeMP4(canvas, count, loops, draw, progress, signal); }
    catch (e) {
      if (signal.aborted) throw signal.reason;
      console.info('Menggunakan MediaRecorder untuk video.', e);
    }
  }
  return record(canvas, count, loops, draw, progress, signal);
}
