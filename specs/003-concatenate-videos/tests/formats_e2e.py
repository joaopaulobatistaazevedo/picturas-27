"""Exercise real upload, confirmation and export across all permitted codecs."""
import io
import os
from pathlib import Path
import tempfile
import time
import uuid
import zipfile
from client import call, login, route, s
from fixtures import clip

assert login["user"]["type"]=="premium", "Run with TEST_PROFILE=premium"
formats=[("libx264","mp4"),("libx265","mov"),("libvpx","webm"),("libvpx-vp9","webm"),
         ("libaom-av1","mp4"),("mpeg4","mov")]
with tempfile.TemporaryDirectory() as tmp:
    colors = ("red", "blue", "green", "purple", "orange", "white")
    for (codec, ext), color in zip(formats, colors):
        path = clip(tmp, codec + "." + ext, color=color, sound=False, codec=codec)
        mime={"mp4":"video/mp4","mov":"video/quicktime","webm":"video/webm"}[ext]
        reply=call("POST",route+"/video",204,files={"video":(path.name,path.read_bytes(),mime)})
        s.headers["X-Project-Version"]=reply.headers["X-Project-Version"]
    path=clip(tmp,"unsupported.mov",sound=False,codec="mjpeg")
    call("POST",route+"/video",400,files={"video":(path.name,path.read_bytes(),"video/quicktime")})
ids=[x["_id"] for x in call("GET",route,200).json()["imgs"]]
assert len(ids)==6
reply=call("POST",route+"/tool",201,json={"procedure":"concatenate","params":{"sourceIds":ids}})
s.headers["X-Project-Version"]=reply.headers["X-Project-Version"]
s.headers["X-Run-Id"]=str(uuid.uuid4())
call("POST",route+"/process",201,json={})
for _ in range(120):
    status=call("GET",route+"/process",200).json()
    if status["done"]:
        break
    time.sleep(.25)
assert status["state"]=="succeeded",status
timing = status["outputs"][0]["timing"]
print("Accepted: H.264, HEVC, VP8, VP9, AV1 and MPEG-4 Part 2 in MP4, MOV and WebM")
print(f"Six codecs joined: queue {timing['queueMs']:.1f} ms, worker {timing['workerMs']:.1f} ms")
print("Unsupported MJPEG upload rejected")
if demo_output := os.getenv("PICTURAS_DEMO_OUTPUT"):
    response = call("GET", route+"/process", 200, headers={"X-Run-Id": None})
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        (Path(demo_output) / "concatenation-six-codecs.mp4").write_bytes(
            archive.read("composition.mp4"))
