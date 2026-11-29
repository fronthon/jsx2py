// `jsx2py <file or folder>...`, and `reacthon-ui convert`, which hands it
// over: the project's own TSX and JSX, its components and pages, written in
// Python beside it. A `.py` the project holds already is kept, as one may have
// changed it, unless `--overwrite` says, as shadcn's CLI keeps a file it would
// write.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import ts from "typescript"

import { convertFiles, importedFiles, testFile } from "./jsx2py.js"

const SKIPPED = new Set(["node_modules", ".git", ".next", "dist", "build"])

// Whether a `.js` holds JSX, a component's, as Create React App's and
// react.dev's do: by TypeScript's parser, which tells a tag from a `<`.
function jsx(file) {
  const holds = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node) || Boolean(ts.forEachChild(node, holds))

  return holds(ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, ts.ScriptKind.JSX))
}

// A folder's components and pages: its files of JSX, and its folders', its
// tests and stories aside, none of a library's.
function components(path) {
  return readdirSync(path).flatMap((name) => {
    const one = join(path, name)

    if (SKIPPED.has(name) || testFile(one)) return []
    if (statSync(one).isDirectory()) return components(one)
    return /\.[jt]sx$/.test(name) || (name.endsWith(".js") && jsx(one)) ? [one] : []
  })
}

// A file as it is; a folder as its components and what they import of the
// project, their data, hooks and helpers.
const files = (path) => (statSync(path).isDirectory() ? importedFiles(components(path)) : [resolve(path)])

// The command is named in what it says as it was typed.
export function convert(args, command = "jsx2py") {
  const overwrite = args.includes("-o") || args.includes("--overwrite")
  const paths = args.filter((arg) => !arg.startsWith("-"))
  const missing = paths.find((path) => !existsSync(path))

  if (paths.length === 0) {
    console.error(`Usage: ${command} <file or folder>... [--overwrite]`)
    return 1
  }
  if (missing !== undefined) {
    console.error(`${command.split(" ")[0]}: no file or folder ${missing}`)
    return 1
  }

  let left = 0
  // The `.py` the Python imports and the project has not yet, each with what
  // names it: a component of components/ui, which `reacthon-ui add` writes.
  const needed = new Map()

  for (const { file, python, error, missing } of convertFiles([...new Set(paths.flatMap(files))])) {
    const out = join(dirname(file), `${basename(file).replace(/\.[jt]sx?$/, "").replace(/-/g, "_")}.py`)
    const shown = relative(process.cwd(), out)

    if (error) {
      left += 1
      console.log(`left out ${relative(process.cwd(), file)}: ${error}`)
      continue
    }
    for (const one of missing) needed.set(relative(process.cwd(), one.file), one.from)
    if (existsSync(out) && !overwrite) {
      console.log(`kept ${shown}, which is there: --overwrite writes it again`)
    } else {
      writeFileSync(out, python)
      console.log(`written ${shown}`)
    }
  }

  if (needed.size > 0) {
    const names = [...new Set([...needed.values()].filter((from) => from.includes("/components/ui/")).map((from) => from.split("/").at(-1)))]

    console.log(`needs ${[...needed.keys()].join(", ")}, which the project has not yet${names.length ? `: npx reacthon-ui add ${names.join(" ")}` : ""}`)
  }

  return left === 0 ? 0 : 1
}
