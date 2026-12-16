"""Build the DROID VETO training timelapse: every VETO training trial, round by round, back to back with no pause, sped
up SPEED times. The source is each trial's 960x540 outside-camera clip (droid/training-trials); its wrist-camera inset sits
in the top-left corner and the recorder's label in the bottom-left, so the crop starts right of the one and above the
other. The outcome of each trial shows under the video and in the count beside it, not on the footage.

Outcomes come from static/data/droid_training.json (VETO: 7, 7 and 10 successes in rounds 1-3, as in the paper). A trial
cut short is marked as interrupted and counts as no success.

Writes droid_veto.mp4 and droid_veto.jpg here, and the spec (trials, round chapters, outcome marks) into
static/data/comparisons.json under "droid-veto".

Usage (from veto/): python3 static/video/compare/droid_veto.py
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import math
import subprocess
import tempfile

site = Path(__file__).resolve().parents[3]
out = Path(__file__).resolve().parent
SPEED, HOLD, FPS = 8, 0.0, 30
SHOW = 0.6  # s of video at the end of a trial that carries its outcome
CROP = (600, 490, 330, 0)  # w, h, x, y in the 960x540 clip: right of the wrist inset, above the label
CW, CH = CROP[0], CROP[1]
ENC = ['-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-g', '30', '-pix_fmt', 'yuv420p']


def ffmpeg(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


def duration(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)], text=True))


manifest = json.loads((site / 'static/data/droid_training.json').read_text())
run = next(r for r in manifest['runs'] if r['key'] == 'veto')
trials, events, chapters, totals, t, n = [], [], [], [], 0.0, 0
for k, rnd in enumerate(run['rounds']):
    clips = rnd['clips']
    chapters.append({'t': round(t, 3), 'label': f'Round {k + 1} of {len(run["rounds"])} · {len(clips)} trials'})
    totals.append({'round': k + 1, 'successes': sum(c['outcome'] == 'success' for c in clips), 'trials': len(clips)})
    for i, c in enumerate(clips):
        n += 1
        src = site / 'static/video/droid/training-trials' / Path(c['src']).name
        length = duration(src) / SPEED
        frames = math.ceil((length + HOLD) * FPS)
        span = frames / FPS
        text = f'Trial {i + 1}'
        ok = c['outcome'] == 'success'
        # with no pause between trials, the outcome shows over the last moments of its own clip
        shown = t + max(length * 0.6, length - SHOW)
        events.append({'t': round(t, 3), 'side': 0, 'text': text})
        end = {'t': round(shown, 3), 'side': 0, 'text': text}
        if c['outcome'] in ('success', 'failure'):
            end['kind'] = 'ok' if ok else 'fail'
        else:
            end['text'] = f'{text} · interrupted'
        events.append(end)
        trials.append({'n': n, 'round': k + 1, 'start': round(t, 3), 'end': round(shown, 3), 'ok': ok,
                       'src': src, 'frames': frames})
        t += span


def build(trial):
    dest = tmp / f'{trial["n"]:03d}.mp4'
    ffmpeg('-i', str(trial['src']), '-vf', f'crop={":".join(map(str, CROP))},setpts=(PTS-STARTPTS)/{SPEED},fps={FPS},tpad=stop_mode=clone:stop_duration=10,'
           f'trim=end_frame={trial["frames"]},setsar=1', '-r', str(FPS), *ENC, str(dest))
    return dest


with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    with ThreadPoolExecutor(max_workers=6) as pool:
        parts = list(pool.map(build, trials))
    (tmp / 'list.txt').write_text(''.join(f"file '{p}'\n" for p in parts))
    ffmpeg('-f', 'concat', '-safe', '0', '-i', str(tmp / 'list.txt'), '-c', 'copy', '-movflags', '+faststart', str(out / 'droid_veto.mp4'))
ffmpeg('-ss', '0.5', '-i', str(out / 'droid_veto.mp4'), '-frames:v', '1', '-q:v', '3', str(out / 'droid_veto.jpg'))

specs_path = site / 'static/data/comparisons.json'
specs = json.loads(specs_path.read_text())
specs['droid-veto'] = {
    'src': 'static/video/compare/droid_veto.mp4', 'poster': 'static/video/compare/droid_veto.jpg',
    'size': [CW, CH], 'half': CW, 'gap': 0, 'speed': f'{SPEED}× speed',
    'methods': ['VETO'],
    'task': 'DROID bowl task',
    'chapters': chapters,
    'events': events,
    'trials': [{k: v for k, v in tr.items() if k in ('n', 'round', 'start', 'end', 'ok')} for tr in trials],
    'totals': totals,
}
specs_path.write_text(json.dumps(specs, indent=2, ensure_ascii=False) + '\n')
print(f'{len(trials)} trials, {t:.1f} s, totals {[r["successes"] for r in totals]}')
