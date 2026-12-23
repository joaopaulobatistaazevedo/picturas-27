import subprocess
import time

import pytest

from manual_review import correct
from video_processor import probe


def test_manual_mask_only_covers_its_time_and_space(sample_video, tmp_path):
    result = tmp_path / "corrected.mp4"
    source = probe(sample_video)
    correct(sample_video, str(result), [[.25, .25, .5, .5, 1, 2]], time.time()+30)
    assert probe(str(result))["has_audio"] == source["has_audio"]
    def pixel(t, x):
        return subprocess.check_output(["ffmpeg", "-v", "error", "-ss", str(t), "-i", str(result),
            "-vf", f"crop=4:4:{x}:120", "-pix_fmt", "rgb24", "-frames:v", "1", "-f", "rawvideo", "-"])
    assert max(pixel(1.5, 160)) < 12
    assert max(pixel(.5, 160)) > 80 and max(pixel(2.5, 160)) > 80
    assert max(pixel(1.5, 250)) > 80


@pytest.mark.parametrize("mask", [[0,0,1,1,1,1], [-.1,0,1,1,0,1], [0,0,1,1,0,30], [0,0,1,1,0,"1"]])
def test_invalid_manual_mask_never_creates_artifact(sample_video, tmp_path, mask):
    result = tmp_path / "invalid.mp4"
    with pytest.raises(ValueError):
        correct(sample_video, str(result), [mask], time.time()+30)
    assert not result.exists()
