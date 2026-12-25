"""Run against the local Compose stack, using disposable projects."""
import os
import io
import json
import subprocess
import tempfile
import time
import uuid
import zipfile
from pathlib import Path
from client import call, route, upload, s, login

premium = login["user"]["type"]=="premium"
count = int(os.getenv("JOIN_COUNT",20 if premium else 2))
clips = upload(min(20,max(count+1,3)))
ids = [x["_id"] for x in clips]


def save(procedure,params):
    response = call("POST",route+"/tool",201,json=dict(procedure=procedure,params=params))
    s.headers["X-Project-Version"]=response.headers["X-Project-Version"]


def start(status=201):
    s.headers["X-Run-Id"]=str(uuid.uuid4())
    return call("POST",route+"/process",status,json={})


def wait():
    for _ in range(200):
        data=call("GET",route+"/process",200).json()
        if data["done"]:
            for output in data["outputs"]:
                label = "Composition" if output["outputId"] == "composition" else "Independent output"
                timing = output.get("timing") or {}
                times = ", ".join(f"{name} {value:.1f} ms" for name, value in
                                  (("queue", timing.get("queueMs")), ("worker", timing.get("workerMs")))
                                  if value is not None)
                print(f"{label}: {output['state']}; {len(output['sourceIds'])} source(s); "
                      f"quota {output['quotaSettlement']} ({output['cost']} op)"
                      + (f"; {times}" if times else ""), flush=True)
            return [x["state"] for x in data["outputs"]]
        time.sleep(.25)
    raise AssertionError("Composition timed out")


def archive():
    response=call("GET",route+"/process",200,headers={"X-Run-Id":None})
    z=zipfile.ZipFile(io.BytesIO(response.content))
    return {name:z.read(name) for name in z.namelist()}


save("concatenate",{"sourceIds":ids[:count]})
first=start().json()
assert call("POST",route+"/process",201,json={}).json()["runId"]==first["runId"]
assert wait()==["succeeded"]
files=archive()
assert len(files)==1
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/"out.mp4"
    path.write_bytes(next(iter(files.values())))
    if demo_output := os.getenv("PICTURAS_DEMO_OUTPUT"):
        (Path(demo_output) / f"concatenation-{count}.mp4").write_bytes(path.read_bytes())
    streams=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(path)]))["streams"]
    v,a=streams
    assert (v["width"],v["height"],v["avg_frame_rate"],v["codec_name"],a["codec_name"])==(160,90,"24/1","h264","aac")
    assert abs(float(v["duration"])-count)<=1/24
    drift = abs(float(v["duration"]) - float(a["duration"]))
    assert drift <= .04
    print(f"Output: {float(v['duration']):.3f} s, H.264 + AAC, {drift * 1000:.1f} ms A/V difference")
    for t,channel in [("0.5",0),("1.5",2)]:
        pix=subprocess.check_output(["ffmpeg","-v","error","-ss",t,"-i",str(path),"-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"])
        assert pix[channel]>200
start()
call("DELETE",route+"/process",204)
assert wait()==["cancelled"]
time.sleep(2)
assert archive()==files
if premium and count<20:
    # Force an error in the prefix of one selected source on a second run.
    project=call("GET",route,200).json()
    deleted=call("DELETE",route+"/tool/"+project["tools"][0]["_id"],204)
    s.headers["X-Project-Version"]=deleted.headers["X-Project-Version"]
    replay=call("POST",route+"/process",201,json={},headers={"X-Run-Id":first["runId"]}).json()
    assert replay["state"]=="succeeded" and replay["runId"]==first["runId"]
    save("trim",{"imgId":ids[0],"start":0,"end":2})
    save("concatenate",{"sourceIds":ids[:-1]})
    save("brightness",{"brightness":1.01})
    start()
    assert wait()==["failed","succeeded"]
    results=archive()
    assert results["composition.mp4"]==files["composition.mp4"] and len(results)==2
    print("Partial failure: previous composition preserved byte-for-byte; independent output published")
elif not premium and count==2:
    save("brightness",{"brightness":1.02})
    start()
    assert wait()==["succeeded","succeeded"]
    start(403)
print("Composition, retry, cancellation, archive and quota checks passed")
