"""Verify silence removal applies to one source before the ordered composition."""
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "001-remove-silence" / "tests"))
from fixture import call, route, s, video


def wait(endpoint, complete, **kwargs):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        state = call("GET", route + endpoint, 200, **kwargs).json()
        if complete(state):
            return state
        time.sleep(.25)
    raise AssertionError(f"Timed out waiting for {endpoint}")


with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "second.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=1",
                    "-c:v", "libx264", str(path)], check=True)
    call("POST", route + "/video", 204,
         files={"video": (path.name, path.read_bytes(), "video/mp4")})
    project = call("GET", route, 200).json()
    other = next(item["_id"] for item in project["imgs"] if item["_id"] != video)
    s.headers["X-Project-Version"] = str(project["version"])

    job = call("POST", route + "/silence-analysis", 202, json={"video": video, "options": {}}).json()
    analysis = wait("/silence-analysis/" + job["id"], lambda state: state["status"] != "pending")
    assert analysis["status"] == "ready", analysis
    cuts = analysis["result"]["cuts"]
    assert len(cuts) == 2, cuts
    for tool, params in [
        ("remove_silence", {"imgId": video, "analysisId": job["id"], "cuts": cuts}),
        ("concatenate", {"sourceIds": [video, other]}),
    ]:
        response = call("POST", route + "/tool", 201, json={"procedure": tool, "params": params})
        s.headers["X-Project-Version"] = response.headers["X-Project-Version"]

    headers = {"X-Run-Id": str(uuid.uuid4())}
    call("POST", route + "/process", 201, json={}, headers=headers)
    run = wait("/process", lambda state: state["done"], headers=headers)
    assert run["state"] == "succeeded", run
    composition, = run["outputs"]
    assert composition["sourceIds"] == [video, other] and composition["cost"] == 2, composition

    data = call("GET", route + "/process", 200).content
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        assert archive.namelist() == ["composition.mp4"], archive.namelist()
        result = archive.read("composition.mp4")
    path.write_bytes(result)
    info = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration", "-of", "json", str(path)]
    ))
    durations = {stream["codec_type"]: float(stream["duration"]) for stream in info["streams"]}
    expected = 8 - sum(end - start for start, end in cuts) / 1000
    drift = abs(durations["video"] - durations["audio"])
    assert abs(durations["video"] - expected) <= .15, durations
    assert drift <= .04, durations
    pixels = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-ss", str(durations["video"] - .5), "-i", str(path),
         "-frames:v", "1", "-vf", "crop=2:2", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    )
    assert pixels[0] > 200 and max(pixels[1:3]) < 30, "The red clip must be last"
    if demo_output := os.getenv("PICTURAS_DEMO_OUTPUT"):
        (Path(demo_output) / "concatenation-with-cuts.mp4").write_bytes(result)
    print(f"Two pauses cut before joining: 8.000 s → {durations['video']:.3f} s")
    timing = composition["timing"]
    print(f"Queue {timing['queueMs']:.1f} ms; worker {timing['workerMs']:.1f} ms; "
          f"A/V difference {drift * 1000:.1f} ms; quota 2 operations")
