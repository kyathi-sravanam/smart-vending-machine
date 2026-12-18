const reportModel = require('../models/report.model');
const machineModel = require('../models/machine.model');
const dashboardModel = require('../models/dashboard.model');
const AppError = require('../utils/AppError');
const d = require('../utils/dates');
const { validate } = require('../utils/validate');

// Every report returns the same shape, which the page renders generically and the
// CSV export writes directly:
//   { type, title, period, columns: [{ key, label, type }], rows, totals, notes }
// Column types: text | number | yen | percent.

const MAX_RANGE_DAYS = 366;
const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const sum = (rows, key) => rows.reduce((total, r) => total + (r[key] || 0), 0);

// Adds gross profit (粗利) and margin (粗利率) to any row with revenue + cost.
const withProfit = (row) => ({ ...row, gross_profit: row.revenue - row.cost, margin: pct(row.revenue - row.cost, row.revenue) });

// Totals: add up number/yen columns; recompute margin from the sums (averaging % would be wrong).
function totalsFor(columns, rows, labelKey) {
  const totals = { [labelKey]: 'Total 合計' };
  for (const c of columns) {
    if (c.key !== labelKey && (c.type === 'yen' || c.type === 'number')) totals[c.key] = sum(rows, c.key);
  }
  if ('margin' in (rows[0] || {})) totals.margin = pct(totals.gross_profit, totals.revenue);
  return totals;
}

// Period: from/to (default = this month so far). Returns 'YYYY-MM-DD' strings.
async function period(query) {
  const { from, to } = validate(query, {
    from: { type: 'date', label: 'From date' },
    to:   { type: 'date', label: 'To date' },
  });
  const today = d.formatDate(d.parse(await dashboardModel.now()));
  const result = { from: from || `${today.slice(0, 8)}01`, to: to || today };
  if (result.from > result.to) throw new AppError(400, 'From date must be before To date');
  if (d.daysBetween(result.from, result.to) > MAX_RANGE_DAYS) {
    throw new AppError(400, `Date range can be at most ${MAX_RANGE_DAYS} days`);
  }
  return result;
}

const PROFIT_COLUMNS = [
  { key: 'transactions', label: 'Transactions (取引数)', type: 'number' },
  { key: 'units', label: 'Units (販売数)', type: 'number' },
  { key: 'revenue', label: 'Revenue (売上)', type: 'yen' },
  { key: 'cost', label: 'Cost (原価)', type: 'yen' },
  { key: 'gross_profit', label: 'Gross profit (粗利)', type: 'yen' },
  { key: 'margin', label: 'Margin % (粗利率)', type: 'percent' },
];

const SALES_GROUP_COLUMNS = {
  day:      [{ key: 'date', label: 'Date (日付)', type: 'text' }],
  product:  [{ key: 'sku', label: 'SKU (商品コード)', type: 'text' }, { key: 'product_name', label: 'Product (商品名)', type: 'text' }, { key: 'category', label: 'Category (カテゴリ)', type: 'text' }],
  machine:  [{ key: 'machine_code', label: 'Machine (自販機)', type: 'text' }, { key: 'location_name', label: 'Location (設置場所)', type: 'text' }],
  location: [{ key: 'location_name', label: 'Location (設置場所)', type: 'text' }, { key: 'location_type', label: 'Type (種別)', type: 'text' }],
  payment:  [{ key: 'payment_method', label: 'Payment (決済方法)', type: 'text' }],
};

// ---------------------------------------------------------------------
const REPORTS = {
  // 1. Sales report (売上レポート)
  async sales(query) {
    const { from, to } = await period(query);
    const { group_by: groupBy = 'day' } = validate(query, {
      group_by: { type: 'enum', values: reportModel.SALES_GROUPS, label: 'Group by' },
    });
    const rows = (await reportModel.sales(groupBy, { from, to })).map(withProfit);
    const columns = [...SALES_GROUP_COLUMNS[groupBy], ...PROFIT_COLUMNS];
    return {
      title: `Sales report by ${groupBy} (売上レポート)`,
      period: { from, to },
      file: `sales_by_${groupBy}_${from}_${to}`,
      columns,
      rows,
      totals: totalsFor(columns, rows, columns[0].key),
      notes: ['Cost uses each product\'s current cost price. 原価は現在の商品原価で計算'],
    };
  },

  // 2. Inventory report (在庫レポート)
  async inventory(query) {
    const { from, to } = await period(query);
    const rows = (await reportModel.inventory(from, to)).map((r) => {
      const total = r.warehouse_qty + r.vehicle_qty + r.machine_qty;
      return { ...r, total_qty: total, stock_value: total * r.cost_price };
    });
    const columns = [
      { key: 'sku', label: 'SKU (商品コード)', type: 'text' },
      { key: 'product_name', label: 'Product (商品名)', type: 'text' },
      { key: 'warehouse_qty', label: 'Warehouse (倉庫)', type: 'number' },
      { key: 'vehicle_qty', label: 'Trucks (車両)', type: 'number' },
      { key: 'machine_qty', label: 'Machines (自販機)', type: 'number' },
      { key: 'total_qty', label: 'Total stock (総在庫)', type: 'number' },
      { key: 'stock_value', label: 'Stock value at cost (在庫金額)', type: 'yen' },
      { key: 'sold', label: 'Sold in period (販売数)', type: 'number' },
      { key: 'purchased', label: 'Purchased (入荷)', type: 'number' },
      { key: 'restocked', label: 'Restocked to machines (補充)', type: 'number' },
      { key: 'disposed', label: 'Disposed (廃棄)', type: 'number' },
      { key: 'adjusted', label: 'Adjusted +/- (調整)', type: 'number' },
    ];
    return {
      title: 'Inventory report (在庫レポート)',
      period: { from, to },
      file: `inventory_${from}_${to}`,
      columns,
      rows,
      totals: totalsFor(columns, rows, 'sku'),
      notes: ['Stock columns are current quantities; the other columns cover the selected period. 在庫数は現在値、その他は期間集計'],
    };
  },

  // 3. Machine performance report (自販機別実績レポート)
  async machines(query) {
    const { from, to } = await period(query);
    const days = d.daysBetween(from, to);
    const [rows, current] = await Promise.all([reportModel.machines(from, to), machineModel.findAll()]);
    const snapshot = new Map(current.map((m) => [m.id, m]));
    const data = rows.map((r) => {
      const m = snapshot.get(r.id);
      return {
        ...withProfit(r),
        revenue_per_day: Math.round(r.revenue / days),
        fill_rate: m.total_capacity ? Math.round((m.total_qty / m.total_capacity) * 100) : null,
        empty_slots: m.empty_slots,
      };
    });
    const columns = [
      { key: 'machine_code', label: 'Machine (自販機)', type: 'text' },
      { key: 'location_name', label: 'Location (設置場所)', type: 'text' },
      { key: 'status', label: 'Status (状態)', type: 'text' },
      ...PROFIT_COLUMNS,
      { key: 'revenue_per_day', label: 'Revenue per day (日販)', type: 'yen' },
      { key: 'visits', label: 'Completed visits (訪問完了)', type: 'number' },
      { key: 'restocked', label: 'Units restocked (補充数)', type: 'number' },
      { key: 'fill_rate', label: 'Fill rate now % (現在充填率)', type: 'percent' },
      { key: 'empty_slots', label: 'Sold-out slots now (現在売切)', type: 'number' },
    ];
    const totals = totalsFor(columns, data, 'machine_code');
    totals.revenue_per_day = Math.round(totals.revenue / days);
    totals.fill_rate = null; // an average of percentages would be misleading
    return {
      title: 'Machine performance report (自販機別実績レポート)',
      period: { from, to, days },
      file: `machines_${from}_${to}`,
      columns,
      rows: data,
      totals,
      notes: ['Fill rate and sold-out slots are current values. 充填率・売切は現在値'],
    };
  },

  // 4. Location fee settlement (設置先手数料精算) for one month
  async settlement(query) {
    const today = d.parse(await dashboardModel.now());
    const { month } = validate(query, { month: { type: 'string', maxLength: 7, label: 'Month' } });
    // Default: last month (settlements are normally made for a finished month).
    const chosen = month || d.formatDate(d.startOfPrevMonth(today)).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(chosen)) throw new AppError(400, 'Month must be YYYY-MM');

    const start = d.parse(`${chosen}-01 00:00:00`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    if (start > today) throw new AppError(400, 'Month cannot be in the future');
    const inProgress = end > today;

    const rows = (await reportModel.settlement(d.format(start), d.format(end))).map((r) => {
      // Japanese practice: fractions of a yen are rounded DOWN (円未満切り捨て).
      const percentFee = Math.floor((r.revenue * r.fee_percent) / 100);
      const totalFee = percentFee + r.fee_fixed_monthly;
      const grossProfit = r.revenue - r.cost;
      return {
        ...r,
        percent_fee: percentFee,
        fixed_fee: r.fee_fixed_monthly,
        total_fee: totalFee,
        gross_profit: grossProfit,
        net_profit: grossProfit - totalFee,
      };
    });
    const columns = [
      { key: 'location_name', label: 'Location (設置場所)', type: 'text' },
      { key: 'location_type', label: 'Type (種別)', type: 'text' },
      { key: 'contact_name', label: 'Contact (担当者)', type: 'text' },
      { key: 'machines', label: 'Machines (台数)', type: 'number' },
      { key: 'revenue', label: 'Revenue (売上)', type: 'yen' },
      { key: 'fee_percent', label: 'Sales fee % (手数料率)', type: 'percent' },
      { key: 'percent_fee', label: 'Sales fee (売上手数料)', type: 'yen' },
      { key: 'fixed_fee', label: 'Fixed fee (固定費)', type: 'yen' },
      { key: 'total_fee', label: 'Total payable (支払額)', type: 'yen' },
      { key: 'gross_profit', label: 'Gross profit (粗利)', type: 'yen' },
      { key: 'net_profit', label: 'Profit after fees (手数料控除後利益)', type: 'yen' },
    ];
    return {
      title: `Location fee settlement ${chosen} (設置先手数料精算)`,
      period: { month: chosen, in_progress: inProgress },
      file: `settlement_${chosen}`,
      columns,
      rows,
      totals: totalsFor(columns, rows, 'location_name'),
      notes: [
        'Sales fee = revenue × fee %, rounded down to the yen (円未満切り捨て). Fixed fee is the full monthly amount.',
        ...(inProgress ? ['This month is not finished yet: figures are month-to-date. 当月途中のため暫定値'] : []),
      ],
    };
  },
};

exports.TYPES = Object.keys(REPORTS);

exports.run = async (type, query) => {
  if (!REPORTS[type]) throw new AppError(404, `Unknown report. Available: ${exports.TYPES.join(', ')}`);
  const report = await REPORTS[type](query);
  return { type, generated_at: await dashboardModel.now(), ...report };
};
