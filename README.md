# Smart Vending Machine Operations Platform

[![CI](https://github.com/kyathi-sravanam/smart-vending-machine/actions/workflows/ci.yml/badge.svg)](https://github.com/kyathi-sravanam/smart-vending-machine/actions/workflows/ci.yml)

**スマート自販機管理システム**: a management platform for a fleet of vending machines, modeled on how Japanese vending operators run their business. It covers sales analytics, slot layouts, warehouse-to-truck-to-machine inventory, and stockout prediction.

Built with plain **HTML/CSS/JavaScript**, **Node.js + Express**, and **MySQL**. There is no frontend framework and no ORM, so the SQL, transactions and layering stay visible.

![Dashboard](docs/screenshots/dashboard.png)

## Features

| Module | What it does |
|---|---|
| **Dashboard** | Today, week and month revenue compared with the same point in the previous period (e.g. today vs. the same weekday last week, 前週同曜日比). Also shows a 30-day trend, top products, revenue by location, stockout alerts and per-machine performance. |
| **Sales analytics** | Filter by period, location, machine and product. Shows the daily trend, sales by hour of day and weekday, product share and gross profit (粗利), and machine and location breakdowns. |
| **Sales** | Records each vend with row locking, so two buyers can't both get the last can. Paginated history with filters and a payment-method mix (IC card, cash, QR, credit). |
| **Machines and slots** | Visual slot grid for each machine. Assign products per slot with HOT/COLD compatibility checks, capacity, restock level and per-slot price overrides. Resize the layout. |
| **Inventory** | Warehouse, truck and machine stock. Receive supplier deliveries (入荷), load and return trucks (積込/返却), restock machines (補充), and correct stock counts (棚卸). Every change is written to an audit ledger. |
| **7-day forecast** | Daily revenue and unit forecasts by company, machine, location or product. Uses a weighted same-weekday average with a capped growth adjustment, so it's explainable without ML libraries. Accuracy is measured with a 4-week rolling backtest (WAPE) against a naive "same as last week" baseline, and shown in the UI. Reorder suggestions cover 14 days of forecast demand. |
| **Dynamic pricing** | Up to 3 time-of-day price schedules per machine, such as a morning commuter discount or a late-night premium that crosses midnight. Overlapping schedules are rejected. A price preview shows the slot grid at any moment. Scheduled price changes (価格改定), e.g. "Cola ¥180 → ¥190 from April 1", are applied automatically by a background job. Each sale is charged schedule price > slot price > base price. |
| **Field operations** | Visits with restock tasks generated automatically from stockout risk, and one-click auto-planning of a day's route. Each operator gets a loading list (積込リスト: needed vs. on truck) with one-tap loading, plus a phone-friendly visit screen (start → restock each slot → complete). Restocking a task updates the inventory and the ledger in the same transaction. |
| **Stockout detection** | Lists sold-out and low slots, and predicts slots that will run out within N days from the last 7 days' sales rate. Shows days of stock cover per product. |
| **Reports** | Sales (by day, product, machine, location or payment, with cost, gross profit and margin), inventory (stock by place, value at cost, and the period's movements), machine performance, and a monthly **location fee settlement** (設置先精算: fixed fee + % of sales, rounded down to the yen). Preview on screen or download as **CSV for Japanese Excel** (UTF-8 BOM, CRLF line endings, CSV-injection safe). |
| **Products and locations** | Product master with price and cost. Locations with a fixed monthly fee and/or a percentage of sales. |
| **Users and roles** | JWT login with **Admin** and **Operator** roles. Operators land on their route after login, see only their own visits, and can only move stock with the truck assigned to them. |

The interface is in English with Japanese labels, and all dates and times use Japan Standard Time.

| Slot layout | Stockout alerts |
|---|---|
| ![Slot layout](docs/screenshots/slot-layout.png) | ![Stockout alerts](docs/screenshots/stockout-alerts.png) |

## Architecture

```
Browser (HTML/CSS/JS)  ──fetch() + JWT──►  Express REST API  ──mysql2 pool──►  MySQL 8
                                           routes → middleware (auth, validation)
                                                  → controllers → services → models
```

- **Routes** map URLs to controllers. **Middleware** handles authentication (401), role checks (403) and turning errors into JSON.
- **Controllers** read the request and send the response. **Services** hold the business rules. **Models** contain only SQL.
- **Transactions** wrap multi-step changes such as creating a machine with its slots, recording a sale, or moving stock.

### Design decisions

- **Snapshots on sales.** Each sale stores its `unit_price` and `location_id` at the time of sale, so later price changes or machine moves never rewrite history.
- **One stock ledger.** Every stock change goes through a single `moveStock()` function that locks the rows, checks availability and writes a `stock_movements` row. Warehouse and truck quantities always reconcile with the ledger.
- **Concurrency.** `SELECT … FOR UPDATE` row locks prevent overselling. In a test, 12 parallel purchases of the last 4 cans produced 4 successes and 8 refusals. Multi-item operations lock rows in a fixed order to avoid deadlocks.
- **Business rules as pure functions.** Pricing (`src/utils/pricing.js`: windows that cross midnight, overlap detection) and forecasting (`src/utils/forecast.js`) have no database or clock access, and are covered by unit tests. Live sales, the slot screen and the sales simulator all share the same pricing function.
- **One report definition, two formats.** Each report returns typed columns and rows. The page renders them generically, and the CSV exporter writes the same data, so the preview and the download can't disagree.
- **Honest forecast accuracy.** The forecast is judged against a naive baseline on a 4-week rolling backtest. A single week proved too noisy to tell the methods apart. On the sample data, company-wide error is 4.4% vs 5.8% for the naive baseline.
- **Security basics.**
  - Passwords are hashed with bcrypt.
  - Tokens are JWTs, and only the expected signing algorithm is accepted.
  - Roles are checked in middleware, and operators are additionally scoped to their own truck and visits in the services.
  - Every SQL query uses placeholders. Identifiers that can't use placeholders come only from fixed lists in the code.
  - A strict Content-Security-Policy allows only the app's own scripts, and user text is always rendered with `textContent`.
  - After 5 failed logins, that email + IP is locked out for 15 minutes. Login takes the same time whether or not the email exists, so accounts can't be discovered.
  - Request bodies are limited to 100 KB, and the server checks its configuration at start-up.
- **Observability.** Each API request gets an ID and one log line (JSON in production). A 500 response returns only that ID, never internal details.
- **Japan time everywhere.** Database sessions run at `+09:00`, whatever timezone the server machine uses.
- **Soft delete.** Products, locations and users are deactivated rather than deleted, so historical records stay valid.
- **Fair comparisons.** Period-to-date figures are compared with the same elapsed time in the previous period, and the trend chart lines up the same weekdays.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript, Chart.js (bundled locally) |
| Backend | Node.js 22+, Express 5 |
| Database | MySQL 8 (`mysql2` driver, no ORM) |
| Auth | `bcryptjs` password hashing, `jsonwebtoken` |
| Tools | VS Code, Git, Postman, GitHub Actions (CI) |

## Getting started

**Requirements:** Node.js 22 or later, and MySQL 8 running locally.

```bash
git clone https://github.com/kyathi-sravanam/smart-vending-machine.git
cd smart-vending-machine
npm install

cp .env.example .env      # then set DB_PASSWORD and a long random JWT_SECRET
npm run db:reset          # creates the schema, sample data and 90 days of sales
npm run dev               # http://localhost:3000
```

`npm run db:reset` **deletes and rebuilds** the database. Use `npm run db:simulate` to regenerate only the sales history.

## Testing

| Command | What it runs |
|---|---|
| `npm test` | **Unit tests** (31): pricing rules, forecasting, CSV export and configuration checks. No database needed. |
| `npm run test:integration` | **Integration tests** (10): the real app and MySQL over HTTP. Covers logins and roles, validation, sales and overselling under concurrency, ledger reconciliation, the visit workflow, price schedules, report totals and CSV, and login rate limiting. |
| `npm run test:all` | Both |

Integration tests rebuild a **separate `vending_test` database** (they refuse to run on a database whose name doesn't end in `_test`), so your development data is never touched. GitHub Actions runs both suites on every push against a MySQL 8 service.

All tests use Node's built-in test runner, so no extra packages are needed.

For production set-up (systemd, Nginx + HTTPS, a restricted database user, backups), see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@vending.local` | `Admin@123` |
| Operator | `yamada@vending.local` | `Operator@123` |
| Operator | `kobayashi@vending.local` | `Operator@123` |

### Sample data

The seed data has 5 Tokyo locations (a station, an office, a university, a hospital and a park), 7 machines and 12 drinks. A seeded simulator generates about 32,000 sales over 90 days with realistic patterns: commuter rush hours at the station, quiet office weekends, busier park weekends, morning coffee and gradual growth.

## API overview

All endpoints are under `/api` and need `Authorization: Bearer <token>`, except login and health. `GET` endpoints are open to any logged-in user. Endpoints marked *admin* need the Admin role.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me` |
| Users | `GET/POST /users`, `GET/PATCH /users/:id` *(admin)* |
| Locations | `GET/POST /locations`, `GET/PATCH /locations/:id` |
| Products | `GET/POST /products`, `GET/PATCH /products/:id` |
| Machines | `GET/POST /machines`, `GET/PATCH /machines/:id`, `PUT /machines/:id/layout` |
| Slots | `GET /machines/:id/slots`, `PATCH /machines/:id/slots/:slotId` |
| Sales | `GET /sales` (filters + pagination), `POST /sales` |
| Inventory | `GET /inventory/overview`, `/stockouts`, `/warehouses`, `/vehicles`, `/movements`; `POST /inventory/purchase`, `/transfer`, `/restock`, `/adjust` |
| Visits | `GET /visits`, `GET /visits/load-list`, `GET /visits/:id`; `POST /visits`, `/visits/auto-plan`, `/visits/:id/cancel` *(admin)*; `POST /visits/:id/start`, `/visits/:id/complete`, `/visits/:id/tasks/:taskId/complete`, `/visits/:id/tasks/:taskId/skip` |
| Pricing | `GET/POST /machines/:id/price-schedules`, `PATCH /machines/:id/price-schedules/:scheduleId`, `GET /price-schedules`; `GET/POST /price-changes`, `POST /price-changes/:id/cancel`, `POST /price-changes/apply-due` |
| Reporting | `GET /dashboard`, `GET /analytics`, `GET /forecast` |
| Reports *(admin)* | `GET /reports/sales?from&to&group_by`, `/reports/inventory`, `/reports/machines`, `/reports/settlement?month=YYYY-MM`; add `&format=csv` to download |

## Project structure

```
├─ server.js               entry point
├─ src/
│  ├─ config/db.js         MySQL connection pool (Japan time)
│  ├─ routes/              URL → controller
│  ├─ middleware/          auth, login limiter, security headers, request log, errors
│  ├─ controllers/         HTTP in/out
│  ├─ services/            business rules
│  ├─ models/              SQL
│  ├─ jobs/                background job (scheduled price changes)
│  └─ utils/               validation, transactions, dates, pricing rules, errors
├─ test/unit/              unit tests (node:test, no database)
├─ test/integration/       API tests against a separate MySQL test database
├─ .github/workflows/      CI: runs all tests on every push
├─ public/                 frontend (pages/, js/, css/, vendor/)
├─ database/               schema.sql, seed.sql, sales simulator, reset script
└─ docs/screenshots/
```

## Roadmap

- [x] Phases 0–7: setup, schema, auth, master data, slots, sales, inventory, dashboard and analytics
- [x] Operator field operations: visit schedules, restock tasks, loading list, mobile route view
- [x] Dynamic pricing: up to 3 time-based price schedules per machine, scheduled price changes
- [x] 7-day sales forecasting with backtested accuracy and reorder suggestions
- [x] Reports with CSV export and location fee settlement
- [x] Hardening: integration tests, CI, security headers, login rate limiting, request logging, deployment guide

Possible next steps:
- database migrations instead of a reset script
- per-machine API keys for sales telemetry
- storing the cost price on each sale
- holiday-aware (祝日) forecasting
- a Docker image

![Sales analytics](docs/screenshots/analytics.png)
