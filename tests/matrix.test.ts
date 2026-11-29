// @vitest-environment jsdom
// JavaScript's built-in methods, as ECMAScript defines them, run as written and
// as jsx2py writes them in Python: each method of a list and a text, on each
// kind of value its arguments take, a fraction, a negative, NaN, a place past
// either end, `true`, `null` and `undefined` written as text; each written with its arguments as they are and through names of
// their types, which the translation reads otherwise. The two answers are the
// same, or the translation refuses the file.
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, expect, it } from "vitest"

import { convertFiles } from "../src/jsx2py.js"

type Arg = { value: string; type: string }
type Case = { name: string; body: string; top: string }

const cases: Case[] = []
// The lines of the module before the case's function, `top`.
let top: string[] = []
const add = (name: string, ...lines: string[]) => cases.push({ name, body: lines.join("\n  "), top: top.join("\n") })

// A case written with its arguments as they are, and through names of theirs.
function written(name: string, setup: string[], args: Arg[], body: (args: string[]) => string[]) {
  add(name, ...setup, ...body(args.map((one) => one.value)))
  if (args.length) add(`${name}, by name`, ...setup, ...args.map((one, at) => `const a${at}: ${one.type} = ${one.value}`), ...body(args.map((_, at) => `a${at}`)))
}

const typeOf = (value: string) =>
  value === "true" || value === "false" ? "boolean" : value === "null" ? "null" : value === "undefined" ? "undefined" : value.startsWith('"') ? "string" : "number"
const arg = (value: string, type = typeOf(value)): Arg => ({ value, type })

const PLACES = ["0", "1", "-1", "2", "-2", "1.9", "-1.9", "99", "-99", "NaN"]
const SOME_PLACES = ["1", "-1", "1.9", "99", "NaN"]
const LISTS = [
  { name: "texts", type: "string", value: '["pear", "fig", "pear"]', items: ['"pear"', '"fig"', '"kiwi"'] },
  { name: "numbers", type: "number", value: "[1, 0, 2, 1]", items: ["1", "0", "3"] },
]
const MIXED = [
  ...LISTS,
  { name: "fractions", type: "number", value: "[1.5, 0, -0, NaN]", items: ["1.5", "0", "-0", "NaN"] },
  { name: "numbers and booleans", type: "number | boolean", value: "[1, 0, true, false]", items: ["1", "0", "true", "false"] },
  { name: "texts and nones", type: "string | null | undefined", value: '["a", null, undefined, ""]', items: ['"a"', "null", "undefined", '""'] },
]
const listOf = (list: (typeof MIXED)[number]) => [`const xs: (${list.type})[] = ${list.value}`]
const TEXTS = ['"pear"', '""', '"a,b,,c"', '"  pad  "']
const VALUES = ["true", "false", "0", "1", "-0", "1.5", "2", "-1.5", "NaN", "Infinity", "null", "undefined", '""', '"a"', '"0"']

// A list's searches, by each item and from each place.
for (const list of LISTS) {
  for (const method of ["includes", "indexOf", "lastIndexOf"]) {
    for (const item of list.items) written(`${list.name}.${method}(${item})`, listOf(list), [arg(item, list.type)], ([x]) => [`return xs.${method}(${x})`])
    for (const place of SOME_PLACES) {
      written(`${list.name}.${method}(${list.items[0]}, ${place})`, listOf(list), [arg(list.items[0], list.type), arg(place)], ([x, at]) => [`return xs.${method}(${x}, ${at})`])
    }
  }
}

// A list's places, read and cut.
const texts = listOf(LISTS[0])

for (const at of PLACES) {
  written(`texts.at(${at})`, texts, [arg(at)], ([a]) => [`return xs.at(${a})`])
  written(`texts.slice(${at})`, texts, [arg(at)], ([a]) => [`return xs.slice(${a})`])
  written(`texts.splice(${at})`, texts, [arg(at)], ([a]) => [`const out = xs.splice(${a})`, "return [out, xs]"])
  for (const end of SOME_PLACES) {
    written(`texts.slice(${at}, ${end})`, texts, [arg(at), arg(end)], ([a, b]) => [`return xs.slice(${a}, ${b})`])
    written(`texts.splice(${at}, ${end})`, texts, [arg(at), arg(end)], ([a, b]) => [`const out = xs.splice(${a}, ${b})`, "return [out, xs]"])
  }
}

// A text's methods, at each place and with each kind of argument.
const text = (value: string) => [`const s: string = ${value}`]

for (const at of PLACES) {
  for (const method of ["charAt", "at", "slice", "substring", "substr", "charCodeAt", "codePointAt"]) written(`"pear".${method}(${at})`, text('"pear"'), [arg(at)], ([a]) => [`return s.${method}(${a})`])
  for (const end of SOME_PLACES) {
    for (const method of ["slice", "substring", "substr"]) written(`"pear".${method}(${at}, ${end})`, text('"pear"'), [arg(at), arg(end)], ([a, b]) => [`return s.${method}(${a}, ${b})`])
  }
  written(`"ab".repeat(${at})`, text('"ab"'), [arg(at)], ([a]) => [`return s.repeat(${a})`])
}
for (const value of TEXTS) {
  for (const search of ['"p"', '"a"', '""', '","', '"x"']) {
    for (const method of ["indexOf", "lastIndexOf", "includes", "startsWith", "endsWith"]) {
      written(`${value}.${method}(${search})`, text(value), [arg(search)], ([x]) => [`return s.${method}(${x})`])
      for (const place of SOME_PLACES) written(`${value}.${method}(${search}, ${place})`, text(value), [arg(search), arg(place)], ([x, at]) => [`return s.${method}(${x}, ${at})`])
    }
  }
}
for (const length of ["2", "6", "1.9", "-1", "NaN"]) {
  for (const method of ["padStart", "padEnd"]) {
    written(`"pear".${method}(${length})`, text('"pear"'), [arg(length)], ([n]) => [`return s.${method}(${n})`])
    for (const fill of ['"*"', '"ab"', '""']) written(`"pear".${method}(${length}, ${fill})`, text('"pear"'), [arg(length), arg(fill)], ([n, f]) => [`return s.${method}(${n}, ${f})`])
  }
}

// What a list and a value are as text, as JavaScript writes them.
for (const list of MIXED) {
  written(`${list.name}.join()`, listOf(list), [], () => ["return xs.join()"])
  for (const separator of ['""', '"/"']) written(`${list.name}.join(${separator})`, listOf(list), [arg(separator)], ([sep]) => [`return xs.join(${sep})`])
  written(`String(${list.name})`, listOf(list), [], () => ["return String(xs)"])
  written(`${list.name}.toString()`, listOf(list), [], () => ["return xs.toString()"])
}
for (const value of VALUES) {
  written(`String(${value})`, [], [arg(value)], ([x]) => [`return String(${x})`])
  written(`\`\${${value}}\``, [], [arg(value)], ([x]) => [`return \`<\${${x}}>\``])
  written(`"x" + ${value}`, [], [arg(value)], ([x]) => [`return "x" + ${x}`])
  written(`"pear".concat(${value})`, text('"pear"'), [arg(value)], ([x]) => [`return s.concat(${x})`])
}
written('"pear".concat(1, true, null)', text('"pear"'), [], () => ["return s.concat(1, true, null)"])
for (const value of TEXTS) {
  for (const method of ["toString", "valueOf"]) written(`${value}.${method}()`, text(value), [], () => [`return s.${method}()`])
}

// A name every JavaScript object inherits, a method's or a variable's.
for (const name of ["constructor", "toString", "valueOf", "hasOwnProperty"]) {
  written(`a variable named ${name}`, [], [], () => [`const ${name} = "kept"`, `return ${name}`])
}

// The cases' sources, their Python, and what each answers.
const folder = join(import.meta.dirname, ".matrix")
const outcomes = new Map<string, { js: unknown; python: unknown; refused?: string }>()

const $B = () => (globalThis as { __BRYTHON__?: any }).__BRYTHON__
// A Python value as JavaScript reads it, by the rule of every door: None
// undefined, a float its number, a list or a tuple an array.
function plain(value: any): any {
  const builtins = $B().builtins

  if (value === builtins.None) return undefined
  if (value?.ob_type === builtins.float) return value.value
  if (Array.isArray(value)) return Array.from(value, plain)
  return value
}
// -0 and 0, which only Object.is tells apart, are one.
const level = (value: unknown): unknown => (Object.is(value, -0) ? 0 : Array.isArray(value) ? value.map(level) : value)
// What a case answers, or that it raised, which both sides may do alike.
const raised = new Map<string, string>()
const answer = async (run: () => unknown, read: (value: any) => unknown = (value) => value, name?: string) => {
  try {
    return level(read(await run()))
  } catch (error) {
    if (name) raised.set(name, String((error as Error)?.message ?? error).split("\n")[0])
    return "<raised>"
  }
}

beforeAll(async () => {
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })

  const files = cases.map((one, at) => {
    const file = join(folder, `c${at}.ts`)

    writeFileSync(file, `// ${one.name}\n${one.top}\nexport function run() {\n  ${one.body}\n}\n`)
    return file
  })
  const translated = convertFiles(files)

  for (const [at, one] of cases.entries()) {
    const { python, error } = translated[at]
    const js = await answer(async () => (await import(/* @vite-ignore */ files[at])).run())

    if (error) {
      outcomes.set(one.name, { js, python: undefined, refused: error })
      continue
    }
    writeFileSync(join(folder, `c${at}.py`), python)
    outcomes.set(one.name, { js, python: await answer(async () => (await import(/* @vite-ignore */ join(folder, `c${at}.py`))).run(), plain, one.name) })
  }
}, 600_000)

// Each case's sources, answers and what Python raised, for whoever reads why
// one differs.
afterAll(() => {
  const report = [...outcomes].map(([name, one]) => ({ name, ...one, raised: raised.get(name), same: one.refused === undefined && JSON.stringify(one.js) === JSON.stringify(one.python) }))

  writeFileSync(join(folder, "report.json"), JSON.stringify(report, (_, value) => (value === undefined ? "<undefined>" : Number.isNaN(value) ? "<NaN>" : value), 2))
})

it.each(cases.map((one) => one.name))("%s", (name) => {
  const { js, python, refused } = outcomes.get(name)!

  if (refused === undefined) expect(python).toEqual(js)
})
