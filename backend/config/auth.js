require('./env');

if (!process.env.JWT_SECRET) {
  throw new Error('Thiếu JWT_SECRET trong file .env');
}

module.exports = { JWT_SECRET: process.env.JWT_SECRET };
