const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const express = require('express');

const hopByHopHeaders = [
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade'
];

function forwardHeaders(headers) {
  const forwarded = { ...headers };
  const connectionHeaders = (headers.connection || '').toLowerCase().split(',');
  for (const name of [...hopByHopHeaders, ...connectionHeaders]) {
    delete forwarded[name.trim()];
  }
  return forwarded;
}

function createApp(backendUrl) {
  const backend = new URL(backendUrl);
  if (backend.protocol !== 'http:' && backend.protocol !== 'https:') {
    throw new Error('BACKEND_URL phải dùng http hoặc https.');
  }

  const transport = backend.protocol === 'https:' ? https : http;
  const app = express();

  app.use(['/api', '/uploads'], (req, res) => {
    const headers = forwardHeaders(req.headers);
    delete headers.host;
    // Cho backend biết địa chỉ thật của khách (dùng để giới hạn đăng nhập sai)
    headers['x-forwarded-for'] = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');

    const upstream = transport.request(backend, {
      method: req.method,
      path: req.originalUrl,
      headers
    }, (response) => {
      res.writeHead(response.statusCode, forwardHeaders(response.headers));
      response.on('error', () => res.destroy());
      response.pipe(res);
    });

    upstream.on('error', () => {
      if (res.destroyed) return;
      if (res.headersSent) return res.destroy();
      res.status(502).json({ message: 'Không kết nối được với backend.' });
    });
    res.on('close', () => {
      if (!res.writableFinished) upstream.destroy();
    });

    req.pipe(upstream);
  });

  app.use(express.static(path.join(__dirname, 'public')));
  return app;
}

function startFrontend({
  backendUrl = process.env.BACKEND_URL || `http://127.0.0.1:${process.env.BACKEND_PORT || 3001}`
} = {}) {
  const port = Number(process.env.PORT || 3000);
  const server = createApp(backendUrl).listen(port);
  server.once('listening', () => {
    console.log(`Frontend ADIDAS VIETNAM đang chạy tại http://localhost:${server.address().port}`);
  });
  return server;
}

if (require.main === module) startFrontend();

module.exports = { startFrontend };
