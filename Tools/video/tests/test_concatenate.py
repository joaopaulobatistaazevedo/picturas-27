import importlib.util
import subprocess
from pathlib import Path
import pytest
from concatenate import compose
from video_processor import probe

spec = importlib.util.spec_from_file_location("clips", Path(__file__).resolve().parents[3] /
    "specs/003-concatenate-videos/tests/fixtures.py")
clips = importlib.util.module_from_spec(spec)
spec.loader.exec_module(clips)


def join(folder, paths, **options):
    params = dict(contractVersion=1, profile="free", sources=[
        dict(sourceId=str(i), inputImageURI=str(p), tools=[]) for i, p in enumerate(paths)],
        suffixTools=[], outputImageURI=str(folder/"out.mp4"))
    return compose({**params, **options})


def sample(path, t, audio=False):
    args = ["-f", "s16le", "-ac", "1", "-ar", "8000"] if audio else [
        "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo"]
    return subprocess.check_output(["ffmpeg", "-v", "error", "-ss", str(t), "-i",
                                    str(path), "-t", "0.1", *args, "-"])


def test_order_bars_and_audio(tmp_path):
    a = clips.clip(tmp_path, "a.mp4")
    b = clips.clip(tmp_path, "b.webm", "blue", "90x160", 30, False, "libvpx-vp9")
    c = clips.clip(tmp_path, "c.mov", "green", codec="mpeg4")
    join(tmp_path, [a,b,c])
    out = tmp_path/"out.mp4"
    info = probe(str(out))
    assert (info["width"],info["height"],info["fps"],info["audio_codec"]) == (160,90,24,"aac")
    assert abs(info["duration"]-3) <= 1/24
    assert sample(out, .5)[0] > 200
    blue = sample(out, 1.5)
    assert max(blue[:3]) < 10 and blue[80*3+2] > 200
    assert sample(out, 2.5)[1] > 90
    assert [any(sample(out,t,True)) for t in (.5,1.5,2.5)] == [True,False,True]
    join(tmp_path,[b,a])
    assert probe(str(out))["fps"] == 30 and probe(str(out))["width"] == 90
    assert sample(out,.5)[2] > 200


@pytest.mark.parametrize("codec,ext", [("libvpx","webm"),("libx265","mp4"),("libaom-av1","mp4")])
def test_muted_and_cleanup(tmp_path,codec,ext):
    a = clips.clip(tmp_path,"a."+ext,sound=False,codec=codec)
    b = clips.clip(tmp_path,"b.mov",sound=False)
    join(tmp_path,[a,b])
    out = tmp_path/"out.mp4"
    assert not probe(str(out))["has_audio"]
    out.unlink()
    with pytest.raises(ValueError):
        join(tmp_path,[a,b],limits={"maxDurationS":1})
    with pytest.raises(Exception):
        join(tmp_path,[a,tmp_path/"missing"])
    assert set(tmp_path.iterdir()) == {a,b}


def test_prefix_suffix_preview_and_frames(tmp_path):
    a = clips.clip(tmp_path,"a.mp4",duration=3)
    b = clips.clip(tmp_path,"b.mp4",duration=2)
    src = [{"sourceId":"a","inputImageURI":str(a),"tools":[{"procedure":"trim","params":{"start":1,"end":3}}]},
           {"sourceId":"b","inputImageURI":str(b),"tools":[]}]
    effect = {"procedure":"brightness","params":{"brightness":1.1}}
    assert join(tmp_path,[],sources=src,suffixTools=[effect],preview=True)["duration"] == 3
    extraction = {"procedure":"extract_frames","params":{"mode":"count","count":2,"format":"png"}}
    result = join(tmp_path,[],sources=src,suffixTools=[effect,extraction])
    assert len(result["frames"]) == 2
