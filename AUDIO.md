# Rumbarangay audio

Open **Pause → Audio & effects** to change the mixer, mute the game or disable
individual effects. Preferences are stored in `rumbarangay.settings` on this
device. Environmental effects control the moving water texture and the ocean
and tropical sound beds. The ambience slider also controls high-speed wind.

## Original soundtrack

Music defaults to 35% for new players. Saved mixer settings take precedence.
The mixer fades out each theme before starting the next and blends the first
50 ms into the tail at decode time. Repeat playback skips the blended intro.

| Entry | URL | When it plays |
| --- | --- | --- |
| menu | `/audio/music/menu.mp3` | Course and mode selection |
| racing | `/audio/music/racing.mp3` | Countdown and driving, quieter during pause |
| results | `/audio/music/results.mp3` | Finish and standings |

Use browser-decodable files with no leading or trailing silence. Keep loops
short for mobile memory. The mixer decodes tracks on demand, caches them for
the game session and fades between screens. Test the loop seam in each target
browser. Missing files leave that channel silent.

## Included sounds

These original nonmusical effects were generated with OpenAI Sound for
Rumbarangay and edited into 24 kHz mono PCM WAV files. The sustained clips
have overlapping fades at their loop boundaries. The MP3 tracks above are the original Rumbarangay soundtrack.

| WAV filenames in `public/audio` | Purpose |
| --- | --- |
| motor, power | Player engine layers and shared AI engine sample |
| road, skid, hit | Rolling surface, slipping tires and impacts |
| start, boost | Boost activation and sustained thrust |
| coast, grove, wind | Ocean, tropical ambience and high-speed air |
| click, beep, pass | Menu, starting lights and checkpoints |
| finish, cheer, loss | Completion, victory and other Quick Race finishes |

The mixer starts on a trusted interaction and suspends when the page is
hidden. Engine pitch, gain and stereo pan update at up to 30 Hz with audio
parameter smoothing. At most three nearby rivals have engine voices, or two
on Low. Six simultaneous one-shot cues are allowed. Test with
`node effects-test.mjs` against the local server on port 3000 or set
`GAME_URL` to another local instance.
