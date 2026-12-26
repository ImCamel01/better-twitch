# Better Twitch

Watch Twitch live, clip any moment (even while watching), and keep every clip organized. For Mac and Windows. Free and open source.

![Trimming a clip while the stream is still live](docs/clip.png)

## Download

| Your computer | Click to download |
|---|---|
| **Windows** | [BetterTwitch-Windows.exe](https://github.com/ImCamel01/better-twitch/releases/latest/download/BetterTwitch-Windows.exe) |
| **Mac with an M chip** (2020 or newer) | [BetterTwitch-Mac-arm64.dmg](https://github.com/ImCamel01/better-twitch/releases/latest/download/BetterTwitch-Mac-arm64.dmg) |
| **Older Mac with an Intel chip** | [BetterTwitch-Mac-x64.dmg](https://github.com/ImCamel01/better-twitch/releases/latest/download/BetterTwitch-Mac-x64.dmg) |

Not sure which Mac you have? Apple menu, then **About This Mac**. "Chip: Apple M..." means an M chip.

Nothing else to install. Everything the app needs is inside it.

## Opening it the first time

The app isn't signed with a paid Apple or Microsoft certificate, so your computer warns you once.

**Windows:** run the file. If you see "Windows protected your PC", click **More info**, then **Run anyway**.

**Mac:** open the .dmg and drag Better Twitch into Applications. Open it, and when macOS blocks it, go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway**.

## Updates

The app looks for new versions by itself. **Windows:** click **Restart to update** when it shows up. **Mac:** click **Download update**, drag the new app into Applications, and allow it once like the first time. Your clips and settings stay.

## What you get

- Live player with rewind: clip something that already happened.
- One key to clip, a trimmer when you want to be exact.
- A clip library sorted by streamer, stream and game, with search that covers what chat said.
- Past streams and downloads, whole or just a part.
- A moment finder that points you to the good bits.
- A vertical clip editor with captions (the first use downloads a speech model of about 500 MB).

Windows is new and less tested than Mac. If something breaks, [open an issue](https://github.com/ImCamel01/better-twitch/issues).

## More screenshots

**Every clip in one library**

![The clip library](docs/library.png)

**Vertical clips for your phone**

![The vertical clip editor](docs/vertical.png)

*Screenshots use made-up streamers and video.*

## Good to know

Better Twitch is not made by or affiliated with Twitch. It records streams, which Twitch's terms may not allow, so use it at your own risk. Get the streamer's OK before you post their content.

## Build it yourself

    npm install
    npm start        # run it
    npm run dist     # make the installer

Pushing to `main` builds the installers and publishes them as a new version, which installed copies pick up.

License: [MIT](LICENSE). Bundled tools keep their own licenses: [third-party notices](THIRD_PARTY_NOTICES.md).
