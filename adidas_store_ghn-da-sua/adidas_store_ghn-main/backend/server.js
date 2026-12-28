const { createApp } = require('./app');
const users = require('./controllers/UserController');
const migrate = require('./services/migrate');

function startBackend() {
  const host = process.env.BACKEND_HOST || '127.0.0.1';
  const port = Number(process.env.BACKEND_PORT || 3001);
  const server = createApp().listen(port, host);

  server.once('listening', async () => {
    console.log(`Backend chạy trên cổng ${server.address().port}`);
    try {
      await migrate();
    } catch (error) {
      console.error('Không nâng cấp được cơ sở dữ liệu (MySQL đã bật và đã chạy schema.sql chưa?):', error.message || error.code);
      process.exit(1);
    }
    await users.seedDefaultUsers();
  });

  return server;
}

if (require.main === module) startBackend();

module.exports = { startBackend };
