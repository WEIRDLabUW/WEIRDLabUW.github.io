"""Build the lightbulb training race: VETO's, unguided collection's and Q-BoN's training trials side by side, trial k of
each round next to trial k of the others', from the third-person camera, sped up.

Both methods' clips are 601 policy steps (fewer when a trial ends early on success) but were saved at different frame
rates, so they are lined up by step, not by clock: each plays at STEPS steps a second. A trial's slot lasts as long as
the longest of them; the shorter hold their last frame. Where a method has no clip for a trial, its half shows a
card saying so.

Sources: SRC/{veto,unguided,bon}_videos/roundN/train/episodeNN_hand.mp4. VETO's outcomes come from
static/data/leap_training.json. The other methods' training and evaluation results are in static/data/lightbulb_race.json.

Writes race_lightbulb.mp4 and race_lightbulb.jpg here, and the spec (trials and their times) into
static/data/comparisons.json under "lightbulb-race".

With --slow it writes race_lightbulb_slow.mp4 instead: every policy step as its own frame, at about 4x real time,
for the page's 4x and 1x speeds (1x plays it at a quarter rate), and its trial times into the same spec under "slow".

Usage (from veto/): python3 static/video/compare/race_lightbulb.py [--slow]
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import math
import subprocess
import sys
import tempfile

from PIL import Image

site = Path(__file__).resolve().parents[3]
out = Path(__file__).resolve().parent
SRC = Path.home() / 'Downloads/leap hand 2'
METHODS = ['veto', 'unguided', 'bon']
STEPS, FPS, H, GAP, SHOW = 260, 30, 336, 8, 0.6  # steps a second (about 32x real time), output fps, height, gap, outcome lead
SLOW = '--slow' in sys.argv
if SLOW:
    STEPS = FPS = 32.5  # about 4x real time, one frame per step
    SHOW = 1.5
    H, GAP = 224, 6  # the sources' own height, so this longer file stays small; panels keep the same proportions
NAME = 'race_lightbulb_slow' if SLOW else 'race_lightbulb'
CROP = (202, 224, 10, 0)  # w, h, x, y of the picture inside its 224 frame
W = round(CROP[0] * H / 224 / 2) * 2
ENC = ['-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-g', '30', '-pix_fmt', 'yuv420p']


def ffmpeg(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


def frames(path):
    return int(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries',
                                        'stream=nb_read_packets', '-of', 'csv=p=0', str(path)], text=True))


data = json.loads((site / 'static/data/leap_training.json').read_text())
slots, t = [], 0.0
for rnd in data['rounds']:
    for k, trial in enumerate(rnd['trials']):
        clips = {m: SRC / f"{m}_videos/round{rnd['round']}/train/episode{trial['episode']:02d}_hand.mp4" for m in METHODS}
        clips = {m: p if p.exists() else None for m, p in clips.items()}
        steps = max(frames(p) for p in clips.values() if p)
        length = steps / STEPS
        n = math.ceil(length * FPS)
        slots.append({'n': len(slots) + 1, 'round': rnd['round'], 'start': round(t, 3),
                      'end': round(t + max(length * 0.6, length - SHOW), 3), 'ok': trial['outcome'] == 'success',
                      'clips': clips, 'frames': n})
        t += n / FPS


def half(i, clip, n):
    if clip is None:
        return f'[{i}:v]scale={W}:{H},setsar=1,fps={FPS},trim=end_frame={n}'
    return (f'[{i}:v]crop={":".join(map(str, CROP))},scale={W}:{H}:flags=lanczos,setpts=N/({STEPS}*TB),fps={FPS},'
            f'tpad=stop_mode=clone:stop_duration=30,trim=end_frame={n},setsar=1')


def build(slot):
    args, graph = [], []
    for i, m in enumerate(METHODS):
        clip = slot['clips'][m]
        args += ['-i', str(clip)] if clip else ['-loop', '1', '-framerate', str(FPS), '-i', str(card)]
        last = i == len(METHODS) - 1
        graph.append(half(i, clip, slot['frames']) + ('' if last else f',pad={W + GAP}:{H}:0:0:color=0x131817') + f'[v{i}]')
    graph.append(''.join(f'[v{i}]' for i in range(len(METHODS))) + f'hstack=inputs={len(METHODS)}[out]')
    dest = tmp / f"{slot['n']:03d}.mp4"
    ffmpeg(*args, '-filter_complex', ';'.join(graph), '-map', '[out]', '-frames:v', str(slot['frames']), '-r', str(FPS), *ENC, str(dest))
    return dest


with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    card = tmp / 'card.png'
    img = Image.new('RGB', (W, H), (11, 15, 14))
    img.save(card)
    with ThreadPoolExecutor(max_workers=6) as pool:
        parts = list(pool.map(build, slots))
    (tmp / 'list.txt').write_text(''.join(f"file '{p}'\n" for p in parts))
    ffmpeg('-f', 'concat', '-safe', '0', '-i', str(tmp / 'list.txt'), '-c', 'copy', '-movflags', '+faststart', str(out / f'{NAME}.mp4'))
if not SLOW:
    ffmpeg('-ss', '1.0', '-i', str(out / 'race_lightbulb.mp4'), '-frames:v', '1', '-q:v', '3', str(out / 'race_lightbulb.jpg'))

specs_path = site / 'static/data/comparisons.json'
specs = json.loads(specs_path.read_text())
times = [{k: v for k, v in s.items() if k in ('n', 'start', 'end')} for s in slots]
if SLOW:
    specs['lightbulb-race']['slow'] = {'src': f'static/video/compare/{NAME}.mp4', 'speed': 4, 'trials': times}
    specs_path.write_text(json.dumps(specs, indent=2, ensure_ascii=False) + '\n')
    print(f'slow: {len(slots)} trials, {t:.1f} s')
    sys.exit()
slow = specs.get('lightbulb-race', {}).get('slow')
specs['lightbulb-race'] = {
    'src': 'static/video/compare/race_lightbulb.mp4', 'poster': 'static/video/compare/race_lightbulb.jpg',
    'size': [len(METHODS) * (W + GAP) - GAP, H], 'methods': METHODS,
    'footage': {m: [s['n'] for s in slots if s['clips'][m]] for m in METHODS},
    'trials': [{k: v for k, v in s.items() if k in ('n', 'round', 'start', 'end', 'ok')} for s in slots],
    'speed': 32,
    **({'slow': slow} if slow else {}),
}
specs_path.write_text(json.dumps(specs, indent=2, ensure_ascii=False) + '\n')
print(f'{len(slots)} trials, {t:.1f} s, {specs["lightbulb-race"]["size"]}, footage:',
      {m: len(v) for m, v in specs['lightbulb-race']['footage'].items()})
