"""Private Compose test with local FaceOcc1 and AGH SRC1 video paths, in that order."""
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/"003-concatenate-videos/tests"))
from client import call, route, s, uid


def update(method, endpoint, expected, **kwargs):
    reply = call(method, route+endpoint, expected, **kwargs)
    s.headers["X-Project-Version"] = reply.headers["X-Project-Version"]


def quota():
    return call("GET", "/users/validate/"+uid, 200).json()["user"]["remaining_operations"]


assert len(sys.argv) == 3
before = quota()
targets = {}
url = None
try:
    with tempfile.TemporaryDirectory() as tmp:
        for target, source in zip(["faces", "plates"], sys.argv[1:]):
            output = Path(tmp)/(target+".mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-i", source, "-t", "1", "-an",
                            "-c:v", "libx264", str(output)], check=True)
            update("POST", "/video", 204, files={"video": (output.name, output.read_bytes(), "video/mp4")})
            items = call("GET", route, 200).json()["imgs"]
            targets[next(x["_id"] for x in items if x["_id"] not in targets)] = target
    update("POST", "/tool", 201, json={"procedure": "anonymize_video", "params": {
        "classes": ["faces", "plates"], "method": "gaussian", "intensity": "medium"}})
    path = route+"/anonymization-export"
    plan = call("GET", path, 200).json()
    assert plan["cost"] == 2
    key = str(uuid.uuid4())
    submitted = time.perf_counter()
    call("POST", route+"/process", 201, json={"anonymization": {
        "requestId": key, "confirmation": plan["confirmation"]}})
    url = path+"/"+key
    for _ in range(120):
        result = call("GET", url, 200).json()["results"]
        if len(result) == 2 and all(r["status"] == "review" for r in result):
            break
        time.sleep(.5)
    else:
        raise AssertionError(result)
    for r in result:
        target = targets[r["sourceId"]]
        assert r["counts"][target] > 0 and not r["outputAvailable"], r
        print(f"{target}: {r['counts'][target]} detections in private draft")
    assert not call("GET", route+"/process/url", 200).json()["imgs"]
    print(f"Both drafts ready in {time.perf_counter() - submitted:.2f} s (HTTP + queue + processing + polling)")
finally:
    if url:
        call("DELETE", url, 200)
    for source_id in targets:
        update("DELETE", "/img/"+source_id, 204)
assert quota() == before
print("Both private drafts detected targets. Cancelled and removed test clips.")
