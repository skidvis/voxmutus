"""VoxMutus server: removes vocals from audio chunks with Demucs (htdemucs).

GET  /  -> the device in use ("cuda", "mps" or "cpu"); the extension uses it as a health check.
POST /  -> body: little-endian float32 stereo PCM, planar (all left samples, then all right);
           header X-Sample-Rate. Returns the same format and length with the vocals removed.

Listens on 127.0.0.1 only. Port: VOXMUTUS_PORT (default 18765).
"""
import os
from http.server import HTTPServer, BaseHTTPRequestHandler

os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '1')  # Apple Silicon: run unsupported ops on CPU

import julius
import numpy as np
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model

PORT = int(os.environ.get('VOXMUTUS_PORT', 18765))
dev = 'cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu'
model = get_model('htdemucs').to(dev).eval()  # downloads ~80 MB on first run
VOCALS = model.sources.index('vocals')


def strip(x: np.ndarray, sr: int) -> np.ndarray:
    wav = torch.from_numpy(x).to(dev)
    if sr != model.samplerate:
        wav = julius.resample_frac(wav, sr, model.samplerate)
    ref = wav.mean(0)
    m, s = ref.mean(), ref.std() + 1e-8
    with torch.no_grad():
        vocals = apply_model(model, ((wav - m) / s)[None], device=dev, progress=False)[0, VOCALS] * s
    inst = wav - vocals  # original minus vocals leaves everything else untouched
    if sr != model.samplerate:
        inst = julius.resample_frac(inst, model.samplerate, sr)
    out = inst.cpu().numpy()
    n = x.shape[1]
    return np.pad(out, ((0, 0), (0, max(0, n - out.shape[1]))))[:, :n]


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body=b''):
        self.send_response(code)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.reply(204)

    def do_GET(self):
        self.reply(200, dev.encode())

    def do_POST(self):
        sr = int(self.headers['X-Sample-Rate'])
        x = np.frombuffer(self.rfile.read(int(self.headers['Content-Length'])), '<f4').reshape(2, -1).copy()
        self.reply(200, strip(x, sr).astype('<f4').tobytes())

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    # self-check: silence in -> silence out, same shape
    t = strip(np.zeros((2, 48000), np.float32), 48000)
    assert t.shape == (2, 48000) and np.abs(t).max() < 1e-3, t.shape
    HTTPServer.allow_reuse_address = False  # otherwise Windows lets two servers share a port silently
    try:
        server = HTTPServer(('127.0.0.1', PORT), Handler)
    except OSError as e:
        raise SystemExit(f'Port {PORT} is in use ({e}). Set VOXMUTUS_PORT and change SERVER in extension/offscreen.js.')
    print(f'VoxMutus server ready on http://127.0.0.1:{PORT} ({dev})', flush=True)
    if dev == 'cpu':
        print('No GPU found: running on CPU, which is likely too slow for live playback.', flush=True)
    server.serve_forever()
