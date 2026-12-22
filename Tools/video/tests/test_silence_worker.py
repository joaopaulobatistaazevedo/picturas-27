import json
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

pytest.importorskip("pika")
pytest.importorskip("dotenv")

from video import PROJECT_QUEUE, VideoWorker


@pytest.mark.parametrize("with_audio", [True, False])
def test_analysis_reply_is_correlated_and_acknowledged(
    sample_video, silent_video, with_audio,
):
    worker = VideoWorker.__new__(VideoWorker)
    worker._publish = Mock()
    channel = Mock()
    body = json.dumps({
        "messageId": "request-silence-test",
        "timestamp": "2026-01-01T12:00:00Z",
        "procedure": "video",
        "parameters": {
            "mode": "silence_analysis",
            "inputImageURI": sample_video if with_audio else silent_video,
            "options": {},
        },
    }).encode()
    worker.callback(channel, SimpleNamespace(delivery_tag=7), None, body)
    worker._publish.assert_called_once()
    queue, reply = worker._publish.call_args.args
    assert queue == PROJECT_QUEUE
    assert reply["correlationId"] == "request-silence-test"
    if with_audio:
        assert reply["status"] == "success"
        assert reply["metadata"]["processingTime"] > 0
        assert reply["metadata"]["queueTime"] >= 0
        assert reply["output"] == {
            "type": "silence_analysis", "cuts": [], "reason": "no_pauses", "durationMs": 4000,
        }
    else:
        assert reply["status"] == "error"
        assert "audio" in reply["error"]["message"]
    channel.basic_ack.assert_called_once_with(delivery_tag=7)


def test_expired_job_is_acknowledged_without_processing(monkeypatch):
    import video
    monkeypatch.setattr(video, "analyze_timeline", lambda *a: pytest.fail("Expired job"))
    worker = VideoWorker.__new__(VideoWorker)
    worker._publish = Mock()
    channel = Mock()
    body = json.dumps({
        "messageId": "request-silence-expired", "procedure": "video",
        "parameters": {"mode": "silence_analysis", "deadlineMs": 1,
                       "inputImageURI": "already-removed.mp4"},
    }).encode()
    worker.callback(channel, SimpleNamespace(delivery_tag=8), None, body)
    reply = worker._publish.call_args.args[1]
    assert reply["status"] == "error" and "expired" in reply["error"]["message"]
    channel.basic_ack.assert_called_once_with(delivery_tag=8)
