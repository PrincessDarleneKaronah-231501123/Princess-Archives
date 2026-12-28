'use strict';

const IMAGE_SIGNATURES = [
  {
    mime: 'image/jpeg',
    ext: '.jpg',
    test: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    mime: 'image/png',
    ext: '.png',
    test: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  {
    mime: 'image/gif',
    ext: '.gif',
    test: (buf) => {
      if (buf.length < 6) return false;
      const sig = buf.subarray(0, 6).toString('ascii');
      return sig === 'GIF87a' || sig === 'GIF89a';
    },
  },
  {
    mime: 'image/webp',
    ext: '.webp',
    test: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  {
    mime: 'image/avif',
    ext: '.avif',
    test: (buf) => {
      if (buf.length < 12) return false;
      if (buf.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
      const brand = buf.subarray(8, 12).toString('ascii');
      return brand === 'avif' || brand === 'avis' || brand === 'mif1';
    },
  },
];

function detectImageType(buffer) {
  for (const sig of IMAGE_SIGNATURES) {
    if (sig.test(buffer)) {
      return { mime: sig.mime, ext: sig.ext };
    }
  }
  return null;
}

function getBoundary(contentType) {
  if (!contentType || typeof contentType !== 'string') return null;
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  return match ? (match[1] || match[2]) : null;
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        aborted = true;
        const err = new Error(`Upload exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`);
        err.statusCode = 413;
        reject(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      resolve(Buffer.concat(chunks, totalBytes));
    });

    req.on('error', (err) => {
      if (aborted) return;
      aborted = true;
      reject(err);
    });
  });
}

function parseMultipartBuffer(buffer, boundary) {
  const fields = Object.create(null);
  const files = Object.create(null);

  const boundaryBuf = Buffer.from(`--${boundary}`);
  const headerEndBuf = Buffer.from('\r\n\r\n');

  let pos = buffer.indexOf(boundaryBuf);
  if (pos === -1) {
    const err = new Error('Malformed multipart form data.');
    err.statusCode = 400;
    throw err;
  }

  while (pos !== -1) {
    pos += boundaryBuf.length;

    // Closing boundary marker "--"
    if (buffer[pos] === 0x2d && buffer[pos + 1] === 0x2d) {
      break;
    }

    // Skip CRLF right after boundary
    if (buffer[pos] === 0x0d && buffer[pos + 1] === 0x0a) {
      pos += 2;
    }

    const nextBoundary = buffer.indexOf(boundaryBuf, pos);
    if (nextBoundary === -1) break;

    let partEnd = nextBoundary;
    // Strip trailing CRLF before next boundary
    if (buffer[partEnd - 2] === 0x0d && buffer[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    }

    const headerEnd = buffer.indexOf(headerEndBuf, pos);
    if (headerEnd === -1 || headerEnd >= partEnd) {
      pos = nextBoundary;
      continue;
    }

    const rawHeaders = buffer.subarray(pos, headerEnd).toString('utf8');
    const body = buffer.subarray(headerEnd + 4, partEnd);

    const dispositionMatch = rawHeaders.match(/content-disposition:\s*form-data;([^\r\n]+)/i);
    if (dispositionMatch) {
      const params = dispositionMatch[1];
      const nameMatch = params.match(/\bname="([^"]+)"/i);
      const filenameMatch = params.match(/\bfilename="([^"]*)"/i);
      const contentTypeMatch = rawHeaders.match(/content-type:\s*([^\r\n;]+)/i);

      if (nameMatch) {
        const fieldName = nameMatch[1];
        if (filenameMatch) {
          const originalName = filenameMatch[1] || 'photo';
          if (body.length > 0) {
            files[fieldName] = {
              originalName,
              declaredMime: contentTypeMatch ? contentTypeMatch[1].trim().toLowerCase() : '',
              buffer: body,
            };
          }
        } else {
          fields[fieldName] = body.toString('utf8');
        }
      }
    }

    pos = nextBoundary;
  }

  return { fields, files };
}

function sanitizeOriginalFilename(name) {
  if (!name || typeof name !== 'string') return 'evidence.jpg';
  const base = name.replace(/\\/g, '/').split('/').pop() || 'evidence.jpg';
  const cleaned = base.replace(/[^\w.\- ()]/g, '_').trim();
  return cleaned.slice(0, 120) || 'evidence.jpg';
}

module.exports = {
  detectImageType,
  getBoundary,
  readRawBody,
  parseMultipartBuffer,
  sanitizeOriginalFilename,
};
