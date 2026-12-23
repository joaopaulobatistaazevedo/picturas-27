from concurrent.futures import ThreadPoolExecutor
from fixture import call, login, route, s, time, tempfile, Path, subprocess, base
import requests

owner = login['user']['_id']
projects = [(route, call('GET', route, 200).json())]
with tempfile.TemporaryDirectory() as tmp:
    source = Path(tmp) / 'concurrent.mp4'
    subprocess.run([
        'ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x64:d=4',
        '-f', 'lavfi', '-i', 'sine=duration=4', '-af', "volume=0:enable='between(t,1,3)'",
        '-c:a', 'aac', str(source),
    ], check=True)
    payload = source.read_bytes()
    for index in range(4):
        created = call('POST', '/projects/' + owner, 201,
                       json={'name': f'Silence concurrency {index}'})
        project_route = '/projects/' + owner + '/' + created.json()['_id']
        current = call('GET', project_route, 200).json()
        s.headers['X-Project-Version'] = str(current['version'])
        response = call('POST', project_route + '/video', 204,
                        files={'video': ('concurrent.mp4', payload, 'video/mp4')})
        s.headers['X-Project-Version'] = response.headers['X-Project-Version']
        projects.append((project_route, call('GET', project_route, 200).json()))

headers = {'Authorization': s.headers['Authorization']}

def start(item):
    project_route, project = item
    video = next(media['_id'] for media in project['imgs'] if media.get('media_type') == 'video')
    response = requests.post(base + project_route + '/silence-analysis', verify=False, timeout=30,
        headers={**headers, 'X-Project-Version': str(project['version'])},
        json={'video': video, 'options': {}})
    assert response.status_code == 202, (response.status_code, response.text[:300])
    return project_route, response.json()['id'], video

with ThreadPoolExecutor(max_workers=5) as pool:
    jobs = list(pool.map(start, projects))
assert len({job[1] for job in jobs}) == 5

pending = {job[1]: job for job in jobs}
finished = {}
deadline = time.monotonic() + 180
while pending and time.monotonic() < deadline:
    for analysis_id, (project_route, _, video) in list(pending.items()):
        response = requests.get(base + project_route + '/silence-analysis/' + analysis_id,
            verify=False, timeout=30, headers=headers)
        assert response.status_code == 200, (response.status_code, response.text[:300])
        data = response.json()
        if data['status'] in ('ready', 'failed'):
            finished[analysis_id] = data
            pending.pop(analysis_id)
    if pending:
        time.sleep(.2)

assert not pending, f'Analyses still pending: {list(pending)}'
assert all(data['status'] == 'ready' and data.get('result') for data in finished.values()), finished
assert all(data['result']['durationMs'] == 4000 for data in finished.values()), finished
queue = [data['metrics']['queueTime'] for data in finished.values()]
processing = [data['metrics']['processingTime'] for data in finished.values()]
print(f'Five concurrent analyses passed; queue_ms={queue}; processing_ms={processing}')
