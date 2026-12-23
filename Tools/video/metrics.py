"""One-to-one detection coverage metrics for annotated frame fixtures."""
from tracking import box_iou


def frame_key(item):
    return tuple(item.get(key) for key in ("clip", "shot", "index", "class"))


def evaluate_class(annotations, detections, iou_threshold=0.5, *, by_size=False):
    if not isinstance(annotations, list) or not isinstance(detections, list):
        raise ValueError("Annotations and detections must be lists")
    if not 0 < iou_threshold <= 1:
        raise ValueError("IoU threshold must be in (0, 1]")
    by_frame = {}
    for index, detection in enumerate(detections):
        by_frame.setdefault(frame_key(detection), []).append(index)
    candidates = [
        [index for index in by_frame.get(frame_key(annotation), [])
         if box_iou(annotation["box"], detections[index]["box"]) >= iou_threshold]
        for annotation in annotations
    ]
    matched_detections = {}

    def assign(annotation, visited):
        for detection in candidates[annotation]:
            if detection in visited:
                continue
            visited.add(detection)
            if detection not in matched_detections or assign(matched_detections[detection], visited):
                matched_detections[detection] = annotation
                return True
        return False

    matched = sum(assign(annotation, set()) for annotation in range(len(annotations)))
    result = {
        "annotations": len(annotations),
        "detections": len(detections),
        "matched": matched,
        "missed": len(annotations) - matched,
        "false_positives": len(detections) - matched,
        "coverage": matched / len(annotations) if annotations else None,
    }

    if by_size:
        hits = set(matched_detections.values())
        groups = {}
        for index, item in enumerate(annotations):
            x1, y1, x2, y2 = item["box"]
            side = min(x2 - x1, y2 - y1)
            key = "<8" if side < 8 else "8-15" if side < 16 else "16-31" if side < 32 else "32+"
            group = groups.setdefault(key, {"total": 0, "matched": 0})
            group["total"] += 1
            group["matched"] += int(index in hits)
        result["short_side_px"] = groups
    return result
