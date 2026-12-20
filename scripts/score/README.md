# The River Oath

These twelve pieces were composed for Hearth & Crown. The melody, harmony, tempo, section order and arrangement for each cue live in `score.py`. The renderer in `orchestra.py` performs the parts with sampled instruments, humanizes the entrances and dynamics, adds stereo room reflections and runs a two-pass loudness master.

## Credits

The source instruments come from the [VS Chamber Orchestra Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e), released under [CC0 1.0 Universal](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE). Sam Gossner and Simon Dalzell recorded the library. Elan Hickler of Soundemote edited the samples. The library manifest lists the original paths, local names and SHA-256 checksums. Only the finished stereo masters ship with the game.

## Rebuild

The game build uses the committed MP3s directly. To change the score, install Python 3 with NumPy and SciPy, plus FFmpeg with libmp3lame. Run these commands from the repository root. The first command downloads about 360 MB of instrument samples into a local directory.

```sh
python3 scripts/score/fetch.py /tmp/hearth-players
python3 scripts/score/score.py /tmp/hearth-players
npm run build
npm run test:audio
```

Append cue names such as `peace battle` to the second command to rebuild only those tracks. The arrangement uses a fixed seed per cue. Keep the final release tail when changing a piece because the player overlaps the last 2.5 seconds with the opening. Masters are 32 kHz stereo, 128 kbps MP3, targeted to −18 LUFS integrated before the in-game trim. Different encoder versions may change the binary output.

## In the game

The user's first gesture unlocks Web Audio. Only the current selection is requested. The service worker caches requested versions as they play. Music has its own volume and can be muted independently of battle sounds and weather. Sustained activity, daylight, danger and the local ruler's state choose the next piece. The player overlaps at most two recordings, pauses in the background, and can use the procedural score when a recording is unavailable.

| Cue | Piece | Duration |
|---|---|---:|
| title | The River Oath | 1:43 |
| peace | First Smoke from the Chimneys | 1:54 |
| road | Kestrels of Grey Hill | 1:39 |
| river | Salt on the Gunwales | 2:08 |
| market | Walnut and Saffron | 1:49 |
| cloister | Ink and Leaded Glass | 2:01 |
| vigil | The Last Watch | 1:42 |
| calamity | Grey Harvest | 1:36 |
| war | Standards in the Rain | 1:44 |
| battle | Break the Ford | 1:31 |
| victory | Banners over the Vale | 1:12 |
| defeat | A Banner Folded | 1:21 |
