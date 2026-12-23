import pytest
from PIL import Image

from detection import CANDIDATES, DetectorUnavailable, load_detector
from evaluate_anonymization_stills import append_annotations
from evaluation_detectors import _eulpr_plate, tiled
from metrics import evaluate_class


def test_stills_annotations_and_predictions_share_the_class_frame_key():
    labels = {"faces": [], "plates": []}
    append_annotations("0 0.5 0.5 0.25 0.25\n1 0.5 0.5 0.25 0.25", (80, 40), 5, tuple(labels), labels)
    prediction = {"class": "faces", "index": 5, "box": [30, 15, 50, 25]}
    assert evaluate_class(labels["faces"], [prediction])["matched"] == 1
    assert evaluate_class(labels["plates"], [prediction])["matched"] == 0


def test_tile_detection_keeps_full_frame_coordinates_and_suppresses_overlap():
    frame = Image.new("RGB", (100, 100))
    frame.putpixel((60, 60), (255, 0, 0))

    def detector(image):
        bounds = image.getbbox()
        return [{"class": "faces", "score": 0.8, "box": bounds}] if bounds else []

    assert tiled(detector, 2)(frame) == [{"class": "faces", "score": 0.8, "box": (60, 60, 61, 61)}]


def test_model_requires_approval_and_evaluation_checks_weight_hash(tmp_path):
    filename, _ = CANDIDATES["faces"]
    (tmp_path / filename).write_bytes(b"These are not the pinned weights")
    with pytest.raises(DetectorUnavailable, match="passed acceptance"):
        load_detector("faces", tmp_path)
    with pytest.raises(DetectorUnavailable, match="pinned hash"):
        load_detector("faces", tmp_path, evaluation=True)


def test_eulpr_candidate_requires_its_pinned_hash(tmp_path):
    model = tmp_path / "eulpr.onnx"
    model.write_bytes(b"unverified candidate")
    with pytest.raises(ValueError, match="Unexpected evaluation weights"):
        _eulpr_plate(model, threads=2)


def test_joint_model_shares_inference_only_within_the_same_frame():
    from evaluation_detectors import split_classes
    calls = []
    def detect(frame):
        calls.append(frame)
        return [{"class": "plates", "box": [1, 2, 4, 5], "score": .72}]
    heads = split_classes(detect)
    frame = Image.new("RGB", (10, 10))
    assert heads["faces"](frame) == []
    assert len(heads["plates"](frame)) == 1
    assert len(calls) == 1
    heads["plates"](frame.copy())
    assert len(calls) == 2


def test_unrecognized_joint_model_is_rejected_before_loading(tmp_path):
    from evaluation_detectors import meridian
    weights = tmp_path / "unknown.onnx"
    weights.write_bytes(b"not an approved evaluation candidate")
    with pytest.raises(ValueError, match="Unexpected"):
        meridian(weights, 2)


def test_flow_is_bounded_and_cannot_start_a_track():
    cv2 = pytest.importorskip("cv2")
    import numpy as np
    from evaluation_detectors import gap_filler
    from tracking import TargetTracker
    image = Image.fromarray(np.random.default_rng(42).integers(0, 256, (96, 96, 3), dtype=np.uint8))
    hit = {"class":"faces", "score":.9, "box":[10, 10, 85, 85]}
    stream = iter([[hit], [], [], [hit], []])
    detect = gap_filler(lambda _: next(stream), 1)
    assert detect(image) == [hit]
    predicted = detect(image)
    assert len(predicted) == 1
    assert TargetTracker().update("a", "shot", 1, .1, predicted) == []
    assert not detect(image)
    detect(image)
    assert not detect(Image.new("RGB", image.size))


def test_scrfd_rejects_unverified_weights(tmp_path):
    from evaluation_detectors import scrfd
    model = tmp_path / "test.onnx"
    model.write_bytes(b"not pinned")
    with pytest.raises(ValueError, match="Unexpected SCRFD"):
        scrfd(model, threads=2, size=640)


def test_assisted_model_pins_are_checked_before_inference(tmp_path, monkeypatch):
    from assisted_detectors import MODELS
    monkeypatch.setenv("ANONYMIZATION_ASSISTED", "1")
    for target, (filename, _) in MODELS.items():
        (tmp_path / filename).write_bytes(b"unexpected")
        with pytest.raises(DetectorUnavailable, match="pinned hash"):
            load_detector(target, tmp_path)
