"""Small deterministic clips for the composition tests."""
import subprocess
from pathlib import Path


def clip(folder, name, color="red", size="160x90", fps=24, sound=True, codec="libx264", duration=1):
    output = Path(folder) / name
    args = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
            f"color={color}:s={size}:r={fps}:d={duration}"]
    if sound:
        args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={duration}",
                 "-c:a", "libopus" if name.endswith(".webm") else "aac"]
    args += ["-c:v", codec, "-threads", "1"]
    if codec == "libx265":
        args += ["-x265-params", "log-level=error"]
    subprocess.run(args + [str(output)], check=True)
    return output
