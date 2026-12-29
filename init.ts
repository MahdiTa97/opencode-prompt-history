import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import {
  addHistoryEntry,
  DEFAULT_LIMIT,
  mergeSeed,
  oneLine,
  parseSeed,
  searchHistory,
} from "./history.ts"

const DIALOG_ID = "prompts"
const SEED_FILE = "seed.json"

export default plugin.defineWindow((ctx) => {
  const Store = ctx.GetService("Store")
  const Dialog = ctx.GetService("Dialog")
  const Composer = ctx.GetService("Composer")
  const System = ctx.GetService("System")
  const Toast = ctx.GetService("Toast")
  const App = ctx.GetService("App")

  const history = Store.Value<string[]>("prompts", [])
  const changed = ctx.CreateSignal()
  const editor = ctx.CreateEditor("")

  let query = ""
  let selected = 0
  let lastComposerText = ""

  history.Changed.Connect(() => changed.Fire())

  const results = () => searchHistory(history.Get(), query)

  const activeIndex = (list: string[]) =>
    list.length === 0 ? -1 : Math.min(Math.max(selected, 0), list.length - 1)

  const activeText = (): string | null => {
    const list = results()
    const index = activeIndex(list)
    return index >= 0 ? list[index] : null
  }

  const select = (index: number) => {
    const list = results()
    if (list.length === 0) {
      selected = 0
      return
    }
    selected = Math.min(Math.max(index, 0), list.length - 1)
    changed.Fire()
  }

  const move = (delta: number) => {
    const list = results()
    if (list.length === 0) return
    select(activeIndex(list) + delta)
  }

  const copySelected = () => {
    const text = activeText()
    if (!text) return
    System.CopyText(text)
    Toast.Success("Copied prompt to clipboard")
    editor.Focus()
  }

  const insertSelected = () => {
    const text = activeText()
    if (!text || !Composer.Active()) return
    Composer.SetText(text)
    Composer.Focus()
    Dialog.Close()
  }

  const open = (initialQuery = "") => {
    query = initialQuery
    editor.SetText(initialQuery)
    selected = 0
    changed.Fire()
    Dialog.Open(DIALOG_ID)
    editor.Focus()
  }

  editor.Changed.Connect((text) => {
    query = text
    selected = 0
    changed.Fire()
  })

  editor.KeyPressed.Connect((key) => {
    if (key === "ArrowDown") move(1)
    else if (key === "ArrowUp") move(-1)
  })

  Composer.TextChanged.Connect((text) => {
    if (text.trim()) {
      lastComposerText = text
      return
    }
    const stale = lastComposerText
    Promise.resolve().then(() => {
      if (lastComposerText === stale) lastComposerText = ""
    })
  })

  Composer.FocusChanged.Connect((focused) => {
    if (!focused) lastComposerText = ""
  })

  Composer.Submitted.Connect(() => {
    const current = Composer.Text()
    const text = current.trim() ? current : lastComposerText
    lastComposerText = ""
    if (!text.trim()) return
    if (/^\/prompts(?:\s|$)/.test(text.trim())) return
    history.Set(addHistoryEntry(history.Get(), text, DEFAULT_LIMIT))
  })

  task.spawn(async () => {
    const signal = task.signal
    try {
      const raw = await App.ReadDataFileAsync(SEED_FILE)
      if (signal.aborted) return
      const seed = raw ? parseSeed(raw) : []
      if (seed.length > 0) {
        history.Set(mergeSeed(history.Get(), seed, DEFAULT_LIMIT))
      }
    } catch (error) {
      console.log("[prompt-history] could not load seed.json", error)
    }
  })

  const renderRow = (view: any, text: string, isActive: boolean, index: number) =>
    ui.row(
      {
        w: "full",
        px: 12,
        py: 6,
        gap: 8,
        align: "center",
        fill: isActive ? "surface-selected" : undefined,
        cursor: "pointer",
        onPress: view.Handler(() => {
          select(index)
          editor.Focus()
        }),
      },
      [
        ui.text(oneLine(text), {
          grow: 1,
          truncate: true,
          size: 13,
          color: isActive ? "text-base" : "text-weak",
        }),
      ],
    )

  ctx.AddDialog({
    id: DIALOG_ID,
    title: "Prompt history",
    size: "large",
    render: (view) =>
      view.Memo("body", `${changed.Version()}:${Composer.Active()}`, () => {
        const list = results()
        const index = activeIndex(list)
        const selectedText = index >= 0 ? list[index] : null
        const total = history.Get().length

        return ui.frame(
          { direction: "col", w: "full", h: "full", gap: 10, pad: 16, fill: "bg-base" },
          [
            ui.field({
              key: "search",
              editor,
              w: "full",
              icon: "magnifying-glass",
              placeholder: "Search prompts (fuzzy)…",
              clearable: editor.Text() !== "",
              keys: ["ArrowUp", "ArrowDown"],
              onSubmit: view.Handler(() => insertSelected()),
            }),
            ui.frame(
              {
                key: "list-pane",
                w: "full",
                h: 190,
                shrink: true,
                fill: "surface-1",
                border: "border-weak",
                borderWidth: 1,
                radius: 8,
                clip: true,
              },
              list.length === 0
                ? [
                    ui.frame({ w: "full", h: "full", center: true, pad: 12 }, [
                      ui.text(
                        total === 0
                          ? "No prompt history yet. Submitted prompts appear here."
                          : "No prompts match your search.",
                        { color: "text-weak", size: 13 },
                      ),
                    ]),
                  ]
                : [
                    ui.virtualList({
                      key: "results",
                      w: "full",
                      h: "full",
                      count: list.length,
                      estimatedRowHeight: 34,
                      version: `${changed.Version()}:${list.length}:${index}`,
                      scrollToIndex: index >= 0 ? index : undefined,
                      gap: 2,
                      renderRow: (rowIndex) =>
                        renderRow(view, list[rowIndex], rowIndex === index, rowIndex),
                    }),
                  ],
            ),
            ui.frame(
              {
                key: "preview",
                w: "full",
                grow: 1,
                shrink: true,
                minH: 0,
                scrollY: true,
                fill: "surface-1",
                border: "border-weak",
                borderWidth: 1,
                radius: 8,
                pad: 12,
              },
              selectedText !== null
                ? [ui.text(selectedText, { selectable: true, wrap: true, size: 13 })]
                : [
                    ui.text("Select a prompt to preview its full text.", {
                      color: "text-weak",
                      size: 13,
                    }),
                  ],
            ),
            ui.row({ key: "footer", w: "full", align: "center", gap: 8, shrink: true }, [
              ui.text(
                list.length === 0
                  ? "↑↓ navigate · Enter insert · Esc close"
                  : `${list.length === total ? `${total} prompts` : `${list.length} of ${total} prompts`} · ↑↓ navigate · Enter insert`,
                { grow: 1, truncate: true, size: 12, color: "text-weaker" },
              ),
              ui.button({
                key: "copy",
                text: "Copy",
                variant: "neutral",
                size: "normal",
                disabled: selectedText === null,
                onPress: view.Handler(() => copySelected()),
              }),
              ui.button({
                key: "insert",
                text: "Insert into composer",
                variant: "primary",
                size: "normal",
                disabled: selectedText === null || !Composer.Active(),
                onPress: view.Handler(() => insertSelected()),
              }),
            ]),
          ],
        )
      }),
  })

  ctx.AddCommand({
    id: "prompts",
    title: "Prompt history",
    description: "Search previous prompts, copy one, or insert it into the composer",
    keywords: "history prompt clipboard search paste insert",
    slash: { name: "prompts", arguments: true },
    run: (input?: string) => open(input ?? ""),
  })

  ctx.AddMenuItem({
    id: "prompts-menu",
    menu: "composer.add",
    title: "Prompt history",
    order: 20,
    run: () => open(),
  })
})
