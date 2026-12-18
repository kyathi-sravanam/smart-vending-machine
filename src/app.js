const path = require('path');
const express = require('express');
const apiRoutes = require('./routes');
const errorHandler = require('./middleware/errorHandler');
const requestLogger = require('./middleware/requestLogger');
const securityHeaders = require('./middleware/securityHeaders');

const app = express();

app.disable('x-powered-by'); // don't advertise "Express" to attackers
// Behind a reverse proxy (Nginx), trust its X-Forwarded-For so req.ip is the real client IP
// (the login limiter depends on it). Only enable when a proxy is actually in front.
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

app.use(requestLogger);
app.use(securityHeaders);

// Parse JSON request bodies into req.body (refuse huge bodies: 413)
app.use(express.json({ limit: '100kb' }));

// Serve the frontend (HTML/CSS/JS) from /public
app.use(express.static(path.join(__dirname, '..', 'public')));
// Browsers ask for a tab icon automatically; answer "no content" instead of a 404 error.
app.get('/favicon.ico', (req, res) => res.status(204).end());

// All REST API endpoints live under /api
app.use('/api', apiRoutes);

// Unknown API route -> 404 JSON
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Must be registered last: catches errors thrown in any route
app.use(errorHandler);

module.exports = app;
