from fixture import call, video, route, s, time, tempfile, Path, subprocess, base
project = call('GET', route, 200).json()
s.headers['X-Project-Version'] = str(project['version'])
with tempfile.TemporaryDirectory() as tmp:
    image = Path(tmp) / 'still.png'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=red:s=64x64',
                    '-frames:v','1',str(image)],check=True)
    call('POST',route+'/img',204,files={'image':('still.png',image.read_bytes(),'image/png')})
project = call('GET', route, 200).json()
s.headers['X-Project-Version'] = str(project['version'])
job = call('POST',route+'/silence-analysis',202,json={'video':video,'options':{}}).json()
for _ in range(50):
    data = call('GET',route+'/silence-analysis/'+job['id'],200).json()
    if data['status'] != 'pending': break
    time.sleep(.2)
assert data['status']=='ready',data
cuts = data['result']['cuts']
assert len(cuts)==1 and 1650 <= cuts[0][1] - cuts[0][0] <= 1750, cuts
response = call('POST',route+'/tool',201,json={'procedure':'remove_silence','params':{'video':video,'imgId':video,'analysisId':job['id'],'cuts':cuts}})
s.headers['X-Project-Version'] = response.headers['X-Project-Version']
response = call('POST',route+'/tool',201,json={'procedure':'brightness','params':{'brightness':1.05}})
s.headers['X-Project-Version'] = response.headers['X-Project-Version']
reopened = call('GET', route, 200).json()
saved = next(tool['params'] for tool in reopened['tools'] if tool['procedure'] == 'remove_silence')
assert saved['analysisId'] == job['id'] and saved['cuts'] == cuts, saved
assert call('GET', route + '/silence-analysis/' + saved['analysisId'], 200).json()['status'] == 'ready'
response = s.post(base+route+'/process', timeout=30)
assert response.ok, (response.status_code,response.text[:300])
print('Gateway analysis persisted; mixed image/video pipeline export dispatched')
import io, json, zipfile
for _ in range(120):
    archive = zipfile.ZipFile(io.BytesIO(call('GET', route + '/process', 200).content))
    if archive.namelist(): break
    time.sleep(.5)
with tempfile.TemporaryDirectory() as tmp:
    assert len(archive.namelist()) == 2, archive.namelist()
    output = Path(tmp) / 'result.mp4'
    video_member = next(name for name in archive.namelist() if name.endswith('.mp4'))
    output.write_bytes(archive.read(video_member))
    info = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,duration','-of','json',str(output)]))
    durations = {stream['codec_type']: float(stream['duration']) for stream in info['streams']}
    assert abs(durations['video'] - 2.3) <= .15, durations
    assert abs(durations['video'] - durations['audio']) <= .04, durations
print('Mixed image/video batch published; video export synchronized')
