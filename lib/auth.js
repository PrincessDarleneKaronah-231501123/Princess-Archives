'use strict';

const crypto = require('node:crypto');

const SESSION_COOKIE_NAME = 'archive2026_session';
const MAX_LOGIN_ATTEMPTS = 8;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

function createAuthManager({ adminPassword, sessionTtlHours, statements }) {
  if (!adminPassword || String(adminPassword).trim().length === 0) {
    throw new Error('ADMIN_PASSWORD must be set in .env or environment variables.');
  }

  const salt = crypto.randomBytes(16);
  const passwordHash = crypto.scryptSync(String(adminPassword), salt, 64);
  const ttlMs = Math.max(1, Number(sessionTtlHours) || 24) * 60 * 60 * 1000;
  const attemptsByIp = new Map();

  function verifyPassword(candidate) {
    if (typeof candidate !== 'string' || candidate.length === 0) return false;
    const candidateHash = crypto.scryptSync(candidate, salt, 64);
    return crypto.timingSafeEqual(passwordHash, candidateHash);
  }

  function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  function parseCookies(cookieHeader) {
    const cookies = {};
    if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      cookies[key] = decodeURIComponent(val);
    }
    return cookies;
  }

  function isRateLimited(ip) {
    const now = Date.now();
    const record = attemptsByIp.get(ip);
    if (!record) return { limited: false };
    if (now - record.firstAttemptAt > LOCKOUT_WINDOW_MS) {
      attemptsByIp.delete(ip);
      return { limited: false };
    }
    if (record.count >= MAX_LOGIN_ATTEMPTS) {
      const retryAfterSec = Math.ceil((LOCKOUT_WINDOW_MS - (now - record.firstAttemptAt)) / 1000);
      return { limited: true, retryAfterSec };
    }
    return { limited: false };
  }

  function recordFailedAttempt(ip) {
    const now = Date.now();
    const record = attemptsByIp.get(ip);
    if (!record || now - record.firstAttemptAt > LOCKOUT_WINDOW_MS) {
      attemptsByIp.set(ip, { count: 1, firstAttemptAt: now });
      return;
    }
    record.count += 1;
  }

  function clearAttempts(ip) {
    attemptsByIp.delete(ip);
  }

  function createSession() {
    const now = Date.now();
    statements.pruneExpiredSessions.run(now);
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const expiresAt = now + ttlMs;
    statements.insertSession.run(tokenHash, now, expiresAt);
    return { token, expiresAt };
  }

  function getSessionFromRequest(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token || token.length < 20) return null;

    const now = Date.now();
    const tokenHash = hashToken(token);
    const row = statements.getSession.get(tokenHash);
    if (!row) return null;
    if (row.expires_at <= now) {
      statements.deleteSession.run(tokenHash);
      return null;
    }
    return { token, tokenHash, expiresAt: row.expires_at };
  }

  function destroySession(req) {
    const session = getSessionFromRequest(req);
    if (session) {
      statements.deleteSession.run(session.tokenHash);
    }
  }

  function buildSessionCookie(token, _expiresAt, isSecure) {
    // Session-only cookie (no Max-Age/Expires) so closing the browser always clears it
    const parts = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
    ];
    if (isSecure) parts.push('Secure');
    return parts.join('; ');
  }

  function buildClearCookie(isSecure) {
    const parts = [
      `${SESSION_COOKIE_NAME}=`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      'Max-Age=0',
    ];
    if (isSecure) parts.push('Secure');
    return parts.join('; ');
  }

  function pruneSessions() {
    statements.pruneExpiredSessions.run(Date.now());
  }

  return {
    verifyPassword,
    isRateLimited,
    recordFailedAttempt,
    clearAttempts,
    createSession,
    getSessionFromRequest,
    destroySession,
    buildSessionCookie,
    buildClearCookie,
    pruneSessions,
  };
}

module.exports = { createAuthManager, SESSION_COOKIE_NAME };
