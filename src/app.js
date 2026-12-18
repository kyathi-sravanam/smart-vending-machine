const path = require('path');
const express = require('express');
const apiRoutes = require('./routes');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Parse JSON request bodies into req.body
app.use(express.json());

// Serve the frontend (HTML/CSS/JS) from /public
app.use(express.static(path.join(__dirname, '..', 'public')));

// All REST API endpoints live under /api
app.use('/api', apiRoutes);

// Unknown API route -> 404 JSON
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Must be registered last: catches errors thrown in any route
app.use(errorHandler);

module.exports = app;
