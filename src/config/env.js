// Checks configuration once at start-up. Failing immediately with a clear list of
// problems is much better than a confusing error on the first request in production.
const REQUIRED = ['DB_HOST', 'DB_USER', 'DB_NAME', 'JWT_SECRET'];
const MIN_SECRET_LENGTH = 32;

// Returns a list of problems (empty = OK). Pure function, so it is unit-tested.
function checkConfig(env) {
  const problems = [];
  for (const key of REQUIRED) {
    if (!env[key]) problems.push(`${key} is missing`);
  }
  if (env.JWT_SECRET && env.JWT_SECRET.length < MIN_SECRET_LENGTH) {
    problems.push(`JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters (a short secret can be guessed)`);
  }
  if (env.PORT && !/^\d+$/.test(env.PORT)) problems.push('PORT must be a number');
  if (env.DB_PORT && !/^\d+$/.test(env.DB_PORT)) problems.push('DB_PORT must be a number');
  // The name is inserted into SQL by the reset script, so only allow safe characters.
  if (env.DB_NAME && !/^\w+$/.test(env.DB_NAME)) problems.push('DB_NAME may only contain letters, digits and _');
  return problems;
}

function assertConfig(env = process.env) {
  const problems = checkConfig(env);
  if (problems.length) {
    throw new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}\nSee .env.example`);
  }
}

module.exports = { checkConfig, assertConfig, MIN_SECRET_LENGTH };
