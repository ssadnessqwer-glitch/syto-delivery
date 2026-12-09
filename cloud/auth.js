import { Buffer } from 'node:buffer';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { hashPassword, verifyPassword } from '../src/services/password.js';
import { HttpError, json, readBody } from './http.js';

const audience = 'food-delivery-web';
const issuer = 'food-delivery';
const tokenLifetime = 8 * 60 * 60;
const jwtHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
const publicFields = '"id", "name", "email", "role"';
const dummyHash = 'scrypt$' + '0'.repeat(32) + '$' + '0'.repeat(128);
const emailPattern = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;

function sign(message, secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('JWT_SECRET is missing or too short.');
  }
  return createHmac('sha256', secret).update(message).digest();
}

function credentialStamp(user, secret) {
  return sign(JSON.stringify([user.email, user.passwordHash]), secret).toString('base64url');
}

function session(record, env) {
  const { passwordHash, ...user } = record;
  const iat = Math.floor(Date.now() / 1000);
  const payload = { sub: String(user.id), role: user.role, aud: audience, iss: issuer, iat, exp: iat + tokenLifetime };
  if (user.role === 'admin') payload.credentials = credentialStamp(record, env.JWT_SECRET);
  const signed = `${jwtHeader}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  const accessToken = `${signed}.${sign(signed, env.JWT_SECRET).toString('base64url')}`;
  return { user, accessToken };
}

function validateToken(token, secret) {
  const [header, body, signature, extra] = token.split('.');
  if (header !== jwtHeader || !/^[\w-]+$/.test(body ?? '') || !/^[\w-]{43}$/.test(signature ?? '') || extra !== undefined) {
    throw new HttpError(401, 'Срок сеанса истёк или токен недействителен.');
  }

  const expected = sign(`${header}.${body}`, secret);
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new HttpError(401, 'Срок сеанса истёк или токен недействителен.');
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    throw new HttpError(401, 'Срок сеанса истёк или токен недействителен.');
  }

  if (payload?.aud !== audience || payload.iss !== issuer || !Number.isInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, 'Срок сеанса истёк или токен недействителен.');
  }
  return payload;
}

export async function requireUser(request, env, role) {
  const match = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!match) throw new HttpError(401, 'Войдите в аккаунт.');

  const payload = validateToken(match[1], env.JWT_SECRET);
  const id = Number(payload.sub);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(401, 'Токен недействителен.');

  const record = await env.DB.prepare(`SELECT ${publicFields}, "passwordHash" FROM "User" WHERE "id" = ?`)
    .bind(id).first();
  if (!record) throw new HttpError(401, 'Аккаунт не найден.');
  if (record.role === 'admin' && payload.credentials !== credentialStamp(record, env.JWT_SECRET)) {
    throw new HttpError(401, 'Данные входа изменились. Войдите снова.');
  }
  if (role && record.role !== role) throw new HttpError(403, 'Недостаточно прав для этой операции.');

  const { passwordHash, ...user } = record;
  return user;
}

function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !emailPattern.test(email)) {
    throw new HttpError(400, 'Укажите корректный адрес электронной почты.');
  }
  return email;
}

function passwordValue(value, label, minimum = 1) {
  if (typeof value !== 'string' || value.length < minimum || value.length > 128) {
    throw new HttpError(400, minimum === 1 ? `Укажите ${label}.` : `Укажите ${label} длиной от ${minimum} до 128 символов.`);
  }
  return value;
}

function checkKeys(body, allowed) {
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    throw new HttpError(400, 'В запросе есть неизвестные поля.');
  }
}

async function register(request, env) {
  const body = await readBody(request);
  checkKeys(body, ['name', 'email', 'password']);
  const email = emailAddress(body.email);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 2 || name.length > 80) throw new HttpError(400, 'Имя должно содержать от 2 до 80 символов.');

  const passwordHash = await hashPassword(passwordValue(body.password, 'пароль', 8));
  const record = await env.DB.prepare(`
    INSERT INTO "User" ("name", "email", "role", "passwordHash", "createdAt")
    VALUES (?, ?, 'user', ?, ?)
    ON CONFLICT ("email") DO NOTHING
    RETURNING ${publicFields}
  `).bind(name, email, passwordHash, new Date().toISOString()).first();
  if (!record) throw new HttpError(409, 'Пользователь с такой почтой уже существует.');
  return json(session({ ...record, passwordHash }, env), 201);
}

async function login(request, env) {
  const body = await readBody(request);
  checkKeys(body, ['email', 'password']);
  const email = emailAddress(body.email);
  const password = passwordValue(body.password, 'пароль');
  const record = await env.DB.prepare(`SELECT ${publicFields}, "passwordHash" FROM "User" WHERE "email" = ?`)
    .bind(email).first();
  const valid = await verifyPassword(password, record?.passwordHash ?? dummyHash);
  if (!record || !valid) throw new HttpError(401, 'Неверная почта или пароль.');
  return json(session(record, env));
}

async function credentials(request, env) {
  const user = await requireUser(request, env, 'admin');
  const body = await readBody(request);
  checkKeys(body, ['email', 'currentPassword', 'newPassword']);
  const email = emailAddress(body.email);
  const currentPassword = passwordValue(body.currentPassword, 'текущий пароль');
  const newPassword = body.newPassword === undefined ? undefined : passwordValue(body.newPassword, 'новый пароль', 8);

  const previous = await env.DB.prepare('SELECT "email", "passwordHash" FROM "User" WHERE "id" = ?')
    .bind(user.id).first();
  if (!previous || previous.email !== user.email) {
    throw new HttpError(409, 'Данные входа уже изменены. Войдите снова.');
  }
  if (!await verifyPassword(currentPassword, previous.passwordHash)) {
    throw new HttpError(403, 'Текущий пароль указан неверно.');
  }
  const newPasswordNeeded = newPassword && newPassword !== currentPassword;
  if (email === previous.email && !newPasswordNeeded) {
    throw new HttpError(400, 'Укажите новую почту или новый пароль.');
  }

  const passwordHash = newPasswordNeeded ? await hashPassword(newPassword) : previous.passwordHash;
  const record = await env.DB.prepare(`
    UPDATE "User" SET "email" = ?, "passwordHash" = ?
    WHERE "id" = ? AND "role" = 'admin' AND "email" = ? AND "passwordHash" = ?
      AND NOT EXISTS (SELECT 1 FROM "User" AS other WHERE other."email" = ? AND other."id" <> ?)
    RETURNING ${publicFields}
  `).bind(email, passwordHash, user.id, previous.email, previous.passwordHash, email, user.id).first();
  if (!record) throw new HttpError(409, 'Почта уже используется или данные входа изменились. Обновите страницу.');
  return json(session({ ...record, passwordHash }, env));
}

export async function authRoute(request, env, pathname) {
  if (pathname === '/api/auth/register' && request.method === 'POST') return register(request, env);
  if (pathname === '/api/auth/login' && request.method === 'POST') return login(request, env);
  if (pathname === '/api/auth/credentials' && request.method === 'PATCH') return credentials(request, env);
  if (pathname === '/api/auth/admin-recovery' && request.method === 'POST') return recoverAdmin(request, env);
  return null;
}

async function recoverAdmin(request, env) {
  const invalidLink = () => new HttpError(403, 'Ссылка восстановления недействительна или уже использована.');
  if (!env.ADMIN_RECOVERY) throw invalidLink();
  const { adminId, expiresAt, previousSalt, tokenHash } = JSON.parse(env.ADMIN_RECOVERY);
  if (!Number.isSafeInteger(adminId) || adminId < 1 || !Number.isSafeInteger(expiresAt)
    || Date.now() >= expiresAt || !/^[0-9a-f]{32}$/.test(previousSalt) || !/^[0-9a-f]{64}$/.test(tokenHash)) {
    throw invalidLink();
  }

  const body = await readBody(request);
  checkKeys(body, ['token', 'email', 'password']);
  if (typeof body.token !== 'string' || !/^[0-9a-f]{64}$/.test(body.token)
    || !timingSafeEqual(createHash('sha256').update(body.token).digest(), Buffer.from(tokenHash, 'hex'))) {
    throw invalidLink();
  }

  const email = emailAddress(body.email);
  const password = passwordValue(body.password, 'новый пароль', 12);
  const existing = await env.DB.prepare(`SELECT "passwordHash" FROM "User" WHERE "id" = ? AND "role" = 'admin'`)
    .bind(adminId).first();
  if (existing?.passwordHash.split('$')[1] !== previousSalt) throw invalidLink();
  const passwordHash = await hashPassword(password);
  const result = await env.DB.prepare(`
    UPDATE "User" SET "email" = ?, "passwordHash" = ?
    WHERE "id" = ? AND "role" = 'admin' AND "passwordHash" = ?
    RETURNING "id"
  `).bind(email, passwordHash, adminId, existing.passwordHash).first();
  if (!result) throw invalidLink();
  return json({ success: true });
}
