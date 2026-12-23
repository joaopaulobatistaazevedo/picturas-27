"""Smoke test for an installed worker, RabbitMQ, and mounted evaluation weights."""
import json
import os
import sys
import tempfile
import time
import uuid
from pathlib import Path

import pika
import video


def main():
    source = sys.argv[1]
    os.environ["ANONYMIZATION_EVALUATION_PREVIEW"] = "1"
    connection = video.VideoWorker._connect()
    channel = connection.channel()
    try:
        # A private auto-delete exchange prevents smoke jobs from reaching any
        # of the active workers or the project's live reply consumer.
        video.EXCHANGE = "picturas-anonymization-smoke-" + uuid.uuid4().hex
        channel.exchange_declare(video.EXCHANGE, "direct", auto_delete=True)
        for route in [video.VIDEO_QUEUE, video.PROJECT_QUEUE]:
            queue = channel.queue_declare("", exclusive=True).method.queue
            channel.queue_bind(queue, video.EXCHANGE, route)
            if route == video.VIDEO_QUEUE:
                jobs = queue
            else:
                replies = queue

        worker = video.VideoWorker.__new__(video.VideoWorker)
        worker._channel = channel
        with tempfile.TemporaryDirectory() as work:
            for preview in (True, False):
                # Exercise the disabled-export path in this test process only.
                if not preview:
                    os.environ.pop("ANONYMIZATION_ASSISTED", None)
                msg_id = "anonymization-export-" + uuid.uuid4().hex
                request = {
                    "messageId": msg_id, "procedure": "video",
                    "parameters": {
                        "mode": "render", "inputImageURI": source,
                        "outputImageURI": str(Path(work) / "output.mp4"),
                        "deadlineMs": time.time() * 1000 + 60_000, "preview": preview,
                        "tools": [{"procedure": "anonymize_video", "params": {
                            "classes": ["faces", "plates"], "method": "mosaic", "intensity": "high",
                        }}],
                    },
                }
                channel.basic_publish(video.EXCHANGE, video.VIDEO_QUEUE, json.dumps(request),
                                      properties=pika.BasicProperties(content_type="application/json"))
                method, props, body = channel.basic_get(jobs)
                assert method is not None, "Smoke job did not reach its private queue"
                worker.callback(channel, method, props, body)
                result = None
                while (reply := channel.basic_get(replies, auto_ack=True))[0]:
                    payload = json.loads(reply[2])
                    assert payload["correlationId"] == msg_id
                    if payload["status"] != "progress":
                        result = payload
                assert result is not None, "Missing final worker response"
                outcome = result["metadata"]["anonymization"]["outcome"]
                if preview:
                    assert outcome == "preview"
                    assert Path(result["output"]["imageURI"]).is_file()
                    assert result["metadata"]["video"]["duration"] <= 3.04
                else:
                    assert outcome == "failed"
                    assert result["error"]["code"] == video.CODES["anonymization_model"]
                    assert "output" not in result
        print("RabbitMQ preview accepted; unapproved full render failed without an artifact")
    finally:
        connection.close()


if __name__ == "__main__":
    main()
