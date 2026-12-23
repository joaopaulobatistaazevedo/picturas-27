# Video anonymization models

## Assisted review (DA-22)

For local academic evaluation, mount these exact files in a read-only directory.
Review upstream terms and weight provenance before deployment or redistribution.
Git and the worker image exclude the weights. The worker verifies SHA-256 before
opening the bytes with ONNX Runtime 1.32.0 on CPU. The orchestrator checks the
hashes in the scan report against the requested classes.

| Model and source | Local name | SHA-256 |
| --- | --- | --- |
| [SCRFD 2.5G](https://huggingface.co/RuteNL/SCRFD-face-detection-ONNX/resolve/3d9a1b3bc9f8a50635817929118fb9184f5bc30b/2.5g_bnkps.onnx) | `2.5g_bnkps.onnx` | `3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e` |
| [YOLOv9-t 640](https://github.com/ankandrew/open-image-models/releases/download/assets/yolo-v9-t-640-license-plates-end2end.onnx) | `yolov9-t-640.onnx` | `c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076` |

Set `ANONYMIZATION_MODELS=./Tools/video/models` and
`ANONYMIZATION_EXPORT_ENABLED=1` in the local Compose .env. The container
reads /models/anonymization. Leave evaluation preview disabled. Each detector
uses 640 px input and a 0.65 start threshold. Optical flow can bridge up to
12 missed face frames. Distant targets frequently go undetected. Every draft
requires manual review, even when both detectors return zero matches.

## Older evaluation candidates

The following OpenCV Zoo weights are pinned **for evaluation**. Neither passed
the acceptance criteria for output export. Model bytes stay outside Git and the
container does not download them at startup.

| Class | File | Upstream license | SHA-256 |
| --- | --- | --- | --- |
| Faces | `face_detection_yunet_2023mar.onnx` | MIT | `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4` |
| License plates | `license_plate_detection_lpd_yunet_2023mar.onnx` | Apache-2.0 | `6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7` |

OpenCV Zoo tree revision `48b10fa505aeb51fbd127fc60a5c660040e823b7`.
See [face model](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet)
and [plate model and decoding reference](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/license_plate_detection_yunet).
The face adapter passes the current frame to the CPU FaceDetectorYN API in BGR.
The plate adapter resizes BGR to 320×240, decodes the four corners and maps an
axis-aligned bounding box back to the frame. Both return scores per class.
The worker tracks at a start threshold of 0.65. The experiments also doubled
the input dimensions to compare coverage.

Mount the two named files read-only at `/models/anonymization`. Set
`ANONYMIZATION_MODEL_DIR` to use another directory in the worker. Weights are
verified before OpenCV reads them. See [evaluation results](../../../specs/002-anonymize-video/research.md).

EULPR YOLOv12n was also evaluated locally and rejected. Its ONNX SHA-256 is
`e1847e05deb8da3392b9a3a03b17b7ef0458e76609792ee631bcfecfb2a7b010`; the
embedded metadata declares AGPL-3.0, conflicting with the Modified MIT claim
in the model repository. The evaluation-only adapter is in
`Tools/video/evaluation_detectors.py`; the weights are not included here or
approved for runtime. See DA-18 and the candidate results in
`../../../specs/002-anonymize-video/research.md`.
