// Streams tab audio through the local VoxMutus server (server/server.py) and plays it back
// DELAY seconds late with the vocals removed.
const SERVER = 'http://127.0.0.1:18765'; // keep in sync with VOXMUTUS_PORT
const CHUNK = 1, PRE = 3, POST = 0.5; // seconds: output size, context before/after each chunk
let DELAY; // set by background.js; must cover CHUNK + POST + GPU time (~0.4 s)

const status = (status, detail = '') => chrome.runtime.sendMessage({ status, detail });

chrome.runtime.onMessage.addListener(({ streamId, delay }) => {
  DELAY = delay;
  if (streamId) start(streamId).catch((e) => status('ERR', String(e)));
});

async function start(streamId) {
  const device = await fetch(SERVER).then((r) => r.text()).catch(() => {
    throw new Error('VoxMutus server not running: start it with run.bat / run.sh');
  });
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
  });
  const ctx = new AudioContext();
  const sr = ctx.sampleRate;
  const src = ctx.createMediaStreamSource(stream);

  // captured samples; buf index 0 == absolute sample `base`
  let L = new Float32Array(0), R = new Float32Array(0), base = 0, next = 0, t0 = null;
  const cat = (a, b) => { const c = new Float32Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };

  // ponytail: ScriptProcessor is deprecated but one file; move to AudioWorklet if Chrome drops it
  const tap = ctx.createScriptProcessor(4096, 2, 2);
  tap.onaudioprocess = (e) => {
    t0 ??= e.playbackTime;
    // A busy thread (GC) makes Chrome drop whole input buffers. Pad the hole with silence so the
    // sample count stays on the clock; otherwise every drop eats into DELAY until all chunks are LATE.
    const gap = Math.round((e.playbackTime - t0) * sr) - (base + L.length);
    if (gap > 0) { L = cat(L, new Float32Array(gap)); R = cat(R, new Float32Array(gap)); }
    L = cat(L,e.inputBuffer.getChannelData(0));
    R = cat(R, e.inputBuffer.getChannelData(e.inputBuffer.numberOfChannels > 1 ? 1 : 0));
    while (base + L.length >= next + (CHUNK + POST) * sr) {
      const from = Math.max(base, next - PRE * sr), to = next + (CHUNK + POST) * sr;
      send(L.slice(from - base, to - base), R.slice(from - base, to - base), next - from, next);
      next += CHUNK * sr;
      const keep = next - PRE * sr - base;
      if (keep > 0) { L = L.slice(keep); R = R.slice(keep); base += keep; }
    }
  };
  src.connect(tap).connect(ctx.destination); // tap outputs silence; needed so it runs

  async function send(l, r, offset, at) {
    const pcm = new Float32Array(l.length * 2);
    pcm.set(l); pcm.set(r, l.length);
    const t = performance.now();
    const res = await fetch(SERVER, { method: 'POST', headers: { 'X-Sample-Rate': sr }, body: pcm });
    const out = new Float32Array(await res.arrayBuffer());
    const buf = ctx.createBuffer(2, CHUNK * sr, sr);
    buf.copyToChannel(out.subarray(offset, offset + CHUNK * sr), 0);
    buf.copyToChannel(out.subarray(l.length + offset, l.length + offset + CHUNK * sr), 1);
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    const when = t0 + at / sr + DELAY;
    const late = ctx.currentTime - when;
    if (late > 0) node.start(0, Math.min(late, CHUNK)); else node.start(when);
    status(late > 0 ? 'LATE' : 'ON', `${device}: chunk took ${Math.round(performance.now() - t)} ms`);
  }
  status('…', `waiting ${DELAY}s for first chunk`);
}
