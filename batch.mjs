import { randomUUID } from "node:crypto"
import { writeFileSync } from "node:fs"
import assert from "node:assert/strict"
import { checkStored } from "./db.mjs"

export const scenarios = [
  [1, "7", "", "invalid"],
  [2, "", "", "unanswered"],
  [3, "1", "Actually, I will not be home", "conflict"],
  [4, "3", "Come sometime after lunch, maybe", "unclear"],
  [5, "3", "AC leaking near Park at 9 am", "full"],
  [6, "1", "Burning smell from appliance", "urgent"],
  [10, "1", "", "unknown", "How much will the repair cost?"],
  [8, "1", "Do not call me again", "optout"],
  [9, "1", "Fridge warm near Lake Road at 2 pm", "confirmed", "What is the inspection fee?"],
  [7, "3", "एसी लीक, पार्क, शाम 4 बजे", "moved"],
]
export async function batch(graph) {
  const rows = []
  for (const [id, key, text, expected, question = ""] of scenarios) {
    const input = { id, key, text, question, event: randomUUID() }
    const runId = randomUUID()
    const s = await graph.invoke(
      { input },
      { runId, runName: "Repair Desk " + id + " " + expected },
    )
    const { status, reason, human } = s.result
    await checkStored(input, status, human)
    const passed =
      status === expected &&
      human === rows.length < 8 &&
      (id !== 9 || s.answer?.startsWith("P1")) &&
      (id !== 7 || s.detail?.slot === "16")
    rows.push({
      case: rows.length + 1,
      id,
      human,
      runId,
      expected,
      status,
      reason,
      passed: Boolean(passed),
    })
    console.log(id, status, reason, s.detail || s.failure || "")
  }
  const failureId = randomUUID()
  await assert.rejects(
    graph.invoke(
      { input: { fixture: "failure" } },
      { runId: failureId, runName: "Injected telephony timeout" },
    ),
    /Simulated telephony timeout/,
  )
  writeFileSync("results/live-results.json", JSON.stringify({ rows, failureId }, null, 2))
  assert.ok(
    rows.every((x) => x.passed),
    "See live-results.json for unexpected outcomes",
  )
}
