const fs = require('node:fs');
const mysql = require('mysql2/promise');
require('dotenv').config();

const onRender = process.env.RENDER === 'true';
const caFile = process.env.DB_CA_FILE ||
  (onRender ? '/etc/ssl/certs/ca-certificates.crt' : undefined);

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || (onRender ? 4000 : 3306)),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'adidas_store',
  ssl: caFile ? {
    ca: fs.readFileSync(caFile, 'utf8'),
    rejectUnauthorized: true,
    verifyIdentity: true
  } : undefined,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

module.exports = pool;
