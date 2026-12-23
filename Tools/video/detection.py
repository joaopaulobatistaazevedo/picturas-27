"""Load pinned ONNX detectors from the operator's read-only model directory."""
import hashlib
import os

from assisted_detectors import MODELS, gap_filler, plate_detector, scrfd
from pathlib import Path


CANDIDATES = {
    "faces": ("face_detection_yunet_2023mar.onnx",
              "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    "plates": ("license_plate_detection_lpd_yunet_2023mar.onnx",
               "6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7"),
}


class DetectorUnavailable(RuntimeError):
    pass


def load_detector(target_class, model_dir=None, *, evaluation=False, input_scale=1):
    if target_class not in {"faces", "plates"}:
        raise ValueError("Unsupported anonymization target class")
    assisted = not evaluation and os.getenv("ANONYMIZATION_ASSISTED") == "1"
    registry = CANDIDATES if evaluation else MODELS if assisted else {}
    if target_class not in registry:
        raise DetectorUnavailable("No anonymization models have passed acceptance")
    if input_scale not in {1, 2}:
        raise ValueError("Unsupported detector input scale")
    root = Path(model_dir or os.environ.get("ANONYMIZATION_MODEL_DIR", "/models/anonymization"))
    filename, expected = registry[target_class]
    try:
        model = (root / filename).read_bytes()
        if hashlib.sha256(model).hexdigest() != expected:
            raise DetectorUnavailable("Anonymization model does not match its pinned hash")
        import cv2
        import numpy as np

        if assisted:
            cv2.setNumThreads(2)
            detector = (gap_filler(scrfd(model, 2, 640), 12) if target_class == "faces"
                        else plate_detector(model, 2))
            detector.model_hash = expected
            return detector
        weights = np.frombuffer(model, dtype=np.uint8)
        factory = _face_detector if target_class == "faces" else _plate_detector
        detector = factory(cv2, np, weights, input_scale)
        detector.model_hash = expected
        return detector
    except DetectorUnavailable:
        raise
    except Exception as error:
        raise DetectorUnavailable("Could not load anonymization model") from error


def _face_detector(cv2, np, weights, input_scale):
    detector = cv2.FaceDetectorYN.create("onnx", weights, np.empty(0, dtype=np.uint8),
                                       (320, 320), 0.30, 0.3)

    def detect(frame):
        canvas = frame.size if input_scale == 1 else (frame.width * input_scale, frame.height * input_scale)
        pixels = cv2.cvtColor(np.asarray(frame), cv2.COLOR_RGB2BGR)
        if input_scale != 1:
            pixels = cv2.resize(pixels, canvas)
        detector.setInputSize(canvas)
        _, detections = detector.detect(pixels)
        if detections is None:
            return []
        return [{"class": "faces", "score": float(row[-1]),
                 "box": [float(value) / input_scale for value in (x, y, x + w, y + h)]}
                for row in detections for x, y, w, h in [row[:4]]]

    return detect


def _plate_detector(cv2, np, weights, input_scale):
    network = cv2.dnn.readNetFromONNX(weights)
    width, height = 320 * input_scale, 240 * input_scale
    priors = np.array([
        ((x + 0.5) * stride, (y + 0.5) * stride, size)
        for stride, sizes in [(8, (10, 16, 24)), (16, (32, 48)),
                              (32, (64, 96)), (64, (128, 192, 256))]
        for y in range(height // stride) for x in range(width // stride) for size in sizes
    ], dtype=np.float32)

    def detect(frame):
        bgr = cv2.cvtColor(np.asarray(frame), cv2.COLOR_RGB2BGR)
        network.setInput(cv2.dnn.blobFromImage(bgr, size=(width, height)))
        loc, confidence, iou = network.forward(("loc", "conf", "iou"))
        scores = np.sqrt(confidence.reshape(-1, 2)[:, 1] * np.clip(iou.reshape(-1), 0, 1))
        corners = loc.reshape(-1, 14)[:, [4, 5, 6, 7, 10, 11, 12, 13]].reshape(-1, 4, 2)
        corners = priors[:, None, :2] + corners * priors[:, None, 2:] * 0.1
        low, high = corners.min(axis=1), corners.max(axis=1)
        dimensions = high - low
        boxes = np.concatenate((low, dimensions), axis=1)
        keep = cv2.dnn.NMSBoxes(boxes.tolist(), scores.tolist(), 0.30, 0.3)
        scale = np.array([frame.width / width, frame.height / height])
        return [{"class": "plates", "score": float(scores[index]),
                 "box": [*(low[index] * scale).tolist(), *(high[index] * scale).tolist()]}
                for index in keep if (dimensions[index] > 0).all()]

    return detect
