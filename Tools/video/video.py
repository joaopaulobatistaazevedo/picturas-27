"""PictuRAS video microservice (RabbitMQ worker).

Receives the video and the whole effect pipeline in a single message,
processes it with video_processor and replies to the projects orchestrator on
project_queue. Progress is sent straight to the WebSocket gateway (ws_queue),
as a percentage.

Unlike the image tools, the message is only acknowledged after the job ends:
if the worker dies midway, RabbitMQ redelivers it.
"""
import datetime
import json
import math
import os
import shutil
import tempfile
import time
import uuid

import pika
import pytz
from pika.exchange_type import ExchangeType

import utils.env as env
from detection import DetectorUnavailable
from effects import UnsupportedEffect
from silence import analyze_timeline
from video_processor import InvalidSpeed, InvalidTrim, InvalidVideo, process_video

EXCHANGE = "picturas"
VIDEO_QUEUE = "video_queue"
PROJECT_QUEUE = "project_queue"
WS_QUEUE = "ws_queue"
MICROSERVICE = "picturas-video-tool-ms"

CODES = {
    "wrong_procedure": 2000,
    "error_processing": 2001,
    "unsupported_effect": 2002,
    "invalid_trim": 2003,
    "invalid_video": 2004,
    "invalid_speed": 2005,
    "anonymization_failed": 2006,
    "anonymization_expired": 2007,
    "anonymization_model": 2008,
}


def now():
    return datetime.datetime.now(pytz.utc)


class VideoWorker:
    def __init__(self):
        self._connection = self._connect()
        self._channel = self._connection.channel()
        self._channel.exchange_declare(exchange=EXCHANGE,
                                       exchange_type=ExchangeType.direct, durable=True)
        self._channel.queue_declare(queue=VIDEO_QUEUE, durable=True)
        self._channel.queue_bind(queue=VIDEO_QUEUE, exchange=EXCHANGE, routing_key=VIDEO_QUEUE)
        # one video at a time per replica; parallelism comes from replicas
        self._channel.basic_qos(prefetch_count=1)

    @staticmethod
    def _connect():
        credentials = pika.PlainCredentials(env.RABBITMQ_USERNAME, env.RABBITMQ_PASSWORD)
        params = pika.ConnectionParameters(
            env.RABBITMQ_HOST, int(env.RABBITMQ_PORT), "/", credentials,
            # processing a video blocks this thread for minutes; without a
            # heartbeat the broker does not drop the connection midway
            heartbeat=0,
        )
        for attempt in range(30):
            try:
                return pika.BlockingConnection(params)
            except pika.exceptions.AMQPConnectionError:
                time.sleep(2)
        raise RuntimeError("Could not connect to RabbitMQ")

    def _publish(self, queue, msg):
        self._channel.basic_publish(exchange=EXCHANGE, routing_key=queue,
                                    body=json.dumps(msg))

    def _reply_success(self, msg_id, started, output_uri, video_info, anonymization=None):
        output = {"type": video_info.get("output_type", "video"),
                  "imageURI": video_info.get("output_path", output_uri)}
        if output["type"] == "frames":
            output["frames"] = video_info["frames"]
        self._publish(PROJECT_QUEUE, {
            "messageId": f"video-{uuid.uuid4()}",
            "correlationId": msg_id,
            "timestamp": now().isoformat(),
            "status": "success",
            "output": output,
            "metadata": {
                "processingTime": (now() - started).total_seconds() * 1000,
                "microservice": MICROSERVICE,
                "video": video_info,
                **({"anonymization": anonymization} if anonymization else {}),
            },
        })

    def _reply_error(self, msg_id, started, code, message, input_uri, anonymization=None):
        self._publish(PROJECT_QUEUE, {
            "messageId": f"video-{uuid.uuid4()}",
            "correlationId": msg_id,
            "timestamp": now().isoformat(),
            "status": "error",
            "error": {
                "code": code,
                "message": message,
                "msg": message,  # the orchestrator reads error.msg
                **({} if anonymization else {"details": {"inputFileURI": input_uri}}),
            },
            "metadata": {
                "processingTime": (now() - started).total_seconds() * 1000,
                "microservice": MICROSERVICE,
                **({"anonymization": anonymization} if anonymization else {}),
            },
        })

    def _progress(self, progress, preview, percent):
        if not progress or not progress.get("user"):
            return
        self._publish(WS_QUEUE, {
            "messageId": f"update-client-video-progress-{uuid.uuid4()}",
            "timestamp": now().isoformat(),
            "status": "success",
            "user": progress["user"],
            "projectId": progress.get("projectId"),
            "imgId": progress.get("imgId"),
            "preview": bool(preview),
            "percent": percent,
        })

    def _render_anonymization(self, msg_id, started, input_uri, output_uri,
                              tools, preview, progress, deadline):
        work = None
        export = not preview and msg_id.startswith("anonymization-export-")

        def check_deadline():
            if time.time() * 1000 >= deadline:
                raise TimeoutError("Video anonymization expired")

        def report(percent):
            check_deadline()
            self._progress(progress, preview, percent)
            if export:
                self._publish(PROJECT_QUEUE, {
                    "messageId": f"video-{uuid.uuid4()}",
                    "correlationId": msg_id,
                    "status": "progress",
                    "percent": percent,
                })

        def report_stage(stage):
            check_deadline()
            self._publish(PROJECT_QUEUE, {
                "messageId": f"video-{uuid.uuid4()}",
                "correlationId": msg_id,
                "status": "progress",
                "anonymizationStage": stage,
            })

        try:
            if isinstance(deadline, bool) or not isinstance(deadline, (int, float)) \
                    or not math.isfinite(deadline) or deadline <= 0:
                raise ValueError("Invalid anonymization deadline")
            check_deadline()
            output_dir = os.path.dirname(os.path.abspath(output_uri))
            os.makedirs(output_dir, exist_ok=True)
            work = tempfile.mkdtemp(prefix=".anonymize-", dir=output_dir)
            # The projects service reads the worker's returned path from the
            # shared volume. Keep the requested filename inside each job folder.
            staged = os.path.join(work, os.path.basename(output_uri))
            evaluation = (preview and os.environ.get("ANONYMIZATION_ASSISTED") != "1"
                          and os.environ.get("ANONYMIZATION_EVALUATION_PREVIEW") == "1")
            options = {"evaluation": True} if evaluation else {}
            if export:
                options["on_anonymization_stage"] = report_stage
            result = process_video(input_uri, staged, tools, progress_cb=report,
                                   preview=preview, **options)
            check_deadline()
            stage_result = result["anonymization"]
            counts = stage_result["counts"]
            requested = next(tool["params"]["classes"] for tool in tools
                             if tool["procedure"] == "anonymize_video")
            if (stage_result["partial"] != preview or set(counts) != set(requested)
                    or any(type(count) is not int or count < 0 for count in counts.values())):
                raise ValueError("Incomplete anonymization result")
        except Exception as error:
            if work is not None:
                shutil.rmtree(work)
            if isinstance(error, TimeoutError):
                outcome, code, message = "expired", "anonymization_expired", "Video anonymization expired"
            elif isinstance(error, DetectorUnavailable):
                outcome, code, message = "failed", "anonymization_model", "Anonymization model unavailable"
            else:
                outcome, code, message = "failed", "anonymization_failed", "Video anonymization failed"
            self._reply_error(msg_id, started, CODES[code], message, input_uri, {"outcome": outcome})
            return

        outcome = "preview" if preview else ("masked" if any(counts.values()) else "no_targets")
        try:
            evidence = {"outcome": outcome, "counts": counts}
            if stage_result.get("models"):
                evidence["models"] = stage_result["models"]
            self._reply_success(msg_id, started, staged, result, evidence)
        except Exception:
            shutil.rmtree(work)
            raise

    def callback(self, ch, method, properties, body):
        started = now()
        info = {}
        try:
            info = json.loads(body.decode())
            msg_id = info["messageId"]
            params = info["parameters"]
            input_uri = params.get("inputImageURI") if params.get("mode") == "composition" else params["inputImageURI"]
            mode = params.get("mode", "render")
            output_uri = None if mode == "silence_analysis" else params["outputImageURI"]
            tools = params.get("tools") or []
            preview = bool(params.get("preview"))
            progress = params.get("progress") or {}
        except (ValueError, KeyError) as e:
            print(f"[video] invalid message discarded: {e}", flush=True)
            ch.basic_ack(delivery_tag=method.delivery_tag)
            return

        print(f"[video] msg={msg_id} preview={preview} tools={[t.get('procedure') for t in tools]}",
              flush=True)

        if info.get("procedure") != "video":
            self._reply_error(msg_id, started, CODES["wrong_procedure"],
                              "The procedure received does not fit into this tool", input_uri)
        elif mode == "manual_review":
            from manual_review import correct
            try:
                result = correct(input_uri, output_uri, params["masks"], params["deadlineMs"]/1000)
                self._reply_success(msg_id, started, output_uri, result)
            except Exception:
                self._reply_error(msg_id, started, CODES["anonymization_failed"],
                                  "Could not apply corrections", input_uri, {"outcome": "failed"})
        elif mode == "composition":
            from video_processor import process_composition
            def report(percent):
                self._publish(PROJECT_QUEUE, {"correlationId": msg_id, "status": "progress", "percent": percent})
            try:
                sent = datetime.datetime.fromisoformat(info["timestamp"])
                result = process_composition(params, report)
                output = {"type": result.get("output_type", "video"),
                          "imageURI": result.get("output_path", output_uri),
                          "uri": result.get("output_path", output_uri),
                          "outputId": params["outputId"], "runId": params["runId"],
                          "cancelToken": params["cancelToken"],
                          "sourceIds": [s["sourceId"] for s in params["sources"]]}
                if output["type"] == "frames":
                    output["frames"] = result["frames"]
                elif output["type"] == "video":
                    output.update(durationMs=round(result["duration"]*1000), width=result["width"],
                                  height=result["height"], videoCodec=result["video_codec"],
                                  audioCodec=result["audio_codec"])
                reply = {"status": "success", "output": output, "metadata": {
                    "queueTime": max(0, (started - sent).total_seconds()*1000),
                    "processingTime": (now()-started).total_seconds()*1000}}
            except Exception as error:
                stage = "expired" if isinstance(error, TimeoutError) else params.get("stage", "source_validation")
                reply = {"status": "error", "error": {"code": "composition_failed", "stage": stage,
                                                       "message": "Could not join clips"}}
            self._publish(PROJECT_QUEUE, {**reply, "messageId": f"video-{uuid.uuid4()}", "correlationId": msg_id})
        elif mode == "render" and any(tool.get("procedure") == "anonymize_video" for tool in tools):
            self._render_anonymization(msg_id, started, input_uri, output_uri,
                                       tools, preview, progress, params.get("deadlineMs"))
        else:
            try:
                if params.get("deadlineMs", float("inf")) <= time.time() * 1000:
                    raise ValueError("Video job expired")
                if mode == "silence_analysis":
                    sent = datetime.datetime.fromisoformat(info.get("timestamp", started.isoformat()))
                    self._progress(progress, False, 0)
                    result = analyze_timeline(input_uri, tools, params.get("options", {}))
                    self._publish(PROJECT_QUEUE, {
                        "messageId": f"video-{uuid.uuid4()}",
                        "correlationId": msg_id,
                        "timestamp": now().isoformat(),
                        "status": "success",
                        "output": {"type": "silence_analysis", **result},
                        "metadata": {
                            "queueTime": max(0, (started - sent).total_seconds() * 1000),
                            "processingTime": (now() - started).total_seconds() * 1000,
                        },
                    })
                    self._progress(progress, False, 100)
                elif mode == "render":
                    result = process_video(
                        input_uri, output_uri, tools, preview=preview,
                        progress_cb=lambda pct: self._progress(progress, preview, pct),
                    )
                    self._reply_success(msg_id, started, output_uri, result)
                    print(f"[video] msg={msg_id} ok frames={result['frames']} "
                          f"t={(now() - started).total_seconds():.1f}s", flush=True)
                else:
                    raise ValueError("Unknown video job mode")
            except UnsupportedEffect as e:
                self._reply_error(msg_id, started, CODES["unsupported_effect"], str(e), input_uri)
            except InvalidTrim as e:
                self._reply_error(msg_id, started, CODES["invalid_trim"], str(e), input_uri)
            except InvalidSpeed as e:
                self._reply_error(msg_id, started, CODES["invalid_speed"], str(e), input_uri)
            except InvalidVideo as e:
                self._reply_error(msg_id, started, CODES["invalid_video"], str(e), input_uri)
            except Exception as e:  # noqa: BLE001 - any other failure is reported
                self._reply_error(msg_id, started, CODES["error_processing"], str(e), input_uri)

        # manual ack only at the end
        ch.basic_ack(delivery_tag=method.delivery_tag)

    def run(self):
        self._channel.basic_consume(queue=VIDEO_QUEUE, on_message_callback=self.callback,
                                    auto_ack=False)
        print("[video] waiting for jobs on video_queue", flush=True)
        self._channel.start_consuming()


if __name__ == "__main__":
    VideoWorker().run()
