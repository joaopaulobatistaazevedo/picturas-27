"""Experimental detector configurations used exclusively by evaluation tools."""
import hashlib
from pathlib import Path

from detection import load_detector
from assisted_detectors import _cpu_options, gap_filler, scrfd
from tracking import THRESHOLD, box_iou

YOLO9_PLATE_SHA256 = "c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076"
RFB_FACE_SHA256 = "8f4c659275977e7a3bfbfa339a9c769ad793df50f9c0baa8c14b11baa1646430"
EULPR_PLATE_SHA256 = "e1847e05deb8da3392b9a3a03b17b7ef0458e76609792ee631bcfecfb2a7b010"


def tiled(detector, grid, overlap=0.2):
    if grid == 1:
        return detector
    if grid not in (2, 3, 5) or not 0 <= overlap < 1:
        raise ValueError("Invalid evaluation grid")

    def detect(frame):
        width, height = frame.size
        detections = list(detector(frame))
        for row in range(grid):
            for col in range(grid):
                left = max(0, int((col - overlap) * width / grid))
                top = max(0, int((row - overlap) * height / grid))
                right = min(width, int((col + 1 + overlap) * width / grid))
                bottom = min(height, int((row + 1 + overlap) * height / grid))
                for item in detector(frame.crop((left, top, right, bottom))):
                    x1, y1, x2, y2 = item["box"]
                    box = (max(0, x1) + left, max(0, y1) + top,
                           min(right - left, x2) + left, min(bottom - top, y2) + top)
                    if box[0] < box[2] and box[1] < box[3]:
                        detections.append({**item, "box": box})
        selected = []
        for item in sorted(detections, key=lambda detection: detection["score"], reverse=True):
            if all(other["class"] != item["class"] or box_iou(other["box"], item["box"]) < 0.45
                   for other in selected):
                selected.append(item)
        return selected

    return detect


def _check_weights(path, expected):
    with Path(path).open("rb") as model_file:
        digest = hashlib.file_digest(model_file, "sha256").hexdigest()
    if digest != expected:
        raise ValueError("Unexpected evaluation weights")


def _yolo9_plate(path, threads):
    _check_weights(path, YOLO9_PLATE_SHA256)
    import cv2
    import numpy as np
    import onnxruntime as ort
    from open_image_models.detection.core.yolo_v9.inference import YoloV9ObjectDetector

    model = YoloV9ObjectDetector(path, ["plate"], conf_thresh=0.65,
                                 providers=["CPUExecutionProvider"], sess_options=_cpu_options(ort, threads))

    def detect(frame):
        predictions = model.predict(cv2.cvtColor(np.asarray(frame), cv2.COLOR_RGB2BGR))
        return [{"class": "plates", "score": item.confidence,
                 "box": [item.bounding_box.x1, item.bounding_box.y1,
                         item.bounding_box.x2, item.bounding_box.y2]} for item in predictions]

    return detect


def _rfb_face(path, threads):
    _check_weights(path, RFB_FACE_SHA256)
    import cv2
    import numpy as np
    import onnxruntime as ort

    model = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"],
                                 sess_options=_cpu_options(ort, threads))
    name = model.get_inputs()[0].name

    def detect(frame):
        image = cv2.resize(np.asarray(frame), (640, 480)).astype(np.float32)
        tensor = ((image - 127) / 128).transpose(2, 0, 1)[None]
        confidence, boxes = model.run(None, {name: tensor})
        scores = confidence[0, :, 1]
        candidates = sorted(np.flatnonzero(scores >= 0.30), key=lambda index: scores[index], reverse=True)
        chosen = []
        scale = np.array([frame.width, frame.height, frame.width, frame.height])
        for index in candidates[:200]:
            box = (boxes[0, index].clip(0, 1) * scale).tolist()
            if box[0] < box[2] and box[1] < box[3] and all(box_iou(box, item["box"]) < 0.3 for item in chosen):
                chosen.append({"class": "faces", "score": float(scores[index]), "box": box})
        return chosen

    return detect


def _eulpr_plate(path, threads):
    _check_weights(path, EULPR_PLATE_SHA256)
    import cv2
    import numpy as np
    import onnxruntime as ort

    model = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"],
                                 sess_options=_cpu_options(ort, threads))
    input_name = model.get_inputs()[0].name

    def detect(frame):
        image = cv2.cvtColor(np.asarray(frame), cv2.COLOR_RGB2BGR)
        height, width = image.shape[:2]
        ratio = min(640 / width, 640 / height)
        resized_width, resized_height = round(width * ratio), round(height * ratio)
        resized = cv2.resize(image, (resized_width, resized_height),
                             interpolation=cv2.INTER_LINEAR)
        pad_width, pad_height = 640 - resized_width, 640 - resized_height
        left, right = round(pad_width / 2 - 0.1), round(pad_width / 2 + 0.1)
        top, bottom = round(pad_height / 2 - 0.1), round(pad_height / 2 + 0.1)
        letterbox = cv2.copyMakeBorder(
            resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114))
        tensor = letterbox[:, :, ::-1].transpose(2, 0, 1)[None].astype(np.float32) / 255
        predictions = model.run(None, {input_name: tensor})[0][0].T
        scores = predictions[:, 4]
        selected = np.flatnonzero(scores >= THRESHOLD)
        boxes = predictions[selected, :4]
        rectangles = [[float(cx - box_width / 2), float(cy - box_height / 2),
                       float(box_width), float(box_height)]
                      for cx, cy, box_width, box_height in boxes]
        kept = cv2.dnn.NMSBoxes(
            rectangles, scores[selected].astype(float).tolist(), THRESHOLD, 0.7, top_k=300
        ) if len(selected) else []
        detections = []
        for index in np.asarray(kept).reshape(-1):
            cx, cy, box_width, box_height = boxes[index]
            x1 = max(0, min(width, (cx - box_width / 2 - left) / ratio))
            y1 = max(0, min(height, (cy - box_height / 2 - top) / ratio))
            x2 = max(0, min(width, (cx + box_width / 2 - left) / ratio))
            y2 = max(0, min(height, (cy + box_height / 2 - top) / ratio))
            if x1 < x2 and y1 < y2:
                detections.append({
                    "class": "plates",
                    "score": float(scores[selected[index]]),
                    "box": [float(x1), float(y1), float(x2), float(y2)],
                })
        return detections

    return detect


def evaluation_detector(target, model_dir, *, grid=1, input_scale=1,
                        plate_model=None, face_model=None, eulpr_model=None, threads=2,
                        scrfd_model=None, scrfd_size=640):
    if target == "plates" and plate_model:
        detector = _yolo9_plate(plate_model, threads)
    elif target == "plates" and eulpr_model:
        detector = _eulpr_plate(eulpr_model, threads)
    elif target == "faces" and scrfd_model:
        detector = scrfd(scrfd_model, threads, scrfd_size)
    elif target == "faces" and face_model:
        detector = _rfb_face(face_model, threads)
    else:
        detector = load_detector(target, model_dir, evaluation=True, input_scale=input_scale)
    return tiled(detector, grid)


def split_classes(detector):
    """Reuse a dual-class prediction while the coordinator visits one frame."""
    last_frame = None
    predictions = []
    def select(frame, target):
        nonlocal last_frame, predictions
        if frame is not last_frame:
            predictions = detector(frame)
            last_frame = frame
        return [item for item in predictions if item["class"] == target]
    return {target: (lambda frame, key=target: select(frame, key)) for target in ("faces", "plates")}


MERIDIAN = {
    "c568b10b917f23ca77287a8f9128ae3242d1a67383d41a655d0d90f4d9fd5f00": "int8",
    "6622239719386f7cd675f874b43d6f8167529e2fc48f83e63af28efbd1bd95cb": "fp32",
}


def meridian(path, threads):
    """Evaluation only. Meridian Blur 1, upstream revision 98269e3b."""
    with Path(path).open("rb") as weights:
        if hashlib.file_digest(weights, "sha256").hexdigest() not in MERIDIAN:
            raise ValueError("Unexpected evaluation weights")
    import cv2
    import numpy as np
    import onnxruntime as ort

    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"],
                                   sess_options=_cpu_options(ort, threads))
    name = session.get_inputs()[0].name
    mean = np.array([.485, .456, .406], dtype=np.float32)
    std = np.array([.229, .224, .225], dtype=np.float32)

    def detect(frame):
        rgb = cv2.resize(np.asarray(frame), (640, 640)).astype(np.float32)
        tensor = ((rgb / 255 - mean) / std).transpose(2, 0, 1)[None]
        boxes, logits = session.run(None, {name: tensor})[:2]
        scores = 1 / (1 + np.exp(-np.clip(logits[0, :, :2], -80, 80)))
        order = np.argsort(-scores.ravel())[:300]
        found = []
        for flat in order:
            row, col = divmod(int(flat), 2)
            score = float(scores[row, col])
            if score < .30:
                break
            target = ("faces", "plates")[col]
            x, y, w, h = map(float, boxes[0, row])
            box = [max(0, x-w/2)*frame.width, max(0, y-h/2)*frame.height,
                   min(1, x+w/2)*frame.width, min(1, y+h/2)*frame.height]
            if box[0] >= box[2] or box[1] >= box[3]:
                continue
            if all(item["class"] != target or box_iou(item["box"], box) < .4 for item in found):
                found.append({"class": target, "score": score, "box": box})
        return found
    return detect
