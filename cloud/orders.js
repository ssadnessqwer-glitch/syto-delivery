import { requireUser } from './auth.js';
import { HttpError, integerField, invalid, json, readBody, routeId, textField, validateKeys } from './http.js';

const statuses = ['NEW', 'PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED'];
const delivery = { fee: 690, freeFrom: 6500 };

const orderSelect = [
  'SELECT o.id, o.userId, o.address, o.phone, o.comment, o.status, o.subtotal, o.deliveryFee, o.total, o.createdAt,',
  'u.name AS userName, u.email AS userEmail,',
  '(SELECT json_group_array(json_object(\'id\', id, \'dishId\', dishId, \'name\', name, \'price\', price, \'quantity\', quantity))',
  'FROM (SELECT id, dishId, name, price, quantity FROM "OrderItem" WHERE orderId = o.id ORDER BY id)) AS itemsJson',
  'FROM "Order" o JOIN "User" u ON u.id = o.userId',
].join(' ');

const orderInsert = [
  'WITH ordered AS (',
  'SELECT d.price * json_extract(line.value, \'$.quantity\') AS lineTotal',
  'FROM json_each(?) line JOIN "Dish" d ON d.id = json_extract(line.value, \'$.dishId\') WHERE d.available = 1',
  '), cost AS (SELECT COUNT(*) AS validItems, SUM(lineTotal) AS subtotal FROM ordered)',
  'INSERT INTO "Order"(userId, address, phone, comment, status, subtotal, deliveryFee, total, createdAt, updatedAt, checkoutKey)',
  'SELECT ?, ?, ?, ?, \'NEW\', subtotal, CASE WHEN subtotal >= ? THEN 0 ELSE ? END,',
  'subtotal + CASE WHEN subtotal >= ? THEN 0 ELSE ? END, ?, ?, ? FROM cost WHERE validItems = ? RETURNING id',
].join(' ');

const lineInsert = [
  'INSERT INTO "OrderItem"(orderId, dishId, name, price, quantity)',
  'SELECT o.id, d.id, d.name, d.price, json_extract(line.value, \'$.quantity\')',
  'FROM json_each(?) line JOIN "Dish" d ON d.id = json_extract(line.value, \'$.dishId\')',
  'JOIN "Order" o ON o.checkoutKey = ? ORDER BY line.key',
].join(' ');

function projectOrder({ itemsJson, userName, userEmail, ...order }, includeUser) {
  return {
    ...order,
    items: JSON.parse(itemsJson || '[]'),
    ...(includeUser && { user: { id: order.userId, name: userName, email: userEmail } }),
  };
}

async function fetchOrder(db, id, user, includeUser = user.role === 'admin') {
  const owner = includeUser ? null : user.id;
  const order = await db.prepare(orderSelect + ' WHERE o.id = ? AND (? IS NULL OR o.userId = ?)')
    .bind(id, owner, owner).first();
  if (!order) throw new HttpError(404, 'Заказ не найден.');
  return projectOrder(order, includeUser);
}

function validateOrder(body) {
  validateKeys(body, ['address', 'phone', 'comment', 'items']);
  const address = textField(body.address, 'address', 5, 240);
  const phone = textField(body.phone, 'phone', 1, 32);
  if (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
    invalid('phone', 'Укажите корректный номер телефона.');
  }
  const comment = body.comment == null ? null : textField(body.comment, 'comment', 0, 500);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 40) {
    invalid('items', 'Добавьте от одного до 40 блюд.');
  }
  const items = body.items.map((line, index) => {
    validateKeys(line, ['dishId', 'quantity']);
    const prefix = 'items.' + index + '.';
    return {
      dishId: integerField(line.dishId, prefix + 'dishId'),
      quantity: integerField(line.quantity, prefix + 'quantity', 1, 99),
    };
  });
  if (new Set(items.map(({ dishId }) => dishId)).size !== items.length) {
    invalid('items', 'Укажите каждое блюдо один раз, объединив количество порций.');
  }
  return { address, phone, comment, items };
}

async function createOrder(db, user, order) {
  const { address, phone, comment, items } = order;
  const { freeFrom, fee } = delivery;
  const lines = JSON.stringify(items);
  const checkoutKey = crypto.randomUUID();
  const now = new Date().toISOString();

  // One D1 transaction reprices the menu and writes both the order and its line snapshots.
  const [created] = await db.batch([
    db.prepare(orderInsert).bind(
      lines, user.id, address, phone, comment, freeFrom, fee, freeFrom, fee, now, now, checkoutKey, items.length,
    ),
    db.prepare(lineInsert).bind(lines, checkoutKey),
  ]);
  const id = created.results[0]?.id;
  if (!id) throw new HttpError(409, 'Одно или несколько блюд больше недоступны. Обновите меню.');
  return fetchOrder(db, id, user, false);
}

export async function ordersRoute(request, env, pathname) {
  if (pathname !== '/api/orders' && !pathname.startsWith('/api/orders/')) return null;
  const { DB: db } = env;
  const read = request.method === 'GET' || request.method === 'HEAD';
  const route = pathname.match(/^\/api\/orders\/([^/]+)(\/status)?$/);
  const administrative = request.method === 'PATCH' && Boolean(route?.[2]);
  const user = await requireUser(request, env, administrative ? 'admin' : undefined);

  if (pathname === '/api/orders' && read) {
    const includeUser = user.role === 'admin';
    const owner = includeUser ? null : user.id;
    const { results } = await db.prepare(
      orderSelect + ' WHERE (? IS NULL OR o.userId = ?) ORDER BY o.id DESC',
    ).bind(owner, owner).all();
    return json({ orders: results.map((order) => projectOrder(order, includeUser)) });
  }

  if (pathname === '/api/orders' && request.method === 'POST') {
    return json({ order: await createOrder(db, user, validateOrder(await readBody(request))) }, 201);
  }

  if (route && !route[2] && read) {
    return json({ order: await fetchOrder(db, routeId(route[1]), user) });
  }

  if (administrative) {
    const id = routeId(route[1]);
    const body = await readBody(request);
    validateKeys(body, ['status']);
    if (!statuses.includes(body.status)) invalid('status');
    const result = await db.prepare('UPDATE "Order" SET status = ?, updatedAt = ? WHERE id = ? RETURNING id')
      .bind(body.status, new Date().toISOString(), id).first();
    if (!result) throw new HttpError(404, 'Заказ не найден.');
    return json({ order: await fetchOrder(db, id, user) });
  }

  return null;
}
