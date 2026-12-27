import os

AUDIO = ('.wav', '.mp3', '.ogg')
missing = []
for name in sorted(os.listdir('audio')):
    base, ext = os.path.splitext(name)
    txt = os.path.join('audio', base + '.txt')
    if ext.lower() in AUDIO and not os.path.exists(txt):
        missing.append((os.path.join('audio', name), txt))

if '--check' in __import__('sys').argv:
    print('missing=' + ('true' if missing else 'false'))
    raise SystemExit(0)

from faster_whisper import WhisperModel
model = WhisperModel('small', device='cpu', compute_type='int8')
for audio, txt in missing:
    print('Listening to ' + audio)
    try:
        segments, info = model.transcribe(audio, condition_on_previous_text=False)
        lines = [s.text.strip() for s in segments]
        with open(txt, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines))
    except Exception:
        print('Skipped ' + audio)
