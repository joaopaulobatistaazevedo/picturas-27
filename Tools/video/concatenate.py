"""Ordered composition on a common frame and sample clock."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

from video_processor import probe, process_video


def check_limits(info, limits):
    if (info["duration"] > limits["maxDurationS"] or
            info["size_bytes"] > limits["maxSizeMB"] * 1048576 or
            max(info["width"], info["height"]) > limits["maxWidth"] or
            min(info["width"], info["height"]) > limits["maxHeight"]):
        raise ValueError("Video exceeds profile limits")


def normalize(paths, metadata, target):
    first = metadata[0]
    width, height, fps = first["width"], first["height"], first["fps_str"]
    audio = any(item["has_audio"] for item in metadata)
    cmd = ["ffmpeg", "-v", "error", "-filter_complex_threads", "2"]
    filters, inputs = [], []
    elapsed = 0.0
    frames = 0
    for i, (filename, info) in enumerate(zip(paths, metadata)):
        cmd.extend(["-threads", "2", "-i", filename])
        # Round cumulative boundaries so that many fractional clips cannot
        # accumulate a frame of rounding error at each cut.
        elapsed += info["duration"]
        boundary = round(elapsed * first["fps"])
        count = boundary - frames
        if count <= 0:
            raise ValueError("Clip shorter than one output frame")
        seconds = count / first["fps"]
        frames = boundary
        filters.append(
            f"[{i}:v:0]setpts=PTS-STARTPTS,scale={width}:{height}:force_original_aspect_ratio=decrease:"
            f"force_divisible_by=2,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,"
            f"fps={fps},tpad=stop_mode=clone:stop_duration=1,trim=end_frame={count},"
            f"setpts=N/({fps}*TB),format=yuv420p[v{i}]")
        inputs.append(f"[v{i}]")
        if audio:
            source = (f"[{i}:a:0]aresample=48000,aformat=channel_layouts=stereo,apad"
                      if info["has_audio"] else "anullsrc=r=48000:cl=stereo")
            filters.append(f"{source},atrim=duration={seconds:.9f},asetpts=N/SR/TB[a{i}]")
            inputs.append(f"[a{i}]")
    filters.append("".join(inputs) + f"concat=n={len(paths)}:v=1:a={int(audio)}[v]" + ("[a]" if audio else ""))
    cmd += ["-filter_complex", ";".join(filters), "-map", "[v]", "-r", fps,
            "-c:v", "libx264", "-threads", "2", "-preset", "veryfast"]
    if audio:
        cmd += ["-map", "[a]", "-c:a", "aac"]
    subprocess.run(cmd + ["-movflags", "+faststart", str(target)], check=True)
    return elapsed, audio


def verify(filename, limits, duration, audio, reference=None):
    info = probe(str(filename), prefer_video_duration=True)
    check_limits(info, limits)
    if (info["video_codec"] != "h264" or info["has_audio"] != audio or
            abs(info["duration"] - duration) > 1/info["fps"] + 1e-6):
        raise ValueError("Invalid composition timeline")
    if reference and any(info[k] != reference[k] for k in ("width", "height", "fps")):
        raise ValueError("Invalid composition canvas")
    if audio:
        stream = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "a:0",
            "-show_streams", "-of", "json", str(filename)]))["streams"][0]
        if stream["codec_name"] != "aac" or abs(float(stream["duration"]) - info["duration"]) > .04:
            raise ValueError("Invalid composition audio")
    return info


def compose(params, progress=lambda pct: None):
    sources = params["sources"]
    premium = params["profile"] == "premium"
    if (params.get("contractVersion") != 1 or params["profile"] not in ("free", "premium")
            or not 2 <= len(sources) <= (20 if premium else 5)
            or len({s["sourceId"] for s in sources}) != len(sources)):
        raise ValueError("Invalid composition")
    limits = dict(maxDurationS=600 if premium else 60, maxSizeMB=1024 if premium else 100,
                  maxWidth=3840 if premium else 1920, maxHeight=2160 if premium else 1080)
    limits.update(params.get("limits", {}))
    target = Path(params["outputImageURI"])
    def check():
        if time.time()*1000 >= params.get("deadlineMs", float("inf")):
            raise TimeoutError("Composition expired")
        if not target.parent.exists():
            raise ValueError("Composition cancelled")

    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".join-") as directory:
        work = Path(directory)
        paths, metadata = [], []
        for i, source in enumerate(sources):
            check()
            params["stage"] = "source_validation"
            path = source["inputImageURI"]
            info = probe(path)
            check_limits(info, limits)
            if (not set(info["format_name"].split(",")) & {"mov","mp4","webm"}
                    or info["video_codec"] not in {"h264","hevc","vp8","vp9","av1","mpeg4"}):
                raise ValueError("Unsupported clip")
            if source["tools"]:
                params["stage"] = "source_effect"
                edited = str(work / f"{i}.mp4")
                process_video(path, edited, source["tools"])
                path = edited
            paths.append(path)
            metadata.append(probe(path, prefer_video_duration=True))
            progress(int(50*(i+1)/len(sources)))
        joined = work / "joined.mp4"
        check()
        params["stage"] = "normalization"
        duration, audio = normalize(paths, metadata, joined)
        params["stage"] = "output_validation"
        info = verify(joined, limits, duration, audio, metadata[0])
        progress(80)
        check()
        suffix = params["suffixTools"]
        preview = params.get("preview", False)
        if suffix or preview:
            params["stage"] = "suffix_effect"
            edited = work / "edited.mp4"
            extract = suffix and suffix[-1]["procedure"] == "extract_frames"
            process_video(str(joined), str(edited), suffix[:-1] if extract else suffix, preview=preview)
            if preview:
                duration = min(duration, float(os.getenv("VIDEO_PREVIEW_SECONDS", "3")))
            params["stage"] = "output_validation"
            info = verify(edited, limits, duration, audio)
            joined = edited
            if extract:
                check()
                return process_video(str(joined), str(target), suffix[-1:], preview=preview)
        check()
        os.replace(joined, target)
        return info
