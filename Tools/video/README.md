# Video worker

The worker receives an ordered video pipeline through RabbitMQ and uses FFmpeg
to decode and encode videos. Anonymization supports faces and license plates,
mosaic or Gaussian blur, and three strengths.

## Anonymization evaluation preview

The anonymization editor is hidden by default. In an evaluation deployment set
`ANONYMIZATION_EVALUATION_PREVIEW=1` for both the projects service and the video
worker. Populate the read-only `anonymization_models` volume with the two
[verified candidate files](models/README.md), or mount a local directory at
`/models/anonymization` using a local Compose override. Rebuild the worker and
projects images before restarting those services. The preview is a partial
excerpt and is available for Free and Premium accounts. It uses no export quota.
This flag alone enables preview only.

With the worker dependencies installed locally, run:

```bash
python Tools/video/evaluate_anonymization_stills.py images.zip annotations.zip /path/to/models
python Tools/video/benchmark_anonymization.py benchmark.mp4 /path/to/models --annotations annotations.json
```

The timing input must be a 20-second, 1280×720, 30 fps video. Keep the annotated
media and weights out of the repository. See the [002 quickstart](../../specs/002-anonymize-video/quickstart.md)
and [research notes](../../specs/002-anonymize-video/research.md) for how to
interpret both runs.

## Export lifecycle

The export route is blocked unless both face and plate weights are approved in
the projects and worker registries and the operator sets
`ANONYMIZATION_EXPORT_ENABLED=1`. Use the [assisted model pair](models/README.md) for private review and approved output.
The optional `ANONYMIZATION_EXPORT_TIMEOUT_SECONDS` setting defaults to 900
seconds. An interrupted or late worker reply cannot publish its output.
