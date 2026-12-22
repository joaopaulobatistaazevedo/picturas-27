import subprocess

import pytest

from silence import analyze_pauses, suggest_cuts


def test_audio_pause(tmp_path):
    path = str(tmp_path / "pause.mp4")
    subprocess.run([
        "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=s=64x64:d=4",
        "-f", "lavfi", "-i", "sine=duration=4", "-af",
        "volume=0:enable='between(t,1,3)'", "-c:a", "aac", path,
    ], check=True)
    start, end = analyze_pauses(path)["cuts"][0]
    assert start == pytest.approx(1150, abs=40)
    assert end == pytest.approx(2850, abs=40)


def test_missing_audio(silent_video):
    with pytest.raises(ValueError, match="audio"):
        analyze_pauses(silent_video)


def test_ratios():
    assert suggest_cuts([], 10000)["reason"] == "no_pauses"
    assert suggest_cuts([(0, 9500)], 10000)["cuts"] == [(150, 9350)]
    assert suggest_cuts([(0, 9501)], 10000)["reason"] == "mostly_silent"
    assert suggest_cuts([(0, 9600)], 10000)["reason"] == "mostly_silent"


def test_merge_and_margin():
    assert suggest_cuts([(0, 1000), (1099, 2100)], 5000)["cuts"] == [(150, 1950)]
    assert suggest_cuts([(0, 1000), (1100, 2100)], 5000)["cuts"] == [(150, 850), (1250, 1950)]
    assert suggest_cuts([(0, 999)], 5000)["cuts"] == []


@pytest.mark.parametrize("options", [
    {"threshold_db": float("nan")}, {"threshold_db": -19},
    {"minimum_ms": 299}, {"margin_ms": 1001}, {"margin_ms": True},
    {"profile": "unknown"}, {"minimum_ms": 700.5}, {"margin_ms": 0.1},
    {"background_music": "false"}, {"threshold_db": float("-inf")},
    {"threshold_db": -61}, {"minimum_ms": 5001}, {"margin_ms": -1},
])
def test_invalid_options(sample_video, options):
    with pytest.raises(ValueError):
        analyze_pauses(sample_video, **options)


def test_export_synchronized_cut(sample_video, tmp_path):
    from video_processor import process_video
    output = tmp_path / "edited.mp4"
    result = process_video(sample_video, str(output), [
        {"procedure": "remove_silence", "params": {"cuts": [[1000, 2000]]}},
    ])
    assert result["duration"] == pytest.approx(3, abs=0.05)
    assert result["audio_codec"] == "aac"
    assert output.exists()


def test_analysis_uses_edited_timeline(tmp_path):
    from silence import analyze_timeline

    path = str(tmp_path / "pause.mp4")
    subprocess.run([
        "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=s=64x64:d=5",
        "-f", "lavfi", "-i", "sine=duration=5", "-af",
        "volume=0:enable='between(t,2,4)'", "-c:a", "aac", path,
    ], check=True)
    start, end = analyze_timeline(path, [
        {"procedure": "trim", "params": {"start": 1, "end": 5}},
    ], {})["cuts"][0]
    assert start == pytest.approx(1150, abs=40)
    assert end == pytest.approx(2850, abs=40)


@pytest.mark.parametrize("threshold,minimum,margin", [(-60, 300, 0), (-20, 5000, 1000)])
def test_inclusive_options(sample_video, threshold, minimum, margin):
    assert analyze_pauses(sample_video, "gentle", threshold, minimum, margin)["reason"] == "no_pauses"


@pytest.mark.parametrize("cuts", [
    [], [[0, 4000]], [[0, 3201]], [[-1, 1000]], [[0, 0]], [[400, 200]],
    [[0, 4001]], [[200, 400], [399, 900]], [[10, 500.1]], [[True, 200]],
])
def test_rejected_cuts_preserve_published_output(sample_video, tmp_path, cuts):
    from video_processor import process_video
    target = tmp_path / "previous.mp4"
    target.write_bytes(b"published")
    with pytest.raises(ValueError):
        process_video(sample_video, str(target), [
            {"procedure": "remove_silence", "params": {"cuts": cuts}},
        ])
    assert target.read_bytes() == b"published"
    assert not list(tmp_path.glob("silence-*"))


@pytest.mark.parametrize("end,confirmed", [(3200, False), (3300, True)])
def test_large_cut_confirmation(sample_video, tmp_path, end, confirmed):
    from video_processor import process_video
    output = process_video(sample_video, str(tmp_path / "short.mp4"), [
        {"procedure": "remove_silence", "params": {
            "cuts": [[0, end]], "confirmLargeCut": confirmed}},
    ])
    assert output["duration"] == pytest.approx((4000-end)/1000, abs=0.04)


def test_2000_cuts_round_the_output_clock_once(tmp_path):
    from .conftest import make_video
    from video_processor import process_video
    source = make_video(str(tmp_path / "dense.mp4"), seconds=30, size="64x64", fps=30)
    cuts = [[i * 15, i * 15 + 2 + i % 2] for i in range(2000)]
    output = process_video(source, str(tmp_path / "result.mp4"), [
        {"procedure": "remove_silence", "params": {"cuts": cuts}},
    ])
    assert output["duration"] == pytest.approx(25, abs=0.04)
    assert output["video_codec"] == "h264" and output["audio_codec"] == "aac"


def test_fades_are_ten_milliseconds(tmp_path):
    from array import array
    from silence import _edit_pcm
    pcm = tmp_path / "sound.raw"
    pcm.write_bytes(array("h", [10000] * (48000 * 2)).tobytes())
    _edit_pcm(pcm, [(0, 200), (800, 1000)])
    data = array("h", pcm.read_bytes())[::2]
    assert len(data) == 400 * 48
    assert data[189 * 48] == data[211 * 48] == 10000
    assert data[195 * 48] == pytest.approx(5000, abs=30)
    assert data[200 * 48 - 1] == data[200 * 48] == 0
    assert data[205 * 48] == pytest.approx(5000, abs=30)


def test_order_preview_subtitles_and_extraction(sample_video, tmp_path, monkeypatch):
    from types import SimpleNamespace
    import subtitles
    from video_processor import probe, process_video
    seen = []

    def recognize(path, **kwargs):
        seen.append(probe(path)["duration"])
        return iter([]), None

    monkeypatch.setattr(subtitles, "speech_model", lambda: SimpleNamespace(transcribe=recognize))
    pipeline = [
        {"procedure": "trim", "params": {"start": 1, "end": 4}},
        {"procedure": "remove_silence", "params": {"cuts": [[500, 1500]]}},
        {"procedure": "subtitles", "params": {}},
        {"procedure": "speed", "params": {"factor": 0.5}},
    ]
    progress = []
    preview = process_video(sample_video, str(tmp_path / "preview.mp4"), pipeline,
                            progress.append, preview=True)
    assert preview["duration"] == pytest.approx(3, abs=0.12)
    assert progress == sorted(progress) and progress[-1] == 100
    output = process_video(sample_video, str(tmp_path / "frames.mp4"), [
        *pipeline, {"procedure": "extract_frames", "params": {
            "mode": "count", "format": "png", "count": 2}},
    ])
    assert seen == pytest.approx([2, 2], abs=0.1)
    assert output["output_type"] == "frames"
    assert [frame["time"] for frame in output["frames"]] == pytest.approx([0, 2], abs=0.12)
