const maximumBytes = 1024 * 1024;
const tables = [
  ['users', 'User', {
    id: 'id', name: 'text', email: 'text', role: 'role', passwordHash: 'passwordHash', createdAt: 'date',
  }],
  ['categories', 'Category', { id: 'id', name: 'text', slug: 'text' }],
  ['dishes', 'Dish', {
    id: 'id', categoryId: 'id', name: 'text', description: 'text', price: 'money', weight: 'text',
    imageUrl: '?text', available: 'boolean', createdAt: 'date', updatedAt: 'date',
  }],
  ['orders', 'Order', {
    id: 'id', userId: 'id', address: 'text', phone: 'text', comment: '?text', status: 'status',
    subtotal: 'money', deliveryFee: 'money', total: 'money', createdAt: 'date', updatedAt: 'date',
  }],
  ['orderItems', 'OrderItem', {
    id: 'id', orderId: 'id', dishId: '?id', name: 'text', price: 'money', quantity: 'id',
  }],
];
const checks = {
  id: (value) => Number.isSafeInteger(value) && value > 0,
  text: (value) => typeof value === 'string',
  role: (value) => value === 'admin' || value === 'user',
  passwordHash: (value) => typeof value === 'string' && /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(value),
  date: (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)),
  money: (value) => Number.isSafeInteger(value) && value >= 0,
  boolean: (value) => typeof value === 'boolean',
  status: (value) => ['NEW', 'PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED'].includes(value),
};
const safeJson = { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } };

function respond(status, body) {
  return Response.json(body, { status, ...safeJson });
}

function error(status, message) {
  return respond(status, { error: { message } });
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', value));
}

async function isAuthorized(request, token) {
  const candidate = /^Bearer ([^\s]+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!candidate || candidate.length > 1024) return false;
  const encoder = new TextEncoder();
  const [expected, received] = await Promise.all([sha256(encoder.encode(token)), sha256(encoder.encode(candidate))]);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected[index] ^ received[index];
  return difference === 0;
}

async function readBytes(request) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maximumBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

function validRow(row, fields) {
  return row && typeof row === 'object' && Object.entries(fields).every(([field, type]) => {
    const nullable = type.startsWith('?');
    const value = row[field];
    return nullable && value === null || checks[nullable ? type.slice(1) : type](value);
  });
}

function insert(db, name, fields, rows) {
  const columns = Object.keys(fields);
  const keys = columns.map((column) => `"${column}"`).join(', ');
  const expressions = columns.map((column) => `json_extract(entry.value, '$.${column}')`).join(', ');
  return db.prepare(`INSERT INTO "${name}" (${keys}) SELECT ${expressions} FROM json_each(?) AS entry`).bind(JSON.stringify(rows));
}

async function importMarker(db) {
  return db.prepare('SELECT "digest" FROM "_SiteImport" WHERE "id" = 1').first();
}

export async function importRoute(request, env) {
  if (typeof env.IMPORT_TOKEN !== 'string' || env.IMPORT_TOKEN.length < 32) return error(404, 'Маршрут не найден.');
  if (!await isAuthorized(request, env.IMPORT_TOKEN)) return error(401, 'Не удалось подтвердить право на импорт.');
  if (request.method !== 'POST') return error(405, 'Используйте POST.');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    return error(415, 'Ожидается JSON.');
  }

  const bytes = await readBytes(request);
  if (!bytes) return error(413, 'Снимок слишком большой.');
  let snapshot;
  try {
    snapshot = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return error(400, 'Некорректный JSON.');
  }
  if (snapshot?.version !== 1 || !tables.every(([key, , fields]) =>
    Array.isArray(snapshot[key]) && snapshot[key].every((row) => validRow(row, fields)))) {
    return error(400, 'Структура снимка не соответствует формату.');
  }

  const digest = [...await sha256(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const counts = Object.fromEntries(tables.map(([key]) => [key, snapshot[key].length]));
  const db = env.DB;
  const present = await importMarker(db);
  if (present) return present.digest === digest
    ? respond(200, { alreadyImported: true, counts })
    : error(409, 'Другой снимок уже импортирован.');

  const hasRows = tables.map(([, name]) => `EXISTS (SELECT 1 FROM "${name}")`).join(' OR ');
  const reserve = db.prepare(`INSERT INTO "_SiteImport" ("id", "digest") VALUES (CASE WHEN ${hasRows} THEN 0 ELSE 1 END, ?)`).bind(digest);
  const imports = tables.filter(([key]) => snapshot[key].length).map(
    ([key, name, fields]) => insert(db, name, fields, snapshot[key]),
  );
  try {
    await db.batch([reserve, ...imports]);
  } catch (failure) {
    const imported = await importMarker(db);
    if (imported?.digest === digest) return respond(200, { alreadyImported: true, counts });
    const existing = await db.prepare(`SELECT (${hasRows}) AS occupied`).first();
    if (imported || existing?.occupied) {
      return error(409, 'Облачная база уже содержит данные.');
    }
    if (/CONSTRAINT|constraint/i.test(String(failure?.message))) {
      return error(422, 'Данные снимка не прошли проверку связей и ограничений.');
    }
    throw failure;
  }
  return respond(201, { alreadyImported: false, counts });
}
