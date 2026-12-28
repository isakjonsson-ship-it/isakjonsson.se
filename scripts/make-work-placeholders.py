#!/usr/bin/env python3
"""Build public Work overview placeholders from gated case media.

Placeholders are saved at display resolution and blurred with a
mirror-padded Gaussian so the cards look smoothly frosted, while UI
text and confidential detail stay unreadable even if the file is
downloaded and contrast-boosted.
"""

from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CASE_MEDIA = ROOT / "case-media"
OUT = ROOT / "assets" / "work"

COVERS = [
    "strawberry-check-in.webp",
    "strawberry-nav-thumb.webp",
    "vend-research-practice.webp",
    "vend-menu-thumb.webp",
    "personligskylt.webp",
]

DISPLAY_WIDTH = 640
# ~22px sigma at 640px wide: strong enough to erase UI, smooth enough
# to avoid the blocky look of an upscaled thumbnail.
BLUR_SIGMA = 22.0
WEBP_QUALITY = 90


def gaussian_kernel(sigma):
    radius = max(1, int(round(sigma * 3)))
    x = np.arange(-radius, radius + 1, dtype=np.float64)
    kernel = np.exp(-(x * x) / (2 * sigma * sigma))
    kernel /= kernel.sum()
    return kernel


def blur_channel(channel, kernel):
    radius = len(kernel) // 2
    padded = np.pad(channel, ((0, 0), (radius, radius)), mode="reflect")
    horiz = np.apply_along_axis(lambda row: np.convolve(row, kernel, mode="valid"), 1, padded)
    padded = np.pad(horiz, ((radius, radius), (0, 0)), mode="reflect")
    return np.apply_along_axis(lambda col: np.convolve(col, kernel, mode="valid"), 0, padded)


def smooth_blur(image, sigma):
    rgb = np.asarray(image.convert("RGB"), dtype=np.float64)
    kernel = gaussian_kernel(sigma)
    blurred = np.stack([blur_channel(rgb[:, :, i], kernel) for i in range(3)], axis=2)
    blurred = np.clip(np.rint(blurred), 0, 255).astype(np.uint8)
    return Image.fromarray(blurred, mode="RGB")


def write_placeholder(image, dest):
    image = image.convert("RGB")
    width = DISPLAY_WIDTH
    height = max(1, round(image.height * width / image.width))
    display = image.resize((width, height), Image.Resampling.LANCZOS)
    blurred = smooth_blur(display, BLUR_SIGMA)
    dest.parent.mkdir(parents=True, exist_ok=True)
    blurred.save(dest, "WEBP", quality=WEBP_QUALITY, method=6)


def video_frame(path):
    with tempfile.TemporaryDirectory() as tmp:
        frame = Path(tmp) / "frame.webp"
        subprocess.check_call(
            ["ffmpeg", "-y", "-i", str(path), "-frames:v", "1", str(frame)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return Image.open(frame).copy()


def main():
    for name in COVERS:
        write_placeholder(Image.open(CASE_MEDIA / name), OUT / name)
        print("wrote", OUT / name)
    write_placeholder(
        video_frame(CASE_MEDIA / "strawberry-prototype.mp4"),
        OUT / "strawberry-prototype.webp",
    )
    print("wrote", OUT / "strawberry-prototype.webp")


if __name__ == "__main__":
    main()
