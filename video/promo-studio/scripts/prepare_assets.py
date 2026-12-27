import os
import subprocess
import wave
import numpy as np
from PIL import Image, ImageDraw

FFMPEG = r"C:\Program Files\Shotcut\ffmpeg.exe"
FFPROBE = r"C:\Program Files\Shotcut\ffprobe.exe"

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
VIDEO_DIR = os.path.abspath(os.path.join(ROOT, ".."))
REPO_DIR = os.path.abspath(os.path.join(VIDEO_DIR, ".."))
RAW_LATEST = os.path.join(VIDEO_DIR, "последний на рекламу.mp4")
CLIPS_OLD = os.path.join(ROOT, "public", "clips")
AUDIO_OLD = os.path.join(ROOT, "public", "audio")
DOCS_SHOTS = os.path.join(REPO_DIR, "docs", "screenshots")

CLIPS_OUT = os.path.join(ROOT, "public", "clips", "v2")
AUDIO_OUT = os.path.join(ROOT, "public", "audio", "v2")
PIP_OUT = os.path.join(ROOT, "public", "pip")
SCRATCH_DIR = r"C:\Users\foxys\.gemini\antigravity\brain\b520ecb1-2427-4a23-8cdf-be5ad0d9f09a\scratch"

os.makedirs(CLIPS_OUT, exist_ok=True)
os.makedirs(AUDIO_OUT, exist_ok=True)
os.makedirs(PIP_OUT, exist_ok=True)
os.makedirs(SCRATCH_DIR, exist_ok=True)


def run(cmd):
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}\n{res.stderr[-2000:]}")
    return res


def extract_clip(name, src, ss, dur, crop):
    dst = os.path.join(CLIPS_OUT, name)
    print(f"[clip] {name} from {os.path.basename(src)} ss={ss} t={dur} crop={crop}")
    cmd = [
        FFMPEG, "-hide_banner", "-loglevel", "error", "-y",
        "-ss", str(ss), "-i", src, "-t", str(dur),
        "-vf", f"crop={crop}",
        "-c:v", "libx264", "-crf", "14", "-preset", "fast",
        "-pix_fmt", "yuv420p", "-r", "60", "-an",
        dst,
    ]
    run(cmd)
    return dst


def extract_audio_norm(name, src, ss=None, dur=None, extra_af=None):
    dst = os.path.join(AUDIO_OUT, name)
    print(f"[audio] {name} from {os.path.basename(src)} ss={ss} t={dur}")
    cmd = [FFMPEG, "-hide_banner", "-loglevel", "error", "-y"]
    if ss is not None:
        cmd += ["-ss", str(ss)]
    cmd += ["-i", src]
    if dur is not None:
        cmd += ["-t", str(dur)]
    af_parts = []
    if extra_af:
        af_parts.append(extra_af)
    af_parts.append("loudnorm=I=-14:TP=-1.2:LRA=9")
    cmd += [
        "-vn", "-map", "0:a:0",
        "-af", ",".join(af_parts),
        "-ar", "48000", "-ac", "2",
        "-c:a", "pcm_s16le",
        dst,
    ]
    run(cmd)
    return dst


def crop_pip_image(src_name, dst_name):
    src = os.path.join(DOCS_SHOTS, src_name)
    dst = os.path.join(PIP_OUT, dst_name)
    im = Image.open(src).convert("RGB")
    arr = np.array(im, dtype=np.int16)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    # Outer desktop grass wallpaper is strongly green
    is_grass = (g > r + 18) & (g > b + 18)
    non_grass = ~is_grass

    # Find bounding box of rows/cols where most pixels are non-grass (the dark PiP window)
    row_ratio = non_grass.mean(axis=1)
    col_ratio = non_grass.mean(axis=0)
    ys = np.where(row_ratio > 0.5)[0]
    xs = np.where(col_ratio > 0.5)[0]
    if len(ys) == 0 or len(xs) == 0:
        raise RuntimeError(f"Could not detect PiP bounds in {src_name}")

    y0 = int(ys[0])
    y1 = int(ys[-1]) + 1
    x0 = int(xs[0])
    x1 = int(xs[-1]) + 1

    # Also trim the outer grass-touched corners/halo by stepping inward 3px
    x0 = min(w - 1, x0 + 3)
    y0 = min(h - 1, y0 + 3)
    x1 = max(x0 + 1, x1 - 3)
    y1 = max(y0 + 1, y1 - 3)

    # Check if the browser PiP titlebar ("music.youtube.com") is at the top and keep or trim gently
    cropped = im.crop((x0, y0, x1, y1))
    # Verify no green border strip remains
    carr = np.array(cropped, dtype=np.int16)
    for edge_name, strip in [
        ("top", carr[:2, :, :]),
        ("bottom", carr[-2:, :, :]),
        ("left", carr[:, :2, :]),
        ("right", carr[:, -2:, :]),
    ]:
        gr = ((strip[:, :, 1] > strip[:, :, 0] + 18) & (strip[:, :, 1] > strip[:, :, 2] + 18)).mean()
        if gr > 0.02:
            print(f"  WARN {dst_name} {edge_name} edge grass ratio={gr:.3f}, tightening...")
            if edge_name == "top":
                y0 += 4
            elif edge_name == "bottom":
                y1 -= 4
            elif edge_name == "left":
                x0 += 4
            elif edge_name == "right":
                x1 -= 4
    cropped = im.crop((x0, y0, x1, y1))
    cropped.save(dst, format="PNG")
    print(f"[pip] {dst_name}: {w}x{h} -> crop({x0},{y0},{x1},{y1}) = {cropped.size[0]}x{cropped.size[1]}")
    return dst


def write_wav(path, samples_lr, sr=48000):
    data = np.clip(samples_lr, -1.0, 1.0)
    pcm = (data * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def fft_bandpass(noise, sr, f_low, f_high):
    n = len(noise)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    spec = np.fft.rfft(noise)
    mask = np.zeros_like(freqs)
    lo = np.maximum(1.0, f_low)
    hi = np.minimum(sr * 0.49, f_high)
    # Smooth cosine-tapered bandpass
    trans = max(40.0, lo * 0.35)
    mask = np.where((freqs >= lo) & (freqs <= hi), 1.0, 0.0)
    lo_ramp = (freqs >= lo - trans) & (freqs < lo)
    mask[lo_ramp] = 0.5 * (1.0 - np.cos(np.pi * (freqs[lo_ramp] - (lo - trans)) / trans))
    hi_trans = max(80.0, hi * 0.25)
    hi_ramp = (freqs > hi) & (freqs <= hi + hi_trans)
    mask[hi_ramp] = 0.5 * (1.0 + np.cos(np.pi * (freqs[hi_ramp] - hi) / hi_trans))
    return np.fft.irfft(spec * mask, n=n)


def synthesize_sfx():
    sr = 48000
    rng = np.random.default_rng(42)

    # 1. sfx-glass-wipe.wav (0.65s): airy stereo sweep + soft crystalline harmonics C6, G6, D7
    dur = 0.65
    n = int(sr * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env_air = np.sin(np.pi * (t / dur)) ** 1.6
    # Time-varying sweep: blend low-mid and high-mid bandpass air
    n_l = rng.standard_normal(n)
    n_r = rng.standard_normal(n)
    air_low_l = fft_bandpass(n_l, sr, 420, 1400)
    air_hi_l = fft_bandpass(n_l, sr, 1800, 5200)
    air_low_r = fft_bandpass(n_r, sr, 420, 1400)
    air_hi_r = fft_bandpass(n_r, sr, 1800, 5200)
    sweep = t / dur
    air_l = (air_low_l * (1.0 - sweep) + air_hi_l * sweep) * env_air
    air_r = (air_low_r * (1.0 - sweep) + air_hi_r * sweep) * env_air
    air_l = air_l / (np.max(np.abs(air_l)) + 1e-6) * 0.22
    air_r = air_r / (np.max(np.abs(air_r)) + 1e-6) * 0.22
    # Gentle L->R stereo pan for the diagonal wipe
    pan_l = np.cos(sweep * np.pi / 2.0) * 0.75 + 0.25
    pan_r = np.sin(sweep * np.pi / 2.0) * 0.75 + 0.25
    # Crystalline partials
    cryst = np.zeros(n)
    for freq, delay, amp, decay in [
        (1046.50, 0.08, 0.14, 5.5),   # C6
        (1567.98, 0.14, 0.11, 6.2),   # G6
        (2349.32, 0.20, 0.08, 7.5),   # D7
    ]:
        tt = np.maximum(0.0, t - delay)
        on = (t >= delay).astype(float)
        atk = np.minimum(1.0, tt / 0.015)
        cryst += on * atk * np.exp(-tt * decay) * np.sin(2.0 * np.pi * freq * tt) * amp
    wipe_lr = np.stack([air_l * pan_l + cryst * pan_l, air_r * pan_r + cryst * pan_r], axis=1)
    wipe_lr /= max(1e-6, np.max(np.abs(wipe_lr)))
    wipe_lr *= 0.72
    write_wav(os.path.join(AUDIO_OUT, "sfx-glass-wipe.wav"), wipe_lr, sr)
    print("[sfx] sfx-glass-wipe.wav")

    # 2. sfx-shimmer.wav (0.85s): warm glass chord F5, A5, C6, E6, G6
    dur = 0.85
    n = int(sr * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    chord_l = np.zeros(n)
    chord_r = np.zeros(n)
    notes = [
        (698.46, 0.00, 0.20, 3.6, 0.35),   # F5
        (880.00, 0.03, 0.17, 3.9, 0.65),   # A5
        (1046.50, 0.06, 0.16, 4.1, 0.42),  # C6
        (1318.51, 0.09, 0.12, 4.6, 0.72),  # E6
        (1567.98, 0.12, 0.10, 5.2, 0.50),  # G6
    ]
    for freq, delay, amp, decay, pan in notes:
        tt = np.maximum(0.0, t - delay)
        on = (t >= delay).astype(float)
        atk = 0.5 * (1.0 - np.cos(np.pi * np.minimum(1.0, tt / 0.070)))
        sig = on * atk * np.exp(-tt * decay) * (
            np.sin(2.0 * np.pi * freq * tt) * 0.82
            + np.sin(2.0 * np.pi * freq * 2.0 * tt) * 0.18
        ) * amp
        chord_l += sig * (1.0 - pan * 0.55)
        chord_r += sig * (0.45 + pan * 0.55)
    # Soft fade tail
    tail = np.minimum(1.0, (dur - t) / 0.08)
    shim_lr = np.stack([chord_l * tail, chord_r * tail], axis=1)
    shim_lr /= max(1e-6, np.max(np.abs(shim_lr)))
    shim_lr *= 0.65
    write_wav(os.path.join(AUDIO_OUT, "sfx-shimmer.wav"), shim_lr, sr)
    print("[sfx] sfx-shimmer.wav")

    # 3. sfx-whoosh.wav (0.38s): smooth low-mid filtered air motion 160-1600 Hz
    dur = 0.38
    n = int(sr * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.hanning(n) ** 1.4
    nl = fft_bandpass(rng.standard_normal(n), sr, 160, 1600) * env
    nr = fft_bandpass(rng.standard_normal(n), sr, 160, 1600) * env
    # Subtle soft sub-air body
    sub = np.sin(2.0 * np.pi * np.cumsum(np.linspace(110, 210, n)) / sr) * env * 0.08
    wl = nl / (np.max(np.abs(nl)) + 1e-6) * 0.62 + sub
    wr = nr / (np.max(np.abs(nr)) + 1e-6) * 0.62 + sub
    whoosh_lr = np.stack([wl, wr], axis=1)
    whoosh_lr /= max(1e-6, np.max(np.abs(whoosh_lr)))
    whoosh_lr *= 0.62
    write_wav(os.path.join(AUDIO_OUT, "sfx-whoosh.wav"), whoosh_lr, sr)
    print("[sfx] sfx-whoosh.wav")


def build_check_sheet(clip_paths, pip_paths):
    items = []
    tmp_dir = os.path.join(SCRATCH_DIR, "v2_thumbs")
    os.makedirs(tmp_dir, exist_ok=True)
    for cp in clip_paths:
        bn = os.path.basename(cp)
        # Extract frame at 0.8s (or 0.2s for short palette clips)
        img_p = os.path.join(tmp_dir, bn + ".jpg")
        ss = "0.5"
        run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", ss, "-i", cp, "-frames:v", "1", "-q:v", "3", img_p])
        items.append((bn, img_p))
        # Also extract end frame of suzume to ensure Discover hasn't opened yet
        if "suzume" in bn:
            end_p = os.path.join(tmp_dir, bn + "_end.jpg")
            run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", "2.3", "-i", cp, "-frames:v", "1", "-q:v", "3", end_p])
            items.append((bn + " (END 2.3s)", end_p))
    for pp in pip_paths:
        items.append(("PIP: " + os.path.basename(pp), pp))

    cols = 4
    tw, th = 480, 270
    rows = (len(items) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * tw, rows * th), (12, 12, 18))
    draw = ImageDraw.Draw(canvas)
    for idx, (label, path) in enumerate(items):
        im = Image.open(path).convert("RGB")
        im.thumbnail((tw - 8, th - 8))
        cx = (idx % cols) * tw
        cy = (idx // cols) * th
        ox = cx + (tw - im.width) // 2
        oy = cy + (th - im.height) // 2
        canvas.paste(im, (ox, oy))
        draw.rectangle([cx + 4, cy + 4, cx + min(tw - 4, 14 + len(label) * 7), cy + 26], fill=(0, 0, 0))
        draw.text((cx + 8, cy + 8), label, fill=(255, 235, 59))
    out_sheet = os.path.join(SCRATCH_DIR, "v2_assets_check.jpg")
    canvas.save(out_sheet, quality=88)
    print(f"[check] saved {out_sheet} ({len(items)} items)")


def main():
    clip_specs = [
        ("v2-01-before.mp4", os.path.join(CLIPS_OLD, "clip-01-before.mp4"), 0.0, 4.6, "1920:1048:0:32"),
        ("v2-02-after.mp4", os.path.join(CLIPS_OLD, "clip-02-after.mp4"), 0.0, 4.6, "1920:1048:0:32"),
        ("v2-03-zen-sparks.mp4", RAW_LATEST, 54.6, 5.4, "1920:1000:0:32"),
        ("v2-04-pal-suzume.mp4", RAW_LATEST, 235.2, 2.6, "1920:1000:0:32"),
        ("v2-04-pal-totmusica.mp4", RAW_LATEST, 268.0, 2.6, "1920:1000:0:32"),
        ("v2-04-pal-crimson.mp4", RAW_LATEST, 425.5, 2.6, "1920:1000:0:32"),
        ("v2-04-pal-emerald.mp4", RAW_LATEST, 568.0, 2.6, "1920:1000:0:32"),
        ("v2-04-pal-rose.mp4", RAW_LATEST, 672.0, 2.6, "1920:1000:0:32"),
        ("v2-04-pal-noir.mp4", RAW_LATEST, 181.0, 2.6, "1920:1000:0:32"),
        ("v2-05a-overdose-toggle.mp4", RAW_LATEST, 470.2, 4.4, "1920:1000:0:32"),
        ("v2-05b-overdose-chorus.mp4", RAW_LATEST, 484.8, 4.8, "1920:1000:0:32"),
        ("v2-06-glass-sliders.mp4", RAW_LATEST, 636.2, 5.2, "1920:1000:0:32"),
        ("v2-07-manual-luzroja.mp4", RAW_LATEST, 736.0, 6.4, "1920:1000:0:32"),
        ("v2-08a-discover.mp4", RAW_LATEST, 208.8, 3.2, "1920:1000:0:32"),
        ("v2-08b-home.mp4", RAW_LATEST, 972.0, 3.4, "1920:1000:0:32"),
        ("v2-08c-queues.mp4", RAW_LATEST, 175.2, 3.4, "1920:1000:0:32"),
        ("v2-09-moments-ab.mp4", os.path.join(CLIPS_OLD, "clip-10-moments-ab.mp4"), 0.0, 6.6, "1920:1048:0:32"),
    ]
    clip_paths = [extract_clip(*spec) for spec in clip_specs]

    pip_paths = [
        crop_pip_image("pip-compact.jpg", "pip-compact.png"),
        crop_pip_image("pip-lyrics.jpg", "pip-lyrics.png"),
        crop_pip_image("pip-cover.jpg", "pip-cover.png"),
    ]

    extract_audio_norm("act1a-hook.wav", os.path.join(AUDIO_OLD, "act1-before-after.wav"), 0.0, 4.6)
    extract_audio_norm("act1b-sparks-continuous.wav", RAW_LATEST, 52.8, 15.0)
    extract_audio_norm("act2a-overdose-toggle.wav", RAW_LATEST, 468.6, 6.2)
    extract_audio_norm("act2b-overdose-chorus.wav", RAW_LATEST, 484.8, 10.0)
    extract_audio_norm("act3a-luzroja-manual.wav", RAW_LATEST, 736.0, 6.4)
    extract_audio_norm("act3b-luzroja-drop.wav", RAW_LATEST, 724.2, 11.0)
    extract_audio_norm("act4a-moments-ab.wav", os.path.join(AUDIO_OLD, "act4-ab-loop.wav"), 0.0, 6.6)
    extract_audio_norm("act4b-finale.wav", os.path.join(AUDIO_OLD, "act3-ui-tour.wav"), 0.0, 11.5)

    synthesize_sfx()
    build_check_sheet(clip_paths, pip_paths)
    print("ALL V2 ASSETS PREPARED SUCCESSFULLY")


if __name__ == "__main__":
    main()
