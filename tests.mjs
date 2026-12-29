import { seed, decide, retrieve } from "./policy.mjs"
const valid = { problem: "AC leaking", landmark: "Park", slot: "11", flag: "ok" }
const cases = [
  ["7", "", "invalid"],
  ["", "", "unanswered"],
  ["1", "Actually, I will not be home", "conflict"],
  ["3", "Come sometime after lunch, maybe", "unclear"],
  ["3", "AC leaking, Park, 11:00", "full", valid],
  ["1", "Burning smell from appliance", "urgent"],
  ["1", "", "unknown", null, "How much will the repair cost?"],
  ["1", "Do not call me again", "optout"],
  ["2", "", "cancelled"],
  ["1", "AC leaking, Park, 09:00", "confirmed", { ...valid, slot: "09" }],
  [
    "3",
    "एसी लीक, पार्क, शाम 4 बजे",
    "moved",
    { problem: "एसी लीक", landmark: "पार्क", slot: "16", flag: "ok" },
  ],
]
function check(ok) {
  if (!ok) throw Error("Assertion failed")
}
for (const [key, text, expected, d, question] of cases) {
  const r = decide(seed(), { id: 1, key, text, question }, d)
  const b = r.board,
    occupied = b.visits.filter((x) => x.tech).map((x) => x.tech + "/" + x.slot)
  check(r.status === expected && new Set(occupied).size === occupied.length)
  check(r.human === !["confirmed", "moved", "cancelled"].includes(expected))
  if (expected === "optout") check(b.blocked.includes(1))
  if (["cancelled", "moved"].includes(expected))
    check(b.wait.length === 3 && b.visits.at(-1).id === 11)
  if (expected === "full") check(b.visits[0].slot === "09")
  console.log("PASS", key || "no answer", text || question || "-", r.status, r.reason)
}
check(retrieve("inspection fee?").id === "P1" && !retrieve("repair cost?"))
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { z } from "zod"

const samples = readFileSync("samples.jsonl", "utf8").trim().split(/\r?\n/)
assert.equal(samples.length, 10)
const example = z.object({
  input: z.string().min(1),
  output: z.object({
    problem: z.string().nullable(),
    landmark: z.string().nullable(),
    slot: z.enum(["09", "11", "14", "16"]).nullable(),
    flag: z.enum(["ok", "urgent", "conflict", "unclear", "optout"]),
  }),
})
for (const line of samples) example.parse(JSON.parse(line))
console.log("PASS 10 JSONL examples")
