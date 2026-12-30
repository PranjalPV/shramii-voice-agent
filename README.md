# Repair Desk

**Pranjal Verma · Shramii AI/ML internship**

Repair Desk simulates next-day appliance repair calls in English and Hindi. It records every keypad response, extracts details, answers supported questions and builds a dispatch list. All customers are fictional. The simulation never dials a number.

[Three-minute demo (MP4)](https://raw.githubusercontent.com/PranjalPV/shramii-voice-agent/main/demo.mp4) · [Integration design](integration.pdf) · [Test evidence](results/live-results.json) · [Database export](results/report.json) · [Confirmed trace](https://aws.smith.langchain.com/public/745e6457-5e55-4ae4-8186-412e9c8d0f0e/r) · [Timeout trace](https://aws.smith.langchain.com/public/0136ba10-7483-47b4-b82a-b83bdc014bfd/r) · [10 JSONL examples](samples.jsonl) · [Technical review](REVIEW.md)

![Call flow](flow.svg)

## Run a fresh checkout

Use Node.js 24, npm and Docker Compose v2. The app runs on the host. Compose starts PostgreSQL and MongoDB on loopback ports 55439 and 27039. The included database credentials are only for a disposable local demo.

```sh
npm ci
cp .env.example .env
docker compose up -d --wait
npm test
```

Choose one model before running the graph.

- **Local CPU** — create the .local directory and download [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf) as .local/qwen.gguf. Alternatively set MODEL_PATH to the downloaded file. The model weights are excluded from Git.
- **Hosted** — set OPENAI_API_KEY in .env to select ChatOpenAI. OPENAI_MODEL defaults to gpt-4o-mini. This sends mock text to the provider and may incur charges.

For the local option, run these commands from the project root in Bash or PowerShell 7. On Windows, use curl.exe if curl is a PowerShell alias.

```sh
mkdir .local
curl -fL --retry 3 -o .local/qwen.gguf https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf
```

Set LANGSMITH_API_KEY in .env to enable hosted tracing. Change LANGSMITH_ENDPOINT to your workspace region if necessary. Leave the key blank for local use. Keep all secrets outside Git.

```sh
npm run batch
npm start
npm start -- --report
docker compose stop
```

Batch seeds ten bookings, three technicians and four standby customers in fresh database namespaces. Each rerun retains earlier namespaces and replaces the local JSON evidence. Interactive mode keeps a separate persistent board. Choose a pending ID, then 1, 2, 3 or Enter for no answer. Try customer 7 with key 3 and “एसी लीक, पार्क, शाम 4 बजे”. Press Enter to skip the FAQ. The report switch reads the interactive board.

For native databases skip Compose and set DATABASE_URL and MONGO_URL to dedicated instances. The SQL role needs schema creation privileges. All dates use Asia/Kolkata. Run a batch within one local calendar day.

## What was checked

| Case | Input | Decision | Booking effect |
|---|---|---|---|
| 1 | 7 | invalid | Hold for manual confirmation |
| 2 | No answer | unanswered | Preserve the original slot |
| 3 | 1 then unavailable | conflict | Clarify before releasing |
| 4 | Maybe after lunch | unclear | Ask staff for an exact time |
| 5 | 09 already full | full | Keep old slot and request alternatives |
| 6 | Burning smell | urgent | Immediate human escalation |
| 7 | Total repair cost | unknown | Admit uncertainty and hand off |
| 8 | Do not call again | optout | Block calls and request non-call resolution |

The case number is the scenario order, separate from the customer ID. Each required case is a safe handoff. Customer 9 confirms 14 and receives the inspection quote. Customer 7 moves to 16, freeing 14 for customer 11. The dispatch view contains these three visits. Remaining holds consume capacity without authorizing travel. Standby IDs encode FIFO and all four are pre-consented for any opening. Policy tests also cover cancellation, blocked and empty standby lists, Hindi numerals, conflicting times and unsupported questions. A response like “after 11” needs clarification. “AC leaking near Ram Nagar at 2 pm” resolves to 14.

## Why these components

- **LangGraph** routes recorded calls to details or straight to a decision. Clear hazards and opt-outs bypass inference. A conditional human node plus a persisted queue represents handoff.
- **LangChain** composes prompts and model calls. Local decoding uses a JSON grammar and Zod parser. Explicit text spans and clock times correct small-model errors. Hosted inference uses withStructuredOutput. Missing fields or model failure lead to review.
- **RAG** uses the small bilingual FAQ and price list in policy.mjs. Unique keyword matches supply the source sentence to the prompt. Local generation is constrained to that approved quote. A verbatim check rejects deviations. Unsupported questions go to staff. Inspection is INR 250, basic filter cleaning INR 150 and service hours 09–18. Total repair cost depends on diagnosis.
- **PostgreSQL** ties customers, technicians, visits, waiting and responses together with stable keys. A transaction locks inventory during the move and refill. UNIQUE(day,tech,slot) rejects collisions. The batch attempts a duplicate and rolls back. The schedule view derives dispatch from committed visits.
- **MongoDB** stores variable conversation turns, extracted JSON, FAQ answers and decision reasons in one document per event. Its _id matches calls.event. Audit writes follow the SQL commit, leaving a crash window. The proposed integration adds an outbox, retries and reconciliation.

Use the space value from results/report.json as the PostgreSQL search path and the MongoDB database suffix (repair_ followed by space). Interactive mode uses interactive and repair_interactive.

```sql
SET TIME ZONE 'Asia/Kolkata';
SELECT * FROM schedule WHERE day=current_date+1 ORDER BY technician,slot;
```

```javascript
db.calls.findOne({status:"confirmed"})
db.calls.find({human:true},{status:1,reason:1,_id:0})
```

## Reproduce the evidence

After a traced batch, run `npm run traces` to read back both root runs and generate private links. `npm run traces -- --share` creates public links for those mock traces. The failed invocation deliberately throws a simulated telephony timeout before receiving a response. The successful invocation includes FAQ retrieval, extraction and scheduling. Local UUIDs alone do not prove upload.

On Windows with Python 3.11, Edge, PowerShell 7 and the Microsoft Zira Desktop voice, install `pip install -r demo-requirements.txt`, then run `python demo.py`. The renderer uses the exported records and the default Windows voice. The submitted video uses a separate AI-generated narration track based on my voice. The private reference audio is excluded from this repository. The renderer checks page dimensions and produces a one-page integration PDF.

This is a bounded simulation. The FAQ uses phrase matching, the small model can misinterpret unusual phrasing, and staff review is a queue without an operator UI. Production work is outlined in [the integration design](integration.html). No training or real customer data is involved.
