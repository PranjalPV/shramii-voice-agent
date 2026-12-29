import { Client } from "langsmith"
import { readFileSync, writeFileSync } from "node:fs"
import assert from "node:assert/strict"
if (!process.env.LANGSMITH_API_KEY) throw Error("Set LANGSMITH_API_KEY before running the batch")
const client = new Client()
const { rows, failureId } = JSON.parse(readFileSync("results/live-results.json"))
const links = {}
for (const [label, id] of Object.entries({
  success: rows.find((r) => r.status === "confirmed").runId,
  failure: failureId,
})) {
  const run = await client.readRun(id, { loadChildRuns: true })
  assert.ok(run.end_time)
  assert.equal(Boolean(run.error), label === "failure")
  if (run.error) assert.match(run.error, /Simulated telephony timeout/)
  else assert.equal(run.outputs.result.status, "confirmed")
  links[label] = process.argv.includes("--share")
    ? await client.shareRun(id)
    : await client.getRunUrl({ run })
  console.log(label, links[label])
}
writeFileSync("results/traces.json", JSON.stringify(links, null, 2) + "\n")
