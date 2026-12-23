from PIL import Image

from anonymization import anonymize_frame
from tracking import TargetTracker


def test_only_selected_classes_are_requested_and_masked():
    calls = []

    def face_detector(_frame):
        calls.append("faces")
        return [{"class": "faces", "score": 0.9, "box": [4, 4, 20, 20]}]

    def plate_detector(_frame):
        calls.append("plates")
        return [{"class": "plates", "score": 0.9, "box": [22, 4, 38, 20]}]

    frame = Image.new("RGB", (44, 24), "white")
    for y in range(4, 20):
        for x in range(4, 20):
            frame.putpixel((x, y), (x * 4, y * 5, 50))
    face_pixels = frame.crop((4, 4, 20, 20)).tobytes()
    plate_pixels = frame.crop((22, 4, 38, 20)).tobytes()
    output, counts = anonymize_frame(frame,
        {"classes": ["faces"], "method": "mosaic", "intensity": "high"},
        {"faces": face_detector, "plates": plate_detector}, TargetTracker(),
        "clip-a", "shot-a", 0, 0.0)
    assert calls == ["faces"]
    assert counts == {"faces": 1}
    assert output.crop((4, 4, 20, 20)).tobytes() != face_pixels
    assert output.crop((22, 4, 38, 20)).tobytes() == plate_pixels


def test_detector_failure_raises_instead_of_returning_an_unprotected_frame():
    frame = Image.new("RGB", (20, 20), "white")
    try:
        anonymize_frame(frame, {"classes": ["faces"], "method": "gaussian", "intensity": "high"},
                        {}, TargetTracker(), "clip-a", "shot-a", 0, 0.0)
        assert False, "expected missing detector failure"
    except RuntimeError as error:
        assert "unavailable" in str(error)


def test_per_class_preview_thresholds_and_both_selected_classes():
    frame = Image.new("RGB", (40, 20), "white")
    detectors = {
        "faces": lambda _frame: [
            {"class": "faces", "score": 0.64, "box": [1, 1, 10, 10]},
            {"class": "faces", "score": 0.65, "box": [12, 1, 22, 11]}],
        "plates": lambda _frame: [
            {"class": "plates", "score": 0.80, "box": [24, 1, 38, 11]}],
    }
    _, counts = anonymize_frame(frame,
        {"classes": ["faces", "plates"], "method": "gaussian", "intensity": "medium"},
        detectors, TargetTracker(), "clip-a", "shot-a", 0, 0.0)
    assert counts == {"faces": 1, "plates": 1}
