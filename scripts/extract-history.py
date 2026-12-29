#!/usr/bin/env python3
"""Import existing OpenCode Desktop prompt history into the plugin's seed file.

Reads the desktop client's SQLite document store (read-only) and writes the
"normal" prompt texts as a JSON string array to the plugin data directory.
Personal prompts stay local; the seed file is outside the git repository.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from pathlib import Path
from urllib.parse import quote

HISTORY_KEY = "opencode.global.dat:prompt-history.v1"
PLUGIN_ID = "prompt-history"
SEED_NAME = "seed.json"


def default_db_candidates() -> list[Path]:
    home = Path.home()
    candidates: list[Path] = []
    data_home = os.environ.get("XDG_DATA_HOME")
    if data_home:
        candidates.append(Path(data_home) / "opencode" / "opencode.sqlite")
    share = home / ".local" / "share"
    # Rune / OpenCode Desktop stable and preview installs.
    candidates.extend(sorted(share.glob("rune-opencode*/opencode.sqlite")))
    candidates.append(share / "opencode" / "opencode.sqlite")
    candidates.append(share / "ai.opencode.desktop" / "opencode.sqlite")
    return candidates


def find_database(explicit: str | None) -> Path:
    if explicit:
        path = Path(explicit).expanduser()
        if not path.is_file():
            raise SystemExit(f"error: database not found: {path}")
        return path
    for candidate in default_db_candidates():
        if candidate.is_file():
            return candidate
    lines = "\n".join(f"  - {c}" for c in default_db_candidates())
    raise SystemExit(
        "error: could not find the OpenCode Desktop database. Pass --db PATH.\n"
        f"Checked:\n{lines}"
    )


def read_history(db_path: Path) -> list[str]:
    uri = f"file:{quote(str(db_path.resolve()))}?mode=ro"
    try:
        con = sqlite3.connect(uri, uri=True, timeout=5)
    except sqlite3.Error as exc:
        raise SystemExit(f"error: could not open {db_path}: {exc}") from exc
    try:
        row = con.execute(
            "select value from document where key = ?", (HISTORY_KEY,)
        ).fetchone()
    except sqlite3.Error as exc:
        raise SystemExit(
            f"error: could not read prompt history from {db_path}: {exc}"
        ) from exc
    finally:
        con.close()

    if row is None or row[0] is None:
        raise SystemExit(
            f"error: prompt history key {HISTORY_KEY!r} not found in {db_path}"
        )

    try:
        document = json.loads(row[0])
    except json.JSONDecodeError as exc:
        raise SystemExit(f"error: prompt history is not valid JSON: {exc}") from exc

    normal = document.get("normal") if isinstance(document, dict) else None
    if not isinstance(normal, list):
        raise SystemExit("error: prompt history document has no 'normal' list")

    texts: list[str] = []
    for entry in normal:
        text = entry.get("text") if isinstance(entry, dict) else entry
        if isinstance(text, str) and text.strip():
            texts.append(text)
    return texts


def default_out_path(db_path: Path) -> Path:
    # App.PluginDataDir() is <data>/plugin-data/<plugin id>, where <data> is
    # the directory holding the desktop client's opencode.sqlite.
    return db_path.resolve().parent / "plugin-data" / PLUGIN_ID / SEED_NAME


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", help="path to the desktop opencode.sqlite database")
    parser.add_argument(
        "--out",
        help="output seed.json path (default: <data>/plugin-data/prompt-history/seed.json)",
    )
    parser.add_argument(
        "--stdout", action="store_true", help="print the JSON array instead of writing a file"
    )
    args = parser.parse_args(argv)

    db_path = find_database(args.db)
    texts = read_history(db_path)
    payload = json.dumps(texts, ensure_ascii=False)

    if args.stdout:
        print(payload)
        return 0

    out_path = Path(args.out).expanduser() if args.out else default_out_path(db_path)
    try:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(payload + "\n", encoding="utf-8")
    except OSError as exc:
        raise SystemExit(f"error: could not write {out_path}: {exc}") from exc

    print(f"Wrote {len(texts)} prompts to {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
