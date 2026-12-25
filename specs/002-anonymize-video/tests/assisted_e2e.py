"""Authenticated review, manual masking, refunds and terminal extraction in Compose."""
import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys
import time
import uuid
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/"003-concatenate-videos/tests"))
from client import call, route, upload, s, uid, login, project

source, = upload(1)
path = route+"/anonymization-export"


def add(tool, params):
    reply = call("POST", route+"/tool", 201, json={"procedure": tool, "params": params})
    s.headers["X-Project-Version"] = reply.headers["X-Project-Version"]


def remaining():
    return call("GET", "/users/validate/"+uid, 200).json()["user"]["remaining_operations"]


def wait(url, done=False):
    for _ in range(120):
        state = call("GET", url, 200).json()
        item = state["results"][0]
        if state["done"] or item["status"] == "review":
            assert state["done"] == done, state
            return item
        time.sleep(.5)
    raise AssertionError(state)


def start():
    plan = call("GET", path, 200).json()
    key = str(uuid.uuid4())
    submitted = time.perf_counter()
    call("POST", route+"/process", 201, json={"anonymization": {
        "requestId": key, "confirmation": plan["confirmation"]}})
    url = path+"/"+key
    item = wait(url)
    assert item["outcome"] == "no_targets"
    print(f"Private draft ready in {time.perf_counter() - submitted:.2f} s (HTTP + queue + processing + polling)")
    return url, url+"/review/"+item["sourceId"], item["revision"]


def approve(endpoint, revision, expected=200):
    call("POST", endpoint, expected, json={"action": "approve", "revision": revision, "reviewed": True})


def correct(url, endpoint, revision):
    duration = wait(url)["duration"]
    call("POST", endpoint, 200, json={"action": "correct", "revision": revision,
                                     "masks": [[0, 0, .5, 1, 0, duration]]})
    updated = wait(url)["revision"]
    assert updated != revision
    approve(endpoint, revision, 409)
    data = call("GET", endpoint+"/"+updated, 200).content
    check_pixels(data)
    return updated, data


def check_pixels(data):
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", "-", "-frames:v", "1",
                                   "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], input=data)
    assert max(raw[60:63]) < 10 and raw[360] > 220


def browser_test():
    from playwright.sync_api import expect, sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(ignore_https_errors=True, viewport={"width": 1500, "height": 1000})
        page.set_default_timeout(20000)
        page.add_init_script("localStorage.setItem('session', JSON.stringify("+json.dumps(
            {"user": login["user"], "token": login["jwt"]})+"))")
        page.goto("https://localhost:8080/dashboard/"+project["_id"]+"?view=carousel&mode=edit")
        def click(name):
            page.get_by_role("button", name=name).first.click()
        click("Apply")
        click("Review export cost")
        click("Start full review")
        click("Draw mask")
        box = page.get_by_label("Draw mask on video").bounding_box()
        page.mouse.move(box["x"]+2, box["y"]+2)
        page.mouse.down()
        page.mouse.move(box["x"]+65, box["y"]+40)
        page.mouse.up()
        click("Apply corrections")
        confirm = page.get_by_role("checkbox", name="I reviewed")
        confirm.wait_for()
        assert confirm.is_disabled()
        video = page.locator("video[src^='blob:']").last
        video.evaluate("""async v => {
            if (!Number.isFinite(v.duration)) {
                await new Promise(resolve => v.addEventListener('loadedmetadata', resolve, {once: true}));
            }
            v.currentTime = v.duration * .8;
            const ended = new Promise(resolve => v.addEventListener('ended', resolve, {once: true}));
            await v.play();
            await ended;
        }""")
        expect(confirm).to_be_disabled()
        video.evaluate("v => { v.currentTime = 0; return v.play(); }")
        expect(page.get_by_text("Draft playback: 100% reviewed")).to_be_visible()
        confirm.check()
        click("Approve reviewed video")
        click("View results")
        page.wait_for_url("**mode=results**")
        browser.close()
        print("Browser review passed")


if "--pipeline" in sys.argv:
    assert login["user"]["type"] == "premium", "Run pipeline mode with TEST_PROFILE=premium"
    add("trim", {"imgId": source["_id"], "start": 0, "end": 0.5})
    add("speed", {"imgId": source["_id"], "factor": 0.5})
add("anonymize_video", {"classes": ["faces", "plates"], "method": "mosaic", "intensity": "high"})
if "--browser" in sys.argv:
    browser_test()
    sys.exit()

before = remaining()


def expected_quota(used):
    return before if login["user"]["type"] == "premium" else before-used



url, endpoint, revision = start()
assert "no-store" in call("GET", endpoint+"/"+revision, 200).headers["Cache-Control"]
call("POST", endpoint, 422, json={"action": "approve", "revision": revision})
call("POST", endpoint, 422, json={"action": "correct", "revision": revision, "masks": [[0, 0, 2, 1, 0, 1]]})
call("DELETE", url, 200)
assert remaining() == before
call("GET", endpoint+"/"+revision, 404)
url, endpoint, revision = start()
approve(endpoint, revision)
assert wait(url, True)["status"] == "no-targets" and remaining() == before
previous_results = {item["result_id"] for item in
                    call("GET", route+"/process/url", 200).json()["imgs"]}
assert bool(previous_results) == ("--pipeline" in sys.argv)
url, endpoint, revision = start()
revision, data = correct(url, endpoint, revision)
call("POST", endpoint, 200, json={"action": "correct", "revision": revision, "masks": []})
restored = wait(url)
assert restored["revision"] != revision and restored["masks"] == []
assert call("GET", endpoint+"/"+restored["revision"], 200).content != data
revision, data = correct(url, endpoint, restored["revision"])
during_review = {item["result_id"] for item in
                 call("GET", route+"/process/url", 200).json()["imgs"]}
assert during_review == previous_results, "A private draft must not replace published results"
approve(endpoint, revision)
assert wait(url, True)["outputAvailable"] and remaining() == expected_quota(1)
archive = zipfile.ZipFile(io.BytesIO(call("GET", route+"/process", 200).content))
assert any(archive.read(name) == data for name in archive.namelist())
if "--pipeline" in sys.argv:
    with TemporaryDirectory() as work:
        result = Path(work) / "reviewed.mp4"
        result.write_bytes(data)
        streams = json.loads(subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,duration",
             "-of", "json", result]
        ))["streams"]
    assert {stream["codec_type"]: stream["codec_name"] for stream in streams} == {
        "video": "h264", "audio": "aac",
    }, streams
    durations = {stream["codec_type"]: float(stream["duration"]) for stream in streams}
    # ffprobe reports durations rounded to microseconds.
    assert abs(durations["video"] - 1) <= 1 / 24 + 1e-6, durations
    assert abs(durations["video"] - durations["audio"]) <= 0.04, durations
    print(f"Trim → speed → reviewed anonymization: {durations['video']:.3f} s, AAC retained")

if demo_output := os.getenv("PICTURAS_DEMO_OUTPUT"):
    demo_file = "anonymization-pipeline.mp4" if "--pipeline" in sys.argv else "anonymization-after.mp4"
    (Path(demo_output) / demo_file).write_bytes(data)
print("Cancellation, refund, private review, correction, approval and exact publication passed")
s.headers["X-Project-Version"] = str(call("GET", route, 200).json()["version"])
add("extract_frames", {"mode": "count", "count": 2, "format": "png"})
url, endpoint, revision = start()
revision, _ = correct(url, endpoint, revision)
approve(endpoint, revision)
assert wait(url, True)["outputAvailable"] and remaining() == expected_quota(3)
archive = zipfile.ZipFile(io.BytesIO(call("GET", route+"/process", 200).content))
frames = [archive.read(name) for name in archive.namelist() if name.endswith(".png")]
assert len(frames) == 2
for frame in frames:
    check_pixels(frame)
print("Reviewed frame extraction passed")
