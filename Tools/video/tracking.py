"""Short-gap, class/shot/clip-isolated target association."""
from dataclasses import dataclass, field
import math

THRESHOLD = 0.65
MAX_GAP_FRAMES = 2
MIN_IOU = 0.10


def box_iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    intersection = max(0, x2 - x1) * max(0, y2 - y1)
    area_a = max(0, a[2] - a[0]) * max(0, a[3] - a[1])
    area_b = max(0, b[2] - b[0]) * max(0, b[3] - b[1])
    union = area_a + area_b - intersection
    return intersection / union if union else 0.0


@dataclass
class Track:
    track_id: int
    target_class: str
    clip: str
    shot: str
    timestamps: list = field(default_factory=list)
    targets: list = field(default_factory=list)
    last_frame: int = -1


class TargetTracker:
    def __init__(self):
        self._active = []
        self._clip = None
        self._shot = None
        self._next_id = 1
        self._last_frame = -1
        self._last_timestamp = -1

    def update(self, clip, shot, frame_index, timestamp, detections):
        if not isinstance(clip, str) or not clip or not isinstance(shot, str) or not shot:
            raise ValueError("Clip and shot identifiers are required")
        if type(frame_index) is not int or frame_index < 0 or isinstance(timestamp, bool) \
                or not isinstance(timestamp, (int, float)) or not math.isfinite(timestamp) or timestamp < 0:
            raise ValueError("Invalid frame timestamp")
        if clip != self._clip or shot != self._shot:
            self._active = []
            self._clip, self._shot = clip, shot
            self._last_frame = self._last_timestamp = -1
        if frame_index <= self._last_frame or timestamp < self._last_timestamp:
            raise ValueError("Frames must be submitted in order within a shot")
        self._last_frame, self._last_timestamp = frame_index, timestamp
        self._active = [track for track in self._active
                        if frame_index - track.last_frame <= MAX_GAP_FRAMES]
        accepted = []
        used = set()
        for detection in detections:
            target_class = detection.get("class")
            score = detection.get("score")
            box = detection.get("box")
            if target_class not in {"faces", "plates"} or isinstance(score, bool) \
                    or not isinstance(score, (int, float)) or not math.isfinite(score) \
                    or not 0 <= score <= 1:
                raise ValueError("Invalid detection")
            if not isinstance(box, (list, tuple)) or len(box) != 4 \
                    or any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v)
                           for v in box) or box[2] <= box[0] or box[3] <= box[1]:
                raise ValueError("Invalid detection box")
        for detection in sorted(detections, key=lambda item: item["score"], reverse=True):
            target_class, score, box = detection["class"], detection["score"], detection["box"]
            candidates = [(box_iou(track.targets[-1]["box"], box), track) for track in self._active
                          if track.target_class == target_class and track.track_id not in used
                          and frame_index > track.last_frame]
            overlap, track = max(candidates, default=(0.0, None), key=lambda item: item[0])
            if track is None or overlap < MIN_IOU:
                if score < THRESHOLD:
                    continue
                track = Track(self._next_id, target_class, clip, shot)
                self._next_id += 1
                self._active.append(track)
            track.timestamps.append(timestamp)
            target = {"class": target_class, "score": score, "box": tuple(box),
                      "timestamp": timestamp, "frame_index": frame_index,
                      "trackerState": "active", "track_id": track.track_id}
            track.targets.append(target)
            track.last_frame = frame_index
            used.add(track.track_id)
            accepted.append(target)
        return accepted
