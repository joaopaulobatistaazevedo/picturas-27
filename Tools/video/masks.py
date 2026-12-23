"""Privacy masks for validated face/plate boxes."""
import math

from PIL import Image, ImageFilter

INTENSITY = {"low": 0.12, "medium": 0.20, "high": 0.30}
MOSAIC_SCALE = {"low": 0.30, "medium": 0.20, "high": 0.12}


def clamp_box(box, width, height):
    if not isinstance(box, (tuple, list)) or len(box) != 4:
        raise ValueError("Invalid target box")
    if any(isinstance(value, bool) or not isinstance(value, (int, float))
           or not math.isfinite(value) for value in box):
        raise ValueError("Invalid target box")
    x1, y1, x2, y2 = box
    if x2 <= x1 or y2 <= y1:
        raise ValueError("Invalid target box")
    x1, x2 = max(0, min(width, math.floor(x1))), max(0, min(width, math.ceil(x2)))
    y1, y2 = max(0, min(height, math.floor(y1))), max(0, min(height, math.ceil(y2)))
    if x2 <= x1 or y2 <= y1:
        raise ValueError("Target box is empty or outside the frame")
    return x1, y1, x2, y2


def apply_mask(frame, box, method, intensity):
    if method not in {"mosaic", "gaussian"} or intensity not in INTENSITY:
        raise ValueError("Unsupported anonymization mask options")
    x1, y1, x2, y2 = clamp_box(box, *frame.size)
    crop = frame.crop((x1, y1, x2, y2))
    strength = INTENSITY[intensity]
    if method == "gaussian":
        crop = crop.filter(ImageFilter.GaussianBlur(radius=max(2, round(min(crop.size) * strength))))
    else:
        scale = MOSAIC_SCALE[intensity]
        small = (max(1, round(crop.width * scale)), max(1, round(crop.height * scale)))
        crop = crop.resize(small, Image.Resampling.BILINEAR).resize(crop.size, Image.Resampling.NEAREST)
    frame.paste(crop, (x1, y1))
    return frame
