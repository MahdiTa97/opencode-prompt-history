import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"

const pluginMock = `export default { defineWindow(fn) { return { __window: fn } } }`
const uiMock = `
const make = (type) => (...args) => {
  const props = args.length && args[0] && typeof args[0] === "object" && !Array.isArray(args[0]) && !args[0].__node ? args.shift() : {}
  const children = args.flat().filter((x) => x !== undefined && x !== null && x !== false)
  return { __node: type, props, children: children.map((c) => (typeof c === "string" ? { __node: "raw", text: c } : c)) }
}
const ui = {}
for (const name of ["frame", "row", "col", "box", "text", "button", "field", "virtualList", "surface", "spacer", "divider", "icon"]) ui[name] = make(name)
export default ui
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@opencode/plugin") return { url: "mock:plugin", shortCircuit: true }
    if (specifier === "@opencode/ui") return { url: "mock:ui", shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === "mock:plugin") return { format: "module", source: pluginMock, shortCircuit: true }
    if (url === "mock:ui") return { format: "module", source: uiMock, shortCircuit: true }
    return next(url, context)
  },
})

class Signal {
  private callbacks: Array<(...args: any[]) => void> = []
  private version = 0

  Connect(callback: (...args: any[]) => void) {
    this.callbacks.push(callback)
    return { Disconnect() {} }
  }

  Once(callback: (...args: any[]) => void) {
    this.callbacks.push(callback)
  }

  Fire(...args: any[]) {
    this.version++
    for (const callback of this.callbacks.slice()) callback(...args)
  }

  Version() {
    return this.version
  }
}

function createEditor() {
  const Changed = new Signal()
  const Submitted = new Signal()
  const FocusChanged = new Signal()
  const KeyPressed = new Signal()
  let text = ""
  let focused = false
  return {
    Changed,
    Submitted,
    FocusChanged,
    KeyPressed,
    Text: () => text,
    SetText(value: string) {
      text = value
      Changed.Fire(value)
    },
    Version: () => 0,
    Focus() {
      focused = true
      FocusChanged.Fire(true)
    },
    Blur() {
      focused = false
      FocusChanged.Fire(false)
    },
    SelectAll() {},
    Focused: () => focused,
    Insert() {},
    Undo() {},
    Redo() {},
    Selection: () => ({ start: 0, stop: 0 }),
    SetSelection() {},
  }
}

async function mount(options: { seed?: unknown; initialHistory?: string[]; composerActive?: boolean; seedGate?: Promise<void> } = {}) {
  const seed = options.seed === undefined ? ["seed one", "seed two"] : options.seed
  const storeChanged = new Signal()
  let storeValue = options.initialHistory ? options.initialHistory.slice() : []
  const store = {
    Get: () => storeValue,
    Set: (value: string[]) => {
      storeValue = value
      storeChanged.Fire(value)
    },
    Version: () => storeChanged.Version(),
    Changed: storeChanged,
  }
  const storeNames: string[] = []
  const composer = {
    text: "",
    active: options.composerActive ?? true,
    TextChanged: new Signal(),
    Submitted: new Signal(),
    FocusChanged: new Signal(),
    Text() {
      return this.text
    },
    SetText(value: string) {
      this.text = value
      this.TextChanged.Fire(value)
    },
    InsertText(value: string) {
      this.text += value
    },
    Focus() {},
    Active() {
      return this.active
    },
  }
  const copied: string[] = []
  const toasts: string[] = []
  let opened: string | null = null
  let editor: ReturnType<typeof createEditor> | null = null
  const dialogs: Record<string, any> = {}
  const commands: any[] = []
  const menuItems: any[] = []

  const services: Record<string, any> = {
    Store: {
      Value: (name: string, defaultValue: unknown) => {
        storeNames.push(name)
        return store
      },
    },
    Dialog: {
      Open: (id: string) => {
        opened = id
      },
      Close: () => {
        opened = null
      },
      IsOpen: () => opened !== null,
      AnyOpen: () => opened !== null,
    },
    Composer: composer,
    System: { CopyText: (text: string) => copied.push(text) },
    Toast: {
      Success: (text: string) => toasts.push(text),
      Info() {},
      Error() {},
    },
    App: {
      ReadDataFileAsync: async (name: string) => {
        if (name !== "seed.json") return null
        if (options.seedGate) await options.seedGate
        if (seed === null) return null
        return typeof seed === "string" ? seed : JSON.stringify(seed)
      },
    },
  }

  const ctx = {
    GetService: (name: string) => services[name],
    CreateSignal: () => new Signal(),
    CreateEditor: () => {
      editor = createEditor()
      return editor
    },
    AddDialog: (spec: any) => {
      dialogs[spec.id] = spec
    },
    AddCommand: (spec: any) => commands.push(spec),
    AddMenuItem: (spec: any) => menuItems.push(spec),
  }

  const controller = new AbortController()
  const previousTask = (globalThis as any).task
  ;(globalThis as any).task = {
    signal: controller.signal,
    spawn(fn: () => Promise<unknown>) {
      const promise = fn()
      if (promise && typeof promise.catch === "function") {
        promise.catch((error: unknown) => console.error("spawn error", error))
      }
      return promise
    },
  }

  const plugin = (await import("../init.ts")).default as any
  const result = plugin.__window(ctx)
  ;(globalThis as any).task = previousTask
  await new Promise((resolve) => setImmediate(resolve))

  const memo = new Map<string, { version: unknown; node: unknown }>()
  const view = {
    Memo: (key: string, version: unknown, build: () => unknown) => {
      const cached = memo.get(key)
      if (cached && cached.version === version) return cached.node
      const node = build()
      memo.set(key, { version, node })
      return node
    },
    Handler: (callback: (...args: any[]) => unknown) => callback,
  }

  return {
    storeNames,
    store: () => storeValue,
    composer,
    copied,
    toasts,
    opened: () => opened,
    editor: () => editor!,
    dialogs,
    commands,
    menuItems,
    renderDialog: (id = "prompts") => dialogs[id].render(view, {}),
    abort: () => controller.abort(),
    result,
  }
}

function find(node: any, predicate: (node: any) => boolean, out: any[] = []): any[] {
  if (!node || typeof node !== "object") return out
  if (predicate(node)) out.push(node)
  for (const child of node.children || []) find(child, predicate, out)
  return out
}

test("manifest declares the store the plugin uses", async () => {
  const m = await mount()
  const manifest = readFileSync(new URL("../plugin.toml", import.meta.url), "utf8")
  const store = manifest.match(/\[\[stores\]\][\s\S]*?name\s*=\s*"([^"]+)"/)
  assert.ok(store, "plugin.toml should declare a store")
  assert.deepEqual(m.storeNames, ["prompts"])
  assert.equal(store[1], m.storeNames[0])
})

test("loads the seed, registers command and menu, and filters and inserts prompts", async () => {
  const m = await mount()
  assert.deepEqual(m.store(), ["seed one", "seed two"])
  assert.ok(m.commands.some((command) => command.id === "prompts" && command.slash?.name === "prompts"))
  assert.ok(m.menuItems.some((item) => item.menu === "composer.add"))

  m.commands[0].run("")
  assert.equal(m.opened(), "prompts")
  assert.equal(m.editor().Text(), "")

  const tree = m.renderDialog()
  const list = find(tree, (node) => node.__node === "virtualList")[0]
  assert.equal(list.props.count, 2)

  m.editor().SetText("two")
  assert.equal(find(m.renderDialog(), (node) => node.__node === "virtualList")[0].props.count, 1)

  const buttons = find(m.renderDialog(), (node) => node.__node === "button")
  const copy = buttons.find((button) => button.props.text === "Copy")
  const insert = buttons.find((button) => button.props.text === "Insert into composer")
  assert.ok(copy && insert)

  copy.props.onPress()
  assert.deepEqual(m.copied, ["seed two"])

  insert.props.onPress()
  assert.equal(m.composer.text, "seed two")
  assert.equal(m.opened(), null)

  m.commands[0].run("")
  m.editor().SetText("")
  m.editor().KeyPressed.Fire("ArrowDown")
  const afterArrow = m.renderDialog()
  const fieldAfter = find(afterArrow, (node) => node.__node === "field")[0]
  fieldAfter.props.onSubmit({ text: "" })
  assert.equal(m.composer.text, "seed one")
})

test("captures submitted prompts and skips the /prompts command", async () => {
  const m = await mount({ seed: [] })
  m.composer.SetText("hello new prompt")
  m.composer.Submitted.Fire({ mode: "default" })
  assert.deepEqual(m.store(), ["hello new prompt"])

  m.composer.SetText("/prompts hello")
  m.composer.Submitted.Fire({ mode: "default" })
  assert.deepEqual(m.store(), ["hello new prompt"])
})

test("does not record a draft typed in one composer after focus moves away", async () => {
  const m = await mount({ seed: [] })
  m.composer.SetText("draft from another session")
  m.composer.FocusChanged.Fire(false)
  m.composer.text = ""
  m.composer.Submitted.Fire({ mode: "default" })
  assert.deepEqual(m.store(), [])
})

test("does not record text that was deleted before an empty submission", async () => {
  const m = await mount({ seed: ["older"] })
  m.composer.SetText("deleted draft")
  m.composer.SetText("")
  m.composer.text = ""
  await Promise.resolve()
  m.composer.Submitted.Fire({ mode: "default" })
  assert.deepEqual(m.store(), ["older"])
})

test("search field uses a valid search icon and toggles clearable with text", async () => {
  const m = await mount()
  m.commands[0].run("")
  let field = find(m.renderDialog(), (node) => node.__node === "field")[0]
  assert.equal(field.props.icon, "magnifying-glass")
  assert.equal(field.props.clearable, false)

  m.editor().SetText("abc")
  field = find(m.renderDialog(), (node) => node.__node === "field")[0]
  assert.equal(field.props.clearable, true)
})

test("insert button disabled state follows composer availability", async () => {
  const m = await mount({ composerActive: true })
  m.commands[0].run("")
  let insert = find(
    m.renderDialog(),
    (node) => node.__node === "button" && node.props.key === "insert",
  )[0]
  assert.equal(insert.props.disabled, false)

  m.composer.active = false
  insert = find(
    m.renderDialog(),
    (node) => node.__node === "button" && node.props.key === "insert",
  )[0]
  assert.equal(insert.props.disabled, true)
})

test("does not merge the seed after the plugin task is aborted", async () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const m = await mount({ seed: ["late seed"], seedGate: gate })
  m.abort()
  release()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(m.store(), [])
})

test("dialog body has inner padding", async () => {
  const m = await mount()
  m.commands[0].run("")
  assert.equal(m.renderDialog().props.pad, 16)
})

test("results list is constrained to its pane so it can scroll", async () => {
  const m = await mount()
  m.commands[0].run("")
  const list = find(m.renderDialog(), (node) => node.__node === "virtualList")[0]
  assert.equal(list.props.w, "full")
  assert.equal(list.props.h, "full")
})
