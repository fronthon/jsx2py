// `npx jsx2py` in a project of its own: its components and
// pages written in Python beside them, a page importing a component of the
// project as Python, a `.py` already there kept unless --overwrite says, and
// what Python writes its own way: a switch, an async function and a try, a
// list's indexOf. And
// a project of JSX, as Create React App's, its `.js` of JSX and what they
// import converted, its tests and what nothing imports left as they are. Two
// files that would be one `.py` are left out.
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, describe, expect, it } from "vitest"

const cli = fileURLToPath(new URL("../bin/jsx2py.js", import.meta.url))
const project = mkdtempSync(join(tmpdir(), "jsx2py-convert-"))
const FILES: Record<string, string> = {
  "tsconfig.json": JSON.stringify({
    compilerOptions: { jsx: "react-jsx", strict: true, module: "esnext", moduleResolution: "bundler", target: "es2022", skipLibCheck: true, paths: { "@/*": ["./src/*"] } },
    include: ["src"],
  }),
  "src/components/team-card.tsx": `import { Button } from "@/components/ui/button"
import { StarIcon } from "lucide-react"

export function TeamCard({ name, onPick }: { name: string; onPick: (name: string) => void }) {
  return (
    <div className="card">
      <StarIcon />
      {name}
      <Button onClick={() => onPick(name)}>pick</Button>
    </div>
  )
}
`,
  "src/app/page.tsx": `import { TeamCard } from "@/components/team-card"

export default function Page() {
  return <main>{["one", "two"].map((name) => <TeamCard key={name} name={name} onPick={() => null} />)}</main>
}
`,
}

const JSX: Record<string, string> = {
  "cra/src/App.js": `import Card from './Card.jsx';
import { people } from './data.js';
import { useCount } from './hooks.js';

export default function App() {
  const [count, setCount] = useCount();

  return (
    <div>
      {people.map((person) => <Card key={person.id} person={person} />)}
      <button onClick={() => setCount(count + 1)}>{'Clicked ' + count}</button>
    </div>
  );
}
`,
  "cra/src/Card.jsx": "export default function Card({ person }) {\n  return <p>{person.name}</p>;\n}\n",
  "cra/src/data.js": "export const people = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Grace' }];\n",
  "cra/src/hooks.js": "import { useState } from 'react';\n\nexport function useCount() {\n  return useState(0);\n}\n",
  "cra/src/config.js": "export default { port: 3000 };\n",
  "cra/src/App.test.js": "import App from './App.js';\n\ntest('renders', () => render(<App />));\n",
}

for (const [path, text] of Object.entries({ ...FILES, ...JSX })) {
  mkdirSync(dirname(join(project, path)), { recursive: true })
  writeFileSync(join(project, path), text)
}
afterAll(() => rmSync(project, { recursive: true, force: true }))

const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: project, encoding: "utf8" })
const read = (path: string) => readFileSync(join(project, path), "utf8")

describe("npx jsx2py", () => {
  it("writes a folder's components and pages in Python beside them", () => {
    const { status, stdout } = run("src")

    expect([status, stdout.trim().split("\n").sort()]).toEqual([
      0,
      [
        "needs src/components/ui/button.py, which the project has not yet: npx reacthon-ui add button",
        "written src/app/page.py",
        "written src/components/team_card.py",
      ],
    ])
    expect(read("src/components/team_card.py")).toContain('from button import Button\n\n__js__ = {"lucide-react": ["StarIcon"]}')
    expect(read("src/app/page.py")).toContain("\nfrom team_card import TeamCard\n")
  })

  it("writes a folder of JSX's components and what they import, not its tests nor what nothing imports", () => {
    const { status, stdout } = run("cra")

    expect([status, stdout.trim().split("\n").sort()]).toEqual([
      0,
      ["written cra/src/App.py", "written cra/src/Card.py", "written cra/src/data.py", "written cra/src/hooks.py"],
    ])
    // What JavaScript does not type, as the project hands it: a person a dict.
    expect(read("cra/src/Card.py")).toBe('def Card(person=None, **_):\n    return t"<p>{person["name"]}</p>"\n')
    expect(read("cra/src/App.py")).toContain('from Card import Card\nfrom data import people\nfrom hooks import use_count\n')
    expect(read("cra/src/App.py")).toContain('{"Clicked " + str(count)}')
  })

  it("says nothing of a component's .py the project has", () => {
    mkdirSync(join(project, "src/components/ui"), { recursive: true })
    writeFileSync(join(project, "src/components/ui/button.py"), "def Button(**props):\n    return None\n")

    expect(run("src/components/team-card.tsx", "--overwrite").stdout.trim()).toBe("written src/components/team_card.py")
  })

  it("keeps a .py already there, and writes it again with --overwrite", () => {
    writeFileSync(join(project, "src/app/page.py"), "# mine\n")

    expect(run("src/app/page.tsx").stdout.trim()).toBe("kept src/app/page.py, which is there: --overwrite writes it again")
    expect(read("src/app/page.py")).toBe("# mine\n")
    expect(run("src/app/page.tsx", "--overwrite").stdout.trim()).toBe("written src/app/page.py")
    expect(read("src/app/page.py")).toContain("\nfrom team_card import TeamCard\n")
  })

  it("writes a switch as an if and its elifs", () => {
    writeFileSync(
      join(project, "src/components/kind.tsx"),
      `export function label(kind: string | null) {
  switch (kind) {
    case "a":
      return "one"
    case "b":
    case "c": {
      return "two"
    }
    default:
      return "other"
    case null:
      return "none"
  }
}

export function size(n: number) {
  switch (true) {
    case n > 9:
      return "big"
  }
  return "small"
}
`
    )

    expect(run("src/components/kind.tsx").stdout.trim()).toBe("written src/components/kind.py")
    expect(read("src/components/kind.py")).toContain(`def label(kind):
    if kind == "a":
        return "one"
    elif kind in ("b", "c"):
        return "two"
    elif kind is NULL:
        return "none"
    else:
        return "other"


def size(n):
    if n > 9:
        return "big"
    return "small"
`)
  })

  it("writes an async function as an async def, which aio.run starts where it is called, and a try", () => {
    writeFileSync(
      join(project, "src/components/load.tsx"),
      `export function load(url: string, done: (text: string) => void) {
  const run = async () => {
    try {
      done(await (await fetch(url)).text())
    } catch {
      done("")
    }
  }

  run()
}
`
    )

    expect(run("src/components/load.tsx").stdout.trim()).toBe("written src/components/load.py")
    expect(read("src/components/load.py")).toBe(`from browser import aio, window


def load(url, done):
    async def run():
        try:
            done(await (await window.fetch(url)).text())
        except Exception:
            done("")

    aio.run(run())
`)
  })

  it("writes a list's indexOf as -1 where it finds nothing, which index() raises, what it looks for read once", () => {
    writeFileSync(join(project, "src/components/rank.tsx"), "export function rank(names: string[], pick: () => string) {\n  return names.indexOf(pick())\n}\n")

    expect(run("src/components/rank.tsx").stdout.trim()).toBe("written src/components/rank.py")
    expect(read("src/components/rank.py")).toBe("from utils import index_of\n\n\ndef rank(names, pick):\n    return index_of(names, pick())\n")
  })

  it("writes substring() with its bounds in either order, as JavaScript reads them", () => {
    writeFileSync(join(project, "src/components/cut.tsx"), 'export function cut(text: string, from: number, to: number) {\n  return [text.substring(4, 1), text.substring(0, to), text.substring(2, to), text.substring(from, to)]\n}\n')

    expect(run("src/components/cut.tsx").stdout.trim()).toBe("written src/components/cut.py")
    expect(read("src/components/cut.py")).toBe("from utils import substring\n\n\ndef cut(text, from_, to):\n    return [text[1:4], text[:max(to, 0)], substring(text, 2, to), substring(text, from_, to)]\n")
  })

  it("writes Number() as JavaScript's own, 0 of an empty text where float() raises", () => {
    writeFileSync(join(project, "src/components/parsed.tsx"), "export function parsed(raw: string) {\n  return Number(raw)\n}\n")

    expect(run("src/components/parsed.tsx").stdout.trim()).toBe("written src/components/parsed.py")
    expect(read("src/components/parsed.py")).toBe("from browser import window\n\n\ndef parsed(raw):\n    return window.Number(raw)\n")
  })

  it("writes Object.entries() kept as a list of its pairs, as JavaScript's, walked at once as the dict's items", () => {
    writeFileSync(
      join(project, "src/components/pairs.tsx"),
      `export function pairs(item: { label: string }) {
  const kept = Object.entries(item)
  item.label = "new"
  for (const [key, value] of Object.entries(item)) kept.push([key, value])
  return [kept[0][1], Object.entries(item).map(([key, value]) => key + value)]
}
`
    )

    expect(run("src/components/pairs.tsx").stdout.trim()).toBe("written src/components/pairs.py")
    expect(read("src/components/pairs.py")).toBe(`def pairs(item):
    kept = list(item.items())
    item["label"] = "new"
    for key, value in item.items():
        kept.append([key, value])
    return [kept[0][1], [key + value for key, value in item.items()]]
`)
  })

  it("writes a for loop whose body changes its bound, or whose bound runs code, as a while, which reads it at each turn", () => {
    writeFileSync(
      join(project, "src/components/visit.tsx"),
      `export function visit(labels: string[], grow: boolean, limit: () => number) {
  const visited: string[] = []
  for (let i = 0; i < labels.length; i++) {
    visited.push(labels[i])
    if (grow && i === 0) labels.push("apple")
  }
  for (let i = 0; i < labels.length; i++) visited.push(labels[i])
  for (let i = 0; i < limit(); i++) visited.push("fig")
  return visited
}
`
    )

    expect(run("src/components/visit.tsx").stdout.trim()).toBe("written src/components/visit.py")
    expect(read("src/components/visit.py")).toBe(`def visit(labels, grow, limit):
    visited = []
    i = 0
    while i < len(labels):
        visited.append(labels[i])
        if grow and i == 0:
            labels.append("apple")
        i += 1
    for i in range(len(labels)):
        visited.append(labels[i])
    i = 0
    while i < limit():
        visited.append("fig")
        i += 1
    return visited
`)
  })

  it("writes at() as utils.py's, None past the end as JavaScript's undefined, a literal index's too", () => {
    writeFileSync(join(project, "src/components/last.tsx"), 'export function last(labels: string[], index: number) {\n  return [labels.at(index) ?? "empty", labels.at(-1)]\n}\n')

    expect(run("src/components/last.tsx").stdout.trim()).toBe("written src/components/last.py")
    expect(read("src/components/last.py")).toBe(`from javascript import NULL
from utils import at


def last(labels, index):
    value = at(labels, index)
    return [value if value not in (None, NULL) else "empty", at(labels, -1)]
`)
  })

  it("compares two lists or dicts by identity, as JavaScript's === does, its switch's and its includes' too", () => {
    writeFileSync(
      join(project, "src/components/same.tsx"),
      `type Item = { label: string }

export function same(left: Item, right: Item, rows: Item[], kind: string) {
  switch (left) {
    case right:
      return [left === right, left != right, rows.includes(left), kind === "a"]
  }
  return []
}
`
    )

    expect(run("src/components/same.tsx").stdout.trim()).toBe("written src/components/same.py")
    expect(read("src/components/same.py")).toBe(`from utils import index_of


def same(left, right, rows, kind):
    if left is right:
        return [left is right, left is not right, index_of(rows, left) != -1, kind == "a"]
    return []
`)
  })

  it("reads the left of a ?? where JavaScript reads it: in a branch, an else if's test", () => {
    writeFileSync(
      join(project, "src/components/read.tsx"),
      `export function label(enabled: boolean, read: () => string | null) {
  return enabled ? read() ?? "fallback" : "off"
}

export function pick(first: boolean, read: () => string | null) {
  if (first) {
    return "first"
  } else if ((read() ?? "") !== "") {
    return "read"
  }
  return "none"
}
`
    )

    expect(run("src/components/read.tsx").stdout.trim()).toBe("written src/components/read.py")
    expect(read("src/components/read.py")).toBe(`from javascript import NULL


def label(enabled, read):
    return (value if (value := read()) not in (None, NULL) else "fallback") if enabled else "off"


def pick(first, read):
    if first:
        return "first"
    elif (value if (value := read()) not in (None, NULL) else "") != "":
        return "read"
    return "none"
`)
  })

  it("tests a list, a dict or a set by whether it is there, which JavaScript holds true empty", () => {
    writeFileSync(
      join(project, "src/components/truth.tsx"),
      `export function Truth({ filled }: { filled: boolean }) {
  const values: string[] = filled ? ["alpha"] : []
  const selected = values || ["fallback"]
  return <output>{values ? "ready" : "missing"}:{selected.length}:{values && "active"}</output>
}

export function count(rows: string[][], picked: Record<string, boolean> | null) {
  if (!picked) return 0
  return rows.filter((row) => row).length
}

export function size(names?: string[]) {
  return names?.length
}
`
    )

    expect(run("src/components/truth.tsx").stdout.trim()).toBe("written src/components/truth.py")
    expect(read("src/components/truth.py")).toBe(`from javascript import NULL


def Truth(filled=None, **_):
    values = ["alpha"] if filled else []
    selected = values if values is not None else ["fallback"]
    return t"""
        <output>
            {"ready" if values is not None else "missing"}:{len(selected)}:{"active" if values is not None else values}
        </output>
    """


def count(rows, picked):
    if picked in (None, NULL):
        return 0
    return len([row for row in rows if row is not None])


def size(names):
    return len(names) if names is not None else None
`)
  })

  it("writes a str's and a number's methods on a union of their literals as on a str and a number", () => {
    writeFileSync(
      join(project, "src/components/labelled.tsx"),
      `export function labelled(long: boolean, count: boolean, names: Record<string, string>) {
  const label = long ? "pear" : "fig"
  const n = count ? 1 : 2
  return [label.substring(0, 2), label.indexOf("e"), label.toUpperCase(), names[n], n.toFixed(1)]
}
`
    )

    expect(run("src/components/labelled.tsx").stdout.trim()).toBe("written src/components/labelled.py")
    expect(read("src/components/labelled.py")).toBe(`def labelled(long, count, names):
    label = "pear" if long else "fig"
    n = 1 if count else 2
    return [label[:2], label.find("e"), label.upper(), names.get(str(n)), format(n, f".{1}f")]
`)
  })

  it("writes a search from a place, a list's from its end where negative, a text's at most its end", () => {
    writeFileSync(
      join(project, "src/components/placed.tsx"),
      `export function placed(labels: string[], text: string, needle: string, at: number) {
  return [labels.includes("pear", at), labels.indexOf("pear", -1), labels.lastIndexOf("pear", at), text.includes("e", 2), text.indexOf("e", at), text.indexOf(needle, at), text.lastIndexOf("e", at)]
}
`
    )

    expect(run("src/components/placed.tsx").stdout.trim()).toBe("written src/components/placed.py")
    expect(read("src/components/placed.py")).toBe(`from utils import index_of, last_index_of


def placed(labels, text, needle, at):
    return [
        index_of(labels, "pear", at) != -1,
        index_of(labels, "pear", -1),
        last_index_of(labels, "pear", at),
        "e" in text[2:],
        text.find("e", max(at, 0)),
        text.find(needle, min(max(at, 0), len(text))),
        text.rfind("e", 0, max(at, 0) + 1),
    ]
`)
  })

  it("reads what an includes looks in before what it looks for, as JavaScript does, where both run code", () => {
    writeFileSync(
      join(project, "src/components/ordered.tsx"),
      `export function ordered(labels: string[], text: string, values: () => string[], needle: () => string, words: () => string) {
  return [labels.includes(needle()), values().includes("pear"), values().includes(needle()), text.includes(needle()), words().includes(needle()), values().join(", ")]
}
`
    )

    expect(run("src/components/ordered.tsx").stdout.trim()).toBe("written src/components/ordered.py")
    expect(read("src/components/ordered.py")).toBe(`from utils import index_of


def ordered(labels, text, values, needle, words):
    return [
        needle() in labels,
        "pear" in values(),
        index_of(values(), needle()) != -1,
        needle() in text,
        words().find(needle()) != -1,
        ", ".join(values()),
    ]
`)
  })

  it("reads a switch's cases that run code each in turn up to the one that matches, as JavaScript does", () => {
    writeFileSync(
      join(project, "src/components/grouped.tsx"),
      `export function grouped(first: boolean, pick: (text: string) => string) {
  const choice = first ? "pear" : "apple"
  let result = "none"
  switch (choice) {
    case pick("pear"):
    case pick("apple"):
      result = "matched"
      break
    case "fig":
    case "kiwi":
      result = "plain"
      break
    default:
      result = "other"
  }
  return result
}
`
    )

    expect(run("src/components/grouped.tsx").stdout.trim()).toBe("written src/components/grouped.py")
    expect(read("src/components/grouped.py")).toBe(`def grouped(first, pick):
    choice = "pear" if first else "apple"
    result = "none"
    if choice == pick("pear") or choice == pick("apple"):
        result = "matched"
    elif choice in ("fig", "kiwi"):
        result = "plain"
    else:
        result = "other"
    return result
`)
  })

  it("walks in a forEach that may change the list the items there at the start, as JavaScript does", () => {
    writeFileSync(
      join(project, "src/components/walked.tsx"),
      `export function walked(grow: boolean, rows: () => string[]) {
  const labels = ["pear"]
  const visited: string[] = []
  labels.forEach((label, index) => {
    visited.push(label)
    if (grow && index === 0) labels.push("apple")
  })
  labels.forEach((label) => visited.push(label))
  const add = (label: string) => {
    labels.push(label + "!")
  }
  labels.forEach(add)
  rows().forEach((row) => visited.push(row))
  return visited
}
`
    )

    expect(run("src/components/walked.tsx").stdout.trim()).toBe("written src/components/walked.py")
    expect(read("src/components/walked.py")).toBe(`def walked(grow, rows):
    labels = ["pear"]
    visited = []
    for index in range(len(labels)):
        if index < len(labels):
            label = labels[index]
            visited.append(label)
            if grow and index == 0:
                labels.append("apple")
    for label in labels:
        visited.append(label)

    def add(label):
        labels.append(label + "!")

    for index in range(len(labels)):
        if index < len(labels):
            item = labels[index]
            add(item)
    for row in rows():
        visited.append(row)
    return visited
`)
  })

  it("lists an object's keys whose keys may be an array's indices in JavaScript's order, the others as the dict has them", () => {
    writeFileSync(
      join(project, "src/components/keyed.tsx"),
      `export function keyed(record: Record<string, string>, item: { label: string; size: string }, numbered: { "2": string; "1": string }) {
  const listed: string[] = []
  for (const key in record) listed.push(key)
  return [Object.keys(record), Object.values(record), Object.entries(record).map(([key, value]) => key + value), Object.keys(item), Object.entries(item), Object.keys(numbered), listed]
}
`
    )

    expect(run("src/components/keyed.tsx").stdout.trim()).toBe("written src/components/keyed.py")
    expect(read("src/components/keyed.py")).toBe(`from utils import entries, keys, values


def keyed(record, item, numbered):
    listed = []
    for key in keys(record):
        listed.append(key)
    return [
        keys(record),
        values(record),
        [key + value for key, value in entries(record)],
        list(item),
        list(item.items()),
        keys(numbered),
        listed,
    ]
`)
  })

  it("leaves out two files that would be one .py, team-card.tsx and team_card.tsx", () => {
    mkdirSync(join(project, "clash"))
    for (const name of ["team-card", "team_card"]) writeFileSync(join(project, `clash/${name}.tsx`), `export function Card() {\n  return <p>${name}</p>\n}\n`)

    const { status, stdout } = run("clash")

    expect([status, stdout.trim().split("\n").sort(), existsSync(join(project, "clash/team_card.py"))]).toEqual([
      1,
      ["left out clash/team-card.tsx: team_card.tsx becomes team_card.py as well", "left out clash/team_card.tsx: team-card.tsx becomes team_card.py as well"],
      false,
    ])
  })

  it("names what it cannot convert, and what is not there", () => {
    writeFileSync(join(project, "src/components/odd.tsx"), "export function Odd() {\n  label: for (;;) break label\n  return null\n}\n")

    const odd = run("src/components/odd.tsx")
    const none = run("src/nowhere")

    expect([odd.status, odd.stdout]).toEqual([1, expect.stringMatching(/^left out src\/components\/odd\.tsx: /)])
    expect([none.status, none.stderr.trim()]).toEqual([1, "jsx2py: no file or folder src/nowhere"])
  })
})
