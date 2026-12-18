// Unit tests for start-up configuration checks. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkConfig } = require('../../src/config/env');

const good = {
  DB_HOST: 'localhost', DB_USER: 'app', DB_NAME: 'vending_db', DB_PORT: '3306', PORT: '3000',
  JWT_SECRET: 'x'.repeat(48),
};

test('a complete configuration has no problems', () => {
  assert.deepEqual(checkConfig(good), []);
});

test('missing required settings are listed', () => {
  const problems = checkConfig({ ...good, DB_HOST: '', JWT_SECRET: undefined });
  assert.ok(problems.includes('DB_HOST is missing'));
  assert.ok(problems.includes('JWT_SECRET is missing'));
});

test('a short JWT secret is rejected', () => {
  assert.match(checkConfig({ ...good, JWT_SECRET: 'secret' })[0], /at least 32/);
});

test('ports must be numbers and DB_NAME must be safe', () => {
  const problems = checkConfig({ ...good, PORT: 'abc', DB_NAME: 'x; DROP DATABASE y' });
  assert.equal(problems.length, 2);
});
