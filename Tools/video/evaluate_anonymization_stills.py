"""Reproduce the candidate triage on the local PP4AV archive pair."""
import argparse
import io
import json
import random
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

from evaluation_detectors import evaluation_detector, meridian, split_classes, tiled
from metrics import evaluate_class
from tracking import THRESHOLD


def append_annotations(text, frame_size, index, classes, labels):
    width, height = frame_size
    for row in text.splitlines():
        if not row.strip():
            continue
        label, *coords = row.split()
        x, y, w, h = map(float, coords)
        target = classes[int(label)]
        labels[target].append({"index": index, "class": target,
            "box": [(x - w/2)*width, (y - h/2)*height,
                    (x + w/2)*width, (y + h/2)*height]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("images_zip")
    parser.add_argument("annotations_zip")
    parser.add_argument("model_dir")
    parser.add_argument("--input-scale", type=int, default=1, choices=(1, 2))
    parser.add_argument("--grid", type=int, default=1, choices=(1, 2, 3, 5))
    parser.add_argument("--target", action="append", choices=("faces", "plates"),
                        help="Evaluate only this class; may be repeated")
    parser.add_argument("--plate-model", type=Path, help="Local YOLOv9-t-640 candidate weights")
    parser.add_argument("--eulpr-model", type=Path, help="Local EULPR YOLOv12n candidate weights")
    parser.add_argument("--face-model", type=Path, help="Local RFB-640 candidate weights")
    parser.add_argument("--meridian", type=Path, help="Local joint Meridian Blur 1 FP32 or INT8 weights")
    parser.add_argument("--scrfd", type=Path, help="Local SCRFD 2.5G or 10G face candidate")
    parser.add_argument("--scrfd-size", type=int, default=640, choices=(640, 1280, 1920))
    args = parser.parse_args()
    if args.plate_model and args.eulpr_model:
        parser.error("Choose one plate detector")
    if args.scrfd and (args.face_model or args.meridian or args.input_scale != 1):
        parser.error("Choose one face detector")
    if args.meridian and (args.face_model or args.plate_model or getattr(args, "eulpr_model", None)
                          or args.input_scale != 1):
        parser.error("Use Meridian alone, with an optional grid")
    import cv2

    cv2.setNumThreads(2)
    classes = ("faces", "plates")
    targets = args.target or classes
    if args.meridian:
        detectors = split_classes(tiled(meridian(args.meridian, 2), args.grid))
    else:
        detectors = {
            target: evaluation_detector(target, args.model_dir, grid=args.grid,
                input_scale=args.input_scale, plate_model=args.plate_model,
                face_model=args.face_model, scrfd_model=args.scrfd,
                scrfd_size=args.scrfd_size, eulpr_model=args.eulpr_model)
            for target in targets
        }
    labels = {target: [] for target in classes}
    detections = {target: [] for target in classes}
    with ZipFile(args.images_zip) as images, ZipFile(args.annotations_zip) as annotations:
        filenames = sorted(name for name in annotations.namelist()
                           if name.startswith("paris/") and name.endswith(".txt"))
        random.Random(2026).shuffle(filenames)
        for index, name in enumerate(filenames):
            with Image.open(io.BytesIO(images.read(name[:-4] + ".png"))) as source:
                frame = source.convert("RGB")
            append_annotations(annotations.read(name).decode(), frame.size, index, classes, labels)
            for target, detector in detectors.items():
                detections[target].extend({**value, "index": index} for value in detector(frame)
                                          if value["score"] >= THRESHOLD)
            if min(map(len, labels.values())) >= 100:
                break
        else:
            parser.error("Subset has fewer than 100 annotations for the selected class(es)")
    print(json.dumps({"images": index + 1, **{
        target: evaluate_class(labels[target], detections[target], by_size=True) for target in targets
    }}, indent=2))


if __name__ == "__main__":
    main()
