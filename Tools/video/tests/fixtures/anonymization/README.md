# Anonymization fixtures

`cases.json` is a deterministic, synthetic fixture for validation and tracking
tests. Coordinates use pixel `xyxy` in a 128×96 frame at 30 fps. It covers the
inclusive 0.65 start threshold, a low-confidence miss, a shot change, and a clip
boundary. It contains no personal data and is not detector-accuracy evidence.

Expected checks:

- 0.64 does not start a track; 0.65 does.
- Face and plate tracks remain class-separated.
- A track cannot cross `shot-1` to `shot-2` or `clip-a` to `clip-b`.
- Annotation matching is one-to-one and uses IoU ≥ 0.5.
- A selected-class mask is never applied to a different class.

The fixture specifies the data shape only; tests must feed it through the
detector adapter, tracker and mask functions rather than treating annotations
as model predictions.
