import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';

const TMP_DIR = path.resolve(`tests/tmp_users_qa_${Date.now()}`);
fs.mkdirSync(TMP_DIR, { recursive: true });
process.env.CRAFT_COMFORT_DB_PATH = path.join(TMP_DIR, 'users_qa.db');
process.env.CRAFT_COMFORT_BACKUPS_DIR = path.join(TMP_DIR, 'backups');
delete process.env.DATABASE_URL;
delete process.env.SUPABASE_DB_URL;

interface ApiRes {
  status: number;
  json: any;
  cookies: Record<string, string>;
}

function mergeCookies(existing: Record<string, string>, setCookieHeader: string[] | undefined): Record<string, string> {
  const next = { ...existing };
  for (const raw of setCookieHeader || []) {
    const first = raw.split(';')[0];
    const idx = first.indexOf('=');
    if (idx > 0) {
      next[first.slice(0, idx).trim()] = first.slice(idx + 1).trim();
    }
  }
  return next;
}

async function req(
  baseUrl: string,
  method: string,
  pathname: string,
  body?: any,
  cookies: Record<string, string> = {}
): Promise<ApiRes> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  if (cookieHeader) headers['Cookie'] = cookieHeader;
  if (method !== 'GET' && cookies.cc_csrf) {
    headers['X-CSRF-Token'] = decodeURIComponent(cookies.cc_csrf);
  }

  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const rawText = await res.text();
  let json: any = null;
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch {
    json = rawText;
  }
  const setCookies = typeof (res.headers as any).getSetCookie === 'function'
    ? (res.headers as any).getSetCookie()
    : res.headers.get('set-cookie')
    ? [res.headers.get('set-cookie')!]
    : [];

  return {
    status: res.status,
    json,
    cookies: mergeCookies(cookies, setCookies),
  };
}

test('User Creation, Validation, Duplicate Protection, Password Security & RBAC', async () => {
  const { initializeServerApp } = await import('../server/index.ts');
  const { closeDb } = await import('../server/db.ts');
  const server: http.Server = await initializeServerApp();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Setup initial admin
    const setupRes = await req(baseUrl, 'POST', '/api/auth/setup', {
      username: 'admin',
      fullName: 'System Administrator',
      email: 'admin@craftcomfort.in',
      password: 'AdminPassword123!',
    });
    assert.equal(setupRes.status, 201);
    const adminCookies = setupRes.cookies;

    // 1. Unauthenticated creation blocked
    const unauthRes = await req(baseUrl, 'POST', '/api/users', {
      username: 'nobody',
      fullName: 'Nobody',
      role: 'Staff',
      password: 'Password123',
    });
    assert.equal(unauthRes.status, 401);

    // 2. Create Manager with blank email (the exact failing scenario reported)
    const mgrRes = await req(
      baseUrl,
      'POST',
      '/api/users',
      {
        username: 'Lomi',
        fullName: 'Lomi',
        email: '',
        role: 'Manager',
        password: 'LomiPassword123',
      },
      adminCookies
    );
    assert.equal(mgrRes.status, 201);
    assert.equal(mgrRes.json.username, 'lomi');
    assert.equal(mgrRes.json.role, 'Manager');
    assert.equal(mgrRes.json.passwordHash, undefined);
    assert.equal(mgrRes.json.password_hash, undefined);

    // 3. Create Staff with blank email
    const staffRes = await req(
      baseUrl,
      'POST',
      '/api/users',
      {
        username: 'staff1',
        fullName: 'Field Engineer',
        email: '',
        role: 'Staff',
        password: 'StaffPassword123',
      },
      adminCookies
    );
    assert.equal(staffRes.status, 201);
    assert.equal(staffRes.json.role, 'Staff');

    // 4. Create Administrator with valid email
    const admin2Res = await req(
      baseUrl,
      'POST',
      '/api/users',
      {
        username: 'admin2',
        fullName: 'Second Admin',
        email: 'admin2@craftcomfort.in',
        role: 'Administrator',
        password: 'Admin2Password123',
      },
      adminCookies
    );
    assert.equal(admin2Res.status, 201);
    assert.equal(admin2Res.json.role, 'Administrator');

    // 5. Duplicate username (case-insensitive)
    const dupRes = await req(
      baseUrl,
      'POST',
      '/api/users',
      {
        username: 'LOMI',
        fullName: 'Duplicate Lomi',
        role: 'Staff',
        password: 'LomiPassword123',
      },
      adminCookies
    );
    assert.equal(dupRes.status, 409);
    assert.match(dupRes.json.error, /already exists/i);

    // 6. Empty username, empty fullName, invalid email, weak password, invalid role
    const badUsername = await req(
      baseUrl,
      'POST',
      '/api/users',
      { username: '', fullName: 'Test', role: 'Staff', password: 'Password123' },
      adminCookies
    );
    assert.equal(badUsername.status, 400);

    const badName = await req(
      baseUrl,
      'POST',
      '/api/users',
      { username: 'validuser', fullName: '   ', role: 'Staff', password: 'Password123' },
      adminCookies
    );
    assert.equal(badName.status, 400);

    const badEmail = await req(
      baseUrl,
      'POST',
      '/api/users',
      { username: 'validuser', fullName: 'Valid', email: 'not-an-email', role: 'Staff', password: 'Password123' },
      adminCookies
    );
    assert.equal(badEmail.status, 400);

    const weakPwd = await req(
      baseUrl,
      'POST',
      '/api/users',
      { username: 'validuser', fullName: 'Valid', role: 'Staff', password: '123' },
      adminCookies
    );
    assert.equal(weakPwd.status, 400);

    const badRole = await req(
      baseUrl,
      'POST',
      '/api/users',
      { username: 'validuser', fullName: 'Valid', role: 'SuperHacker', password: 'Password123' },
      adminCookies
    );
    assert.equal(badRole.status, 400);

    // 7. Log in as newly created Manager (lomi) and verify RBAC
    const lomiLogin = await req(baseUrl, 'POST', '/api/auth/login', {
      username: 'Lomi',
      password: 'LomiPassword123',
    });
    assert.equal(lomiLogin.status, 200);
    assert.equal(lomiLogin.json.user.role, 'Manager');

    // Manager cannot list or create users
    const mgrListUsers = await req(baseUrl, 'GET', '/api/users', undefined, lomiLogin.cookies);
    assert.equal(mgrListUsers.status, 403);
    const mgrCreateUser = await req(
      baseUrl,
      'POST',
      '/api/users',
      { username: 'xuser', fullName: 'X', role: 'Staff', password: 'Password123' },
      lomiLogin.cookies
    );
    assert.equal(mgrCreateUser.status, 403);

    // 8. Log in as Staff and verify RBAC
    const staffLogin = await req(baseUrl, 'POST', '/api/auth/login', {
      username: 'staff1',
      password: 'StaffPassword123',
    });
    assert.equal(staffLogin.status, 200);
    assert.equal(staffLogin.json.user.role, 'Staff');
    const staffListUsers = await req(baseUrl, 'GET', '/api/users', undefined, staffLogin.cookies);
    assert.equal(staffListUsers.status, 403);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    closeDb();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
});
