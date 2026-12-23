import pytest
from PIL import Image

from masks import apply_mask, clamp_box


def test_clamps_boxes_to_frame_and_rejects_empty_boxes():
    assert clamp_box((-4, 2, 20, 20), 16, 16) == (0, 2, 16, 16)
    with pytest.raises(ValueError):
        clamp_box((18, 2, 20, 8), 16, 16)


@pytest.mark.parametrize("method", ["mosaic", "gaussian"])
@pytest.mark.parametrize("intensity", ["low", "medium", "high"])
def test_masks_selected_region_without_mutating_pixels_outside(method, intensity):
    image = Image.new("RGB", (40, 30), "white")
    for y in range(10, 20):
        for x in range(10, 30):
            image.putpixel((x, y), (x * 5, y * 8, 40))
    before_outside = image.getpixel((1, 1))
    before_crop = image.crop((10, 10, 30, 20)).tobytes()
    result = apply_mask(image, (10, 10, 30, 20), method, intensity)
    assert result.getpixel((1, 1)) == before_outside
    assert result.crop((10, 10, 30, 20)).tobytes() != before_crop


def test_rejects_unknown_style_or_intensity():
    with pytest.raises(ValueError):
        apply_mask(Image.new("RGB", (20, 20)), (1, 1, 10, 10), "pixelate", "high")
