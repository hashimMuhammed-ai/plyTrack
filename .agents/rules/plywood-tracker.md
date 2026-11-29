# Antigravity Rules: Plywood Expense & Sales Tracker
 
## Workflow
 
- Before any work, read `PROJECT_BRIEF.md` and `TASKLIST.md`.
- Work on **only the next unchecked task** in `TASKLIST.md`. Do not start later tasks.
- When a task's "Done when" condition is met, tick its checkbox in `TASKLIST.md`.
- Do not build anything listed as out of scope in the brief (stock, GST, voice, multi-user).
- Ask before adding a dependency that is not in the brief's tech stack, or before changing the data model.
- If the brief and the task list disagree, stop and ask.
## Code Standards
 
- TypeScript strict mode everywhere. No `any`; use `unknown` and narrow it.
- Types, enums and zod schemas used by both apps live in `libs/shared-types`. Never redefine them in an app.
- Backend: NestJS modules per feature (auth, categories, customers, suppliers, transactions, entries, reports). Controllers stay thin; logic lives in services. Validate every request body with DTOs or zod.
- Mobile: functional components and hooks only. All API calls go through the single API client. No hard-coded URLs or secrets in components.
- Use clear names and small functions. Add comments only where the reason is not obvious.
## Money and Dates
 
- Money is `Decimal(14,2)` in the database. Never use JavaScript floats for money math. Use `decimal.js` or do sums in SQL.
- Balances and report totals are **always computed from transactions**, never stored.
- Store dates in UTC. Interpret "today", daily and monthly boundaries in `Asia/Kolkata`.
- Display currency in INR with Indian digit grouping (₹1,00,000).
## AI Parsing
 
- The LLM only extracts fields into JSON. It never calculates totals or balances.
- Always call it with temperature 0, the fixed category list, and a strict schema.
- Always validate the LLM output with the shared zod schema before using it. If validation fails, return a clear error, never partial data.
- Never save a transaction from `/entries/parse`. Saving happens only in `/entries/confirm` after the owner confirms.
- Never silently create or merge customers/suppliers. When a name is new or close to an existing one, ask the owner.
## Security
 
- Secrets only in environment variables. Never commit `.env`. Keep `.env.example` updated.
- Every endpoint requires a JWT except `POST /auth/login`.
- Hash the owner password (bcrypt or argon2). Never log passwords, tokens, or API keys.
- Rate-limit `/entries/parse` to protect the LLM quota.
## Testing
 
- Write unit tests for: balance calculation, P&L totals, amount and date normalisation, party matching.
- Keep a parser test file of example sentences with expected results, and add to it whenever a new sentence fails.
- Run tests before ticking a task as done.
