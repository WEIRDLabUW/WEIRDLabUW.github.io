"""Crop every DROID training and evaluation clip to where the arm meets the rack and the bowl (Matthew, 2026-10-28:
crop the sides, the same way as the recovery comparison), with the wrist view moved into the new top-left corner.

The window is the outside view's x 284..790 of 852 (1/3 to 0.927 of its width), at full height. It starts just past
the old wrist inset, so no part of that inset is left in the frame.
- VETO clips are rebuilt from the recorder's side-by-side files under ~/Research/veto/veto (each clip's `source`):
  the outside view at x 0, y 30 and the wrist view at x 854, y 30, both 852x480.
- The baseline clips exist only as 16:9 composites (the outside view with the wrist inset at top left, 306x174 of
  960x540 at 14,14, with a 2 px light edge), so they are cut from those: the same window, and the old inset, inside
  its edge, scaled into the corner.
Each clip becomes 380x360 at 15 fps with a 150x84 wrist inset at 6,6; training clips also get an 8x copy at 30 fps
(fastSrc) and a first-frame poster, evaluation clips a last-frame poster (as before, so the outcome shows).
static/data/droid_training.json is pointed at the new files; the original clips are left where they are.
Usage (from veto/): python3 static/video/droid/crop/build.py
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import subprocess

site = Path(__file__).resolve().parents[4]
out = Path(__file__).resolve().parent
RAW = Path('/Users/matthewhong/Research/veto/veto')
X0, X1 = 284 / 852, 790 / 852
INSET = 'scale=150:84,setsar=1,drawbox=x=0:y=0:w=iw:h=ih:color=white@0.75:t=2'
ENC = ['-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-threads', '2']


def run(args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


def size(path):
    w, h = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                                    '-of', 'csv=p=0', str(path)], text=True).strip().split(',')
    return int(w), int(h)


def crop_veto(source, dest):
    graph = (f'[0:v]split=2[o][w];[o]crop={round(852 * (X1 - X0))}:480:{round(852 * X0)}:30,scale=380:360,setsar=1[m];'
             f'[w]crop=852:480:854:30,{INSET}[i];[m][i]overlay=6:6[out]')
    run(['-i', str(source), '-filter_complex', graph, '-map', '[out]', '-r', '15', *ENC, str(dest)])


def crop_composite(source, dest):
    W, H = size(source)
    ix, iy = round((14 + 2) / 960 * W), round((14 + 2) / 540 * H)
    iw, ih = round((306 - 4) / 960 * W), round((174 - 4) / 540 * H)
    graph = (f'[0:v]split=2[o][w];[o]crop={round(W * (X1 - X0))}:{H}:{round(W * X0)}:0,scale=380:360,setsar=1[m];'
             f'[w]crop={iw}:{ih}:{ix}:{iy},{INSET}[i];[m][i]overlay=6:6[out]')
    run(['-i', str(source), '-filter_complex', graph, '-map', '[out]', '-r', '15', *ENC, str(dest)])


def build(job):
    kind, run_key, clip = job
    stem = Path(clip['src']).stem
    folder = out / kind
    folder.mkdir(exist_ok=True)
    dest = folder / f'{stem}.mp4'
    if not dest.exists():
        if run_key == 'veto':
            crop_veto(RAW / clip['source'], dest)
        else:
            crop_composite(site / clip['src'].split('?')[0], dest)
    poster = folder / f'{stem}.jpg'
    if not poster.exists():
        if kind == 'eval':
            run(['-sseof', '-0.1', '-i', str(dest), '-frames:v', '1', '-q:v', '3', str(poster)])
        else:
            run(['-i', str(dest), '-frames:v', '1', '-q:v', '3', str(poster)])
    clip['src'] = str(dest.relative_to(site))
    clip['poster'] = str(poster.relative_to(site))
    if kind == 'training':
        (out / 'fast').mkdir(exist_ok=True)
        fast = out / 'fast' / f'{stem}.mp4'
        if not fast.exists():
            run(['-i', str(dest), '-vf', 'setpts=PTS/8,fps=30', *ENC, str(fast)])
        clip['fastSrc'] = str(fast.relative_to(site))
    return stem


p = site / 'static/data/droid_training.json'
data = json.loads(p.read_text())
jobs = [(kind, r['key'], c) for r in data['runs'] for rd in r['rounds']
        for kind, clips in (('training', rd['clips']), ('eval', rd['eval']['clips'])) for c in clips]
with ThreadPoolExecutor(max_workers=6) as pool:
    for i, stem in enumerate(pool.map(build, jobs), 1):
        if i % 25 == 0 or i == len(jobs):
            print(f'{i}/{len(jobs)} clips cropped', flush=True)
p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
