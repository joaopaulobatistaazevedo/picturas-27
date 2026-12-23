"""Authenticated Compose smoke for deployments without approved models."""
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"003-concatenate-videos/tests"))
from client import call, route, upload, s, uid

upload(1)
def remaining():
    return call("GET","/users/validate/"+uid,200).json()["user"]["remaining_operations"]

before=remaining()
tool={"procedure":"anonymize_video","params":{"classes":["faces","plates"],"method":"mosaic","intensity":"high"}}
call("POST",route+"/tool",422,json={**tool,"params":{**tool["params"],"classes":[]}})
reply=call("POST",route+"/tool",201,json=tool)
s.headers["X-Project-Version"]=reply.headers["X-Project-Version"]
assert not call("GET",route,200).json()["anonymizationExportAvailable"]
call("POST",route+"/process",503,json={})
assert call("GET",route+"/process/url",200).json()["imgs"]==[]
assert remaining()==before
print("Invalid options rejected and unapproved export blocked without output or quota change")
