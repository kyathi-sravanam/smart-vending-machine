const reportService = require('../services/report.service');
const { toCsv } = require('../utils/csv');

// GET /api/reports/:type?from=&to=&group_by=&month=&format=csv
// Same report data, two formats: JSON for the on-screen preview, CSV for Excel.
exports.get = async (req, res) => {
  const report = await reportService.run(req.params.type, req.query);

  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    // ASCII file name: avoids encoding problems with Japanese names in some browsers.
    res.setHeader('Content-Disposition', `attachment; filename="${report.file}.csv"`);
    return res.send(toCsv(report.columns, report.rows, report.totals));
  }
  res.json(report);
};
