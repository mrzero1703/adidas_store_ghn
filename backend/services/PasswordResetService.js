const { createHmac, randomInt, timingSafeEqual } = require('node:crypto');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const mail = require('./MailService');

const codeLifetimeMinutes = 10;
const resendIntervalSeconds = 60;
const maxAttempts = 5;

function hashCode(secret, userId, code) {
  return createHmac('sha256', secret).update(`password-reset:${userId}:${code}`).digest();
}

async function withTransaction(action) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await action(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function findAccount(connection, email, excludedEmails) {
  const [[account]] = await connection.execute(
    'SELECT id, email FROM users WHERE email = ? FOR UPDATE',
    [email]
  );
  return account && !excludedEmails.includes(account.email.toLowerCase()) ? account : null;
}

async function issueCode(email, secret, excludedEmails) {
  const delivery = await withTransaction(async (connection) => {
    const account = await findAccount(connection, email, excludedEmails);
    if (!account) return null;

    const [[previous]] = await connection.execute(
      `SELECT requested_at > CURRENT_TIMESTAMP(3) - INTERVAL ? SECOND AS on_cooldown
       FROM password_reset_codes WHERE user_id = ?`,
      [resendIntervalSeconds, account.id]
    );
    if (previous?.on_cooldown) return null;

    const code = String(randomInt(100_000_000)).padStart(8, '0');
    const codeHash = hashCode(secret, account.id, code);
    await connection.execute(
      `INSERT INTO password_reset_codes (user_id, code_hash, requested_at, expires_at)
       VALUES (?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3) + INTERVAL ? MINUTE)
       ON DUPLICATE KEY UPDATE code_hash = ?, attempts = 0,
         requested_at = CURRENT_TIMESTAMP(3), expires_at = CURRENT_TIMESTAMP(3) + INTERVAL ? MINUTE`,
      [account.id, codeHash, codeLifetimeMinutes, codeHash, codeLifetimeMinutes]
    );
    return { email: account.email, code };
  });

  if (delivery) await mail.sendPasswordResetCode(delivery.email, delivery.code, codeLifetimeMinutes);
}

async function resetPassword(email, code, password, secret, excludedEmails) {
  return withTransaction(async (connection) => {
    const account = await findAccount(connection, email, excludedEmails);
    if (!account) return null;

    const [[reset]] = await connection.execute(
      `SELECT code_hash, attempts, expires_at > CURRENT_TIMESTAMP(3) AS is_current
       FROM password_reset_codes WHERE user_id = ?`,
      [account.id]
    );
    if (!reset?.code_hash || !reset.is_current || reset.attempts >= maxAttempts) return null;

    if (!timingSafeEqual(reset.code_hash, hashCode(secret, account.id, code))) {
      await connection.execute('UPDATE password_reset_codes SET attempts = attempts + 1 WHERE user_id = ?', [account.id]);
      return null;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, account.id]);
    await connection.execute(
      'UPDATE password_reset_codes SET code_hash = NULL, password_reset_at = CURRENT_TIMESTAMP(3) WHERE user_id = ?',
      [account.id]
    );
    return account.email;
  });
}

module.exports = { issueCode, resetPassword };
