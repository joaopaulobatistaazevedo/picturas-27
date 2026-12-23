# Video Worker Contract — UC-F3-03

## Composed job request

`projects` publishes one correlated job for the composition output. Paths are internal references resolved by the server; a browser cannot submit paths.

```json
{
  "messageId": "run-uuid:composition-output",
  "procedure": "video",
  "parameters": {
    "contractVersion": 1,
    "mode": "composition",
    "runId": "run-uuid",
    "outputId": "composition-output",
    "cancelToken": 8,
    "profile": "free",
    "sources": [
      {
        "sourceId": "video-a",
        "inputImageURI": "internal/source-a.mp4",
        "tools": [{ "procedure": "trim", "params": { "start": 1, "end": 8 } }]
      },
      {
        "sourceId": "video-b",
        "inputImageURI": "internal/source-b.webm",
        "tools": []
      }
    ],
    "suffixTools": [{ "procedure": "subtitles", "params": {} }],
    "progress": { "projectId": "project-id", "outputId": "composition-output" }
  }
}
```

`sources` order is authoritative and contains 2–20 sources after server-side profile validation. Each source’s prefix tools run on that source before normalization. The first edited source determines output dimensions and frame rate. `suffixTools` run once after concatenation. Terminal frame extraction remains a distinct final stage so it can return a manifest and frames.

## Success response

The worker publishes a correlated response to the existing project result queue:

```json
{
  "correlationId": "run-uuid:composition-output",
  "status": "success",
  "output": {
    "type": "video",
    "outputId": "composition-output",
    "uri": "internal/output.mp4",
    "durationMs": 13500,
    "width": 1920,
    "height": 1080,
    "videoCodec": "h264",
    "audioCodec": "aac",
    "sourceIds": ["video-a", "video-b"]
  },
  "metadata": { "queueTime": 0, "processingTime": 0 }
}
```

For all-muted sources, `audioCodec` is absent/null and the output has no audio stream. For any audio-bearing source, output audio is AAC and silent intervals are present for muted clips.

## Failure response and processing guarantees

- Errors include a stable code, safe message and stage (`source_validation`, `source_effect`, `normalization`, `concatenation`, `suffix_effect`, `output_validation`, `cancelled`, `expired`). Internal paths and secret values are not returned to the user.
- No partial composed output is returned as success. The worker removes temporary files for a failed or cancelled composition.
- Before success, the worker verifies stream presence, codec, frame dimensions, total duration (within one output frame), audio/video drift (≤40 ms), output size and profile limits.
- A repeated `messageId` does not publish a second output. A stale `cancelToken` produces an ignored/cancelled response without modifying published data.
- Existing legacy video jobs remain accepted and retain their current response contract.

The internal request also carries the output path (`outputImageURI`), profile
limits, `preview`, and `deadlineMs`. The current correlation ID is
`join-<runId>:<outputId>:<step>`. Successful replies echo the run ID, token and
ordered sources. `imageURI` aliases `uri` for the shared frame and result adapters.
