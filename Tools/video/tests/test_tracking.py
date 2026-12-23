import json
from pathlib import Path

from tracking import TargetTracker


def test_threshold_association_occlusion_and_class_isolation():
    tracker = TargetTracker()
    below = tracker.update("clip-a", "shot-a", 0, 0.0,
        [{"class": "faces", "score": 0.64, "box": [0, 0, 10, 10]}])
    at_threshold = tracker.update("clip-a", "shot-a", 1, 1 / 30,
        [{"class": "faces", "score": 0.65, "box": [0, 0, 10, 10]},
         {"class": "plates", "score": 0.9, "box": [0, 0, 10, 10]}])
    after_gap = tracker.update("clip-a", "shot-a", 3, 3 / 30,
        [{"class": "faces", "score": 0.8, "box": [1, 0, 11, 10]}])
    assert below == []
    assert at_threshold[0]["track_id"] != at_threshold[1]["track_id"]
    face = next(item for item in at_threshold if item["class"] == "faces")
    assert after_gap[0]["track_id"] == face["track_id"]
    tracker.update("clip-a", "shot-a", 4, 4 / 30, [])
    restarted = tracker.update("clip-a", "shot-a", 6, 6 / 30,
        [{"class": "faces", "score": 0.8, "box": [1, 0, 11, 10]}])
    assert restarted[0]["track_id"] != face["track_id"]


def test_tracker_resets_on_shot_or_clip_boundary():
    tracker = TargetTracker()
    first = tracker.update("clip-a", "shot-a", 0, 0.0,
        [{"class": "plates", "score": 0.9, "box": [0, 0, 10, 10]}])[0]
    new_shot = tracker.update("clip-a", "shot-b", 1, 1 / 30,
        [{"class": "plates", "score": 0.9, "box": [0, 0, 10, 10]}])[0]
    new_clip = tracker.update("clip-b", "shot-a", 0, 0.0,
        [{"class": "plates", "score": 0.9, "box": [0, 0, 10, 10]}])[0]
    assert first["track_id"] != new_shot["track_id"]
    assert new_shot["track_id"] != new_clip["track_id"]


def test_fixture_weak_detection_can_continue_an_existing_track():
    fixture_path = Path(__file__).parent / "fixtures" / "anonymization" / "cases.json"
    fixture = json.loads(fixture_path.read_text())
    tracker = TargetTracker()
    outputs = []
    for frame in fixture["frames"]:
        outputs.append({item["class"]: item["track_id"] for item in tracker.update(
            frame["clip"], frame["shot"], frame["index"], frame["index"] / fixture["fps"],
            frame["detections"])})
    assert "faces" not in outputs[0]
    assert outputs[0]["plates"] == outputs[2]["plates"]
    assert outputs[2]["faces"] != outputs[3]["faces"]
    assert outputs[2]["plates"] != outputs[4]["plates"]
