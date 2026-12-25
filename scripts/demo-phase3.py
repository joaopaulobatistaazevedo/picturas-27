#!/usr/bin/env python3
"""Run the Phase 3 demo on the local Compose stack and write a readable HTML report."""
import argparse
from dataclasses import dataclass, field
from html import escape
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
SPECS = ROOT / "specs"
SILENCE = SPECS / "001-remove-silence" / "tests"
BLUR = SPECS / "002-anonymize-video" / "tests"
JOIN = SPECS / "003-concatenate-videos" / "tests"


@dataclass
class Step:
    title: str
    script: Path
    args: tuple[str, ...] = ()
    profile: str = "free"
    clips: str = "2"
    media: tuple[tuple[str, str], ...] = ()
    lines: list[str] = field(default_factory=list)
    status: str = "Pending"
    seconds: float | None = None

    def section(self, output: Path) -> str:
        elapsed = f" · {self.seconds:.2f} s total" if self.seconds is not None else ""
        logs = escape("\n".join(self.lines))
        videos = "".join(
            f'<figure><figcaption>{escape(label)}</figcaption>'
            f'<video controls preload="metadata" src="{escape(file)}"></video></figure>'
            for label, file in self.media if (output / file).is_file()
        )
        return (f'<section><h2>{escape(self.title)}</h2>'
                f'<p class="{self.status.lower()}">{self.status}{elapsed}</p>'
                f'<div class="media">{videos}</div><pre>{logs}</pre></section>')


def render(output: Path, steps: list[Step]) -> None:
    report = output / "index.html"
    refresh = '<meta http-equiv="refresh" content="3">' if any(
        step.status == "Running" for step in steps
    ) else ""
    html = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PictuRAS Phase 3 · Demo</title>
<style>
*{box-sizing:border-box} body{margin:0 auto;padding:2rem;max-width:70rem;font:1rem/1.5 system-ui;color:#17233c;background:#f2f5fb}
h1{font-size:clamp(2rem,5vw,3rem);margin:0} h2{margin:0}
section{margin:1rem 0;padding:1.4rem;background:white;border:1px solid #d5deed;border-radius:.75rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eef3fa;padding:1rem;border-radius:.4rem;font-size:.95rem}
.media{display:flex;flex-wrap:wrap;gap:1rem} figure{margin:0;flex:1 1 16rem;max-width:28rem}
video{width:100%;height:13rem;background:#121923} .passed{color:#176442}.failed{color:#a32222}.running{color:#104eb6}
</style>""" + refresh + """</head><body>
<h1>PictuRAS Phase 3</h1>
<p>Local Compose demonstration. Total step time includes fixtures, HTTP requests,
polling and assertions. Worker, queue and browser measurements are labelled separately.</p>
""" + "".join(step.section(output) for step in steps) + "</body></html>"
    temporary = report.with_suffix(".tmp")
    temporary.write_text(html, encoding="utf-8")
    temporary.replace(report)


def run(step: Step, output: Path, steps: list[Step]) -> None:
    step.status = "Running"
    start = time.perf_counter()
    print(f"\n{step.title}", flush=True)
    env = {**os.environ, "PYTHONUNBUFFERED": "1", "TEST_PROFILE": step.profile,
           "JOIN_COUNT": step.clips, "PICTURAS_DEMO_OUTPUT": str(output)}
    render(output, steps)
    with subprocess.Popen(
        [sys.executable, str(step.script), *step.args],
        cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True,
    ) as process:
        assert process.stdout is not None
        for line in process.stdout:
            print(line.rstrip(), flush=True)
            step.lines.append(line.rstrip())
            render(output, steps)
        step.status = "Passed" if process.wait() == 0 else "Failed"
    step.seconds = time.perf_counter() - start
    print(f"{step.status} in {step.seconds:.2f} s total", flush=True)
    render(output, steps)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenario", choices=("all", "review", "silence", "anonymization", "concatenation"),
                        default="all")
    parser.add_argument("--output", type=Path, help="Parent directory for a fresh demo report")
    parser.add_argument("--face-video", type=Path, help="Local FaceOcc1 video for optional private scan")
    parser.add_argument("--plate-video", type=Path, help="Local AGH SRC1 video for optional private scan")
    args = parser.parse_args()
    videos = (args.face_video, args.plate_video)
    if any(videos) and not all(video and video.is_file() for video in videos):
        parser.error("Provide both existing local video files for the private scan")
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    output = Path(tempfile.mkdtemp(prefix="picturas-demo-", dir=args.output)).resolve()
    selected = args.scenario
    steps = []
    if selected in ("all", "review", "silence"):
        steps.extend([
            Step("Silence removal · mixed batch", SILENCE / "gateway_e2e.py", media=(
                ("Original with pauses", "silence-before.mp4"), ("After cuts", "silence-after.mp4"),
            )),
            Step("Silence removal · editor and response time", SILENCE / "editor_e2e.py"),
        ])
    if selected in ("all", "review", "anonymization"):
        steps.append(Step("Anonymization · private review and approved correction",
                          BLUR / "assisted_e2e.py",
                          media=(("Approved manual mask on a synthetic clip", "anonymization-after.mp4"),)))
        if selected == "review":
            steps.append(Step("Anonymization · trim, speed, audio and masked frame extraction",
                              BLUR / "assisted_e2e.py", ("--pipeline",), profile="premium",
                              media=(("Reviewed result with temporal effects and audio",
                                      "anonymization-pipeline.mp4"),)))
        if args.face_video and args.plate_video:
            steps.append(Step("Anonymization · detections in two private drafts",
                              BLUR / "assisted_batch.py",
                              (str(args.face_video.resolve()), str(args.plate_video.resolve()))))
    if selected in ("all", "concatenation"):
        steps.extend([
            Step("Composition · six input codecs", JOIN / "formats_e2e.py", profile="premium",
                 media=(("Six input codecs normalized to one MP4", "concatenation-six-codecs.mp4"),)),
            Step("Composition · silence cuts before joining", JOIN / "silence_prefix_e2e.py",
                 media=(("Original pauses removed before the final clip", "concatenation-with-cuts.mp4"),)),
            Step("Composition · 20 ordered clips", JOIN / "concatenate_e2e.py", profile="premium",
                 clips="20", media=(("Ordered 20-clip export", "concatenation-20.mp4"),)),
            Step("Composition · failure isolation and published output",
                 JOIN / "concatenate_e2e.py", profile="premium", clips="2",
                 media=(("Composition preserved after failure", "concatenation-2.mp4"),)),
        ])
    render(output, steps)
    print(f"Demo report: {output / 'index.html'}", flush=True)
    for step in steps:
        run(step, output, steps)
    print(f"Demo report: {output / 'index.html'}", flush=True)
    return 0 if all(step.status == "Passed" for step in steps) else 1


if __name__ == "__main__":
    sys.exit(main())
