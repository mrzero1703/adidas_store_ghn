const { startBackend } = require('./backend/server');
const { startFrontend } = require('./frontend/server');

const backend = startBackend();
backend.once('listening', () => {
  const { address, family, port } = backend.address();
  const loopbackByAddress = { '0.0.0.0': '127.0.0.1', '::': '::1' };
  const host = loopbackByAddress[address] || address;
  const urlHost = family === 'IPv6' ? `[${host}]` : host;

  startFrontend({ backendUrl: `http://${urlHost}:${port}` });
});
