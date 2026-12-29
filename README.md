# Prompt History for OpenCode Desktop

[![npm version](https://img.shields.io/npm/v/opencode-desktop-prompt-history.svg)](https://www.npmjs.com/package/opencode-desktop-prompt-history)
[![npm downloads](https://img.shields.io/npm/dm/opencode-desktop-prompt-history.svg)](https://www.npmjs.com/package/opencode-desktop-prompt-history)
[![GitHub release](https://img.shields.io/github/v/release/MahdiTa97/opencode-prompt-history.svg)](https://github.com/MahdiTa97/opencode-prompt-history/releases)
[![license](https://img.shields.io/github/license/MahdiTa97/opencode-prompt-history.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/MahdiTa97/opencode-prompt-history.svg?style=social)](https://github.com/MahdiTa97/opencode-prompt-history/stargazers)

A **prompt history and fuzzy prompt picker** plugin for **OpenCode Desktop**. Press `/prompts`, search the prompts you have sent before, preview the full text, copy it to your clipboard, or insert it straight back into the composer with one click.

Built for people who write long, detailed prompts and want to reuse or tweak them without digging through old sessions.

## Features

- **Fuzzy search** across your recent prompts (case-insensitive; matches multiple words in any order).
- **Persian/Arabic friendly**: folds `ي`/`ی` and `ك`/`ک`, removes ZWNJ, diacritics and tatweel, and matches Persian and Arabic digits with ASCII digits.
- **Full preview** of the selected prompt, selectable and scrollable.
- **Copy to clipboard** without leaving the dialog.
- **Insert into composer** with a click or `Enter`, ready to edit before sending.
- **Automatic capture** of new prompts submitted from the composer.
- **Local-only data**: prompts stay in the desktop app's local store and a local seed file; nothing is sent over the network.
- **No capabilities needed**: asks for no network, filesystem, or clipboard-read permissions.

## Install

### From npm (recommended)

```sh
opencode plugin add opencode-desktop-prompt-history
```

Or add the package name to the `"plugins"` array in `~/.config/opencode/opencode.json(c)`:

```jsonc
{
  "plugins": ["opencode-desktop-prompt-history"]
}
```

Then in OpenCode Desktop, open **Settings → Extensions → Plugins**, approve **Prompt History** if asked, and make sure its switch is on.

### From source

1. Clone this repository somewhere permanent:

   ```sh
   git clone https://github.com/MahdiTa97/opencode-prompt-history.git
   ```

2. Link it into the global plugins directory:

   ```sh
   ln -s "$PWD/opencode-prompt-history" ~/.config/opencode/plugins/prompt-history
   ```

   Alternatively, add the repository directory to the `"plugins"` array in `~/.config/opencode/opencode.json(c)`.

3. Approve **Prompt History** in **Settings → Extensions → Plugins** and make sure its switch is on.

### Import your existing history (optional)

This imports the same entries the composer's Up/Down history uses. Clone the repository to get the script (even if you installed the plugin from npm):

```sh
git clone https://github.com/MahdiTa97/opencode-prompt-history.git
cd opencode-prompt-history
python3 scripts/extract-history.py
```

This reads the Desktop client's `opencode.sqlite` read-only and writes `seed.json` into the plugin data directory (`<data>/plugin-data/prompt-history/seed.json`). The plugin merges it into its own history on load. If you skip this step, history starts collecting from the first prompt you submit after enabling the plugin.

Options: `--db PATH` to point at a different `opencode.sqlite`, `--out PATH` to choose the seed file, `--stdout` to print the JSON instead of writing it. Without `--out`, the seed is written next to the database at `<db dir>/plugin-data/prompt-history/seed.json`; when using `--db` for another database, pass `--out` explicitly so it lands in the app's plugin data directory.

## Usage

Open the dialog in any of these ways:

- Type **`/prompts`** in the composer (optionally `/prompts your query` to prefill the search).
- Open the command palette and run **Prompt history**.
- Use the **+** menu in the composer and choose **Prompt history**.

Inside the dialog:

- Type to fuzzy-search. Multiple words must all match, in any order.
- `↑` / `↓` (or click a row) to change the selected prompt.
- The full prompt appears in the preview pane.
- **Copy** copies the prompt to the clipboard and keeps the dialog open.
- **Insert into composer** or `Enter` inserts the prompt into the active composer and closes the dialog. An empty composer gets the exact prompt text; a non-empty one is replaced, like choosing an older prompt from history.
- `Esc` closes the dialog.

Want a dedicated shortcut? In **Settings → Shortcuts**, search for `prompt-history.prompts` (the **Prompt history** command) and assign one.

## Why this plugin?

- **OpenCode Desktop only:** it is a desktop GUI plugin, not a terminal plugin. It adds a proper searchable picker instead of cycling blindly through history.
- **Reuse long prompts:** copy or reinsert system prompts, coding instructions, translations, or templates without retyping.
- **Works with your existing history:** optionally imports the prompts already stored by OpenCode Desktop's own Up/Down history.
- **Private by design:** everything stays on your machine.

## Requirements

- OpenCode Desktop with GUI plugin support (contract `1.22` or newer 1.x with `1.22` compatibility).
- Python 3 only for the optional one-time import of your existing Desktop prompt history.

## How it works

- History is stored in the plugin's global `prompts` store (`[[stores]] name = "prompts"`, oldest-to-newest, capped at the newest 200 entries). Submitting the same prompt again moves it to the top.
- New submissions are captured from the composer's `TextChanged` / `Submitted` signals.
- `scripts/extract-history.py` imports the `normal` prompts from Desktop's `opencode.global.dat:prompt-history.v1` document; prompting in shell mode and the shell history list are not imported.
- `history.ts` holds the fuzzy matching and history helpers and has no dependency on the desktop runtime.

## FAQ

**Does this work in the OpenCode terminal TUI?**
No. It is a GUI plugin for OpenCode Desktop.

**Will I lose my history if I remove the plugin?**
Your plugin history is stored locally in OpenCode's app data. Removing the plugin stops the UI, but the stored data stays in the app's local database; the seed file also stays on disk.

**Does it send my prompts anywhere?**
No. The plugin has no network capability and makes no network requests.

**How many prompts are kept?**
The newest 200 prompts, with duplicates collapsed when submitted again.

## Development

Requires Node.js 24+ and Python 3.

```sh
npm test
```

Tests cover normalization, fuzzy scoring/ranking, history updates and seeding, the extraction script against a temporary SQLite database, and the plugin's command/dialog/state behavior against a mocked desktop host. The plugin itself is loaded by OpenCode Desktop directly from source (TypeScript is stripped by the app).

## Project layout

```text
plugin.toml                 Desktop GUI plugin manifest
init.ts                     Window half: command, menu item, dialog UI, capture, seed loading
history.ts                  Pure fuzzy search and history helpers
scripts/extract-history.py  One-time importer for existing Desktop prompt history
test/                       Node test suite (node:test)
```

## Contributing

Issues and pull requests are welcome at [MahdiTa97/opencode-prompt-history](https://github.com/MahdiTa97/opencode-prompt-history). If this plugin makes your OpenCode Desktop workflow better, a ⭐ helps others find it.

## License

MIT
