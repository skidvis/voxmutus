# VoxMutus

Removes the vocals from whatever a browser tab is playing (YouTube, Spotify Web, SoundCloud, anything), live, on your own computer. Nothing is uploaded anywhere.

It has two parts:

- **A browser extension** (Chrome, Edge, Brave and other Chromium browsers) that captures the tab's audio and plays back the version without vocals.
- **A small local server** that runs [Demucs](https://github.com/facebookresearch/demucs) (Meta's `htdemucs` music separation model) to remove the vocals.

```
tab audio ──► extension ──1 s chunks──► local server (Demucs on your GPU) ──► audio without vocals ──► speakers
                    └── the video is delayed by the same amount so it stays in sync
```

## Requirements

| | |
|---|---|
| Browser | Chrome, Edge, Brave, Opera, Vivaldi (any Chromium browser, version 116+). Firefox and Safari are not supported. |
| Python | 3.10 or newer, from [python.org](https://www.python.org/downloads/) (Windows: tick "Add python.exe to PATH" in the installer). |
| Hardware | **An NVIDIA GPU** (Windows/Linux) or **an Apple Silicon Mac** (M1 or newer). See [Performance](#performance). |
| Disk | About 3 GB for PyTorch and the model, which are downloaded on the first run. |
| RAM | 8 GB minimum, 16 GB recommended. |

## Install

### 1. Start the server

Download or clone this folder, then:

- **Windows:** double-click `run.bat`, or run `./run.sh` in Git Bash.
- **macOS / Linux:** in a terminal, run `./run.sh` from this folder.

The first run creates a Python environment in `server/.venv` and installs everything it needs (around 2.5 GB, a few minutes). Later runs start in under a minute. It is ready when it prints:

```
VoxMutus server ready on http://127.0.0.1:18765 (cuda)
```

The word in brackets is the hardware it uses: `cuda` (NVIDIA GPU), `mps` (Apple Silicon) or `cpu` (no GPU found, see [Troubleshooting](#troubleshooting)).

Leave this window open while you use VoxMutus. Close it to stop the server.

### 2. Load the extension

1. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension` folder.
4. Optional: pin VoxMutus to the toolbar using the puzzle-piece icon.

## Use

1. Make sure the server is running.
2. Play music in a tab.
3. Click the VoxMutus icon. After about 2.5 seconds of silence you hear the song without the vocals.
4. Click the icon again to turn it off.

The badge on the icon shows the state:

| Badge | Meaning |
|---|---|
| `…` | Starting, waiting for the first chunk |
| `ON` | Working |
| `LATE` | Chunks arrive too slowly, so you hear gaps. Your hardware cannot keep up. |
| `ERR` | Something failed. Hover over the icon to read the reason. |

Hover over the icon while it is running to see how long each chunk takes to process.

### What to expect

- **Delay.** Audio plays about 2.5 seconds behind. On pages with a video, VoxMutus covers the video with a delayed copy so the picture stays in sync. Video controls still respond straight away, but you see the result 2.5 seconds later.
- **Quality.** Demucs is one of the best openly available separation models. Lead vocals are removed cleanly in most pop music. Backing vocals, heavy reverb and vocal-like synths sometimes leave faint traces.
- **One tab at a time.** Turn VoxMutus off in one tab before using it in another.

## Performance

Each 1-second chunk is separated with 3.5 seconds of surrounding audio for context, so the hardware has to handle a 4.5-second window every second.

| Hardware | Time per window | Live playback |
|---|---|---|
| NVIDIA RTX 3060 | ~0.4 s | Yes, with headroom |
| Apple Silicon (M1 or newer) | not measured yet | Probably |
| Intel i7-12700F, CPU only | ~20 s | No |

The CPU-only figure is why a GPU is required: without one the server runs, but far too slowly for live audio.

## Configuration

| Setting | Where | Default |
|---|---|---|
| Delay (audio and video) | `DELAY` in `extension/background.js` | `2.5` seconds. Raise it if you get `LATE`. Adjust it if lips and sound drift apart. |
| Chunk sizes | `CHUNK`, `PRE`, `POST` in `extension/offscreen.js` | 1 s of output, 3 s of context before, 0.5 s after. `DELAY` must stay above `CHUNK + POST` plus the processing time. |
| Port | `VOXMUTUS_PORT` environment variable, and `SERVER` in `extension/offscreen.js` | `18765`. Change both. |
| PyTorch CUDA build (Windows) | `TORCH_INDEX` environment variable, before the first run | `https://download.pytorch.org/whl/cu126`. Use a newer one (e.g. `cu130`) for recent GPUs or drivers. |

After editing extension files, click the reload icon on VoxMutus in `chrome://extensions`, then reload the music tab.

## Troubleshooting

**Badge `ERR`, "VoxMutus server not running".** Start `run.bat` / `run.sh` and wait for the "ready" line. If it is running, check that the port in `offscreen.js` matches the one the server printed.

**The server says `cpu` but I have an NVIDIA GPU.**
- Windows: the setup only installs the GPU build of PyTorch when `nvidia-smi` is on your PATH, which comes with the NVIDIA driver. Update the driver, delete `server/.venv` and run `run.bat` again.
- Linux: make sure the NVIDIA driver works (`nvidia-smi` prints your GPU), then delete `server/.venv` and run again.

**"Port 18765 is in use".** Another program has it. Pick another port, see [Configuration](#configuration).

**Setup fails while building `sphn` or with a CMake error.** `requirements.txt` pins `demucs==4.0.1` to avoid this. If you changed the pin, put it back.

**`LATE` badge, or the sound is choppy.** Your hardware is too slow for the current settings. Close other GPU-heavy programs, or raise `DELAY`.

**No sound at all after clicking the icon.** Capturing a tab mutes it, and VoxMutus plays the processed audio instead. Wait out the 2.5-second delay. If it stays silent, hover over the icon for the status, and check that the page is actually playing.

**Video looks wrong (misplaced, black or flickering).** Video sync works by laying a delayed copy over the page's biggest video, which some site layouts don't suit. Audio still works. Turn VoxMutus off to get the original video back.

**Vocals are still audible.** Some recordings separate less cleanly, especially live recordings, heavily processed vocals and spoken word over music.

## How it works

- **Capture (`extension/background.js`, `offscreen.js`).** Clicking the icon uses Chrome's `tabCapture` API to take the tab's audio. Chrome mutes the tab while it is captured. An offscreen document collects the samples.
- **Separation (`server/server.py`).** Every second, the extension sends a 4.5-second stereo window (3 s already played, the new 1 s, and 0.5 s after it) as raw float32 to `http://127.0.0.1:18765`. The server runs `htdemucs`, subtracts the predicted vocals from the original and returns the result. The context on both sides keeps the chunk boundaries clean.
- **Playback.** The extension keeps only the middle 1 s of each result and schedules it at capture time + `DELAY`, so the chunks join up seamlessly.
- **Video sync (`extension/delayvideo.js`).** The page's biggest `<video>` is hidden and a canvas on top of it shows frames recorded `DELAY` seconds earlier. Frames are stored at up to 1280 px wide, which takes about 200 MB of memory at 30 fps.

### Server API

```
GET  http://127.0.0.1:18765/   ->  "cuda" | "mps" | "cpu"
POST http://127.0.0.1:18765/   header X-Sample-Rate: <Hz>
                               body: float32 little-endian, planar stereo (all left samples, then all right)
                               ->   same format and length, vocals removed
```

The server only listens on `127.0.0.1`, so other devices on your network cannot reach it.

## Privacy

Audio never leaves your computer. The only downloads are the Python packages and the Demucs model weights, both on the first run.

## Credits

Vocal separation by [Demucs](https://github.com/facebookresearch/demucs) (Meta AI Research, MIT license), running on [PyTorch](https://pytorch.org/).
