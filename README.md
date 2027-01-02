# Harvest

Watch Twitch and Kick live, clip any moment, edit it, and keep every clip organized. For Mac and Windows. Free and open source.

![Trimming a clip while the stream is still live](docs/clip.png)

## Download

| Your computer | Click to download |
|---|---|
| **Windows** | [Harvest-Windows.exe](https://github.com/ImCamel01/harvest/releases/latest/download/Harvest-Windows.exe) |
| **Mac with an M chip** (2020 or newer) | [Harvest-Mac-arm64.dmg](https://github.com/ImCamel01/harvest/releases/latest/download/Harvest-Mac-arm64.dmg) |
| **Older Mac with an Intel chip** | [Harvest-Mac-x64.dmg](https://github.com/ImCamel01/harvest/releases/latest/download/Harvest-Mac-x64.dmg) |

Not sure which Mac you have? Apple menu, then **About This Mac**. "Chip: Apple M..." means an M chip.

Watching, clipping and editing work right away, with nothing else to install.

## Opening it the first time

The app isn't signed with a paid Apple or Microsoft certificate, so your computer warns you once.

**Windows:** run the file. If you see "Windows protected your PC", click **More info**, then **Run anyway**.

**Mac:** open the .dmg and drag Harvest into Applications. Open it, and when macOS blocks it, go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway**.

## Updates

The app looks for new versions by itself. **Windows:** click **Restart to update** when it shows up. **Mac:** click **Download update**, drag the new app into Applications, and allow it once like the first time. Your clips and settings stay.

**Coming from Better Twitch?** Harvest opens with the same clips, settings and sign-in, and keeps using the folders you already have. On a Mac it is a new app beside the old one, so move Better Twitch to the Trash once Harvest is in Applications.

## What you get

- Live player for Twitch and Kick with rewind: clip something that already happened.
- One key to clip, a trimmer when you want to be exact.
- A clip library sorted by streamer, stream and game, with search that covers what chat said.
- Past streams and downloads, whole or just a part. YouTube videos and Shorts work by link too.
- A moment finder that points you to the good bits, for the streamers you turn it on for.
- A full video editor: timeline, captions, effects, transitions, stickers, sounds and music.
- Motion graphics: describe an intro, a counter or a title and the assistant makes it, even in an empty project.
- AI enhance sharpens blurry clips. Pick Better, which is slower, or Faster. There is a 4K look filter too. Your original file is never changed.
- Captions in many languages, with a color for each person talking if you want it.
- Turn the game down under the voices.
- An assistant in the editor. Say what you want changed and it does it.
- Auto Clipper: give it a long video and get finished clips back. It follows whoever is talking, puts the captions where they fit, and can copy the style of clips you like.

The assistant and Auto Clipper use your own Claude or ChatGPT plan. For Claude, one button in Settings installs what it needs and signs you in. Everything else works without a plan. The editor's assistant can use any file on your computer unless you limit it in Settings. Captions download a speech model of about 500 MB the first time, Auto Clipper a sound model of about 30 MB, and motion graphics a tool of about 32 MB.

Windows is less tested than Mac. Exporting on a graphics card and AI enhance have not been tried on a real Windows PC yet, and AI enhance has not been tried on an Intel Mac. If the card fails, the processor makes the video instead, and you can turn the card off in Settings. If something breaks, [open an issue](https://github.com/ImCamel01/harvest/issues).

## More screenshots

**The editor**

![A vertical clip open in the editor](docs/editor.png)

**AI enhance, with a before and after**

![Choosing between Better and Faster, with a preview](docs/ai-enhance.png)

**Your projects**

![The editor's home page with recent projects](docs/editor-home.png)

**Every clip in one library**

![The clip library](docs/library.png)

**Auto Clipper**

![Picking a video for Auto Clipper](docs/auto-clipper.png)

*Screenshots use made-up streamers and public domain video.*

## Good to know

Harvest is not made by or affiliated with Twitch or Kick. It records streams, which Twitch's terms may not allow, so use it at your own risk. Get the streamer's OK before you post their content.

## Build it yourself

    npm install
    npm start        # run it
    npm run dist     # make the installer

Pushing to `main` builds the installers and publishes them as a new version, which installed copies pick up.

License: [MIT](LICENSE). The editor is a changed version of the MIT-licensed [OpenFilm](https://github.com/openfilm/openfilm), which has not made or endorsed Harvest. Bundled tools keep their own licenses: [third-party notices](THIRD_PARTY_NOTICES.md).
