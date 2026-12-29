import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const script = fileURLToPath(new URL("../scripts/extract-history.py", import.meta.url))
const KEY = "opencode.global.dat:prompt-history.v1"

function makeDb(path: string, value: string | null) {
  const py = `
import sqlite3, sys
con = sqlite3.connect(sys.argv[1])
con.execute("create table document(key text primary key, value text not null)")
if sys.argv[2] != "__NONE__":
    con.execute("insert into document values (?, ?)", (sys.argv[3], sys.argv[2]))
con.commit()
`
  const args = ["-c", py, path, value === null ? "__NONE__" : value, KEY]
  const result = spawnSync("python3", args, { encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
}

test("extract-history writes normal prompt texts as a JSON string array", () => {
  const dir = mkdtempSync(join(tmpdir(), "prompt-history-extract-"))
  try {
    const db = join(dir, "data", "opencode.sqlite")
    const out = join(dir, "out", "seed.json")
    const value = JSON.stringify({
      normal: [{ text: "سلام", pills: [] }, { text: "second\nline", pills: [] }],
      shell: [{ text: "ignored", pills: [] }],
    })
    mkdirSync(join(dir, "data"), { recursive: true })
    makeDb(db, value)
    const result = spawnSync("python3", [script, "--db", db, "--out", out], { encoding: "utf8" })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(existsSync(out))
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), ["سلام", "second\nline"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("extract-history --stdout prints only the JSON array", () => {
  const dir = mkdtempSync(join(tmpdir(), "prompt-history-extract-"))
  try {
    const db = join(dir, "opencode.sqlite")
    makeDb(db, JSON.stringify({ normal: [{ text: "only" }], shell: [] }))
    const result = spawnSync("python3", [script, "--db", db, "--stdout"], { encoding: "utf8" })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), ["only"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("extract-history fails clearly when the history key is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "prompt-history-extract-"))
  try {
    const db = join(dir, "opencode.sqlite")
    makeDb(db, null)
    const result = spawnSync("python3", [script, "--db", db, "--stdout"], { encoding: "utf8" })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /prompt-history|not found/i)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("extract-history defaults its output beside the database in plugin-data", () => {
  const dir = mkdtempSync(join(tmpdir(), "prompt-history-extract-"))
  try {
    const db = join(dir, "opencode.sqlite")
    makeDb(db, JSON.stringify({ normal: [{ text: "default path" }], shell: [] }))
    const result = spawnSync("python3", [script, "--db", db], { encoding: "utf8" })
    assert.equal(result.status, 0, result.stderr)
    const out = join(dir, "plugin-data", "prompt-history", "seed.json")
    assert.ok(existsSync(out), `expected ${out} to exist`)
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), ["default path"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
