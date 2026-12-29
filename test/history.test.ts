import test from "node:test"
import assert from "node:assert/strict"
import {
  addHistoryEntry,
  fuzzyScore,
  mergeSeed,
  normalize,
  oneLine,
  parseSeed,
  searchHistory,
} from "../history.ts"

test("normalize folds Persian and Arabic text, removes joiners and diacritics, maps digits and whitespace", () => {
  assert.equal(normalize("  سلام   دنیا  "), "سلام دنیا")
  assert.equal(normalize("می‌خواهم"), "میخواهم")
  assert.equal(normalize("كَتَبَ"), "کتب")
  assert.equal(normalize("۱۲۳"), "123")
  assert.equal(normalize("Hello\t\nWorld"), "hello world")
})

test("normalize maps Arabic yeh and kaf to Persian forms", () => {
  assert.equal(normalize("علي"), "علی")
  assert.equal(normalize("كتاب"), "کتاب")
})

test("fuzzyScore treats an empty query as matching everything with score 0", () => {
  assert.equal(fuzzyScore("", "anything"), 0)
  assert.equal(fuzzyScore("   ", "anything"), 0)
})

test("fuzzyScore matches a subsequence and rejects a missing character", () => {
  assert.ok((fuzzyScore("abc", "abc") ?? -1) > 0)
  assert.equal(fuzzyScore("abc", "zzz"), null)
})

test("fuzzyScore normalizes Persian search terms against Arabic characters", () => {
  assert.ok((fuzzyScore("دنیا", "سلام دنيا") ?? -1) > 0)
})

test("fuzzyScore requires every whitespace-separated token in any order", () => {
  assert.equal(fuzzyScore("foo bar", "foo only"), null)
  assert.ok((fuzzyScore("foo bar", "bar then foo") ?? -1) > 0)
})

test("fuzzyScore prefers a match at the start of the text", () => {
  const atStart = fuzzyScore("abc", "abc xxx")!
  const later = fuzzyScore("abc", "xxx abc")!
  assert.ok(atStart > later)
})

test("fuzzyScore prefers consecutive matches over scattered matches", () => {
  const consecutive = fuzzyScore("abc", "abc")!
  const scattered = fuzzyScore("abc", "axbxc")!
  assert.ok(consecutive > scattered)
})

test("searchHistory returns newest first for an empty query", () => {
  assert.deepEqual(searchHistory(["alpha", "beta alpha", "gamma"], ""), [
    "gamma",
    "beta alpha",
    "alpha",
  ])
})

test("searchHistory filters by fuzzy match and preserves newest-first order on ties", () => {
  const history = ["alpha", "beta alpha", "gamma"]
  const results = searchHistory(history, "alpha")
  assert.ok(results.includes("alpha"))
  assert.ok(results.includes("beta alpha"))
  assert.ok(!results.includes("gamma"))
  assert.deepEqual(searchHistory(["foo one", "foo two"], "foo"), ["foo two", "foo one"])
})

test("searchHistory matches Persian text through normalization", () => {
  assert.deepEqual(searchHistory(["سلام دنیا", "خداحافظ"], "دنيا"), ["سلام دنیا"])
})

test("searchHistory requires all tokens to match", () => {
  assert.deepEqual(searchHistory(["alpha beta", "alpha", "beta"], "alpha beta"), ["alpha beta"])
})

test("addHistoryEntry appends without mutating, moves duplicates to the end, and ignores blank text", () => {
  const original = ["first"]
  const appended = addHistoryEntry(original, "second")
  assert.deepEqual(appended, ["first", "second"])
  assert.deepEqual(original, ["first"])
  assert.deepEqual(addHistoryEntry(["one", "two", "three"], "one"), ["two", "three", "one"])
  assert.deepEqual(addHistoryEntry(["one"], "  \n\t "), ["one"])
})

test("addHistoryEntry caps to the newest entries and preserves exact multiline text", () => {
  const text = "  line one\nline two  "
  const grown = addHistoryEntry(["a", "b", "c"], "d", 3)
  assert.deepEqual(grown, ["b", "c", "d"])
  assert.deepEqual(addHistoryEntry([], text), [text])
  const longHistory = Array.from({ length: 200 }, (_, i) => `p${i}`)
  const next = addHistoryEntry(longHistory, "fresh")
  assert.equal(next.length, 200)
  assert.equal(next[0], "p1")
  assert.equal(next.at(-1), "fresh")
})

test("mergeSeed keeps newer existing prompts above older seed prompts and caps at the limit", () => {
  assert.deepEqual(mergeSeed(["new1", "new2"], ["old1", "new1", "old2"], 3), [
    "old2",
    "new1",
    "new2",
  ])
  assert.deepEqual(mergeSeed([], ["a", "b"]), ["a", "b"])
  assert.deepEqual(mergeSeed(["new"], ["old1", "old2", "old3"], 2), ["old3", "new"])
})

test("parseSeed accepts string arrays and legacy normal text objects, rejecting bad input", () => {
  assert.deepEqual(parseSeed('["a","b"]'), ["a", "b"])
  assert.deepEqual(parseSeed('{"normal":[{"text":"a"},{"text":"b"}]}'), ["a", "b"])
  assert.deepEqual(parseSeed("not json"), [])
  assert.deepEqual(parseSeed('{"other":1}'), [])
})

test("oneLine collapses whitespace for list labels", () => {
  assert.equal(oneLine(" a\n b  c "), "a b c")
})

test("parseSeed drops blank and non-string entries from either format", () => {
  assert.deepEqual(parseSeed('[1, "a", " ", null, "b"]'), ["a", "b"])
  assert.deepEqual(
    parseSeed('{"normal":["a", {"text":"b"}, {"text":" "}, {"other":"c"}, 3, null]}'),
    ["a", "b"],
  )
})

test("addHistoryEntry and mergeSeed handle zero limits and duplicate seeds", () => {
  assert.deepEqual(addHistoryEntry(["a"], "b", 0), [])
  assert.deepEqual(mergeSeed(["a"], ["b", "a", "b"], 0), [])
  assert.deepEqual(mergeSeed(["new"], ["dup", "dup", "old"], 10), ["dup", "old", "new"])
})

test("normalize maps Arabic-Indic digits and strips tatweel", () => {
  assert.equal(normalize("١٢٣"), "123")
  assert.equal(normalize("ســـلام"), "سلام")
})
