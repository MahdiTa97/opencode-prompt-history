export const DEFAULT_LIMIT = 200

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\u064A/g, "\u06CC")
    .replace(/\u0649/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/\u0629/g, "\u0647")
    .replace(/\s+/g, " ")
    .trim()
}

function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch)
}

function tokenScore(token: string, text: string): number | null {
  let score = 0
  let searchFrom = 0
  let previous = -2

  for (const ch of token) {
    const index = text.indexOf(ch, searchFrom)
    if (index === -1) return null
    score += 1
    if (index === previous + 1) score += 4
    else if (index === 0 || !isWordChar(text[index - 1])) score += 4
    if (index === 0) score += 4
    previous = index
    searchFrom = index + 1
  }

  if (text.includes(token)) score += 2
  return score
}

export function fuzzyScore(query: string, text: string): number | null {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return 0
  const normalizedText = normalize(text)
  if (!normalizedText) return null

  let total = 0
  for (const token of normalizedQuery.split(" ")) {
    if (!token) continue
    const score = tokenScore(token, normalizedText)
    if (score === null) return null
    total += score
  }
  return total
}

export function searchHistory(history: string[], query: string): string[] {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return history.slice().reverse()

  const scored: { text: string; score: number; recency: number }[] = []
  for (let i = history.length - 1; i >= 0; i--) {
    const text = history[i]
    if (!text) continue
    const score = fuzzyScore(query, text)
    if (score === null) continue
    scored.push({ text, score, recency: scored.length })
  }
  scored.sort((a, b) => b.score - a.score || a.recency - b.recency)
  return scored.map((entry) => entry.text)
}

export function addHistoryEntry(history: string[], text: string, limit = DEFAULT_LIMIT): string[] {
  if (!text.trim()) return history.slice()
  const cap = Math.max(0, Math.trunc(limit))
  if (cap === 0) return []
  const next = history.filter((entry) => entry !== text)
  next.push(text)
  return next.length > cap ? next.slice(next.length - cap) : next
}

export function mergeSeed(existing: string[], seed: string[], limit = DEFAULT_LIMIT): string[] {
  const cap = Math.max(0, Math.trunc(limit))
  if (cap === 0) return []
  let merged: string[] = []
  for (const text of seed.slice(-cap)) {
    if (typeof text === "string" && text.trim()) merged = addHistoryEntry(merged, text, cap)
  }
  for (const text of existing) {
    if (typeof text === "string" && text.trim()) merged = addHistoryEntry(merged, text, cap)
  }
  return merged
}

export function parseSeed(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    }
    if (value && typeof value === "object" && Array.isArray((value as { normal?: unknown }).normal)) {
      const entries = (value as { normal: unknown[] }).normal
      const result: string[] = []
      for (const entry of entries) {
        if (typeof entry === "string" && entry.trim()) result.push(entry)
        else if (
          entry &&
          typeof entry === "object" &&
          typeof (entry as { text?: unknown }).text === "string" &&
          (entry as { text: string }).text.trim()
        ) {
          result.push((entry as { text: string }).text)
        }
      }
      return result
    }
  } catch {
    // fall through to empty
  }
  return []
}

export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}
