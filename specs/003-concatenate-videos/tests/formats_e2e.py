"""Exercise real upload, confirmation and export across all permitted codecs."""
import tempfile
import time
import uuid
from client import call, login, route, s
from fixtures import clip

assert login["user"]["type"]=="premium", "Run with TEST_PROFILE=premium"
formats=[("libx264","mp4"),("libx265","mov"),("libvpx","webm"),("libvpx-vp9","webm"),
         ("libaom-av1","mp4"),("mpeg4","mov")]
with tempfile.TemporaryDirectory() as tmp:
    for codec,ext in formats:
        path=clip(tmp,codec+"."+ext,sound=False,codec=codec)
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
print("Six codecs joined successfully; unsupported MJPEG rejected")
