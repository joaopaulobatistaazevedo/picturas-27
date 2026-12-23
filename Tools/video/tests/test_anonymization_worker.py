import datetime
import importlib.util
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from detection import DetectorUnavailable


@pytest.fixture
def worker_module(monkeypatch):
    # Exercise the actual callback without requiring RabbitMQ or its connection dependencies.
    monkeypatch.setitem(sys.modules, "pika", Mock())
    monkeypatch.setitem(sys.modules, "pika.exchange_type", Mock())
    monkeypatch.setitem(sys.modules, "pytz", SimpleNamespace(utc=datetime.timezone.utc))
    monkeypatch.setitem(sys.modules, "utils", Mock())
    monkeypatch.setitem(sys.modules, "utils.env", Mock())
    path = Path(__file__).parents[1] / "video.py"
    spec = importlib.util.spec_from_file_location("video_callback_under_test", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize("scenario", ["preview", "empty", "failure", "expired"])
def test_anonymization_worker_reply_and_cleanup(scenario, tmp_path, monkeypatch, worker_module):
    video = worker_module
    worker = video.VideoWorker.__new__(video.VideoWorker)
    worker._publish = Mock()
    channel = Mock()
    clock = [1]
    monkeypatch.setattr(video.time, "time", lambda: clock[0])

    def render(_input, output, _tools, preview, progress_cb):
        Path(output).write_bytes(b"temporary")
        if scenario == "failure":
            raise DetectorUnavailable("/private/model/path")
        if scenario == "expired":
            clock[0] = 3
        return {"anonymization": {"counts": {"faces": 0}, "partial": preview}, "frames": 5}

    monkeypatch.setattr(video, "process_video", render)
    worker.callback(channel, SimpleNamespace(delivery_tag=7), None, json.dumps({
        "messageId": "anon-job", "procedure": "video",
        "parameters": {
            "inputImageURI": "input.mp4", "outputImageURI": str(tmp_path / "out.mp4"),
            "preview": scenario == "preview", "deadlineMs": 2000,
            "tools": [{"procedure": "anonymize_video", "params": {"classes": ["faces"]}}],
        },
    }).encode())
    queue, reply = worker._publish.call_args.args
    assert queue == video.PROJECT_QUEUE
    assert reply["correlationId"] == "anon-job"
    assert reply["metadata"]["anonymization"]["outcome"] == {
        "preview": "preview", "empty": "no_targets", "failure": "failed", "expired": "expired",
    }[scenario]
    if scenario in ("failure", "expired"):
        assert not list(tmp_path.iterdir())
        assert "output" not in reply
        assert "/private" not in reply["error"]["message"]
    else:
        assert Path(reply["output"]["imageURI"]).is_file()
    channel.basic_ack.assert_called_once_with(delivery_tag=7)


@pytest.mark.parametrize("failure", ["none", "model", "tracking"])
def test_full_scan_and_real_pipeline_cleanup(sample_video, tmp_path, monkeypatch, worker_module, failure):
    seen = []

    def detect(_frame):
        seen.append(True)
        if failure == "model":
            raise DetectorUnavailable("Model unavailable")
        return []

    def broken_tracking(*_args):
        raise RuntimeError("Tracking failed")

    monkeypatch.setattr("anonymization.load_detector", lambda _: detect)
    if failure == "tracking":
        monkeypatch.setattr("anonymization.TargetTracker.update", broken_tracking)
    worker = worker_module.VideoWorker.__new__(worker_module.VideoWorker)
    worker._publish = Mock()
    channel = Mock()
    worker.callback(channel, SimpleNamespace(delivery_tag=8), None, json.dumps({
        "messageId": "full-run", "procedure": "video",
        "parameters": {
            "inputImageURI": sample_video, "outputImageURI": str(tmp_path / "out.mp4"),
            "deadlineMs": (worker_module.time.time() + 30) * 1000,
            "tools": [{"procedure": "anonymize_video", "params": {
                "classes": ["faces", "plates"], "method": "mosaic", "intensity": "high"}}],
        },
    }).encode())
    _, reply = worker._publish.call_args.args
    expected = "no_targets" if failure == "none" else "failed"
    assert reply["metadata"]["anonymization"]["outcome"] == expected
    if failure == "none":
        assert len(seen) == 200
        assert reply["metadata"]["anonymization"]["counts"] == {"faces": 0, "plates": 0}
    else:
        assert "output" not in reply
        assert not list(tmp_path.glob(".anonymize-*"))
