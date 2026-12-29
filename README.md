# Prompt History for OpenCode Desktop

A small OpenCode Desktop GUI plugin for finding prompts you sent earlier. Search with fuzzy matching, preview the full prompt, copy it to the clipboard, or insert it straight into the composer with one click.

## Features

- **Fuzzy search** across your recent prompts (case-insensitive; folds Persian/Arabic `ي`/`ی` and `ك`/`ک`, ZWNJ, diacritics, and Persian/Arabic digits).
- **Full preview** of the selected prompt, selectable and scrollable.
- **Copy to clipboard** without leaving the dialog.
- **Insert into composer** on click or with `Enter`.
- **Automatic capture** of new prompts submitted from the composer.
- **Local-only data**: prompts stay in the desktop app's local store and in a local seed file; nothing is sent over the network.

## Requirements

- OpenCode Desktop with GUI plugin support (contract `1.22` or newer 1.x with `1.22` compatibility).
- Python 3 only for the optional one-time import of your existing Desktop prompt history.

## Install

### From npm

```sh
opencode plugin add opencode-desktop-prompt-history
```

Or add the package name to the `"plugins"` array in `~/.config/opencode/opencode.json(c)`:

```jsonc
{
  "plugins": ["opencode-desktop-prompt-history"]
}
```

Then in OpenCode Desktop, open **Settings → Extensions → Plugins**, approve **Prompt History** if asked, and make sure its switch is on. The plugin asks for no capabilities.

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

- Type `/prompts` in the composer (optionally `/prompts your query` to prefill the search).
- Open the command palette and run **Prompt history**.
- Use the **+** menu in the composer and choose **Prompt history**.

Inside the dialog:

- Type to fuzzy-search. Multiple words must all match, in any order.
- `↑` / `↓` (or click a row) to change the selected prompt.
- The full prompt appears in the preview pane.
- **Copy** copies the prompt to the clipboard (and keeps the dialog open).
- **Insert into composer** or `Enter` inserts the prompt into the active composer and closes the dialog. An empty composer gets the exact prompt text; a non-empty one is replaced, like choosing an older prompt from history.
- `Esc` closes the dialog.

Want a dedicated shortcut? In **Settings → Shortcuts**, search for `prompt-history.prompts` (the **Prompt history** command) and assign one.

## How it works

- History is stored in the plugin's global `prompts` store (`[[stores]] name = "prompts"`, oldest-to-newest, capped at the newest 200 entries). Submitting the same prompt again moves it to the top.
- New submissions are captured from the composer's `TextChanged` / `Submitted` signals.
- `scripts/extract-history.py` imports the `normal` prompts from Desktop's `opencode.global.dat:prompt-history.v1` document; prompting in shell mode and the shell history list are not imported.
- `history.ts` holds the fuzzy matching and history helpers and has no dependency on the desktop runtime.

## Development

Requires Node.js 24+ and Python 3.

```sh
npm test
```

Tests cover normalization, fuzzy scoring/ranking, history updates and seeding, and the extraction script against a temporary SQLite database. The plugin itself is loaded by OpenCode Desktop directly from source (TypeScript is stripped by the app).

## Project layout

```text
plugin.toml               Desktop GUI plugin manifest
init.ts                   Window half: command, menu item, dialog UI, capture, seed loading
history.ts                Pure fuzzy search and history helpers
scripts/extract-history.py  One-time importer for existing Desktop prompt history
test/                     Node test suite (node:test)
```

## License

MIT
