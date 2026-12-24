require('dotenv').config();

try {
  require('./utils/jwt');
  console.log('JWT configuration is valid.');
} catch (err) {
  console.error(`JWT configuration is invalid: ${err.message}`);
  process.exitCode = 1;
}
