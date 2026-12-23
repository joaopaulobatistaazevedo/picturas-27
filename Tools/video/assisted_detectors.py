"""Pinned models for assisted, human-reviewed video masking."""
import hashlib
from pathlib import Path
from tracking import THRESHOLD, box_iou

MODELS = {
    "faces": ("2.5g_bnkps.onnx", "3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e"),
    "plates": ("yolov9-t-640.onnx", "c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076"),
}


def _cpu_options(ort, threads):
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    return options


SCRFD = {
    "3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e": "2.5g",
    "5838f7fe053675b1c7a08b633df49e7af5495cee0493c7dcf6697200b85b5b91": "10g",
}


def scrfd(path, threads, size):
    """Decode SCRFD's two anchors per cell at strides 8, 16 and 32."""
    weights = path if isinstance(path, bytes) else Path(path).read_bytes()
    variant = SCRFD.get(hashlib.sha256(weights).hexdigest())
    if not variant or (size != 640 and variant != "10g"):
        raise ValueError("Unexpected SCRFD weights or input size")
    import cv2
    import numpy as np
    import onnxruntime as ort

    model = ort.InferenceSession(weights, providers=["CPUExecutionProvider"],
                                 sess_options=_cpu_options(ort, threads))
    name = model.get_inputs()[0].name

    def detect(frame):
        scale = size / max(frame.size)
        w, h = round(frame.width * scale), round(frame.height * scale)
        image = np.zeros((size, size, 3), dtype=np.uint8)
        image[:h, :w] = cv2.resize(np.asarray(frame), (w, h))
        tensor = ((image.astype(np.float32) - 127.5) / 128).transpose(2, 0, 1)[None]
        outputs = model.run(None, {name: tensor})
        candidates = []
        for i, stride in enumerate((8, 16, 32)):
            scores = outputs[i].reshape(-1)
            offsets = outputs[i+3].reshape(-1, 4)
            for cell in np.flatnonzero(scores >= .30):
                row, col = divmod(int(cell)//2, size//stride)
                l, t, r, b = map(float, offsets[cell])
                unit = stride / scale
                box = [max(0, (col-l)*unit), max(0, (row-t)*unit),
                       min(frame.width, (col+r)*unit), min(frame.height, (row+b)*unit)]
                if box[0] < box[2] and box[1] < box[3]:
                    candidates.append({"class": "faces", "score": float(scores[cell]), "box": box})
        keep = []
        for item in sorted(candidates, key=lambda x: -x["score"]):
            if all(box_iou(item["box"], other["box"]) < .4 for other in keep):
                keep.append(item)
        return keep
    return detect


def gap_filler(detector, max_gap):
    """Bridge short occlusion recovery using forward/backward optical flow."""
    import cv2
    import numpy as np

    previous = None
    tracks = []

    def detect(frame):
        nonlocal previous, tracks
        current = cv2.cvtColor(np.asarray(frame), cv2.COLOR_RGB2GRAY)
        hits = detector(frame)
        pending = []
        if previous is not None and (previous.shape != current.shape or
                                     cv2.mean(cv2.absdiff(previous, current))[0] >= 45):
            tracks = []
        for item, age in tracks:
            if age >= max_gap or any(box_iou(item["box"], d["box"]) >= .10 for d in hits):
                continue
            x, y, right, bottom = map(int, item["box"])
            if right-x < 8 or bottom-y < 8:
                continue
            points = cv2.goodFeaturesToTrack(previous[y:bottom, x:right], 48, .01, 4)
            if points is None or len(points) < 6:
                continue
            points += np.array([x, y], np.float32)
            nxt, ok, _ = cv2.calcOpticalFlowPyrLK(previous, current, points, None)
            back, valid, _ = cv2.calcOpticalFlowPyrLK(current, previous, nxt, None)
            reliable = (ok & valid).ravel().astype(bool) & (np.linalg.norm(back-points, axis=2).ravel() < 1)
            if reliable.sum() < max(6, len(points)/2):
                continue
            dx, dy = np.median((nxt-points)[reliable, 0], axis=0)
            box = [max(0, x+float(dx)), max(0, y+float(dy)),
                   min(frame.width, right+float(dx)), min(frame.height, bottom+float(dy))]
            if box_iou(box, item["box"]) >= .1:
                pending.append(({"class": item["class"], "box": box, "score": 0.0}, age+1))
        previous = current
        # A lower-confidence measurement can update an existing track,
        # but scoring a new target still requires the configured threshold.
        tracks = [(hit, 0) for hit in hits if hit["score"] >= THRESHOLD or
                  any(box_iou(hit["box"], prior["box"]) >= .1 for prior, _ in tracks)] + pending
        return hits + [item for item, _ in pending]
    return detect


def plate_detector(weights, threads):
    import cv2
    import numpy as np
    import onnxruntime as ort

    session = ort.InferenceSession(weights, providers=["CPUExecutionProvider"],
                                   sess_options=_cpu_options(ort, threads))

    def detect(frame):
        scale = 640 / max(frame.size)
        w, h = round(frame.width * scale), round(frame.height * scale)
        left, top = (640-w)/2, (640-h)/2
        image = np.full((640, 640, 3), 114, dtype=np.uint8)
        x, y = int(left), int(top)
        image[y:y+h, x:x+w] = cv2.resize(np.asarray(frame), (w, h))
        tensor = (image.astype(np.float32)/255).transpose(2, 0, 1)[None]
        rows = session.run(None, {"images": tensor})[0]
        hits = []
        for _, x1, y1, x2, y2, _, score in rows:
            if score < THRESHOLD:
                continue
            box = [max(0, int((x1-left)/scale)), max(0, int((y1-top)/scale)),
                   min(frame.width, int((x2-left)/scale)), min(frame.height, int((y2-top)/scale))]
            if box[0] < box[2] and box[1] < box[3]:
                hits.append({"class": "plates", "box": box, "score": float(score)})
        return hits
    return detect
