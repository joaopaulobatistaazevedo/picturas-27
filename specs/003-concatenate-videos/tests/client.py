import os
import time, uuid, requests, subprocess, tempfile
from pathlib import Path
requests.packages.urllib3.disable_warnings()
base = 'https://localhost:8080/api-gateway'
s = requests.Session()
s.verify = False
def call(method, route, expected, **kwargs):
    r = s.request(method, base + route, timeout=30, **kwargs)
    assert r.status_code == expected, (method, route, r.status_code, r.text[:300])
    return r
email = 'phase3-' + uuid.uuid4().hex + '@example.test'
password = uuid.uuid4().hex
call('POST', '/users', 201, json={'name':'Phase 3 test','type':os.getenv('TEST_PROFILE','free'),'email':email,'password':password})
login = call('POST', '/users/' + email + '/login', 201, json={'password':password}).json()
uid = login['user']['_id']
s.headers['Authorization'] = 'Bearer ' + login['jwt']
project = call('POST', '/projects/' + uid, 201, json={'name':'Composition integration test'}).json()
route = '/projects/' + uid + '/' + project['_id']
s.headers['X-Project-Version'] = str(project.get('version', 0))
from fixtures import clip

def upload(count):
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(count):
            name = f"clip{i}.mp4"
            path = clip(tmp, name, "blue" if i else "red", sound=i == 0)
            response = call("POST", route+"/video", 204, files={"video":(name,path.read_bytes(),"video/mp4")})
            s.headers["X-Project-Version"] = response.headers["X-Project-Version"]
    return call("GET", route, 200).json()["imgs"]
