// Entry point: load environment variables, then start the HTTP server.
require('dotenv').config();
const app = require('./src/app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  require('./src/jobs/priceChangeJob').start();
});
