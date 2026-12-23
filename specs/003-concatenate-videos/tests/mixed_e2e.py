"""Preview and terminal extraction in a mixed project with image effects."""
import io
import subprocess
import time
import uuid
import zipfile
from client import call, route, upload, s

def update(path,status,**options):
    r=call("POST",route+path,status,**options)
    s.headers["X-Project-Version"]=r.headers["X-Project-Version"]

ids=[x["_id"] for x in upload(2)]
png=subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i","color=s=80x80",
                             "-frames:v","1","-c:v","png","-f","image2pipe","-"])
update("/img",204,files={"image":("still.png",png,"image/png")})
for bad,status in [([ids[0]],422),([ids[0]]*2,400),([ids[0],"0"*24],422)]:
    call("POST",route+"/tool",status,json={"procedure":"concatenate","params":{"sourceIds":bad}})
update("/tool",201,json={"procedure":"concatenate","params":{"sourceIds":ids}})
update("/tool",201,json={"procedure":"brightness","params":{"brightness":1.1}})
update("/tool",201,json={"procedure":"extract_frames","params":{"mode":"count","count":2,"format":"png"}})
for preview in [True,False]:
    url="/preview/composition" if preview else "/process"
    data=call("POST",route+url,201,json={},headers={"X-Run-Id":str(uuid.uuid4())}).json()
    for _ in range(120):
        status=call("GET",route+"/process",200,headers={"X-Run-Id":data["runId"]}).json()
        if status["done"]:
            break
        time.sleep(.25)
    assert status["state"]=="succeeded",status
    entries=zipfile.ZipFile(io.BytesIO(call("GET",route+"/process",200).content))
    assert len(entries.namelist())==(0 if preview else 3),entries.namelist()
    assert all(entries.read(name).startswith(b"\x89PNG") for name in entries.namelist())
    print("Preview isolated" if preview else "Two frames and independent image published")
