"""Apply additive opaque corrections to a private, already masked video."""
import math
import os
import subprocess
import tempfile
import time
from pathlib import Path

from video_processor import probe, verify_anonymization_video


def correct(source, output, masks, deadline):
    info = probe(source, prefer_video_duration=True)
    if not isinstance(masks, list) or not 1 <= len(masks) <= 100:
        raise ValueError("Invalid manual masks")
    filters = []
    for mask in masks:
        if (not isinstance(mask, list) or len(mask) != 6 or
                not all(type(v) in (float, int) and math.isfinite(v) for v in mask)):
            raise ValueError("Invalid manual mask")
        x, y, w, h, start, end = mask
        if not (0 <= x < x+w <= 1 and 0 <= y < y+h <= 1 and 0 <= start < end <= info["duration"]+.001):
            raise ValueError("Invalid manual interval or box")
        left, top = int(x*info["width"]), int(y*info["height"])
        width = math.ceil((x+w)*info["width"]) - left
        height = math.ceil((y+h)*info["height"]) - top
        # Round outwards to include frames straddling a boundary.
        first = math.floor(start*info["fps"])
        last = math.ceil(end*info["fps"])-1
        filters.append(f"drawbox=x={left}:y={top}:w={width}:h={height}:color=black:t=fill:"
                       f"enable='between(n,{first},{last})'")
    with tempfile.TemporaryDirectory(dir=Path(output).parent) as tmp:
        staged = os.path.join(tmp, "corrected.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-i", source, "-map", "0:v:0", "-map", "0:a:0?",
                        "-vf", ",".join(filters), "-c:v", "libx264", "-threads", "2",
                        "-c:a", "copy", "-movflags", "+faststart", staged],
                       check=True, timeout=max(.01, deadline-time.time()))
        verified = verify_anonymization_video(staged, info, info["duration"])
        if time.time() >= deadline:
            raise TimeoutError("Review expired")
        os.replace(staged, output)
        return verified
