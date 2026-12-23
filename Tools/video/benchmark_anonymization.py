"""Measure the 002 candidate pipeline on a 20 s annotated 720p source."""
import argparse
import hashlib
import json
import platform
import statistics
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

from anonymization import TargetTracker
from evaluation_detectors import gap_filler, evaluation_detector, meridian, split_classes, tiled
from metrics import evaluate_class
from video_processor import probe, process_video


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video")
    parser.add_argument("model_dir")
    parser.add_argument("--annotations", type=Path,
                        help="JSON array of class, index (zero-based), and box (pixel xyxy) objects")
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--input-scale", type=int, default=1, choices=(1, 2))
    parser.add_argument("--grid", type=int, default=1, choices=(1, 2, 3, 5))
    parser.add_argument("--plate-model", type=Path, help="Local YOLOv9-t-640 candidate weights")
    parser.add_argument("--face-model", type=Path, help="Local RFB-640 candidate weights")
    parser.add_argument("--repetitions", type=int, default=5)
    parser.add_argument("--coverage-only", choices=("faces", "plates"),
                        help="Measure a class on a native-rate annotated clip, outside BLUR-008 timing")
    parser.add_argument("--meridian", type=Path, help="Local joint Meridian Blur 1 FP32 or INT8 weights")
    parser.add_argument("--scrfd", type=Path, help="Local SCRFD 2.5G or 10G face candidate")
    parser.add_argument("--scrfd-size", type=int, default=640, choices=(640, 1280, 1920))
    parser.add_argument("--flow-gap", type=int, default=0, choices=range(16))
    parser.add_argument("--assisted", action="store_true", help="Run the deployed model pair")
    args = parser.parse_args()
    if args.scrfd and (args.face_model or args.meridian or args.input_scale != 1):
        parser.error("Choose one face detector")
    if args.meridian and (args.face_model or args.plate_model
                          or args.input_scale != 1):
        parser.error("Use Meridian alone, with an optional grid")
    if args.repetitions < 1 or args.threads < 1:
        parser.error("Threads and repetitions must be positive")

    import cv2

    cv2.setNumThreads(args.threads)
    source = probe(args.video, prefer_video_duration=True)
    if not args.coverage_only and (
        (source["width"], source["height"], source["fps"]) != (1280, 720, 30)
        or abs(source["duration"] - 20) > 1 / 30
    ):
        parser.error("Benchmark requires 20 s, 1280×720 and 30 fps")
    if args.coverage_only and not args.annotations:
        parser.error("Coverage-only evaluation requires annotations")
    targets = [args.coverage_only] if args.coverage_only else ["faces", "plates"]
    tools = [{"procedure": "anonymize_video", "params": {
        "classes": targets, "method": "mosaic", "intensity": "high"}}]
    samples = []
    original_update = TargetTracker.update
    annotations = json.loads(args.annotations.read_text()) if args.annotations else None

    with tempfile.TemporaryDirectory(prefix="picturas-anonymization-benchmark-") as work:
        for index in range(args.repetitions):
            detections = []

            def record(tracker, clip, shot, frame_index, timestamp, items):
                masks = original_update(tracker, clip, shot, frame_index, timestamp, items)
                detections.extend({"index": frame_index, "class": item["class"],
                                   "box": item["box"]} for item in masks)
                return masks

            start = time.perf_counter()
            joint = split_classes(tiled(meridian(args.meridian, args.threads), args.grid)) if args.meridian else None
            def load(target):
                if args.assisted:
                    from detection import load_detector
                    return load_detector(target, args.model_dir)
                detector = joint[target] if joint else evaluation_detector(
                    target, args.model_dir, grid=args.grid, input_scale=args.input_scale,
                    plate_model=args.plate_model, face_model=args.face_model,
                    scrfd_model=args.scrfd, scrfd_size=args.scrfd_size, threads=args.threads)
                return gap_filler(detector, args.flow_gap) if args.flow_gap else detector

            with (patch("anonymization.load_detector", load),
                  patch.object(TargetTracker, "update", record)):
                result = process_video(args.video, str(Path(work) / f"result-{index}.mp4"), tools)
            elapsed = time.perf_counter() - start
            sample = {"seconds": round(elapsed, 3), "frames": result["frames"],
                      "counts": result["anonymization"]["counts"]}
            if annotations is not None:
                if any(type(item.get("index")) is not int or not 0 <= item["index"] < result["frames"]
                       for item in annotations):
                    parser.error("Annotation frame indices must exist in the rendered timeline")
                sample["metrics"] = {
                    target: evaluate_class([item for item in annotations if item["class"] == target],
                                           [item for item in detections if item["class"] == target])
                    for target in targets
                }
            samples.append(sample)
            print(json.dumps(sample), flush=True)
    with Path(args.video).open("rb") as file:
        input_hash = hashlib.file_digest(file, "sha256").hexdigest()
    print(json.dumps({"median_seconds": statistics.median(sample["seconds"] for sample in samples),
                      "mode": "coverage-only" if args.coverage_only else "timing",
                      "image_size": [source["width"], source["height"]], "fps": source["fps"],
                      "input_sha256": input_hash, "platform": platform.platform(),
                      "grid": args.grid, "assisted": args.assisted, "flow_gap": 12 if args.assisted else args.flow_gap, "input_scale": args.input_scale,
                      "opencv": cv2.__version__, "opencv_threads": args.threads}))


if __name__ == "__main__":
    main()
