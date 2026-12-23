"""Per-frame anonymization coordinator with injectable detector adapters."""
from PIL import ImageChops, ImageStat

from detection import DetectorUnavailable, load_detector
from masks import apply_mask, clamp_box
from tracking import TargetTracker


class AnonymizationError(RuntimeError):
    pass


def validate_options(options):
    if not isinstance(options, dict) or set(options) != {"classes", "method", "intensity"}:
        raise AnonymizationError("Invalid anonymization options")
    classes = options["classes"]
    if (not isinstance(classes, list) or not classes
            or any(c not in ("faces", "plates") for c in classes)
            or len(set(classes)) != len(classes)):
        raise AnonymizationError("Invalid anonymization classes")
    if options["method"] not in ("mosaic", "gaussian") or options["intensity"] not in ("low", "medium", "high"):
        raise AnonymizationError("Invalid anonymization method or intensity")


def anonymize_frame(frame, options, detectors, tracker, clip, shot, frame_index, timestamp):
    validate_options(options)
    classes = options["classes"]
    found = []
    for target_class in classes:
        detector = detectors.get(target_class)
        if detector is None:
            raise DetectorUnavailable(f"Detector unavailable for {target_class}")
        detections = detector(frame)
        if not isinstance(detections, list):
            raise AnonymizationError("Detector returned invalid data")
        for detection in detections:
            if not isinstance(detection, dict) or detection.get("class") != target_class:
                raise AnonymizationError("Detector returned a different target class")
            try:
                box = clamp_box(detection.get("box"), *frame.size)
            except (TypeError, ValueError, OverflowError) as error:
                raise AnonymizationError("Detector returned an invalid target box") from error
            found.append({**detection, "box": box})

    accepted = tracker.update(clip, shot, frame_index, timestamp, found)
    for detection in accepted:
        apply_mask(frame, detection["box"], options["method"], options["intensity"])
    return frame, {target_class: sum(item["class"] == target_class for item in accepted)
                   for target_class in classes}


class AnonymizationStage:
    def __init__(self, options, fps, evaluation=False):
        validate_options(options)
        self.options = options
        self.fps = fps
        self.detectors = {
            target: load_detector(target, evaluation=True) if evaluation else load_detector(target)
            for target in options["classes"]
        }
        self.tracker = TargetTracker()
        self.counts = dict.fromkeys(self.detectors, 0)
        self.thumbnail = None
        self.shot = 0

    def apply(self, frame, index):
        thumbnail = frame.resize((16, 16))
        if self.thumbnail is not None:
            difference = ImageChops.difference(self.thumbnail, thumbnail)
            if sum(ImageStat.Stat(difference).mean) / 3 >= 45:
                self.shot += 1
        self.thumbnail = thumbnail
        result, counts = anonymize_frame(frame, self.options, self.detectors,
                                         self.tracker, "source", str(self.shot),
                                         index, index / self.fps)
        for target, count in counts.items():
            self.counts[target] += count
        return result
