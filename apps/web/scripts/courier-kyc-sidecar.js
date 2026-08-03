#!/usr/bin/env node
/**
 * Temporary courier KYC sidecar — used when the main Next/Go processes
 * cannot be restarted. Stores drafts under data/courier-kyc/.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.KYC_SIDECAR_PORT || 3002);
const DATA = process.env.KYC_DATA_DIR || '/root/papeyk/apps/web/data/courier-kyc';
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function profilePath(userId) {
  return path.join(DATA, `${userId}.json`);
}

function loadProfile(userId) {
  const p = profilePath(userId);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function saveProfile(userId, data) {
  const prev = loadProfile(userId) || {};
  const next = {
    ...prev,
    ...data,
    userId,
    updatedAt: new Date().toISOString(),
    createdAt: prev.createdAt || new Date().toISOString(),
  };
  fs.writeFileSync(profilePath(userId), JSON.stringify(next, null, 2));
  return next;
}

async function currentUser(cookie) {
  const res = await fetch('http://127.0.0.1:3000/api/auth/me', {
    headers: cookie ? { Cookie: cookie } : {},
  });
  if (!res.ok) return null;
  return res.json();
}

function digitsOnly(s) {
  return String(s || '').replace(/\D/g, '');
}

function validIranianNationalId(code) {
  if (!/^\d{10}$/.test(code) || /^(\d)\1{9}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(code[i]) * (10 - i);
  const r = sum % 11;
  const check = Number(code[9]);
  return r < 2 ? check === r : check === 11 - r;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const cookie = req.headers.cookie || '';

    if (url.pathname.startsWith('/api/courier/media/')) {
      const rel = decodeURIComponent(url.pathname.replace('/api/courier/media/', ''));
      const file = path.normalize(path.join(UPLOADS, rel));
      if (!file.startsWith(UPLOADS) || !fs.existsSync(file)) {
        return send(res, 404, { error: 'not found' });
      }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
      return;
    }

    const user = await currentUser(cookie);
    if (!user?.id) return send(res, 401, { error: 'unauthorized' });

    if (req.method === 'GET' && url.pathname === '/api/courier/profile') {
      const p = loadProfile(user.id);
      if (!p) return send(res, 404, { error: 'profile not found', courier: null });
      return send(res, 200, {
        ...p,
        fullName: p.fullName || user.fullName,
        phone: user.phone,
        registrationComplete: Boolean(
          p.nationalIdPhotoUrl &&
            p.nationalIdPhotoUrl !== 'draft' &&
            p.selfiePhotoUrl &&
            p.selfiePhotoUrl !== 'draft'
        ),
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/courier/kyc/identity') {
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      const fullName = String(body.fullName || '').trim();
      if ([...fullName].length < 3) return send(res, 400, { error: 'نام و نام خانوادگی را کامل وارد کنید' });
      if (!['four_wheel', 'two_wheel', 'on_foot'].includes(body.tier)) {
        return send(res, 400, { error: 'نوع فعالیت نامعتبر است' });
      }
      let nationalIdNumber = body.nationalIdNumber ? digitsOnly(body.nationalIdNumber) : '';
      let foreignNationalCode = body.foreignNationalCode ? String(body.foreignNationalCode).trim() : '';
      if (nationalIdNumber) {
        if (!validIranianNationalId(nationalIdNumber)) {
          return send(res, 400, { error: 'کد ملی معتبر نیست' });
        }
      }
      if (!nationalIdNumber && !foreignNationalCode) {
        return send(res, 400, { error: 'کد ملی یا کد اتباع الزامی است' });
      }
      // Best-effort name sync through existing Next proxy.
      try {
        await fetch('http://127.0.0.1:3000/api/auth/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ fullName }),
        });
      } catch {
        /* ignore */
      }
      const p = saveProfile(user.id, {
        fullName,
        tier: body.tier,
        nationalIdNumber: nationalIdNumber || null,
        foreignNationalCode: foreignNationalCode || null,
        nationalIdPhotoUrl: loadProfile(user.id)?.nationalIdPhotoUrl || 'draft',
        selfiePhotoUrl: loadProfile(user.id)?.selfiePhotoUrl || 'draft',
        kycStatus: loadProfile(user.id)?.kycStatus === 'approved' ? 'approved' : 'pending',
      });
      return send(res, 200, p);
    }

    if (req.method === 'POST' && url.pathname === '/api/courier/kyc/upload') {
      const raw = await readBody(req);
      const ct = req.headers['content-type'] || '';
      let kind, filename, contentType, data;
      if (ct.includes('application/json')) {
        const body = JSON.parse(raw.toString() || '{}');
        kind = body.kind;
        filename = body.filename || `${kind}.bin`;
        contentType = body.contentType || 'application/octet-stream';
        data = Buffer.from(body.dataBase64 || '', 'base64');
      } else {
        return send(res, 400, { error: 'JSON upload required' });
      }
      if (!['national_id', 'selfie', 'liveness'].includes(kind)) {
        return send(res, 400, { error: 'invalid document kind' });
      }
      if (!data.length) return send(res, 400, { error: 'empty file' });
      if (!loadProfile(user.id)) {
        return send(res, 400, { error: 'ابتدا اطلاعات هویتی را ذخیره کنید' });
      }
      const ext = path.extname(filename) || (contentType.includes('png') ? '.png' : contentType.includes('mp4') ? '.mp4' : '.jpg');
      const rel = `${user.id}/${kind}_${Date.now()}${ext}`;
      const dest = path.join(UPLOADS, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
      const urlPath = `/api/courier/media/${rel}`;
      const patch = {};
      if (kind === 'national_id') patch.nationalIdPhotoUrl = urlPath;
      if (kind === 'selfie') patch.selfiePhotoUrl = urlPath;
      if (kind === 'liveness') patch.livenessVideoUrl = urlPath;
      const profile = saveProfile(user.id, patch);
      return send(res, 200, { url: urlPath, profile });
    }

    if (req.method === 'POST' && url.pathname === '/api/courier/kyc/submit') {
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      const p = loadProfile(user.id);
      if (!p) return send(res, 400, { error: 'profile missing' });
      if (!p.nationalIdPhotoUrl || p.nationalIdPhotoUrl === 'draft') {
        return send(res, 400, { error: 'national id photo required' });
      }
      if (!p.selfiePhotoUrl || p.selfiePhotoUrl === 'draft') {
        return send(res, 400, { error: 'selfie photo required' });
      }
      if (body.termsVersionId) {
        try {
          await fetch('http://127.0.0.1:3000/api/terms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ versionId: body.termsVersionId }),
          });
        } catch {
          /* ignore */
        }
      }
      const profile = saveProfile(user.id, {
        kycStatus: 'pending',
        rejectionReason: null,
        submittedAt: new Date().toISOString(),
      });
      return send(res, 200, { ok: true, profile });
    }

    send(res, 404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'sidecar error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`courier kyc sidecar on 127.0.0.1:${PORT}`);
});
