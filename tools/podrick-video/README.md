# Filmed Podrick: keying and packing

Turns Will's Veo clips (portrait 720x1280, green screen, first and last frame = `art-source/podrick-idle-original.png`)
into the packed clips in `public/art/podrick/video/`: colour (premultiplied) in the top half of each frame, alpha in
the bottom half, H.264 MP4, 360x592 per half. `src/podrick/video/videoPodrick.ts` composites them in WebGL.

```
export PODRICK_SRC="/path/to/Podrick vids/"   # 1.mp4 idle, 2..mp4 bow, 3 wave, 4 eye roll, 5 tea, 6 doze, 7 sigh, 8 clap
python3 align.py      # per clip scale/offset onto the idle clip's framing (Veo reframes each one a little) -> align.json
python3 process.py    # key, align, crop, loop the idle, trim and ease each gesture onto idle frame 0, encode -> out/
python3 process.py 3  # just one clip (by number)
```

The key estimates each clip's own green from its corners (they are not #00FF00 and differ clip to clip).
Idle is made seamless by fading its last 16 frames into its first 16. Gestures are trimmed to the action plus a second,
and their first 6 and last 12 frames are eased onto the idle loop's first frame, which the player restarts on.
Needs ffmpeg, numpy and Pillow.
