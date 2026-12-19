# TranscriptFetch for Obsidian

Put the transcript of a YouTube, TikTok or Instagram video into your notes, with timestamps.

[TranscriptFetch](https://transcriptfetch.com/?utm_source=obsidian&utm_medium=plugin&utm_campaign=obsidian-plugin): one transcript API for YouTube, TikTok and Instagram, from one video to whole channels.

## What it does

- Inserts a video's transcript at the cursor in the note you are editing.
- Creates a new note named after the video, with the link, title, channel and language as properties.
- Groups the captions into readable paragraphs instead of one line per caption.
- On YouTube, each timestamp links to that moment in the video.
- Works on desktop and mobile.

## Before you start

This plugin needs a TranscriptFetch account and an API key.

1. [Create an account](https://transcriptfetch.com/?utm_source=obsidian&utm_medium=plugin&utm_campaign=obsidian-plugin). New accounts get 50 free credits once.
2. Copy your API key from the dashboard.
3. In Obsidian, open the plugin's settings and paste the key.

After the free credits, TranscriptFetch is a paid service with monthly plans. One credit pays for one successful transcript. A request that fails costs nothing. AI transcription is on by default: a video with no captions is transcribed from its audio and charged by its length. Turn it off in the settings to use only existing captions. Current prices are on [transcriptfetch.com](https://transcriptfetch.com/?utm_source=obsidian&utm_medium=plugin&utm_campaign=obsidian-plugin).

## How to use it

**Insert a transcript.** Open a note and run **Insert transcript from video link** from the command palette. Paste a link and press Enter. If you selected a link first, it is filled in for you.

**Create a note.** Run **Create note from video link**. The plugin makes a note named after the video in your notes folder and opens it.

**From the editor menu.** Select a video link, right-click, and choose **Get transcript**. The transcript goes in below the link.

The plugin adds no hotkeys. You can assign your own in Obsidian's hotkey settings.

## Settings

| Setting | What it does |
| --- | --- |
| API key | Your TranscriptFetch key. |
| Timestamps | Starts each paragraph with its time. On YouTube the time links to that moment. |
| Use AI transcription when a video has no captions | On (the default): videos without captions are transcribed from audio, which costs credits by length. Off: only existing captions are used, and a video without captions fails for free. |
| Language | A language code such as `en`, `es` or `pt-BR`. Blank gives the language spoken in the video. |
| Notes folder | Where new notes are saved. The default is `Transcripts`. |

## Properties on new notes

`source` (the video link), `title`, `channel` (the channel or author, when known), `platform`, `language`, `duration` and `fetched` (the date you fetched it).

## Privacy and disclosures

- **Network use.** When you run a command, the plugin sends the video link, your language and caption choices, and your API key to `transcriptfetch.com`. It sends nothing else and contacts no other server.
- **Account required.** The plugin does nothing without a TranscriptFetch account and key.
- **Payment.** Transcripts use credits. See "Before you start".
- **Where the key is stored.** Obsidian saves plugin settings in `.obsidian/plugins/transcriptfetch/data.json` inside your vault. That file is not encrypted. If you sync or share your vault, the key goes with it. Use a key you can revoke from the TranscriptFetch dashboard.
- **No telemetry.** The plugin sends a client name and version (`obsidian/<version>`) in a request header so TranscriptFetch can tell which tool made a request. It collects nothing else.

## Troubleshooting

- **"Did not accept your API key."** Check the key in the plugin's settings.
- **"Out of credits."** Add credits on the [dashboard](https://transcriptfetch.com/dashboard).
- **"No caption track."** The video has no captions and AI transcription is off. Turn it on in the settings to transcribe its audio.
- **"Still running."** Long videos can take a few minutes to transcribe. Run the command again in a few minutes: the transcript will be ready, and you are charged for it once.

## Development

```
npm install
npm run build
npm test
npm run lint
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/transcriptfetch/` to try a build.

## License

MIT. Copyright The Casey Company LLC.
