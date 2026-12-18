// Integration tests: the real app + a real MySQL database, called over HTTP.
// Run: npm run test:integration   (needs MySQL; uses a SEPARATE database, vending_test)
//
// The test database is rebuilt from schema.sql + seed.sql before the tests (without the
// 90 days of simulated sales, so every number below comes only from these tests).
require('dotenv').config({ quiet: true });

// Must be set BEFORE the app (and its connection pool) is loaded.
process.env.DB_NAME = process.env.TEST_DB_NAME || 'vending_test';
process.env.LOG_REQUESTS = 'false';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = 'integration-test-secret-that-is-long-enough';
}

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase } = require('../../database/init');

let app;
let pool;
let server;
let base;
const tokens = {};

// Small HTTP helper: returns { status, body, headers }.
async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined || raw ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let parsed = text;
  try { parsed = JSON.parse(text); } catch { /* CSV or plain text */ }
  return { status: res.status, body: parsed, headers: res.headers };
}
const login = async (email, password) => (await call('POST', '/auth/login', { body: { email, password } })).body.token;
const slotOf = async (machineId, code) =>
  (await call('GET', `/machines/${machineId}/slots`, { token: tokens.admin })).body.find((s) => s.slot_code === code);

before(async () => {
  // Safety net: never wipe a database that is not clearly a test database.
  assert.match(process.env.DB_NAME, /_test$/, 'Integration tests must use a *_test database');
  await resetDatabase({ dbName: process.env.DB_NAME, withSales: false, log: () => {} });

  app = require('../../src/app');
  pool = require('../../src/config/db');
  server = app.listen(0); // 0 = any free port
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;

  tokens.admin = await login('admin@vending.local', 'Admin@123');
  tokens.yamada = await login('yamada@vending.local', 'Operator@123');
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

// ---------------------------------------------------------------------
test('health check and security headers', async () => {
  const res = await call('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.database, 'up');
  assert.match(res.headers.get('x-request-id'), /^[0-9a-f]{8}$/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('authentication and roles', async () => {
  assert.ok(tokens.admin && tokens.yamada);
  assert.equal((await call('POST', '/auth/login', { body: { email: 'admin@vending.local', password: 'wrong' } })).status, 401);
  assert.equal((await call('GET', '/machines')).status, 401, 'no token');
  assert.equal((await call('GET', '/machines', { token: 'not.a.token' })).status, 401, 'bad token');
  assert.equal((await call('GET', '/machines', { token: tokens.yamada })).status, 200, 'operators can read');
  assert.equal((await call('POST', '/products', { token: tokens.yamada, body: {} })).status, 403, 'operators cannot write master data');
  assert.equal((await call('GET', '/reports/sales', { token: tokens.yamada })).status, 403, 'reports are admin-only');
});

test('validation, duplicates and request limits', async () => {
  const product = { sku: 'TST-001', name: 'Test Drink', category: 'TEST', base_price: 150, cost_price: 60 };
  assert.equal((await call('POST', '/products', { token: tokens.admin, body: { ...product, base_price: 'abc' } })).status, 400);
  assert.equal((await call('POST', '/products', { token: tokens.admin, body: product })).status, 201);
  const dup = await call('POST', '/products', { token: tokens.admin, body: product });
  assert.equal(dup.status, 409);
  assert.match(dup.body.error, /already exists/);
  assert.equal((await call('POST', '/products', { token: tokens.admin, raw: '{bad json' })).status, 400);
  const huge = JSON.stringify({ name: 'x'.repeat(200 * 1024) });
  assert.equal((await call('POST', '/products', { token: tokens.admin, raw: huge })).status, 413);
  assert.equal((await call('GET', '/nope', { token: tokens.admin })).status, 404);
});

test('a sale reduces stock and records the price', async () => {
  const before = await slotOf(1, 'B1'); // Green Tea - not in any VM-0001 price schedule
  const sale = await call('POST', '/sales', {
    token: tokens.admin,
    body: { machine_id: 1, slot_code: 'B1', quantity: 2, payment_method: 'IC_CARD' },
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.body.unit_price, before.current_price);
  assert.equal(sale.body.total_amount, before.current_price * 2);
  assert.equal(sale.body.location_id, 1, 'location is stored with the sale');
  assert.equal((await slotOf(1, 'B1')).current_qty, before.current_qty - 2);
});

test('parallel purchases never oversell the last items', async () => {
  const { current_qty: stock } = await slotOf(1, 'A5'); // seeded with 4
  const attempts = 10;
  const results = await Promise.all(Array.from({ length: attempts }, () =>
    call('POST', '/sales', { token: tokens.admin, body: { machine_id: 1, slot_code: 'A5' } })));
  const ok = results.filter((r) => r.status === 201).length;
  assert.equal(ok, stock, `exactly ${stock} sales should succeed`);
  assert.equal(results.filter((r) => r.status === 409).length, attempts - stock);
  assert.equal((await slotOf(1, 'A5')).current_qty, 0);
});

test('inventory moves keep the ledger in balance', async () => {
  const product = 9; // Cola
  assert.equal((await call('POST', '/inventory/purchase', { token: tokens.admin, body: { warehouse_id: 1, product_id: product, qty: 100 } })).status, 201);
  const transfer = await call('POST', '/inventory/transfer', {
    token: tokens.yamada,
    body: { from_type: 'WAREHOUSE', from_id: 1, to_type: 'VEHICLE', to_id: 1, items: [{ product_id: product, qty: 40 }] },
  });
  assert.equal(transfer.status, 201);
  assert.equal((await call('POST', '/inventory/transfer', {
    token: tokens.yamada,
    body: { from_type: 'WAREHOUSE', from_id: 1, to_type: 'VEHICLE', to_id: 2, items: [{ product_id: product, qty: 1 }] },
  })).status, 403, 'operators may only use their own truck');

  const slotBefore = await slotOf(1, 'B5'); // Cola slot
  const restock = await call('POST', '/inventory/restock', {
    token: tokens.yamada,
    body: { vehicle_id: 1, machine_id: 1, items: [{ slot_code: 'B5', qty: 10 }] },
  });
  assert.equal(restock.status, 201);
  assert.equal((await slotOf(1, 'B5')).current_qty, slotBefore.current_qty + 10);

  // Every warehouse/truck quantity must equal (stock moved in) - (stock moved out) in the ledger.
  for (const [type, table, key] of [['WAREHOUSE', 'warehouse_stock', 'warehouse_id'], ['VEHICLE', 'vehicle_stock', 'vehicle_id']]) {
    const [rows] = await pool.query(
      `SELECT st.qty,
              (SELECT COALESCE(SUM(IF(to_type = ? AND to_id = st.${key}, qty, 0)), 0)
                    - COALESCE(SUM(IF(from_type = ? AND from_id = st.${key}, qty, 0)), 0)
               FROM stock_movements WHERE product_id = st.product_id) AS ledger
       FROM ${table} st`,
      [type, type]
    );
    for (const row of rows) assert.equal(Number(row.ledger), row.qty, `${type} stock matches the ledger`);
  }
});

test('visit workflow: plan, load, restock, complete', async () => {
  const today = (await pool.query('SELECT CURDATE() AS d'))[0][0].d; // Japan date from the DB clock
  const plan = await call('POST', '/visits/auto-plan', { token: tokens.admin, body: { operator_id: 2, scheduled_date: today } });
  assert.equal(plan.status, 201);
  assert.ok(plan.body.created.length > 0, 'machines with low stock get a visit');

  const loadList = (await call('GET', `/visits/load-list?date=${today}`, { token: tokens.yamada })).body;
  const items = loadList.items.filter((i) => i.to_load > 0).map((i) => ({ product_id: i.product_id, qty: i.to_load }));
  assert.equal((await call('POST', '/inventory/transfer', {
    token: tokens.yamada,
    body: { from_type: 'WAREHOUSE', from_id: 1, to_type: 'VEHICLE', to_id: 1, items },
  })).status, 201);

  const visitId = plan.body.created[0].id;
  assert.equal((await call('POST', `/visits/${visitId}/start`, { token: tokens.yamada })).status, 200);
  const visit = (await call('GET', `/visits/${visitId}`, { token: tokens.yamada })).body;
  const task = visit.tasks[0];
  const room = task.capacity - task.current_qty;
  const done = await call('POST', `/visits/${visitId}/tasks/${task.id}/complete`, { token: tokens.yamada, body: { actual_qty: room } });
  assert.equal(done.status, 200);
  assert.equal(done.body.tasks.find((t) => t.id === task.id).current_qty, task.capacity, 'slot is full');
  assert.equal((await call('POST', `/visits/${visitId}/tasks/${task.id}/complete`, { token: tokens.yamada, body: { actual_qty: 1 } })).status, 409, 'no double completion');

  const completed = await call('POST', `/visits/${visitId}/complete`, { token: tokens.yamada, body: { skip_remaining: true } });
  assert.equal(completed.body.status, 'COMPLETED');
  assert.equal((await call('GET', `/visits/${visitId}`, { token: await login('kobayashi@vending.local', 'Operator@123') })).status, 403);
});

test('price schedules: overlaps rejected, preview applies them', async () => {
  const overlap = await call('POST', '/machines/1/price-schedules', {
    token: tokens.admin,
    body: { name: 'Clash', start_time: '04:00', end_time: '06:00', effective_from: '2026-01-01', items: [{ product_id: 1, price: 100 }] },
  });
  assert.equal(overlap.status, 409, 'overlaps the 22:00-05:00 late-night schedule');
  const morning = (await call('GET', '/machines/1/slots?at=2030-06-03T07:30', { token: tokens.admin })).body.find((s) => s.slot_code === 'A1');
  assert.equal(morning.current_price, 110);
  assert.equal(morning.price_source, 'SCHEDULE');
});

test('reports add up and export CSV', async () => {
  const today = (await pool.query('SELECT CURDATE() AS d'))[0][0].d;
  const sales = (await call('GET', `/sales?from=${today}&to=${today}`, { token: tokens.admin })).body.summary;
  const report = (await call('GET', `/reports/sales?from=${today}&to=${today}&group_by=product`, { token: tokens.admin })).body;
  assert.equal(report.totals.revenue, sales.revenue);
  assert.equal(report.totals.transactions, sales.transactions);

  // Read raw bytes: res.text() would silently remove the BOM we want to check.
  const res = await fetch(`${base}/reports/sales?from=${today}&to=${today}&format=csv`, {
    headers: { Authorization: `Bearer ${tokens.admin}` },
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="sales_by_day_/);
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf', 'UTF-8 BOM for Excel');
  assert.match(bytes.toString('utf8', 3), /^Date \(日付\),.*\r\n/);
});

test('repeated failed logins are blocked', async () => {
  const body = { email: 'kobayashi@vending.local', password: 'wrong-password' };
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/auth/login', { body })).status, 401);
  const blocked = await call('POST', '/auth/login', { body });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  const evenCorrect = await call('POST', '/auth/login', { body: { ...body, password: 'Operator@123' } });
  assert.equal(evenCorrect.status, 429, 'still blocked during the lock-out window');
  assert.equal((await call('POST', '/auth/login', { body: { email: 'admin@vending.local', password: 'Admin@123' } })).status, 200, 'other users are not affected');
});
