"""UC-F3-01: suggest pauses on the edited audio timeline (milliseconds)."""
import base64
import json
import math
import re
import subprocess
import tempfile
from array import array
from pathlib import Path

from video_processor import ProcessingError, probe, process_video


PROFILES = {
    "gentle": (-40, 1000, 250),
    "balanced": (-35, 700, 150),
    "aggressive": (-30, 400, 80),
}


def suggest_cuts(intervals, duration_ms, minimum_ms=700, margin_ms=150):
    """Apply SIL-002/003 to ordered, disjoint silence intervals."""
    quiet_ms = sum(end - start for start, end in intervals)
    if quiet_ms * 100 > duration_ms * 95:
        return {"cuts": [], "reason": "mostly_silent"}

    merged = []
    for start, end in intervals:
        if merged and start - merged[-1][1] < 100:
            merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))

    cuts = [(start + margin_ms, end - margin_ms) for start, end in merged
            if end - start >= minimum_ms + 2 * margin_ms]
    return {"cuts": cuts, "reason": None if cuts else "no_pauses"}


def _option(value, default, low, high):
    if value is None:
        return default
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError(f"Expected a number between {low} and {high}")
    return value


def analyze_pauses(path, profile="balanced", threshold_db=None, minimum_ms=None,
                   margin_ms=None, background_music=False):
    """Detect quiet intervals on the first audio track without modifying the source."""
    if not isinstance(profile, str) or profile not in PROFILES:
        raise ValueError("Unknown silence profile")
    threshold, minimum, margin = PROFILES[profile]
    threshold = _option(threshold_db, threshold, -60, -20)
    minimum = _option(minimum_ms, minimum, 300, 5000)
    margin = _option(margin_ms, margin, 0, 1000)
    if not isinstance(minimum, int) or not isinstance(margin, int):
        raise ValueError("Pause duration and margin must be integer milliseconds")
    info = probe(path, prefer_video_duration=True)
    if not info["audio_codec"]:
        raise ValueError("Silence analysis requires an audio track")
    duration_ms = round(info["duration"] * 1000)
    if type(background_music) is not bool:
        raise ValueError("Background music must be a boolean")
    if background_music:
        intervals = _pauses_in_speech(path, duration_ms)
        return {**suggest_cuts(intervals, duration_ms, minimum, margin),
                "durationMs": duration_ms}
    # Detect short runs before merging and applying the user's minimum.
    command = [
        "ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-xerror",
        "-i", path, "-map", "0:a:0", "-af",
        f"silencedetect=noise={threshold}dB:d=0.1", "-f", "null", "-",
    ]
    try:
        result = subprocess.run(command, capture_output=True, timeout=120)
    except subprocess.TimeoutExpired as exc:
        raise ProcessingError("Silence analysis timed out") from exc
    if result.returncode:
        raise ProcessingError("Could not decode audio")

    intervals = []
    start = None
    for line in result.stderr.decode(errors="replace").splitlines():
        if not line.startswith("[silencedetect @"):
            continue
        event = re.search(r"silence_(start|end): (\S+)", line)
        if not event:
            continue
        seconds = float(event[2])
        if not math.isfinite(seconds):
            raise ProcessingError("Invalid silence timestamp")
        timestamp = min(duration_ms, max(0, round(seconds * 1000)))
        if event[1] == "start":
            start = timestamp
        elif start is not None:
            if timestamp > start:
                intervals.append((start, timestamp))
            start = None
    return {**suggest_cuts(intervals, duration_ms, minimum, margin),
            "durationMs": duration_ms}


def _pauses_in_speech(path, duration_ms):
    """Find speech gaps even when the background track is audible."""
    from faster_whisper.audio import decode_audio
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    sample_rate = 16000
    samples = decode_audio(path, sampling_rate=sample_rate)
    # A quiet consonant can be masked by an audible instrumental bed. Use
    # hysteresis and compensate the observed lag of the 32 ms VAD windows
    # before applying the editor's independent protective margins.
    speech = get_speech_timestamps(samples, VadOptions(
        threshold=0.30, neg_threshold=0.25, min_speech_duration_ms=100,
        min_silence_duration_ms=100, speech_pad_ms=0,
    ))
    latency_ms = 48
    intervals = []
    cursor = 0
    for segment in speech:
        start = max(0, min(duration_ms, round(segment["start"] * 1000 / sample_rate) - latency_ms))
        end = min(duration_ms, round(segment["end"] * 1000 / sample_rate))
        if segment["end"] < len(samples):
            end -= latency_ms
        if start > cursor:
            intervals.append((cursor, start))
        cursor = max(cursor, end)
    if cursor < duration_ms:
        intervals.append((cursor, duration_ms))
    return intervals


def analyze_timeline(source, prefix, options):
    """Analyze the same complete timeline that a later cut will receive."""
    if any(tool.get("procedure") == "extract_frames" for tool in prefix):
        raise ValueError("Silence analysis requires a video timeline")
    if not prefix:
        return analyze_pauses(source, **options)
    with tempfile.TemporaryDirectory(prefix="silence-analysis-") as work:
        edited = str(Path(work) / "prefix.mp4")
        process_video(source, edited, prefix)
        result = analyze_pauses(edited, **options)
        if result["cuts"]:
            # The original media cannot be used to audition a changed timeline.
            audio = subprocess.run([
                "ffmpeg", "-nostdin", "-v", "error", "-i", edited,
                "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-b:a", "24k",
                "-f", "mp3", "-",
            ], capture_output=True, check=True, timeout=120)
            result["reviewAudio"] = base64.b64encode(audio.stdout).decode("ascii")
        return result


def _retained_intervals(params, duration_ms, fps):
    """Keep integer timestamps through validation, including the 80% boundary."""
    cuts = params.get("cuts")
    if not isinstance(cuts, list) or not 1 <= len(cuts) <= 2000:
        raise ValueError("Select between 1 and 2000 cuts")

    keep = []
    cursor = 0
    for cut in cuts:
        if not isinstance(cut, (list, tuple)) or len(cut) != 2:
            raise ValueError("Expected a start and end for each cut")
        if any(type(value) is not int for value in cut):
            raise ValueError("Cut times must be integer milliseconds")
        start, end = cut
        if not cursor <= start < end <= duration_ms:
            raise ValueError("Cuts must be ordered, disjoint and inside the video")
        if start > cursor:
            keep.append((cursor, start))
        cursor = end
    if cursor < duration_ms:
        keep.append((cursor, duration_ms))

    expected = sum(end - start for start, end in keep)
    if expected * fps < 1000:
        raise ValueError("Cuts must leave at least one frame")
    if expected * 5 < duration_ms and params.get("confirmLargeCut") is not True:
        raise ValueError("Confirm cuts removing more than 80% of the video")
    return keep, expected / 1000


def _edit_pcm(path, keep):
    """Compact signed 16-bit stereo PCM in place, using bounded memory."""
    samples_per_ms = 48
    frame_bytes = 4
    block_size = samples_per_ms * frame_bytes
    with path.open("r+b") as pcm:
        # Match the video clock even when the audio ends a little earlier.
        pcm.truncate(keep[-1][1] * block_size)
        dest = 0
        for index, (start, end) in enumerate(keep):
            source = start * block_size
            length = (end - start) * block_size
            for offset in range(0, length, 65536):
                pcm.seek(source + offset)
                chunk = pcm.read(min(65536, length - offset))
                pcm.seek(dest + offset)
                pcm.write(chunk)
            fade = min(10 * samples_per_ms, length // (2 * frame_bytes))
            for entering in (True, False):
                if (entering and not index) or (not entering and index == len(keep)-1):
                    continue
                position = dest if entering else dest + length - fade * frame_bytes
                pcm.seek(position)
                values = array("h", pcm.read(fade * frame_bytes))
                for i, value in enumerate(values):
                    gain = (i // 2) / (fade - 1)
                    values[i] = round(value * (gain if entering else 1 - gain))
                pcm.seek(position)
                pcm.write(values.tobytes())
            dest += length
        pcm.truncate(dest)


def _frame_filter(keep, fps):
    """Select in a single pass. Rounding independent clips accumulates drift."""
    ranges = []
    elapsed = 0
    for start, end in keep:
        first = round((start - elapsed) * fps / 1000) + round(elapsed * fps / 1000)
        frames = round((elapsed + end - start) * fps / 1000) - round(elapsed * fps / 1000)
        if frames:
            ranges.append((first, first + frames - 1))
        elapsed += end - start

    def expression(intervals):
        if len(intervals) == 1:
            first, last = intervals[0]
            return f"between(n,{first},{last})"
        mid = len(intervals) // 2
        return (f"if(lt(n,{intervals[mid][0]}),{expression(intervals[:mid])},"
                f"{expression(intervals[mid:])})")

    return (f"fps={fps}:start_time=0,tpad=stop_mode=clone:stop=1,"
            f"select='{expression(ranges)}',setpts=N/FRAME_RATE/TB")


def apply_cuts(source, destination, params, progress=None):
    """Render both tracks against the same cumulative millisecond clock."""
    info = probe(source, prefer_video_duration=True)
    if not info["audio_codec"]:
        raise ValueError("Removing silence requires an audio track")
    keep, expected = _retained_intervals(params, round(info["duration"] * 1000), info["fps"])

    command = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", source]
    raw = ["-f", "s16le", "-ar", "48000", "-ac", "2"]
    try:
        with tempfile.TemporaryDirectory(dir=Path(destination).parent) as work:
            pcm = Path(work) / "audio.pcm"
            script = Path(work) / "frames.filter"
            script.write_text(_frame_filter(keep, info["fps"]))
            subprocess.run([*command, "-map", "0:a:0", "-af",
                            "aresample=48000:async=1:first_pts=0", *raw, pcm],
                           capture_output=True, check=True, timeout=120)
            _edit_pcm(pcm, keep)
            if progress:
                progress(25)
            subprocess.run([
                *command, *raw, "-i", pcm, "-map", "0:v:0", "-map", "1:a:0",
                "-filter_script:v", script, "-c:v", "libx264", "-preset", "veryfast",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
                "-movflags", "+faststart", destination,
            ], capture_output=True, check=True, timeout=600)
        result = subprocess.run([
            "ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration",
            "-of", "json", destination,
        ], capture_output=True, check=True, timeout=30)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise ProcessingError("Could not render silence cuts") from exc

    durations = {stream["codec_type"]: float(stream["duration"])
                 for stream in json.loads(result.stdout)["streams"]}
    if (not {"video", "audio"}.issubset(durations)
            or abs(durations["video"] - durations["audio"]) > 0.040001
            or any(not math.isfinite(value) or abs(value - expected) > 0.5
                   for value in durations.values())):
        raise ProcessingError("Rendered cuts failed duration or synchronization checks")
    return expected
