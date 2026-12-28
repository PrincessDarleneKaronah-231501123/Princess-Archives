'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { loadEnvFile } = require('./lib/env');
loadEnvFile();

const { initDatabase } = require('./lib/db');
const { createAuthManager } = require('./lib/auth');
const { createInviteManager } = require('./lib/invite');
const {
  detectImageType,
  getBoundary,
  readRawBody,
  parseMultipartBuffer,
  sanitizeOriginalFilename,
} = require('./lib/multipart');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const MAX_UPLOAD_MB = Math.max(1, Number(process.env.MAX_UPLOAD_MB) || 10);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 2 * 1024 * 1024;
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS) || 24;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const INVITE_CODE = process.env.INVITE_CODE || '';
const PUBLIC_DIR = path.join(__dirname, 'public');

const { db, statements, UPLOADS_DIR, DB_PATH } = initDatabase();
const auth = createAuthManager({
  adminPassword: ADMIN_PASSWORD,
  sessionTtlHours: SESSION_TTL_HOURS,
  statements,
});
const invite = createInviteManager({
  inviteCode: INVITE_CODE,
  statements,
});

// Periodically clean up expired sessions
const sessionCleanupTimer = setInterval(() => {
  try {
    auth.pruneSessions();
    invite.pruneSessions();
  } catch {
    // Non-fatal
  }
}, 60 * 60 * 1000);
sessionCleanupTimer.unref();

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

const SAFE_UPLOAD_FILENAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp|avif)$/i;

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "script-src 'self'",
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
    ...extraHeaders,
  });
  res.end(body);
}

function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto === 'https' || process.env.NODE_ENV === 'production';
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  const raw = await readRawBody(req, maxBytes);
  if (raw.length === 0) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON payload.');
    err.statusCode = 400;
    throw err;
  }
}

function generateDossierCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return `PA-26-${code}`;
}

function clampText(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function formatSubmissionForAdmin(row) {
  return {
    id: row.id,
    dossierCode: row.dossier_code,
    name: row.name,
    photoUrl: row.photo_filename ? `/api/admin/uploads/${row.photo_filename}` : null,
    photoOriginalName: row.photo_original_name,
    photoMime: row.photo_mime,
    photoSize: row.photo_size,
    photoCaption: row.photo_caption || '',
    skipReason: row.skip_reason || '',
    review2026: row.review_2026 || '',
    sayItWithChest: row.say_it_with_chest || '',
    oneLastThing: row.one_last_thing || '',
    createdAt: row.created_at,
  };
}

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function requireAdmin(req, res) {
  const session = auth.getSessionFromRequest(req);
  if (!session) {
    sendJson(res, 401, { error: 'Unauthorized. Archivist login required.' });
    return null;
  }
  return session;
}

function serveStaticFile(res, filePath, extraHeaders = {}) {
  const resolved = path.resolve(filePath);
  const publicRoot = path.resolve(PUBLIC_DIR);
  if (!resolved.startsWith(publicRoot + path.sep) && resolved !== publicRoot) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = STATIC_MIME[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control':
        ext === '.html' || ext === '.css' || ext === '.js' ? 'no-cache' : 'public, max-age=3600',
      ...extraHeaders,
    };
    res.writeHead(200, headers);
    fs.createReadStream(resolved).pipe(res);
  });
}

async function handlePublicSubmission(req, res) {
  if (!invite.isUnlockedRequest(req)) {
    sendJson(res, 403, { error: 'Members Only. Please enter the invite code first.' });
    return;
  }

  const contentType = String(req.headers['content-type'] || '');
  const boundary = getBoundary(contentType);
  if (!contentType.toLowerCase().includes('multipart/form-data') || !boundary) {
    sendJson(res, 400, { error: 'Expected multipart/form-data submission.' });
    return;
  }

  let parsed;
  try {
    const rawBody = await readRawBody(req, MAX_REQUEST_BYTES);
    parsed = parseMultipartBuffer(rawBody, boundary);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message || 'Could not process submission.' });
    return;
  }

  const name = clampText(parsed.fields.name, 120);
  const photoCaption = clampText(parsed.fields.photoCaption, 400);
  const skipReason = clampText(parsed.fields.skipReason, 1500);
  const review2026 = clampText(parsed.fields.review2026, 4000);
  const sayItWithChest = clampText(parsed.fields.sayItWithChest, 4000);
  const oneLastThing = clampText(parsed.fields.oneLastThing, 4000);

  if (!name) {
    sendJson(res, 400, { error: 'Question 01 is required. Tell me who you are!' });
    return;
  }

  let photoFilename = null;
  let photoOriginalName = null;
  let photoMime = null;
  let photoSize = null;
  let savedFilePath = null;

  const photoFile = parsed.files.photo;
  if (photoFile) {
    if (photoFile.buffer.length > MAX_UPLOAD_BYTES) {
      sendJson(res, 413, {
        error: `Image must be ${MAX_UPLOAD_MB} MB or smaller.`,
      });
      return;
    }

    const detected = detectImageType(photoFile.buffer);
    if (!detected) {
      sendJson(res, 400, {
        error: 'Unsupported image format. Please upload a JPG, PNG, GIF, WebP, or AVIF photo.',
      });
      return;
    }

    photoFilename = `${crypto.randomUUID()}${detected.ext}`;
    photoOriginalName = sanitizeOriginalFilename(photoFile.originalName);
    photoMime = detected.mime;
    photoSize = photoFile.buffer.length;
    savedFilePath = path.join(UPLOADS_DIR, photoFilename);

    try {
      fs.writeFileSync(savedFilePath, photoFile.buffer, { mode: 0o600 });
    } catch {
      sendJson(res, 500, { error: 'Failed to store uploaded image.' });
      return;
    }
  }

  const createdAt = new Date().toISOString();
  const userAgent = clampText(String(req.headers['user-agent'] || ''), 280);

  const finalPhotoCaption = photoFilename ? photoCaption : '';
  const finalSkipReason = photoFilename ? '' : skipReason;

  let dossierCode = generateDossierCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      statements.insertSubmission.run(
        dossierCode,
        name,
        photoFilename,
        photoOriginalName,
        photoMime,
        photoSize,
        finalPhotoCaption,
        finalSkipReason,
        review2026,
        sayItWithChest,
        oneLastThing,
        createdAt,
        userAgent
      );
      break;
    } catch (err) {
      if (attempt === 4) {
        if (savedFilePath) {
          fs.rm(savedFilePath, { force: true }, () => {});
        }
        sendJson(res, 500, { error: 'Failed to seal your archive entry. Please try again.' });
        return;
      }
      dossierCode = generateDossierCode();
    }
  }

  // Never leak total count or other submissions — return only this entrant's sealed receipt
  sendJson(res, 201, {
    sealed: true,
    dossierCode,
    sealedAt: createdAt,
    hasPhoto: Boolean(photoFilename),
    skippedPhoto: !photoFilename && Boolean(finalSkipReason),
  });
}

async function handleAdminLogin(req, res) {
  const ip = getClientIp(req);
  const limit = auth.isRateLimited(ip);
  if (limit.limited) {
    sendJson(
      res,
      429,
      { error: `Too many failed attempts. Try again in ${limit.retryAfterSec} seconds.` },
      { 'Retry-After': String(limit.retryAfterSec) }
    );
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message });
    return;
  }

  if (!auth.verifyPassword(body.password)) {
    auth.recordFailedAttempt(ip);
    sendJson(res, 401, { error: 'Wrong passphrase. Members Only.' });
    return;
  }

  auth.clearAttempts(ip);
  const { token, expiresAt } = auth.createSession();
  const cookie = auth.buildSessionCookie(token, expiresAt, isSecureRequest(req));
  sendJson(
    res,
    200,
    { authenticated: true, expiresAt: new Date(expiresAt).toISOString() },
    { 'Set-Cookie': cookie }
  );
}

function handleAdminLogout(req, res) {
  auth.destroySession(req);
  sendJson(
    res,
    200,
    { authenticated: false },
    { 'Set-Cookie': auth.buildClearCookie(isSecureRequest(req)) }
  );
}

function handleAdminSession(req, res) {
  const session = auth.getSessionFromRequest(req);
  if (!session) {
    sendJson(res, 200, { authenticated: false });
    return;
  }
  sendJson(res, 200, {
    authenticated: true,
    expiresAt: new Date(session.expiresAt).toISOString(),
  });
}

function handleAdminListSubmissions(req, res) {
  if (!requireAdmin(req, res)) return;
  const rows = statements.listSubmissions.all();
  const stats = statements.stats.get();
  sendJson(res, 200, {
    stats: {
      totalSubmissions: Number(stats.total_submissions || 0),
      totalPhotos: Number(stats.total_photos || 0),
      latestSubmissionAt: stats.latest_submission_at || null,
    },
    submissions: rows.map(formatSubmissionForAdmin),
  });
}

function handleAdminExportCsv(req, res) {
  if (!requireAdmin(req, res)) return;
  const rows = statements.listSubmissions.all();
  const headers = [
    'Dossier Code',
    'Submitted At',
    '01. Name',
    '02. Photo File',
    '02. Inside Joke Caption',
    '02. Skip Defense Explanation',
    '03. The 2026 Review',
    '04. Say It With Your Chest',
    '05. One Last Thing',
  ];

  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.dossier_code,
        row.created_at,
        row.name,
        row.photo_original_name || '',
        row.photo_caption || '',
        row.skip_reason || '',
        row.review_2026 || '',
        row.say_it_with_chest || '',
        row.one_last_thing || '',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  const csvBuffer = Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="princess-archives-submissions.csv"',
    'Cache-Control': 'no-store',
    'Content-Length': csvBuffer.length,
  });
  res.end(csvBuffer);
}

function handleAdminDeleteSubmission(req, res, idParam) {
  if (!requireAdmin(req, res)) return;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    sendJson(res, 400, { error: 'Invalid submission ID.' });
    return;
  }

  const existing = statements.getSubmissionById.get(id);
  if (!existing) {
    sendJson(res, 404, { error: 'Submission not found.' });
    return;
  }

  statements.deleteSubmissionById.run(id);
  if (existing.photo_filename && SAFE_UPLOAD_FILENAME.test(existing.photo_filename)) {
    const filePath = path.join(UPLOADS_DIR, existing.photo_filename);
    fs.rm(filePath, { force: true }, () => {});
  }

  sendJson(res, 200, { deleted: true, id });
}

function handleAdminGetUpload(req, res, filename) {
  if (!requireAdmin(req, res)) return;
  if (!SAFE_UPLOAD_FILENAME.test(filename)) {
    sendJson(res, 400, { error: 'Invalid filename.' });
    return;
  }

  const resolved = path.resolve(UPLOADS_DIR, filename);
  const uploadsRoot = path.resolve(UPLOADS_DIR);
  if (!resolved.startsWith(uploadsRoot + path.sep)) {
    sendJson(res, 403, { error: 'Forbidden.' });
    return;
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      sendJson(res, 404, { error: 'Image not found.' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
    };
    res.writeHead(200, {
      'Content-Type': mimeMap[ext] || 'application/octet-stream',
      'Content-Length': stats.size,
      'Cache-Control': 'private, max-age=300',
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

function handleInviteStatus(req, res) {
  sendJson(res, 200, {
    required: invite.isEnabled,
    unlocked: invite.isUnlockedRequest(req),
  });
}

async function handleInviteVerify(req, res) {
  if (!invite.isEnabled) {
    sendJson(res, 200, { unlocked: true, required: false });
    return;
  }

  const ip = getClientIp(req);
  const limit = invite.isRateLimited(ip);
  if (limit.limited) {
    sendJson(
      res,
      429,
      { error: `Too many wrong codes. Try again in ${limit.retryAfterSec} seconds.` },
      { 'Retry-After': String(limit.retryAfterSec) }
    );
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message });
    return;
  }

  if (!invite.verifyCode(body.code)) {
    invite.recordFailedAttempt(ip);
    sendJson(res, 401, { error: 'Not on the guest list. Double-check your invite code.' });
    return;
  }

  invite.clearAttempts(ip);
  const { token } = invite.createMemberSession();
  const cookie = invite.buildMemberCookie(token, isSecureRequest(req));
  sendJson(res, 200, { unlocked: true, required: true }, { 'Set-Cookie': cookie });
}

function handleInviteLock(req, res) {
  invite.destroyMemberSession(req);
  sendJson(
    res,
    200,
    { unlocked: false, required: invite.isEnabled },
    { 'Set-Cookie': invite.buildClearCookie(isSecureRequest(req)) }
  );
}

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    sendJson(res, 400, { error: 'Invalid request URL.' });
    return;
  }

  const pathname = parsedUrl.pathname;
  const method = (req.method || 'GET').toUpperCase();

  try {
    // Members Only invite-code gate routes
    if (method === 'GET' && pathname === '/api/invite/status') {
      handleInviteStatus(req, res);
      return;
    }
    if (method === 'POST' && pathname === '/api/invite/verify') {
      await handleInviteVerify(req, res);
      return;
    }
    if (method === 'POST' && pathname === '/api/invite/lock') {
      handleInviteLock(req, res);
      return;
    }

    // Public API: submit an archive entry (write-only; never exposes other entries)
    if (method === 'POST' && pathname === '/api/submissions') {
      await handlePublicSubmission(req, res);
      return;
    }

    // Minimal health check (no sensitive data)
    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { status: 'ok', archive: 'princess-archives-2026' });
      return;
    }

    // Admin auth routes
    if (method === 'POST' && pathname === '/api/admin/login') {
      await handleAdminLogin(req, res);
      return;
    }
    if (method === 'POST' && pathname === '/api/admin/logout') {
      handleAdminLogout(req, res);
      return;
    }
    if (method === 'GET' && pathname === '/api/admin/session') {
      handleAdminSession(req, res);
      return;
    }

    // Protected admin data routes
    if (method === 'GET' && pathname === '/api/admin/submissions') {
      handleAdminListSubmissions(req, res);
      return;
    }
    if (method === 'GET' && pathname === '/api/admin/export/csv') {
      handleAdminExportCsv(req, res);
      return;
    }
    const deleteMatch = pathname.match(/^\/api\/admin\/submissions\/(\d+)$/);
    if (method === 'DELETE' && deleteMatch) {
      handleAdminDeleteSubmission(req, res, deleteMatch[1]);
      return;
    }
    const uploadMatch = pathname.match(/^\/api\/admin\/uploads\/([^/]+)$/);
    if (method === 'GET' && uploadMatch) {
      handleAdminGetUpload(req, res, uploadMatch[1]);
      return;
    }

    // Block any unknown /api routes
    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API route not found.' });
      return;
    }

    // Static pages
    if (method === 'GET' || method === 'HEAD') {
      if (pathname === '/' || pathname === '/index.html') {
        serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
        return;
      }
      if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
        // Always revoke any previous admin session whenever /admin is opened or refreshed
        // so the passphrase is required every single time.
        auth.destroySession(req);
        serveStaticFile(res, path.join(PUBLIC_DIR, 'admin.html'), {
          'Set-Cookie': auth.buildClearCookie(isSecureRequest(req)),
          'Cache-Control': 'no-store',
        });
        return;
      }

      const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      serveStaticFile(res, path.join(PUBLIC_DIR, safeRel));
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('Unhandled server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error.' });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  ✦ PRINCESS ARCHIVES — 2026 Private Edition`);
  console.log(`  ✦ Public form : http://${HOST}:${PORT}/`);
  console.log(`  ✦ Admin portal: http://${HOST}:${PORT}/admin`);
  console.log(`  ✦ Invite gate : ${invite.isEnabled ? 'ENABLED (Members Only code required)' : 'disabled'}`);
  console.log(`  ✦ Database    : ${DB_PATH}`);
  console.log(`  ✦ Uploads dir : ${UPLOADS_DIR} (private, auth-gated)\n`);
});

function gracefulShutdown() {
  clearInterval(sessionCleanupTimer);
  server.close(() => {
    try {
      db.close();
    } catch {
      // Ignore
    }
    process.exit(0);
  });
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
