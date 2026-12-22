"""SIL-009/011. Run inside video_tool, without a network or downloaded samples."""
import argparse
import json
import statistics
import subprocess
import tempfile
import time
from pathlib import Path

import numpy as np

from silence import analyze_pauses
from video_processor import process_video


RATE = 16000
VOICES = ("slt", "rms", "awb")
PHRASES = (
    "Good morning everyone", "We have a new video", "Take a look around",
    "Today we visit the river", "Remember to open the window",
    "I can hear the ocean", "We are ready to go", "Please follow me",
    "The sun is shining", "Meet me tomorrow", "Now we can begin",
    "Hello and welcome", "Open the door", "What a lovely day",
)


def ffmpeg(*args, data=None):
    return subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", *map(str, args)],
        input=data, capture_output=True, check=True, timeout=120,
    ).stdout


def speech(voice, text):
    """Remove only flite's leading and trailing padding before splicing."""
    raw = ffmpeg("-f", "lavfi", "-i", f"flite=text='{text}':voice={voice}",
                 "-ar", RATE, "-ac", 1, "-f", "f32le", "-")
    samples = np.frombuffer(raw, dtype="<f4")
    active = np.flatnonzero(abs(samples) >= 0.01)
    samples = samples[active[0]:active[-1]+1]
    return (samples * (0.75 / abs(samples).max())).astype("<f4")


def instrumental(size):
    """An independent, continuous chord progression and arpeggiated melody."""
    track = np.zeros(size)
    for i, index in enumerate(range(0, size, RATE // 3)):
        block = track[index:index+RATE//3]
        t = np.arange(len(block)) / RATE
        root = (130.81, 110, 87.31, 98)[i // 6 % 4]
        third = 1.189 if root == 110 else 1.26
        for ratio in (1, third, 1.5, (2, 3, 2 * third, 4, 3, 2 * third)[i % 6]):
            block += np.sin(2 * np.pi * t * root * ratio)
        block *= np.minimum(1, t * 80) * np.minimum(1, (1/3 - t) * 80) * np.exp(-2*t)
    return (track * (0.04 / np.sqrt(np.mean(track ** 2)))).astype("<f4")


def recording(voice, sequence):
    """Labels come only from the sample offsets of the inserted voice gaps."""
    phrases = [speech(voice, text) for text in PHRASES]
    pieces = [phrases[sequence]]
    annotations = []
    position = len(pieces[0])
    for i in range(34):
        pause_ms = 700 + ((i * 193 + sequence * 59) % 1600)
        gap = np.zeros(RATE * pause_ms // 1000, dtype="<f4")
        line = phrases[(sequence + (i + 1) * 5) % len(phrases)]
        annotations.append((round(position * 1000 / RATE),
                            round((position + len(gap)) * 1000 / RATE)))
        position += len(gap) + len(line)
        pieces.extend((gap, line))
    return np.concatenate(pieces), annotations


def movie(path, samples, hd=False):
    display = ("testsrc2=s=1280x720:r=30" if hd else "color=s=64x64:r=25")
    ffmpeg("-f", "lavfi", "-i", display, "-f", "f32le", "-ar", RATE,
           "-ac", 1, "-i", "-", "-t", len(samples) / RATE, "-c:v", "libx264",
           "-preset", "ultrafast", "-c:a", "aac", "-b:a", "64k", path,
           data=samples.astype("<f4").tobytes())


def accuracy(work):
    totals = {"clean": [0, 0, 0], "music": [0, 0, 0]}
    for index, voice in enumerate(VOICES):
        samples, labels = recording(voice, index)
        for group, stats in totals.items():
            track = samples if group == "clean" else samples + instrumental(len(samples))
            path = work / f"{voice}-{group}.mp4"
            movie(path, track)
            # Zero margins expose the detector's merged intervals before protection.
            predictions = analyze_pauses(str(path), profile="balanced", margin_ms=0,
                                         background_music=group == "music")["cuts"]
            unmatched = set(labels)
            for start, end in predictions:
                match = next((p for p in unmatched if abs(start-p[0]) <= 100
                              and abs(end-p[1]) <= 100), None)
                if match is not None:
                    unmatched.remove(match)
            matched = len(labels) - len(unmatched)
            stats[0] += matched
            stats[1] += len(predictions)
            stats[2] += len(labels)
            path.with_suffix(".json").write_text(json.dumps({
                "annotations": labels, "predictions": predictions,
            }))
            print(group, voice, matched, len(predictions), len(labels), flush=True)
    valid = True
    for group, (hits, predicted, annotated) in totals.items():
        precision, recall = hits / max(predicted, 1), hits / annotated
        print(group, f"precision={precision:.4f} recall={recall:.4f}", flush=True)
        valid &= annotated >= 100 and min(precision, recall) >= 0.95
    assert valid, "SIL-009 precision or recall below 95%"


def throughput(work):
    phrase = np.concatenate([speech("slt", text) for text in PHRASES])
    samples = np.resize(phrase, 60 * RATE)
    for start in range(2, 60, 6):
        samples[start * RATE:(start + 2) * RATE] = 0
    source = work / "speech.mp4"
    movie(source, samples, hd=True)
    times = ([], [])
    for run in range(6):
        output = work / f"export-{run}.mp4"
        begin = time.monotonic()
        result = analyze_pauses(str(source))
        mid = time.monotonic()
        assert len(result["cuts"]) == 10, result
        # The user extends each protected suggestion to the full 2 s pause.
        cuts = [[start*1000, (start+2)*1000] for start in range(2, 60, 6)]
        info = process_video(str(source), str(output), [
            {"procedure": "remove_silence", "params": {"cuts": cuts}},
        ])
        end = time.monotonic()
        assert abs(info["duration"] - 40) <= 0.5
        print("warmup" if not run else run, round(mid-begin, 3),
              round(end-mid, 3), info["duration"], flush=True)
        if run:
            times[0].append(mid-begin)
            times[1].append(end-mid)
        output.unlink()
    medians = [statistics.median(row) for row in times]
    print("median", medians)
    assert medians[0] <= 6 and medians[1] <= 20, medians


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("case", choices=["accuracy", "throughput"])
    parser.add_argument("--keep", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        directory = args.keep or Path(tmp)
        directory.mkdir(exist_ok=True)
        (accuracy if args.case == "accuracy" else throughput)(directory)
