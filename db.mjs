import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
mkdirSync("results", { recursive: true })
const batch = process.argv.includes("--batch")
const space = batch ? "run_" + randomUUID().replaceAll("-", "") : "interactive"
import { writeFileSync } from "node:fs"
import pg from "pg"
import { MongoClient } from "mongodb"
import { readFileSync } from "node:fs"
import { seed, decide } from "./policy.mjs"
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL })
const mongo = new MongoClient(process.env.MONGO_URL)
const logs = mongo.db("repair_" + space).collection("calls")
export const query = "SELECT * FROM schedule WHERE day=current_date+1 ORDER BY technician,slot"
export async function open() {
  await sql.connect()
  await sql.query("CREATE SCHEMA IF NOT EXISTS " + space)
  await sql.query("SET search_path TO " + space)
  console.log("SQL schema", space, "MongoDB", "repair_" + space)
  pg.types.setTypeParser(1082, (s) => s)
  await sql.query("SET TIME ZONE 'Asia/Kolkata'")
  await sql.query(readFileSync("schema.sql", "utf8"))
  await mongo.connect()
  if (!(await sql.query("SELECT 1 FROM visits WHERE day=current_date+1")).rowCount) {
    await sql.query("BEGIN")
    try {
      for (const v of seed().visits)
        await sql.query("INSERT INTO visits VALUES(current_date+1,$1,$2,$3,$4)", Object.values(v))
      for (const id of seed().wait)
        await sql.query("INSERT INTO waiting VALUES(current_date+1,$1)", [id])
      await sql.query("COMMIT")
    } catch (e) {
      await sql.query("ROLLBACK")
      throw e
    }
  }
}
export async function pending() {
  return (
    await sql.query(
      "SELECT v.id FROM visits v JOIN customers c USING(id) WHERE day=current_date+1 AND status='pending' AND NOT blocked ORDER BY v.id",
    )
  ).rows.map((x) => x.id)
}
export async function record(i) {
  await sql.query("INSERT INTO calls(event,day,id,keypress) VALUES($1,current_date+1,$2,$3)", [
    i.event,
    i.id,
    i.key || "no answer",
  ])
  await logs.insertOne({ _id: i.event, transcript: i })
}
export async function schedule(i, detail) {
  await sql.query("BEGIN")
  try {
    await sql.query("LOCK TABLE visits,waiting IN SHARE ROW EXCLUSIVE MODE")
    const visits = (
      await sql.query("SELECT id,tech,slot,status FROM visits WHERE day=current_date+1")
    ).rows
    const wait = (
      await sql.query("SELECT id FROM waiting WHERE day=current_date+1 ORDER BY id")
    ).rows.map((x) => x.id)
    const blocked = (await sql.query("SELECT id FROM customers WHERE blocked")).rows.map(
      (x) => x.id,
    )
    const r = decide({ visits, wait, blocked }, i, detail)
    for (const v of r.board.visits.filter(
      (x) => x.id === i.id || !visits.some((y) => y.id === x.id),
    )) {
      await sql.query(
        "INSERT INTO visits VALUES(current_date+1,$1,$2,$3,$4) ON CONFLICT(day,id) DO UPDATE SET tech=excluded.tech,slot=excluded.slot,status=excluded.status",
        [v.id, v.tech, v.slot, v.status],
      )
      await sql.query("DELETE FROM waiting WHERE day=current_date+1 AND id=$1", [v.id])
    }
    if (r.status === "optout")
      await sql.query("UPDATE customers SET blocked=true WHERE id=$1", [i.id])
    await sql.query("UPDATE calls SET outcome=$1 WHERE event=$2", [r.status, i.event])
    await sql.query("COMMIT")
    return { status: r.status, reason: r.reason, human: r.human }
  } catch (e) {
    await sql.query("ROLLBACK")
    throw e
  }
}
export async function audit(s) {
  const { status, human, reason } = s.result
  await logs.updateOne(
    { _id: s.input.event },
    {
      $set: {
        status,
        human,
        reason,
        detail: s.detail ?? null,
        answer: s.answer ?? null,
        failure: s.failure ?? null,
      },
    },
  )
}
export async function report() {
  if (batch) {
    // Probe the unique key inside a rollback-only transaction.
    await sql.query("BEGIN")
    try {
      await sql.query("UPDATE visits SET tech=1,slot='09' WHERE day=current_date+1 AND id=2")
      throw Error("Double booking accepted")
    } catch (e) {
      if (e.code !== "23505" || e.constraint !== "visits_day_tech_slot_key") throw e
      console.log("PASS PostgreSQL rejected double booking", e.code)
    } finally {
      await sql.query("ROLLBACK")
    }
    const rows = (await sql.query(query)).rows
    const calls = await logs
      .find({ status: { $exists: true } })
      .sort({ _id: 1 })
      .toArray()
    const human = await logs.find({ human: true }).toArray()
    if (rows.length !== 3 || human.length !== 8 || calls.length !== 10)
      throw Error("Unexpected dispatch or review count")
    writeFileSync(
      "results/report.json",
      JSON.stringify(
        { space, query, rows, calls, human: human.map((c) => c.transcript.id) },
        null,
        2,
      ),
    )
  }
  console.log(query)
  console.table((await sql.query(query)).rows)
  console.log("MongoDB sample", await logs.findOne({ status: { $exists: true } }))
  console.log(
    "db.calls.find({human:true})",
    await logs.find({ human: true }).project({ status: 1, reason: 1 }).toArray(),
  )
}
export async function close() {
  await Promise.allSettled([mongo.close(), sql.end()])
}

export async function checkStored(i, status, human) {
  const call = await logs.findOne({ _id: i.event })
  const result = await sql.query(
    "SELECT outcome,status,blocked FROM calls c JOIN visits v USING(day,id) JOIN customers u USING(id) WHERE c.event=$1",
    [i.event],
  )
  const row = result.rows[0]
  if (
    row?.outcome !== status ||
    row.status !== status ||
    call?.status !== status ||
    call.human !== human ||
    row.blocked !== (status === "optout")
  )
    throw Error("Database mismatch for " + i.id)
  if (status === "moved") {
    const res = await sql.query(
      "SELECT count(*)::int n FROM schedule WHERE day=current_date+1 AND status='standby'",
    )
    if (res.rows[0].n !== 1) throw Error("Standby assignment missing")
  }
}
