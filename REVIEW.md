# Repair Desk • 20-minute technical review

## 0–3 minutes | Tell one story

Start with the difference between reserved capacity and dispatch. A technician should only travel to a confirmed home. A missed call leaves a hold and a human task. Cancelling releases capacity. Show the three rows in results/report.json and locate the eight remaining cases by their human flag.

## 3–7 minutes | Follow one invocation

Open app.mjs and flow.svg. Graph state carries input, detail, answer, failure and result. Nodes return partial updates. The calling node records the event before running inference. The conditional edge skips expensive extraction for unanswered calls, cancellations, opt-outs and hazards. A second edge chooses staff review or direct audit. The human node flags work for staff and MongoDB persists the queue. There is no live operator or graph resume in this simulation.

Walk through customer 7. The Hindi text contains a landmark and an explicit 4 PM. The parser produces a normalized slot of 16. Tech 1 already has customer 10 at 16. Tech 2 is free. Customer 11 takes Tech 1 at 14. Draw both changes before showing the database.

## 7–10 minutes | Defend the model boundary

- Why LangChain? The prompt, chat model and structured parser compose as runnables. Qwen runs on CPU through a SimpleChatModel adapter. A JSON grammar constrains decoding, Zod checks types, and local normalization checks explicit times and verbatim spans. A valid JSON object can still be factually wrong.
- Why retrieval? Three written facts fit a deterministic bilingual lookup. The generator receives the selected sentence. Exact comparison rejects invented charges. An inspection fee of INR 250 says nothing about the final repair bill. Try a mixed question and explain why a conservative answer matters.
- Why avoid training? Ten paired examples illustrate a label contract. They cannot establish generalization. Evaluate on unseen Hindi, English, code-switching, negations and adversarial prompts. Measure field accuracy, unsafe confirmations, escalation recall and unsupported answers separately.
- What can go wrong? A tiny model can copy prompt examples. Rules may miss phrasing or over-trigger on negation. A missing landmark must never turn into a guessed address. Large-scale retrieval could use multilingual embeddings, metadata filters and a calibrated abstention threshold.

## 10–14 minutes | Show data integrity

Trace one UUID from calls.event to the Mongo document’s _id. SQL owns the customer suppression flag and technician capacity. MongoDB owns the conversation and variable extraction. Demonstrate the unique constraint probe in db.mjs. Two workers competing for the last slot must read availability after taking the lock. The second sees the first commit. The constraint also protects against writers outside this code.

For a larger deployment, use a connection per transaction and lock just the relevant inventory in a consistent order. Replace the global table lock with per-day or per-slot locking. Scale FIFO by explicit signup time and eligibility. The mock assumes increasing IDs represent arrival order and all four customers have opted in to any slot.

## 14–17 minutes | Fail deliberately

Compare a successful booking with the injected timeout. The timeout fails before a response exists. A correct human referral is a successful graph execution. It would be misleading to count a referral as a failed trace. Show the root run and its child nodes. A model exception produces a review hold. A process crash between the SQL commit and Mongo write needs reconciliation.

## 17–20 minutes | Explain the integration

Use integration.pdf. Walk through consent, webhook signature and event deduplication, revision checking, scheduling, outbox and retries. A unique event ID alone rejects a duplicate. A production idempotent endpoint should return the original result on retry. Use least privilege, retention limits and redaction before tracing real conversations.

### Practice without notes

1. If a customer says “actually, I won’t be home”, why keep the slot? They withdrew availability without explicitly cancelling or choosing a new time.
2. If all slots are occupied, what changes? Only the review status and audit. Never release the old reservation until a replacement is secured.
3. What if the waiting list is empty? Cancellation frees the slot and records the shortage. No fictional visit is created.
4. Why might a graph pass while the user experience fails? The guardrail can safely escalate every free-text reply. Monitor completion rates and false escalations alongside safety checks.
5. What would you change first? Add a durable outbox and staff acknowledgement with urgent prioritization. Test provider retries and concurrent updates with separate connections.
