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
call('POST', '/users', 201, json={'name':'Phase 3 test','email':email,'password':password})
login = call('POST', '/users/' + email + '/login', 201, json={'password':password}).json()
uid = login['user']['_id']
s.headers['Authorization'] = 'Bearer ' + login['jwt']
project = call('POST', '/projects/' + uid, 201, json={'name':'Silence integration test'}).json()
route = '/projects/' + uid + '/' + project['_id']
s.headers['X-Project-Version'] = str(project.get('version', 0))
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / 'pause.mp4'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=320x180:d=7','-f','lavfi','-i','sine=duration=7','-af',
                    "volume=0:enable='between(t,1,3)+between(t,4,6)'",'-c:a','aac',str(path)],check=True)
    if demo_output := os.getenv('PICTURAS_DEMO_OUTPUT'):
        (Path(demo_output) / 'silence-before.mp4').write_bytes(path.read_bytes())
    response = call('POST', route + '/video', 204, files={'video':('pause.mp4',path.read_bytes(),'video/mp4')})
project = call('GET', route, 200).json()
s.headers['X-Project-Version'] = str(project['version'])
video = project['imgs'][0]['_id']
