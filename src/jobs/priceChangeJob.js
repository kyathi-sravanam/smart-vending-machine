// Background job: applies scheduled price changes when they become due.
// A simple timer is enough here (no cron library needed): check once at start-up
// (to catch up on anything missed while the server was off), then every minute.
const pricingService = require('../services/pricing.service');

const INTERVAL_MS = 60 * 1000;
let timer = null;

async function run() {
  try {
    const applied = await pricingService.applyDueChanges();
    if (applied) console.log(`[priceChangeJob] applied ${applied} scheduled price change(s)`);
  } catch (err) {
    // Never crash the server because of a background job; log and try again next minute.
    console.error('[priceChangeJob] failed:', err.message);
  }
}

exports.start = () => {
  if (timer) return;
  run();
  timer = setInterval(run, INTERVAL_MS);
  timer.unref(); // don't keep the process alive just for this timer
};
