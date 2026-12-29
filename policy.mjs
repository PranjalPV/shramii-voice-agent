export const menu = "Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule."
export const ask =
  "What is the appliance problem, nearby landmark and preferred slot (09, 11, 14 or 16)? Hindi or English is fine."
export const slots = ["09", "11", "14", "16"]
export function seed() {
  const visits = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1,
    tech: 1 + (i % 3),
    slot: slots[Math.floor(i / 3)],
    status: "pending",
  }))
  return { visits, wait: [11, 12, 13, 14], blocked: [] }
}
export function route({ key, text = "", question = "" }) {
  text = [key, text, question].join(" ")
  if (/do not call|don['’]t call|stop calling|फोन मत|कॉल मत|call mat/i.test(text)) return "optout"
  if (/burning|smoke|sparks?|जलने|धुआ|चिंगारी|jalne/i.test(text)) return "urgent"
  if (!key) return "unanswered"
  if (key === "2") return "cancel"
  if (!["1", "3"].includes(key)) return "invalid"
  if (/not be home|won['’]t be home|cancel|घर पर नहीं|नहीं रहू/i.test(text)) return "conflict"
  if (/next week|day after tomorrow|परसों|maybe|sometime|शायद/i.test(text)) return "unclear"
  return "extract"
}
export const faq = [
  {
    match: /inspection fee|visit charge|जांच शुल्क|विजिट चार्ज/i,
    answer: "Inspection costs INR 250.",
    id: "P1",
  },
  {
    match: /service hours|opening hours|काम का समय/i,
    answer: "Service runs from 09:00 to 18:00.",
    id: "F1",
  },
  { match: /cleaning fee|सफाई शुल्क/i, answer: "Basic filter cleaning costs INR 150.", id: "P2" },
]
export function retrieve(q) {
  if (/\band\b|\bor\b|और|repair cost|repair price|मरम्मत/i.test(q)) return null
  const hits = faq.filter((x) => x.match.test(q))
  return hits.length === 1 ? hits[0] : null
}
export function decide(board, input, detail = null) {
  const b = JSON.parse(JSON.stringify(board)),
    v = b.visits.find((x) => x.id === input.id)
  if (!v || v.status !== "pending" || b.blocked.includes(input.id)) throw Error("Visit unavailable")
  function result(status, reason, human = false) {
    v.status = status
    return { board: b, status, reason, human }
  }
  const kind = route(input)
  if (kind === "optout") {
    b.blocked.push(v.id)
    return result(kind, "Calls suppressed. Staff must resolve the booking without calling.", true)
  }
  if (kind === "urgent")
    return result(kind, "Possible electrical hazard. Immediate staff review required.", true)
  if (kind === "invalid")
    return result(kind, "Invalid key. Hold slot for manual confirmation.", true)
  if (kind === "unanswered") return result(kind, "No answer. Hold slot for follow-up.", true)
  if (kind === "conflict" || kind === "unclear")
    return result(kind, "Intent or timing uncertain. Keep original hold for review.", true)
  function refill() {
    const index = b.wait.findIndex((id) => !b.blocked.includes(id))
    if (index < 0) return "No standby customer left."
    const [id] = b.wait.splice(index, 1)
    b.visits.push({ id, tech: v.tech, slot: v.slot, status: "standby" })
    return "Standby customer " + id + " accepted the freed slot."
  }
  if (kind === "cancel") {
    const why = refill()
    v.tech = null
    v.slot = null
    return result("cancelled", "Customer cancelled. " + why)
  }
  if (input.question && !retrieve(input.question))
    return result("unknown", "I don't know that answer. A human will follow up.", true)
  if (
    !detail?.problem?.trim() ||
    !detail.landmark?.trim() ||
    !slots.includes(detail.slot) ||
    detail.flag !== "ok"
  )
    return result("review", "Missing details or a risk flag. Staff review required.", true)
  if (v.slot === detail.slot)
    return input.key === "3"
      ? result("review", "Requested time unchanged. Clarify new date.", true)
      : result("confirmed", "Original slot matches preference.")
  const tech = [1, 2, 3].find((t) => !b.visits.some((x) => x.tech === t && x.slot === detail.slot))
  if (!tech)
    return result("full", "All technicians busy. Keep existing hold and offer alternatives.", true)
  const why = refill()
  v.slot = detail.slot
  v.tech = tech
  return result("moved", "Requested time available. " + why)
}

// The small local model sometimes translates landmarks or copies the example.
// Prefer explicit spans and clock times; abstain if the slot is ambiguous.
export function ground(detail, text) {
  const match = text.match(/^(.+?)(?:,| near | पास )\s*(.+?)(?:,| at )\s*(.*)$/i)
  if (match) {
    detail.problem = match[1].trim()
    detail.landmark = match[2].trim()
  }
  const timing = (match?.[3] ?? text).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
  const times = [
    ...timing.matchAll(
      /(?<![\d:])(0?9|11|14|16|2|4)(?::00)?(?![\d:])\s*(am|pm|बजे)?/gi,
    ),
  ]
  const [, hour, period] = times[0] || []
  const h = Number(hour)
  const pm = /^pm$/i.test(period) || /शाम|दोपहर/.test(timing)
  const am = /^am$/i.test(period) || /सुबह/.test(timing)
  detail.slot =
    times.length !== 1 ||
    /\b(?:or|between|around|after|before|today|tonight)\b|या |लगभग|आज|के बाद|से पहले/i.test(timing) ||
    (timing.match(/\d+(?::\d+)?/g) ?? []).length !== 1 ||
    (am && pm) ||
    (pm && [9, 11].includes(h)) ||
    (am && ![9, 11].includes(h)) ||
    (h < 9 && !pm)
      ? null
      : String(h < 9 ? h + 12 : h).padStart(2, "0")
  if (![detail.problem, detail.landmark].every((x) => x && text.includes(x)))
    detail.flag = "unclear"
}
