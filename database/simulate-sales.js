// Generates realistic sales history for every installed machine.
// Usage: npm run db:simulate   (also runs automatically at the end of npm run db:reset)
//
// Patterns built in, so dashboards and forecasts have something real to find:
//   - location type sets daily volume and the busy hours (station rush hours, office lunch ...)
//   - day of week (offices/schools quiet at weekends, parks busier)
//   - product mix (coffee in the morning, sports drinks outdoors)
//   - slow upward trend + random noise
// Historical sales do NOT change current slot stock (that is today's snapshot).

const { resolvePrice } = require('../src/utils/pricing');

const DAYS = 90;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

// Average vends per machine per day, and multipliers for Sun..Sat (index 0 = Sunday).
const LOCATION_PROFILES = {
  STATION:  { daily: 85, week: [0.7, 1, 1, 1, 1, 1.05, 0.8] },
  OFFICE:   { daily: 55, week: [0.15, 1, 1, 1, 1, 0.95, 0.25] },
  SCHOOL:   { daily: 45, week: [0.1, 1, 1, 1, 1, 0.9, 0.3] },
  HOSPITAL: { daily: 50, week: [0.75, 1, 1, 1, 1, 1, 0.8] },
  FACTORY:  { daily: 50, week: [0.3, 1, 1, 1, 1, 1, 0.5] },
  OUTDOOR:  { daily: 40, week: [1.8, 0.8, 0.8, 0.8, 0.8, 0.9, 1.6] },
  OTHER:    { daily: 35, week: [1, 1, 1, 1, 1, 1, 1] },
};

// Relative sales per hour 0..23 (vending machines run 24h).
const HOURLY_PROFILES = {
  STATION:  [0.3, 0.1, 0.1, 0.1, 0.2, 1, 4, 9, 10, 6, 4, 4, 5, 4, 4, 5, 6, 9, 10, 7, 5, 4, 3, 1],
  OFFICE:   [0.1, 0, 0, 0, 0, 0.1, 0.5, 2, 6, 7, 6, 5, 8, 7, 6, 8, 6, 5, 3, 2, 1, 0.5, 0.3, 0.1],
  SCHOOL:   [0, 0, 0, 0, 0, 0, 0.2, 1, 4, 5, 6, 5, 10, 9, 6, 6, 6, 4, 2, 1, 0.5, 0.2, 0, 0],
  HOSPITAL: [1, 0.5, 0.5, 0.5, 0.5, 1, 2, 4, 6, 7, 7, 6, 7, 6, 6, 6, 5, 5, 4, 4, 3, 2, 2, 1],
  FACTORY:  [1, 0.5, 0.5, 0.5, 1, 2, 4, 6, 5, 4, 6, 5, 8, 6, 5, 6, 5, 6, 5, 3, 2, 2, 1, 1],
  OUTDOOR:  [0.2, 0.1, 0.1, 0.1, 0.1, 0.3, 1, 2, 3, 5, 7, 9, 10, 10, 10, 9, 8, 6, 4, 3, 2, 1, 0.5, 0.3],
  OTHER:    [0.5, 0.3, 0.2, 0.2, 0.3, 1, 2, 4, 5, 5, 5, 5, 6, 5, 5, 5, 5, 5, 4, 3, 2, 1, 1, 0.5],
};

const CATEGORY_WEIGHT = { COFFEE: 1.4, TEA: 1.2, WATER: 1.0, SPORTS: 0.9, SODA: 0.9, JUICE: 0.6, ENERGY: 0.5, SOUP: 0.5 };
const PAYMENTS = [['IC_CARD', 45], ['CASH', 35], ['QR', 15], ['CREDIT', 5]];

// Seeded random number generator: the same "random" data every run (reproducible).
function mulberry32(seed) {
  return function random() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick one item; items with bigger weights are picked more often.
function weightedPick(items, weightOf, random) {
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  let r = random() * total;
  for (const item of items) {
    r -= weightOf(item);
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function productWeight(slot, hour) {
  let weight = CATEGORY_WEIGHT[slot.category] ?? 0.7;
  if (slot.category === 'COFFEE' && hour >= 6 && hour <= 10) weight *= 1.8; // morning coffee
  if (slot.category === 'SPORTS' && slot.location_type === 'OUTDOOR') weight *= 1.6;
  if (slot.category === 'ENERGY' && slot.location_type === 'STATION' && hour >= 17) weight *= 1.5;
  return weight;
}

// A Date whose UTC fields hold Japan wall-clock time -> 'YYYY-MM-DD HH:mm:ss'
const toSqlDateTime = (jstMs) => new Date(jstMs).toISOString().slice(0, 19).replace('T', ' ');

async function simulateSales(conn, { days = DAYS } = {}) {
  const random = mulberry32(20261218);

  const [slots] = await conn.query(`
    SELECT s.id AS slot_id, s.machine_id, s.product_id, p.category,
           s.price, p.base_price,
           m.location_id, l.location_type
    FROM machine_slots s
    JOIN products p  ON p.id = s.product_id
    JOIN machines m  ON m.id = s.machine_id
    JOIN locations l ON l.id = m.location_id`);

  // Time-of-day price schedules, so history follows the same pricing rules as live sales.
  const [schedules] = await conn.query('SELECT * FROM price_schedules');
  const [scheduleItems] = await conn.query('SELECT * FROM price_schedule_items');
  const schedulesByMachine = new Map();
  for (const s of schedules) {
    // Requires a connection with dateStrings: true, so dates arrive as 'YYYY-MM-DD' text.
    const schedule = { ...s, items: scheduleItems.filter((i) => i.schedule_id === s.id) };
    if (!schedulesByMachine.has(s.machine_id)) schedulesByMachine.set(s.machine_id, []);
    schedulesByMachine.get(s.machine_id).push(schedule);
  }

  // Group slots by machine
  const machines = new Map();
  for (const slot of slots) {
    if (!machines.has(slot.machine_id)) machines.set(slot.machine_id, []);
    machines.get(slot.machine_id).push(slot);
  }

  const nowJst = Date.now() + JST_OFFSET_MS;
  const todayStart = nowJst - (nowJst % 86400000); // midnight today (Japan)
  const rows = [];
  const hours = [...Array(24).keys()];

  for (const machineSlots of machines.values()) {
    const type = machineSlots[0].location_type;
    const profile = LOCATION_PROFILES[type] || LOCATION_PROFILES.OTHER;
    const hourly = HOURLY_PROFILES[type] || HOURLY_PROFILES.OTHER;
    const machineFactor = 0.85 + random() * 0.3; // each machine performs a bit differently

    for (let d = days - 1; d >= 0; d--) {
      const dayStart = todayStart - d * 86400000;
      const weekday = new Date(dayStart).getUTCDay();
      const trend = 1 + 0.15 * ((days - d) / days); // ~15% growth over the period
      const noise = 0.85 + random() * 0.3;
      const count = Math.round(profile.daily * profile.week[weekday] * trend * noise * machineFactor);

      for (let i = 0; i < count; i++) {
        const hour = weightedPick(hours, (h) => hourly[h], random);
        const soldAt = dayStart + hour * 3600000 + Math.floor(random() * 3600000);
        if (soldAt > nowJst) continue; // no sales in the future

        const slot = weightedPick(machineSlots, (s) => productWeight(s, hour), random);
        const quantity = random() < 0.05 ? 2 : 1;
        const payment = weightedPick(PAYMENTS, (p) => p[1], random)[0];
        const soldAtText = toSqlDateTime(soldAt);
        const { price } = resolvePrice(slot, schedulesByMachine.get(slot.machine_id) || [], soldAtText);
        rows.push([
          slot.machine_id, slot.location_id, slot.slot_id, slot.product_id,
          quantity, price, price * quantity, payment, soldAtText,
        ]);
      }
    }
  }

  rows.sort((a, b) => (a[8] < b[8] ? -1 : 1)); // insert in time order, like real data

  await conn.query('DELETE FROM sales');
  const CHUNK = 2000; // insert in batches to keep each query a reasonable size
  for (let i = 0; i < rows.length; i += CHUNK) {
    await conn.query(
      `INSERT INTO sales (machine_id, location_id, slot_id, product_id, quantity,
                          unit_price, total_amount, payment_method, sold_at) VALUES ?`,
      [rows.slice(i, i + CHUNK)]
    );
  }
  return rows.length;
}

module.exports = simulateSales;

// Run directly: node database/simulate-sales.js
if (require.main === module) {
  require('dotenv').config({ quiet: true });
  const pool = require('../src/config/db');
  simulateSales(pool)
    .then((count) => console.log(`Generated ${count} sales over ${DAYS} days.`))
    .catch((err) => {
      console.error('Simulation failed:', err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
