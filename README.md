# StockSmith

> Generate, check, and ship vector, illustration & motion assets for stock sites with Claude.

StockSmith is a local web app for stock contributors. It uses Claude (through your own Claude Code login) to create **SVG vectors**, **illustrations** and **motion graphics** in batches, checks every asset against Adobe Stock's submission rules, and prepares them for upload with embedded metadata and a ready-to-use CSV.

Everything runs on your own machine: your assets, database and credentials never leave it, except when you choose to upload.

> **Note:** the app's interface is currently in Indonesian. Translations are welcome; see [Contributing](#contributing).

## Features

- **Batch generation**: pick an asset type, describe a theme, choose how many variations, and let Claude write the designs and metadata.
- **Rendering to submission-ready files**:
  - Vectors → SVG with an artboard of at least 15 MP
  - Illustrations → JPEG of at least 15 MP
  - Motion → H.264 MP4 in Full HD or 4K, 5–30 seconds long
- **Automatic compliance checks**:
  - Title up to 70 characters with no commas, and at most 49 keywords
  - Banned terms: trademarks, artist names and AI-related wording
  - Resolution and duration
  - Disallowed SVG elements
  - Similarity to other assets in your library
- **Review workflow**: edit titles, keywords and categories, then approve, reject or regenerate an asset with revision notes.
- **Delivery**: export a folder plus `metadata.csv` for drag-and-drop upload, or upload directly over SFTP.
- **Google Flow support**: a semi-manual workflow for illustrations made in Google Flow, with prompts and metadata written by Claude.
- **Demo mode**: test the whole pipeline without using any Claude quota.
- **macOS desktop app**: an optional Electron wrapper that runs straight from the project folder.

## Requirements

- macOS (the desktop app and default tool paths assume macOS with Homebrew)
- [Node.js](https://nodejs.org/) 22.13 or newer (uses the built-in `node:sqlite`)
- [Claude Code](https://claude.com/claude-code) signed in with a Claude account (Pro or higher recommended)
- [FFmpeg](https://ffmpeg.org/) for motion rendering
- [ExifTool](https://exiftool.org/) for embedding metadata

```bash
brew install node ffmpeg exiftool
```

## Getting started

```bash
git clone https://github.com/akurapopo-id/stock-smith.git
cd stock-smith
npm install
npm run dev
```

Then open http://localhost:3210. On macOS you can also double-click **`Mulai StockSmith.command`** to install dependencies, start the server and open the browser.

### One-time: sign in to Claude Code

```bash
~/.local/bin/claude
```

Type `/login`, choose your Claude account, then leave with `/exit`.

### Configuration

Copy `.env.local.example` to `.env.local` and adjust as needed:

| Variable | Default | Purpose |
|---|---|---|
| `CLAUDE_BIN` | `~/.local/bin/claude` | Path to the Claude Code CLI |
| `CLAUDE_MODEL` | `sonnet` | Default model: `sonnet`, `opus` or `haiku` |
| `FFMPEG_BIN` | `/opt/homebrew/bin/ffmpeg` | Path to FFmpeg |
| `EXIFTOOL_BIN` | `/opt/homebrew/bin/exiftool` | Path to ExifTool |
| `ADOBE_SFTP_HOST`, `ADOBE_SFTP_PORT` | Adobe's SFTP server | SFTP upload target |
| `ADOBE_SFTP_USER`, `ADOBE_SFTP_PASSWORD` | empty | SFTP credentials from the Contributor Portal (Upload › Learn More) |

SFTP is only offered to some contributor accounts. If yours doesn't have it, use the folder + CSV export instead.

## Workflow

1. **New batch**: choose the asset type, write a theme, set the count, and click Generate.
2. Claude writes the design code and metadata; StockSmith renders the final files.
3. Compliance checks run automatically on every asset.
4. **Review**: fix titles, keywords or categories, then approve, reject or regenerate with notes.
5. **Deliver**: export a folder + CSV, or upload over SFTP.
6. In the Adobe Stock Contributor Portal:
   - Upload `metadata.csv`.
   - Tick **"Created using generative AI tools"**.
   - Click **Submit**.

### Illustrations from Google Flow

Google Flow has no official API, so this workflow is semi-manual:

1. Choose the **Flow** type in a new batch. Claude writes a prompt and metadata for each asset.
2. Copy the prompt, open Google Flow, set the aspect ratio, generate, and download the best image (2K/4K if available).
3. Drag the image onto its card, or import many files at once; they are matched to waiting assets by file name order.
4. StockSmith converts them to sRGB JPEG of at least ~4.4 MP (upscaling small images) and runs the checks.
5. Use **metadata from image** to have Claude look at the image, rewrite the title and keywords, and flag visual defects such as text, logos or odd anatomy.
6. When submitting, Flow images must be marked **Illustration** and **"Created using generative AI tools"**.

## Project structure

| Path | Contents |
|---|---|
| `src/app/` | Next.js UI and API routes |
| `src/lib/prompts.ts` | Instructions for Claude: styles, Adobe rules, output format |
| `src/lib/render-svg.ts`, `src/lib/render-motion.ts`, `src/lib/render-remotion.ts` | Rendering to final files |
| `src/lib/compliance.ts` | Adobe rule checks and banned-term lists |
| `src/lib/deliver.ts` | Metadata embedding (ExifTool), CSV export and SFTP |
| `remotion/` | Remotion host for motion graphics |
| `desktop/` | Electron wrapper and macOS app builder |
| `data/` | Local database and asset files (not committed) |
| `exports/` | Ready-to-upload folders (not committed) |

## Desktop app (macOS)

Build a `StockSmith.app` in your Applications folder:

```bash
desktop/make-app.sh
```

- The app runs the code directly from the project folder, so code changes take effect after quitting (⌘Q) and reopening. No rebuild needed.
- If you move or rename the project folder, run `desktop/make-app.sh` again from the new location.
- The **Folder** menu has shortcuts to the exports folder, the project folder and the app log (`data/desktop.log`).

## Contributing

Issues and pull requests are welcome. Helpful areas include:

- English (or other) translations of the interface
- Support for other stock sites
- Windows and Linux support

Before opening a pull request, please run:

```bash
npm run typecheck
```

## Disclaimer

StockSmith is an independent project and is not affiliated with, endorsed by, or sponsored by Adobe or Google. "Adobe" and "Adobe Stock" are trademarks of Adobe Inc. "Google Flow" is a trademark of Google LLC. You are responsible for making sure your submissions follow each stock site's terms and contributor guidelines.

## License

[MIT](LICENSE)
