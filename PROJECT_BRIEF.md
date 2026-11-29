# PROJECT BRIEF: Plywood Expense & Sales Tracker
 
## 1. Overview
 
A mobile app for a plywood company owner to record expenses, sales and payments by typing plain English sentences. The system works out the type, category, amount, customer/supplier and payment status automatically, shows the result for confirmation, then saves it.
 
Example: typing `wood buyed 100000` creates an **Expense** in category **Wood** for ₹1,00,000.
 
## 2. Users & Scope (Version 1)
 
- **One user only: the owner.** No roles, no multi-tenancy. Simple login (email + password, JWT).
- **English only.** Typing only (no voice).
- **Internal tracking only.** No GST fields.
- **Offline support:** not required. Only add if it is easy (see optional task in TASKLIST).
- **Out of scope for v1:** stock/inventory, GST, voice input, multiple users, Malayalam input.
## 3. Tech Stack
 
| Layer | Choice |
|---|---|
| Monorepo | Nx |
| Backend | NestJS + TypeScript (`apps/api`) |
| Database | PostgreSQL + Prisma |
| Mobile | React Native with Expo + TypeScript (`apps/mobile`) |
| Shared code | `libs/shared-types` (DTOs, enums, zod schemas used by both apps) |
| AI parsing | Gemini (or Groq) with structured JSON output validated by zod |
| PDF reports | Generated on the backend (pdfkit or pdfmake) |
| Auth | JWT, single seeded owner account |
 
## 4. Core Flow: Natural-Language Entry
 
1. Owner types a sentence in the app.
2. App calls `POST /entries/parse` with `{ text }`.
3. Backend sends the text to the LLM with the fixed category list and a strict JSON schema.
4. Backend validates the output with zod, matches customer/supplier names against existing records, and returns a **draft**.
5. App shows a confirmation card (type, category, amount, party, quantity, paid vs pending). Owner can edit any field.
6. Owner taps Confirm. App calls `POST /entries/confirm`. Only now is anything saved.
### Draft shape (ParsedEntry)
 
```
type: EXPENSE | SALE | PAYMENT_RECEIVED | PAYMENT_MADE
amount: number
amountPaid: number            // paid at the time of the entry
categoryId?: string           // expenses only
itemName?: string
quantity?: number
unit?: string                 // "sheets", "cft", etc.
customerName?: string
supplierName?: string
customerMatches?: [{ id, name }]   // possible existing matches
supplierMatches?: [{ id, name }]
date: string                  // ISO date, defaults to today (Asia/Kolkata)
rawText: string
needsClarification: boolean
clarificationQuestions: string[]
```
 
### Example sentences the parser must handle
 
| Text | Result |
|---|---|
| `wood buyed 100000` | EXPENSE, Wood, 100000, fully paid |
| `labour 8000` | EXPENSE, Labour, 8000 |
| `transport charge 3500` | EXPENSE, Transport, 3500 |
| `sold 20 sheets to Ravi 45000` | SALE, customer Ravi, qty 20 sheets, 45000, fully paid |
| `sold 20 sheets to Ravi 45000 paid 20000` | SALE, amountPaid 20000, pending 25000 |
| `bought veneer from Suresh 60000 paid 10000` | EXPENSE, Veneer, supplier Suresh, pending 50000 |
| `Ravi paid 20000` | PAYMENT_RECEIVED, customer Ravi |
| `paid Suresh 25000` | PAYMENT_MADE, supplier Suresh |
| `1 lakh for wood` / `wood 1L` | amount 100000 |
 
### Parser rules
 
- The LLM only extracts fields. It never does arithmetic or computes balances.
- Category must be one of the fixed category list. If nothing fits, use `Other` and set `needsClarification`.
- If no payment information is given, default to **fully paid**. The confirmation card must show Paid / Pending clearly and let the owner edit it.
- If the text contains words like credit, pending, due, balance, later, treat the unpaid part as pending when an amount is given; otherwise ask.
- **Name doubts:** if a customer/supplier name is new, or matches more than one existing record, or is a close but not exact match (e.g. "Ravi" vs "Ravi K"), the draft must ask the owner (`Did you mean Ravi K, or is this a new customer?`). Never silently create duplicates or silently merge.
- Missing amount or ambiguous type → `needsClarification` with a specific question.
## 5. Data Model
 
Money fields are `Decimal(14,2)` in rupees. Never use floats for money.
 
**User**: id, email, passwordHash
 
**Category** (expense categories): id, name (unique), isActive
Seed: Wood, Veneer, Labour, Transport, Glue & Chemicals, Electricity, Rent, Fuel, Maintenance, Salary, Other.
 
**Customer**: id, name (unique, case-insensitive), phone?, createdAt
 
**Supplier**: id, name (unique, case-insensitive), phone?, createdAt
 
**Transaction**
- id
- type: `EXPENSE | SALE | PAYMENT_RECEIVED | PAYMENT_MADE`
- date
- amount
- amountPaid (paid/received at the time of the entry; for payment types this equals amount)
- categoryId? (expenses)
- customerId? (sales, payments received)
- supplierId? (expenses with a supplier, payments made)
- itemName?, quantity?, unit?
- rawText (original typed sentence)
- notes?
- createdAt, updatedAt, deletedAt? (soft delete)
## 6. Business Rules
 
- **Customer balance (they owe us)** = Σ(SALE.amount − SALE.amountPaid) − Σ(PAYMENT_RECEIVED.amount) for that customer.
- **Supplier balance (we owe them)** = Σ(EXPENSE.amount − EXPENSE.amountPaid) for expenses linked to that supplier − Σ(PAYMENT_MADE.amount).
- An expense with no supplier is a plain cash expense, fully paid.
- A payment received/made reduces the balance only. It is **not** income or expense, so it must not affect profit.
- **Profit & Loss (simple, accrual basis):** Profit = Σ SALE.amount − Σ EXPENSE.amount for the period. Also show "Pending to receive" and "Pending to pay" as separate figures.
- Edits and deletes are allowed; deletes are soft. Balances and reports are always computed from transactions, never stored.
- All dates are interpreted in `Asia/Kolkata`. "Daily" and "monthly" boundaries use that timezone.
- Currency is INR. Display with Indian digit grouping (₹1,00,000).
## 7. API Endpoints (all JWT-protected except login)
 
- `POST /auth/login`
- `POST /entries/parse`: text → draft
- `POST /entries/confirm`: draft → saved transaction
- `GET /transactions` (filters: type, category, customer, supplier, date range, pagination)
- `GET /transactions/:id`, `PATCH /transactions/:id`, `DELETE /transactions/:id`
- `GET /categories`, `POST /categories`, `PATCH /categories/:id`
- `GET /customers`, `GET /customers/:id` (with ledger and balance), `POST`, `PATCH`
- `GET /suppliers`, `GET /suppliers/:id` (with ledger and balance), `POST`, `PATCH`
- `GET /reports/daily?date=`
- `GET /reports/monthly?month=YYYY-MM`
- `GET /reports/category-wise?from=&to=`
- `GET /reports/pdf?type=daily|monthly&date=|month=`
## 8. Screens (mobile)
 
1. **Login**
2. **Home / Add Entry**: large text input, send button, recent entries list, today's summary (sales, expenses)
3. **Confirm Entry** (bottom sheet): editable draft, paid/pending shown clearly, clarification questions with tappable answers (e.g. name matches)
4. **Transactions**: list with filters (type, category, date range), tap to open detail
5. **Transaction Detail**: view, edit, delete
6. **Customers**: list with pending balance; **Customer Detail**: ledger of sales and payments, balance
7. **Suppliers**: list with amount owed; **Supplier Detail**: ledger, balance
8. **Reports**: daily and monthly P&L, category-wise expense breakdown, pending to receive / pay, **Export PDF** (opens share sheet)
9. **Settings**: manage categories, logout
## 9. Reports
 
- **Daily P&L:** total sales, total expenses, profit for one day, plus that day's transactions.
- **Monthly P&L:** same for a month, with a day-by-day breakdown.
- **Category-wise expenses:** amount and percentage per category for a date range.
- **PDF:** daily and monthly P&L with category breakdown, company name header, generated date.
## 10. Assumptions (change if wrong)
 
- P&L uses the full sale and expense amounts (accrual), not only cash received or paid.
- Default is "fully paid" when no payment info is given, and the owner confirms before saving.
- Customers and suppliers are separate lists (the same person is not both).
 