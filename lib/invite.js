'use strict';

const crypto = require('node:crypto');

const INVITE_COOKIE_NAME = 'archive2026_invite';
const MAX_INVITE_ATTEMPTS = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const MEMBER_TTL_MS = 12 * 60 * 60 * 1000;

function createInviteManager({ inviteCode, statements }) {
  const normalizedCode = String(inviteCode || '').trim().toUpperCase();
  const isEnabled = normalizedCode.length > 0;
  const salt = isEnabled ? crypto.randomBytes(16) : null;
  const codeHash = isEnabled ? crypto.scryptSync(normalizedCode, salt, 64) : null;
  const attemptsByIp = new Map();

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

  function verifyCode(candidate) {
    if (!isEnabled) return true;
    if (typeof candidate !== 'string') return false;
    const normalizedCandidate = candidate.trim().toUpperCase();
    if (!normalizedCandidate) return false;
    const candidateHash = crypto.scryptSync(normalizedCandidate, salt, 64);
    return crypto.timingSafeEqual(codeHash, candidateHash);
  }

  function isRateLimited(ip) {
    const now = Date.now();
    const record = attemptsByIp.get(ip);
    if (!record) return { limited: false };
    if (now - record.firstAttemptAt > LOCKOUT_WINDOW_MS) {
      attemptsByIp.delete(ip);
      return { limited: false };
    }
    if (record.count >= MAX_INVITE_ATTEMPTS) {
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

  function createMemberSession() {
    const now = Date.now();
    statements.pruneExpiredMemberSessions.run(now);
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const expiresAt = now + MEMBER_TTL_MS;
    statements.insertMemberSession.run(tokenHash, now, expiresAt);
    return { token, expiresAt };
  }

  function isUnlockedRequest(req) {
    if (!isEnabled) return true;
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[INVITE_COOKIE_NAME];
    if (!token || token.length < 20) return false;

    const now = Date.now();
    const tokenHash = hashToken(token);
    const row = statements.getMemberSession.get(tokenHash);
    if (!row) return false;
    if (row.expires_at <= now) {
      statements.deleteMemberSession.run(tokenHash);
      return false;
    }
    return true;
  }

  function buildMemberCookie(token, isSecure) {
    // Session-only cookie so closing the browser requires the invite code again
    const parts = [
      `${INVITE_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
    ];
    if (isSecure) parts.push('Secure');
    return parts.join('; ');
  }

  function buildClearCookie(isSecure) {
    const parts = [
      `${INVITE_COOKIE_NAME}=`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      'Max-Age=0',
    ];
    if (isSecure) parts.push('Secure');
    return parts.join('; ');
  }

  function destroyMemberSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[INVITE_COOKIE_NAME];
    if (!token || token.length < 20) return;
    statements.deleteMemberSession.run(hashToken(token));
  }

  function pruneSessions() {
    statements.pruneExpiredMemberSessions.run(Date.now());
  }

  return {
    isEnabled,
    verifyCode,
    isRateLimited,
    recordFailedAttempt,
    clearAttempts,
    createMemberSession,
    isUnlockedRequest,
    buildMemberCookie,
    buildClearCookie,
    destroyMemberSession,
    pruneSessions,
  };
}

module.exports = { createInviteManager, INVITE_COOKIE_NAME };
