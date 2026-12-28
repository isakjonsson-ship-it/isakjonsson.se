#!/usr/bin/env python3
"""Build public Work overview placeholders from gated case media.

The output is downscaled and blurred until UI text and confidential
detail are gone from the pixels, even if the file is downloaded.
"""

from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageEnhance, ImageFilter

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


def write_placeholder(image, dest):
    image = image.convert("RGB")
    tiny_w = 28
    tiny_h = max(1, round(image.height * tiny_w / image.width))
    tiny = image.resize((tiny_w, tiny_h), Image.Resampling.BOX)
    work = tiny.resize((tiny_w * 4, tiny_h * 4), Image.Resampling.BICUBIC)
    work = work.filter(ImageFilter.GaussianBlur(radius=7))
    work = ImageEnhance.Color(work).enhance(0.82)
    work = ImageEnhance.Contrast(work).enhance(0.88)
    final_w = 48
    final_h = max(1, round(image.height * final_w / image.width))
    out = work.resize((final_w, final_h), Image.Resampling.BICUBIC)
    out = out.filter(ImageFilter.GaussianBlur(radius=1.4))
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest, "WEBP", quality=42, method=6)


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
