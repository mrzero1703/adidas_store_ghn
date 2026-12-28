const { createApp } = require('./app');
const users = require('./controllers/UserController');

function startBackend() {
  const host = process.env.BACKEND_HOST || '127.0.0.1';
  const port = Number(process.env.BACKEND_PORT || 3001);
  const server = createApp().listen(port, host);

  server.once('listening', () => {
    console.log(`Backend chạy trên cổng ${server.address().port}`);
    void users.seedDefaultUsers();
  });

  return server;
}

if (require.main === module) startBackend();

module.exports = { startBackend };
