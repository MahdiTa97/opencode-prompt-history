# Prompt History Desktop Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give OpenCode Desktop users fuzzy-searchable prompt history with full-text preview, clipboard copy, and one-click insertion into the composer.

**Architecture:** A local OpenCode Desktop GUI plugin (`plugin.toml` + `init.ts`) owns a persistent `history` store of prompt strings (newest last, cap 200), captures new submissions from the composer signals, and imports the existing Desktop prompt history from a locally generated `seed.json` in the plugin data dir (never committed). Pure matching/history operations live in `history.ts` and are unit-tested with Node's test runner; the plugin file is thin UI glue around the documented GUI plugin API.

**Tech Stack:** TypeScript run natively by Node 24 (`node --test`), OpenCode Desktop GUI plugin API contract 1.22 (`@opencode/plugin`, `@opencode/ui`), Python 3 `sqlite3` for the one-time extractor.

**Spec:** User request: repo under `projects/gh` (publishable), fuzzy search, full prompt text display, copy to clipboard, click to insert into composer textarea. Existing history comes from Desktop's `opencode.global.dat:prompt-history.v1` document (200 typical entries); repo must not contain personal prompt text.

## Global Constraints

- Repository lives at `/work/gh/opencode-prompt-history` (= `~/projects/gh/opencode-prompt-history`); never push/publish without asking.
- Do not commit personal prompt history. `seed.json` is generated at runtime into the plugin data dir (`<data>/plugin-data/prompt-history/seed.json`) and is never in the repo.
- No runtime npm dependencies. Node >= 24 for tests; desktop strips types at plugin load. Files stay ES2021-compatible, no enums/namespaces.
- Plugin manifest: `id = "prompt-history"`, `contract = "1.22"`, `entry = "init.ts"`, `[[stores]] name = "history"`.
- History stored oldest→newest, max 200 entries; `searchHistory` returns newest-first; duplicate submissions move to the newest end.
- No capabilities required (`System.CopyText`, `Composer`, `Store`, `App.ReadDataFileAsync` need none).
- TDD: every behavior gets a failing test first; commit after each task; work on `feat/prompt-history`, not `main`.

## Review Focus

- Fuzzy search with mixed Persian/Arabic characters (`ي`/`ی`, `ك`/`ک`), ZWNJ, diacritics, digits, multiple whitespace tokens, and case differences.
- Submitting a duplicate prompt, whitespace-only prompt, prompt with leading/trailing spaces, and very long multi-line prompt (4473 chars observed) without corruption.
- Seeding when the Store already has newer captured prompts; repeated startup merging must not reorder or lose newer entries.
- Composer submit ordering: text may be cleared before `Composer.Submitted` runs; capture must fall back to last non-empty `TextChanged` text.
- Dialog keyboard/mouse edge cases: empty results, selected index after filtering shrinks, copy/insert with no selection, composer inactive, long preview scrolling.

---

### Task 1: Core history helpers and tests

**Files:**
- Create: `package.json`, `.gitignore`, `history.ts`, `test/history.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `normalize(text: string): string`
  - `fuzzyScore(query: string, text: string): number | null`
  - `searchHistory(history: string[], query: string): string[]`
  - `addHistoryEntry(history: string[], text: string, limit?: number): string[]`
  - `mergeSeed(existing: string[], seed: string[], limit?: number): string[]`
  - `parseSeed(raw: string): string[]`
  - `oneLine(text: string): string`

- [ ] **Step 1: Write failing tests** in `test/history.test.ts` (node:test + node:assert/strict):
  - `normalize("  سلام   دنیا  ") === "سلام دنیا"`; `normalize("می‌خواهم") === "میخواهم"`; `normalize("كَتَبَ") === "کتب"`; `normalize("۱۲۳") === "123"`; `normalize("Hello\t\nWorld") === "hello world"`.
  - `fuzzyScore("", "anything") === 0`; `fuzzyScore("abc", "abc") > 0`; `fuzzyScore("abc", "zzz") === null`; `fuzzyScore("دنیا", "سلام دنيا") > 0`; `fuzzyScore("foo bar", "foo only") === null`; `fuzzyScore("foo bar", "bar then foo") > 0`; `fuzzyScore("abc", "abc xxx") > fuzzyScore("abc", "xxx abc")`; `fuzzyScore("abc", "abc") > fuzzyScore("abc", "axbxc")`.
  - `searchHistory(["alpha", "beta alpha", "gamma"], "")` deep-equals `["gamma", "beta alpha", "alpha"]`; query `"alpha"` includes the two alpha entries, excludes `"gamma"`; Persian query `"دنيا"` matches `"سلام دنیا"`; multi-token `"alpha beta"` only matches `"alpha beta"`; equal-score recency: `searchHistory(["foo one", "foo two"], "foo")` deep-equals `["foo two", "foo one"]`.
  - `addHistoryEntry`: appends, does not mutate input, moves duplicate to end, ignores whitespace-only, caps at limit keeping newest, preserves exact multi-line text, limit default 200.
  - `mergeSeed`: `mergeSeed(["new1","new2"], ["old1","new1","old2"], 3)` deep-equals `["old2","new1","new2"]`; `mergeSeed([], ["a","b"])` deep-equals `["a","b"]`; caps to limit keeping newer existing entries.
  - `parseSeed`: parses JSON string array; returns `[]` for invalid JSON/shape; flattens `{normal:[{text}]}` legacy shape to `string[]` if supplied.
  - `oneLine(" a\n b  c ") === "a b c"`.
- [ ] **Step 2: Run `node --test test/*.test.ts`** and verify it fails because `history.ts` is missing.
- [ ] **Step 3: Implement minimal `history.ts`** with those exports; `package.json` has `"type":"module"` and `"test":"node --test test/*.test.ts"`. Fuzzy algorithm: normalize; split query on whitespace; every token must be greedy subsequence; per token score matched chars (+1) + consecutive bonus (+4) + word-start bonus (+4) + start-of-text bonus (+4), plus small exact-substring bonus; `searchHistory` iterates newest→oldest and sorts score desc (stable keeps recency on ties).
- [ ] **Step 4: Run `node --test test/*.test.ts`** and verify all pass.
- [ ] **Step 5: Commit** (`feat: add fuzzy prompt history helpers`).

### Task 2: History extraction script

**Files:**
- Create: `scripts/extract-history.py`, `test/extract.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces CLI `python3 scripts/extract-history.py [--db PATH] [--out PATH] [--stdout]`:
  - Auto-detects DB candidates (`~/.local/share/rune-opencode.stable/opencode.sqlite`, `~/.local/share/opencode/opencode.sqlite`, `$XDG_DATA_HOME/opencode/opencode.sqlite`); default output `<data-dir>/plugin-data/prompt-history/seed.json` where `<data-dir>` is the DB directory.
  - Reads `document.value` for key `opencode.global.dat:prompt-history.v1` using SQLite read-only URI; extracts `normal[].text` chronological string array; writes JSON array with `ensure_ascii=False`; prints a short summary to stderr/stdout; exits non-zero with clear message when DB/key missing. `--stdout` prints JSON only (no summary pollution).

- [ ] **Step 1: Write failing test** `test/extract.test.ts`: build a temp SQLite DB with `document(key,value)`, insert fixture `{"normal":[{"text":"سلام"},{"text":"second\nline"}],"shell":[]}`; spawn `python3 scripts/extract-history.py --db <db> --out <out>`; assert exit 0 and output `["سلام","second\nline"]` parses to `["سلام","second\nline"]`; missing key exits non-zero.
- [ ] **Step 2: Run test** and verify it fails (script missing).
- [ ] **Step 3: Implement `scripts/extract-history.py`** with `argparse`, `sqlite3`, pathlib, actionable errors.
- [ ] **Step 4: Run full test suite** (`node --test test/*.test.ts`) and verify pass.
- [ ] **Step 5: Commit** (`feat: add desktop prompt history extractor`).

### Task 3: Desktop GUI plugin

**Files:**
- Create: `plugin.toml`, `init.ts`

**Interfaces:**
- Consumes: all Task 1 helpers; `seed.json` format from Task 2.
- Produces: plugin manifest + window half registering command `prompts` (`slash: {name:"prompts"}`, optional input prefill), menu item in `composer.add` (`Prompt history…`), and dialog `prompts`:
  - Services: `Store.Value<string[]>("prompts", [])` store `history`; declare `[[stores]] name="history"` in plugin.toml.
  - `App.ReadDataFileAsync("seed.json")` → `parseSeed` → `mergeSeed(store.Get(), seed)` → `store.Set`, guard errors.
  - Subscribe `Composer.TextChanged` (remember last non-empty text), `Composer.Submitted` (skip `/prompts` command text; use `Composer.Text()` if non-empty else last remembered; `store.Set(addHistoryEntry(store.Get(), text, 200))`), `store.Changed` → local signal `changed.Fire()`.
  - Dialog render: `ui.frame` column (`w:"full", h:"full", px:16, py:14, gap:10, fill:"bg-base"`); search `ui.field` with `editor = ctx.CreateEditor("")`, icon `"search"`, placeholder `"Search prompts (fuzzy)…"`, clearable, keys `["ArrowUp","ArrowDown"]`, `onSubmit` inserts selected; result count + `ui.virtualList` in a fixed-height scrolling frame (`h: 200`, row buttons/click selects, truncated `oneLine` label, selected fill `surface-selected`); preview scrolling frame (`grow:1, minH:0, scrollY:true`) with selectable full text; footer with hints, `Copy` button (`System.CopyText`, `Toast.Success("Copied prompt")`, keep dialog open, refocus search), `Insert into composer` primary button (`Composer.SetText`, `Composer.Focus`, `Dialog.Close`; disabled when `!Composer.Active()`).
  - Editor signals: `Changed` updates query + resets selection + `changed.Fire()`; `KeyPressed` Up/Down moves selection clamped, `changed.Fire()`; dialog `render` uses `view.Memo("body", changed.Version(), ...)`; selection helper handles empty results; clamp active index.
  - `view.Handler` wraps all UI callbacks; `task.spawn` for async seed; no `noImplicitAny` issues; explicit types or inferred.
- [ ] **Step 1:** Write `plugin.toml` + `init.ts`; run `node --check` after type-stripping? Verify by creating a tiny mock smoke test if feasible (import mock `@opencode/plugin`/`@opencode/ui` via node `--experimental-loader` is overkill; at minimum `node --experimental-strip-types --check init.ts` or `npx tsc --noEmit` not installed; use `node --check` on stripped copy via `node --experimental-strip-types -e` import? Keep glue thin and rely on documented API).
- [ ] **Step 2:** Verify all pure logic tests still pass (`node --test test/*.test.ts`).
- [ ] **Step 3: Commit** (`feat: add desktop prompt history plugin UI`).

### Task 4: Installation, local seed, docs and verification

**Files:**
- Create: `README.md`, `LICENSE`, `test/fixtures` if needed; modify `.gitignore` to include `.superpowers/`, `seed.json`, `__pycache__/`.
- External (not in repo): symlink `~/.config/opencode/plugins/prompt-history` → `/work/gh/opencode-prompt-history`; generated `<data>/plugin-data/prompt-history/seed.json`.

**Steps:**
- [ ] Run `python3 scripts/extract-history.py` to seed user's 200 existing Desktop prompts into plugin data dir; verify count and newline-safe JSON; ensure no prompt text enters repo (`git status` clean).
- [ ] Create plugin symlink and verify Desktop discovers it (check `~/.local/share/rune-opencode.stable/plugin-data` or logs; tell user to approve in Settings > Extensions > Plugins if not auto-approved).
- [ ] Write README with install (symlink or clone into plugins dir; npm publish not needed), seed import, usage (`/prompts`, composer menu, keyboard navigation, Copy, Insert), privacy note, development tests; choose MIT license (repo publishable).
- [ ] Run full test suite; `git status`; commit (`docs: add installation and usage guide`).
