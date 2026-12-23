from metrics import evaluate_class


import pytest


@pytest.mark.parametrize("target", ["faces", "plates"])
def test_one_to_one_iou_matching_counts_misses_and_false_positives_separately(target):
    annotations = [{"class": target, "index": i, "box": [0, 0, 10, 10]} for i in range(100)]
    detections = annotations[:99] + [{**annotations[-1], "index": 101}]
    result = evaluate_class(annotations, detections)
    assert result == {"annotations": 100, "detections": 100, "matched": 99,
                      "missed": 1, "false_positives": 1, "coverage": 0.99}


def test_one_detection_cannot_match_two_annotations():
    result = evaluate_class([{"box": [0, 0, 10, 10]}, {"box": [0, 0, 10, 10]}],
                            [{"box": [0, 0, 10, 10]}])
    assert result["matched"] == 1
    assert result["coverage"] == 0.5


def test_matches_maximum_number_of_annotations_at_inclusive_threshold():
    result = evaluate_class([{"box": [0, 0, 10, 10]}, {"box": [5, 0, 15, 10]}],
                            [{"box": [0, 0, 15, 10]}, {"box": [0, 0, 5, 10]}])
    assert result["matched"] == 2


def test_size_breakdown_preserves_one_to_one_matching_and_all_small_targets():
    small = {"box": [0, 0, 7, 9]}
    big = {"box": [0, 0, 32, 35]}
    result = evaluate_class([small, small, big], [small, big], by_size=True)
    assert result["short_side_px"] == {"<8": {"total": 2, "matched": 1},
                                       "32+": {"total": 1, "matched": 1}}
    assert result["coverage"] == 2/3
