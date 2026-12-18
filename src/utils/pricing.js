// Pricing rules as PURE functions: no database, no clock. Everything they need is passed in,
// so they are easy to unit-test (test/pricing.test.js) and reusable by the sales simulator.
//
// Price of a slot at a moment:
//   1. an active time-of-day schedule that covers that moment and lists the product
//   2. otherwise the slot's own price override
//   3. otherwise the product's base price
//
// Times are Japan wall-clock text: 'YYYY-MM-DD HH:MM:SS' / 'HH:MM:SS'.
// Fixed-width text compares correctly with < and >, so no Date objects are needed.

const MINUTES_PER_DAY = 1440;

// Is `time` inside [start, end)? A window whose end is earlier than its start
// crosses midnight: 22:00-05:00 covers 23:30 and 02:00, but not 12:00.
function inWindow(time, start, end) {
  if (start < end) return time >= start && time < end;
  return time >= start || time < end;
}

// Is the schedule switched on and within its date range on `date`?
// Note: the date is the calendar date of the sale, so a 22:00-05:00 schedule
// starting on 04-01 applies from 04-01 00:00 (its early-morning part) onwards.
function activeOn(schedule, date) {
  return Boolean(schedule.is_active)
    && schedule.effective_from <= date
    && (!schedule.effective_to || schedule.effective_to >= date);
}

// slot: { product_id, price, base_price }; schedules: [{ ..., items: [{ product_id, price }] }]
// at: 'YYYY-MM-DD HH:MM:SS'
function resolvePrice(slot, schedules, at) {
  const date = at.slice(0, 10);
  const time = at.slice(11, 19);
  for (const schedule of schedules) {
    if (!activeOn(schedule, date) || !inWindow(time, schedule.start_time, schedule.end_time)) continue;
    const item = schedule.items.find((i) => i.product_id === slot.product_id);
    if (item) return { price: item.price, source: 'SCHEDULE', schedule_id: schedule.id, schedule_name: schedule.name };
  }
  if (slot.price !== null && slot.price !== undefined) return { price: slot.price, source: 'SLOT' };
  return { price: slot.base_price, source: 'BASE' };
}

// 'HH:MM:SS' -> minutes since midnight
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// A window as one or two plain [from, to) minute ranges (midnight-crossing windows split in two).
function minuteRanges(start, end) {
  const s = toMinutes(start);
  const e = toMinutes(end);
  return s < e ? [[s, e]] : [[s, MINUTES_PER_DAY], [0, e]];
}

// Do two schedules ever apply at the same moment? (date ranges AND time windows overlap)
function schedulesOverlap(a, b) {
  const far = '9999-12-31';
  const datesOverlap = a.effective_from <= (b.effective_to || far) && b.effective_from <= (a.effective_to || far);
  if (!datesOverlap) return false;
  return minuteRanges(a.start_time, a.end_time).some(([a0, a1]) =>
    minuteRanges(b.start_time, b.end_time).some(([b0, b1]) => a0 < b1 && b0 < a1));
}

module.exports = { inWindow, activeOn, resolvePrice, schedulesOverlap };
