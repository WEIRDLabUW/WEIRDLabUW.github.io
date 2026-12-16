"""Build the DROID recovery comparison video on the real-robot section (the YAM one moved to yam.py, 2026-11-06): each method's recording cropped to where the
robot meets the object, side by side in one file, so both always play in step (Matthew, 2026-10-28).

YAM, unzipping the pencil case: Unguided on the left, VETO on the right, both from the original 30 fps recordings at
the same 2x speed. The crop is the window of the paper's marked keyframes (frames_marked 2/, 1140x640 at x 384); the
Unguided recording is 29.4 s and holds its last frame while VETO's 78.5 s run finishes.

DROID recovery: Q-BoN + pi0 on the left, VETO + pi0 on the right, both 1x from the recorder's side-by-side
outside|wrist files (1706x510, a 30 px title bar over each 852x480 view). The outside view is cropped to the rack
and the arm, x 284..790, the window every DROID clip uses (droid/crop/build.py); the wrist view sits in its top-left
corner, over bare wall. VETO's first frame is stale (as in
droid/recovery/sources.json) and is dropped; the shorter clip holds its last frame to the end.

Usage: python3 static/video/compare/build.py   (from veto/); writes recovery.mp4 and its poster here.
"""
from pathlib import Path
import subprocess

W = Path('/Users/matthewhong/Research/veto')
out = Path(__file__).resolve().parent
GAP, GAP_COLOR = 8, '0x131817'  # the film sections' ground
ENC = ['-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-g', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']


def run(args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


def poster(name):
    run(['-i', str(out / f'{name}.mp4'), '-frames:v', '1', '-q:v', '3', str(out / f'{name}.jpg')])


# The YAM comparison is built by yam.py (2026-11-06).


# DROID recovery: outside view cropped to x 284..790 (506x480), wrist inset 200x113 at (8, 8) with a light edge.
def droid(i, trim=''):
    return (f'[{i}:v]{trim}split=2[o{i}][w{i}];[o{i}]crop=506:480:284:30,setsar=1[m{i}];'
            f'[w{i}]crop=852:480:854:30,scale=200:113,setsar=1,drawbox=x=0:y=0:w=iw:h=ih:color=white@0.75:t=2[i{i}];'
            f'[m{i}][i{i}]overlay=8:8,tpad=stop_mode=clone:stop_duration=2[c{i}];')


rec = (droid(0) + droid(1, 'trim=start_frame=1,setpts=PTS-STARTPTS,') +
       f'[c0]pad={506 + GAP}:480:0:0:color={GAP_COLOR}[l];[l][c1]hstack=inputs=2[s];[s]trim=duration=23.4[out]')
run(['-i', str(W / 'episode_000028_2026-10-09_21-31-34-105684_failure (1).mp4'), '-i', str(W / 'get unstuck (1).mp4'),
     '-filter_complex', rec, '-map', '[out]', '-r', '15', *ENC, str(out / 'recovery.mp4')])
poster('recovery')
