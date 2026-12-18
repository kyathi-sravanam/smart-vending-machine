// Unit tests for the pricing rules. Run: npm test
// Uses Node's built-in test runner (node:test) - no extra packages needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { inWindow, resolvePrice, schedulesOverlap } = require('../../src/utils/pricing');

const morning = {
  id: 1, name: 'Morning', is_active: 1, start_time: '06:00:00', end_time: '09:00:00',
  effective_from: '2026-01-01', effective_to: null,
  items: [{ product_id: 1, price: 110 }],
};
const lateNight = {
  id: 2, name: 'Late Night', is_active: 1, start_time: '22:00:00', end_time: '05:00:00',
  effective_from: '2026-01-01', effective_to: null,
  items: [{ product_id: 9, price: 200 }],
};
const coffee = { product_id: 1, price: null, base_price: 130 };
const cola = { product_id: 9, price: null, base_price: 180 };

test('normal window includes start, excludes end', () => {
  assert.equal(inWindow('06:00:00', '06:00:00', '09:00:00'), true);
  assert.equal(inWindow('08:59:59', '06:00:00', '09:00:00'), true);
  assert.equal(inWindow('09:00:00', '06:00:00', '09:00:00'), false);
  assert.equal(inWindow('05:59:59', '06:00:00', '09:00:00'), false);
});

test('window crossing midnight covers late evening and early morning', () => {
  assert.equal(inWindow('23:30:00', '22:00:00', '05:00:00'), true);
  assert.equal(inWindow('00:00:00', '22:00:00', '05:00:00'), true);
  assert.equal(inWindow('04:59:59', '22:00:00', '05:00:00'), true);
  assert.equal(inWindow('05:00:00', '22:00:00', '05:00:00'), false);
  assert.equal(inWindow('12:00:00', '22:00:00', '05:00:00'), false);
});

test('schedule price applies inside its window', () => {
  const result = resolvePrice(coffee, [morning, lateNight], '2026-12-18 07:15:00');
  assert.deepEqual(result, { price: 110, source: 'SCHEDULE', schedule_id: 1, schedule_name: 'Morning' });
});

test('base price outside every window', () => {
  assert.deepEqual(resolvePrice(coffee, [morning, lateNight], '2026-12-18 12:00:00'), { price: 130, source: 'BASE' });
});

test('product not listed in the active schedule keeps its normal price', () => {
  assert.equal(resolvePrice(cola, [morning], '2026-12-18 07:00:00').price, 180);
});

test('late-night price after midnight', () => {
  assert.equal(resolvePrice(cola, [lateNight], '2026-12-19 02:30:00').price, 200);
});

test('slot override beats base price but not a schedule', () => {
  const customCoffee = { ...coffee, price: 125 };
  assert.deepEqual(resolvePrice(customCoffee, [morning], '2026-12-18 12:00:00'), { price: 125, source: 'SLOT' });
  assert.equal(resolvePrice(customCoffee, [morning], '2026-12-18 07:00:00').price, 110);
});

test('inactive, future and expired schedules are ignored', () => {
  const off = { ...morning, is_active: 0 };
  const future = { ...morning, effective_from: '2027-01-01' };
  const expired = { ...morning, effective_to: '2026-06-30' };
  for (const s of [off, future, expired]) {
    assert.equal(resolvePrice(coffee, [s], '2026-12-18 07:00:00').price, 130);
  }
});

test('effective_to is inclusive (last day still applies)', () => {
  const endsToday = { ...morning, effective_to: '2026-12-18' };
  assert.equal(resolvePrice(coffee, [endsToday], '2026-12-18 07:00:00').price, 110);
});

test('overlap detection', () => {
  const at = (start_time, end_time, extra = {}) => ({ ...morning, start_time, end_time, ...extra });
  assert.equal(schedulesOverlap(at('06:00:00', '09:00:00'), at('08:00:00', '10:00:00')), true);
  assert.equal(schedulesOverlap(at('06:00:00', '09:00:00'), at('09:00:00', '11:00:00')), false, 'touching is fine');
  assert.equal(schedulesOverlap(at('22:00:00', '05:00:00'), at('04:00:00', '06:00:00')), true, 'midnight wrap');
  assert.equal(schedulesOverlap(at('22:00:00', '05:00:00'), at('06:00:00', '09:00:00')), false);
  assert.equal(
    schedulesOverlap(at('06:00:00', '09:00:00', { effective_to: '2026-03-31' }), at('06:00:00', '09:00:00', { effective_from: '2026-04-01' })),
    false,
    'same hours but different date ranges'
  );
});
