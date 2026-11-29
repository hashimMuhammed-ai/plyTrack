# TASK LIST: Plywood Expense & Sales Tracker
 
Work through tasks **in order**. Do one task at a time. Tick the box only when its "Done when" condition is met. Read `PROJECT_BRIEF.md` before starting any task.
 
---
 
## Phase 0: Project Setup
 
- [x] **0.1 Create Nx monorepo**
  Create an Nx workspace with `apps/api` (NestJS), `apps/mobile` (Expo React Native, TypeScript), and `libs/shared-types`.
  *Done when:* `nx serve api` starts and `nx start mobile` opens the Expo dev server, both importing from `@plywood/shared-types`.
- [x] **0.2 Database setup**
  Add `docker-compose.yml` with PostgreSQL. Add Prisma to `apps/api`. Add `.env.example` with `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `OWNER_EMAIL`, `OWNER_PASSWORD`.
  *Done when:* `docker compose up` runs Postgres and Prisma connects.
- [x] **0.3 Shared types**
  In `libs/shared-types` define enums (`TransactionType`), zod schemas and TypeScript types for `ParsedEntry`, `Transaction`, `Customer`, `Supplier`, `Category`, report responses.
  *Done when:* both apps import these types with no errors.
---
 
## Phase 1: Backend Core
 
- [x] **1.1 Prisma schema and seed**
  Create the models from the brief (User, Category, Customer, Supplier, Transaction). Run the migration. Seed the owner user (from env, password hashed) and the default categories.
  *Done when:* migration applies cleanly and seed creates the owner and 11 categories.
- [x] **1.2 Auth**
  `POST /auth/login` returning a JWT. Global JWT guard; only login is public.
  *Done when:* protected endpoints return 401 without a token and work with one.
- [x] **1.3 Categories module**
  List, create, rename, deactivate.
  *Done when:* endpoints work and the seeded categories are returned.
- [x] **1.4 Customers and Suppliers modules**
  List, create, update, find by name (case-insensitive, fuzzy search). Detail endpoints return the ledger and computed balance.
  *Done when:* creating a duplicate name (case-insensitive) is rejected.
- [x] **1.5 Transactions module**
  CRUD with soft delete, filters (type, category, customer, supplier, date range) and pagination. Validate that required fields match the type (e.g. SALE needs a customer when `amountPaid < amount`).
  *Done when:* all four transaction types can be created, listed and filtered.
- [x] **1.6 Balance service + tests**
  Implement customer and supplier balance calculation exactly as in the brief. Unit tests for: credit sale, partial payment, full payment, supplier credit purchase, payment made.
  *Done when:* tests pass for all cases above.
---
 
## Phase 2: AI Parsing
 
- [x] **2.1 LLM service**
  Create a service that calls Gemini with the fixed category list and a strict JSON schema (temperature 0). Validate output with the shared zod schema. Handle invalid or failed output with a clear error.
  *Done when:* a malformed model response never reaches the caller as a valid draft.
- [x] **2.2 Amount and date normalisation**
  Handle `1 lakh`, `1L`, `50k`, `1,00,000`, commas and the ₹ sign. Resolve dates like "today", "yesterday" in `Asia/Kolkata`.
  *Done when:* unit tests cover each format.
- [x] **2.3 Party matching**
  Match extracted customer/supplier names against existing records (exact, then fuzzy). Fill `customerMatches` / `supplierMatches` and set `needsClarification` with a question when a name is new, close, or ambiguous.
  *Done when:* "Ravi" with an existing "Ravi K" produces a clarification question, never a silent merge.
- [x] **2.4 Parse endpoint**
  `POST /entries/parse` returns a draft and saves nothing.
  *Done when:* every example sentence in the brief returns the expected draft.
- [x] **2.5 Confirm endpoint**
  `POST /entries/confirm` takes the (possibly edited) draft, creates the customer/supplier if the owner chose "new", and saves the transaction.
  *Done when:* confirmed drafts appear in `/transactions` and balances update.
- [x] **2.6 Parser test suite**
  Add a test file with at least 20 example sentences (including typos like "buyed", "paid", "pending") and their expected results.
  *Done when:* the suite runs and the pass rate is reported.
---
 
## Phase 3: Reports
 
- [x] **3.1 P&L reports**
  Daily and monthly endpoints returning sales, expenses, profit, pending to receive, pending to pay, and the list of transactions or day-by-day breakdown. Use `Asia/Kolkata` day boundaries.
  *Done when:* numbers match a manual calculation on seeded sample data.
- [x] **3.2 Category-wise report**
  Expense total and percentage per category for a date range.
  *Done when:* percentages add up to 100%.
- [x] **3.3 PDF generation**
  `GET /reports/pdf` returns a PDF for daily or monthly P&L with the category breakdown.
  *Done when:* the PDF opens correctly and matches the JSON report.
---
 
## Phase 4: Mobile App
 
- [x] **4.1 App foundation**
  Navigation, API client (single place for base URL and token), secure token storage, theme, Indian currency formatter.
  *Done when:* the app can call a protected endpoint after login.
- [x] **4.2 Login screen**
  *Done when:* a successful login stores the token and opens Home; wrong credentials show an error.
- [x] **4.3 Home / Add Entry screen**
  Text input, send button, loading state, recent entries, today's summary.
  *Done when:* typing a sentence calls `/entries/parse`.
- [x] **4.4 Confirm Entry sheet**
  Show the draft with editable fields, clear Paid / Pending display, tappable answers for clarification questions (name matches). Confirm saves; Cancel discards.
  *Done when:* the full flow from typed text to saved transaction works end to end.
- [x] **4.5 Transactions list and detail**
  Filters, pagination, edit, delete with confirmation.
  *Done when:* edits and deletes are reflected in lists and balances.
- [x] **4.6 Customers and Suppliers screens**
  Lists with balances, detail screens with ledger.
  *Done when:* entering "Ravi paid 20000" reduces Ravi's balance on screen.
- [x] **4.7 Reports screen**
  Daily and monthly P&L, category-wise breakdown, Export PDF via the share sheet.
  *Done when:* exported PDF can be opened and shared.
- [x] **4.8 Settings screen**
  Manage categories, logout.
  *Done when:* a new category is available to the parser immediately.
---
 
## Phase 5: Polish
 
- [x] **5.1 Error and empty states**
  Network errors, empty lists, LLM failure message with a retry button.
- [x] **5.2 Input safety**
  Prevent double submission, validate all inputs on the backend, rate-limit `/entries/parse`.
- [x] **5.3 Deployment notes**
  Write a README section for deploying the API and building the Android APK.
- [x] **5.4 (Optional) Offline queue**
  Only if simple: queue confirmed entries locally when offline and sync when online. Skip if it needs a major redesign.
 