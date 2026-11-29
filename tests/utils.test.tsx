// @vitest-environment jsdom
// The helpers the components share, in Python, against the library each one
// is: cva() as class-variance-authority picks a component's classes, index_of()
// as JavaScript's indexOf() finds an item.
import { cva } from "class-variance-authority"
import { expect, it } from "vitest"

// @ts-expect-error a Python module
import { picked, toned, extra } from "./compound.py"
// @ts-expect-error a Python module
import { found, placed, picked as at, cut, listed } from "./searched.py"

const classes = cva("base", {
  variants: { active: { true: "enabled", false: "disabled" } },
  defaultVariants: { active: false },
  compoundVariants: [{ active: [true], class: "emphasis" }],
})

it("picks a compound variant that lists a boolean", () => {
  expect([true, false].map((active) => picked(active))).toEqual([true, false].map((active) => classes({ active })))
})

it("joins a variant's classes as clsx does, a dict's keys whose values are true, a list's truthy items", () => {
  const badge = cva("base", {
    variants: { tone: { plain: "plain", strong: { emphasis: true, muted: false }, mixed: ["kept", false, null, true, 0, 2] } },
    defaultVariants: { tone: "strong" },
  })
  const tones = ["plain", "strong", "mixed"] as const

  expect(tones.map((tone) => toned(tone))).toEqual(tones.map((tone) => badge({ tone })))
})

it("adds the classes handed as class as well as className, as cva does", () => {
  const badge = cva("base", { variants: { tone: { plain: "plain" } } })
  const given = [["extra", undefined], [undefined, "extra"], ["one", "two"]] as const

  expect(given.map(([one, other]) => extra(one, other))).toEqual(given.map(([one, other]) => badge({ tone: "plain", class: one, className: other })))
})

it("finds an item as indexOf does, a dict by identity", () => {
  const pear = { label: "pear" }
  const rows = [{ label: "pear" }, pear]

  expect(found()).toEqual([rows.indexOf(pear), rows.indexOf({ label: "pear" }), ["a", "b"].indexOf("b"), ([] as string[]).indexOf("b")])
})

it("finds an item from a place as indexOf and lastIndexOf do, counted from the end where it is negative", () => {
  const labels = ["pear", "fig", "pear"]
  const starts = [0, 1, 2, 3, 9, -1, -2, -9]

  expect(placed()).toEqual([...starts.map((start) => labels.indexOf("pear", start)), ...starts.map((start) => labels.lastIndexOf("pear", start)), labels.lastIndexOf("pear")])
})

it("lists a dict's keys, values and entries as Object.keys() and its kin, an array's indices first", () => {
  const record = { tail: "a", "2": "b", "01": "c", "1": "d", "4294967295": "e", "10": "f" }

  expect(listed()).toEqual([Object.keys(record), Object.values(record), Object.entries(record)])
})

it("reads an item as at() does, none past either end", () => {
  expect(at()).toEqual([...[0, -1, 1, -2].map((index) => ["pear"].at(index)), "ab".at(-1), "ab".at(2)])
})

it("cuts a text as substring() does, its bounds in either order", () => {
  const bounds = [[1, 4], [4, 1], [-2, 3], [2, 99], [5, -1]]

  expect(cut()).toEqual([...bounds.map(([start, end]) => "abcdef".substring(start, end)), "abcdef".substring(2)])
})
