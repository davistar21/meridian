# Video checks: screen replay and motion

Every video report gets two automated checks in the worker, next to the context check (place, time window, clock). They help an analyst decide; they never decide alone. Each one says **pass**, **flag** or **inconclusive**, and missing or unusable data is always inconclusive, never a pass.

## What they look at

The worker decodes the recording at a small size (96 px wide, first 60 seconds) with PyAV, and reads the motion samples from the phone's sensor log. The sensor log also holds the GPS fix; the worker never reads it.

**Screen replay** (`screen_artefacts`). A screen refreshes at its own rate, and filming it beats against the camera's frame rate. The result is brightness that pulses at a steady rhythm. The worker takes up to 128 consecutive frames from the middle of the video, removes slow changes (exposure, clouds) with a 9-frame moving average, and measures how much of what's left sits at one frequency.

- One frequency holds 35% or more: **flag**.
- 15% or less: **pass**.
- In between: **inconclusive**.
- Brightness swings of under one grey level: **inconclusive**. A rhythm that small is the video encoder's own keyframe refresh. The sample clips in `apps/web/scripts/demo-media` show it at 0.15 grey levels, once a second.

**Motion** (`motion_consistency`). When the phone turns, the picture should change. The worker compares how much each frame differs from the last with the gyroscope's rotation speed at the same moments, from the 10-per-second samples the phone records alongside the video.

- Correlation 0.5 or above: **pass**.
- −0.2 or below: **flag**. The picture moved when the phone didn't, or the other way round, which suggests a video and sensor log that weren't recorded together.
- Otherwise, or when the phone was held still: **inconclusive**.

Photos get the context check only.

## What's known about accuracy

| Input                                                    | Result                              |
| -------------------------------------------------------- | ----------------------------------- |
| Generated clip, still picture pulsing at 6 Hz (a screen) | flag, peak ratio 0.99               |
| Generated clip, irregular live scene                     | pass, peak ratio 0.08               |
| Generated pan whose speed matches the gyroscope          | pass, r = 0.81                      |
| Same pan against an opposite gyroscope                   | flag, r = −0.81                     |
| Same pan against a shuffled gyroscope                    | inconclusive, r = −0.17             |
| The six sample clips in the repo                         | inconclusive (encoder refresh only) |

**None of this is real footage.** The thresholds come from the original design and haven't been tuned on real recordings.

Known ways it can go wrong:

- Phones with anti-flicker exposure may hide a screen's pulse (missed screen).
- Fluorescent or LED lighting at a polling unit can pulse like a screen (false flag).
- The phone starts its motion clock a fraction of a second before the video, so very quick movements line up less well.

## Measuring it on real clips

1. Record short clips (10–20 s) on a few different phones:
   - in `real/`: live scenes, indoors and outdoors, including under fluorescent light;
   - in `screen/`: the same kinds of scenes played on a laptop, a phone and a TV, then filmed.
2. Optionally put the phone app's sensor log beside a clip with the same name and `.json`, to measure the motion check too.
3. In `workers/analysis`:

```sh
uv run meridian-extract-features --clips path/to/clips --out cases.jsonl
uv run meridian-eval-liveness --cases cases.jsonl
```

The second command reports precision, recall and how often each check was inconclusive. Put the real numbers here, failures included, and only then tune the thresholds, on a separate set of clips from the one you report on.
