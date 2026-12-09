import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/services/password.js';

test('меню, регистрация, заказы и доступ администратора', async () => {
  const suffix = randomUUID().slice(0, 8);
  const email = `customer-${suffix}@example.test`;
  const secondEmail = `viewer-${suffix}@example.test`;
  const adminEmail = `admin-${suffix}@example.test`;
  const updatedAdminEmail = `updated-${adminEmail}`;
  const dishName = `Тестовое блюдо ${suffix}`;
  const server = createApp().listen(0, '127.0.0.1');

  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(path, { method = 'GET', token, data, status = 200 } = {}) {
    const headers = {};
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${base}${path}`, {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload.error ?? '')}`);
    if (status < 400) assert.equal(JSON.stringify(payload).includes('passwordHash'), false);
    return payload;
  }

  try {
    const { categories } = await request('/api/categories');
    assert.ok(categories.length >= 6);
    const burger = categories.find((category) => category.slug === 'burgers');
    assert.ok(burger);
    const { dishes } = await request(`/api/dishes?category=burgers&q=${encodeURIComponent('ЧИЗБУРГЕР')}`);
    assert.ok(dishes.length > 0);
    assert.equal(dishes[0].category.slug, 'burgers');

    const password = 'Local-test-2026!';
    const registration = { name: 'Тестовый покупатель', email, password };
    await request('/api/auth/register', { method: 'POST', data: { ...registration, role: 'admin' }, status: 400 });
    const first = await request('/api/auth/register', { method: 'POST', data: registration, status: 201 });
    assert.equal(first.user.role, 'user');
    await request('/api/auth/register', { method: 'POST', data: registration, status: 409 });
    await request('/api/auth/login', { method: 'POST', data: { email, password: 'incorrect' }, status: 401 });
    const { accessToken: buyerToken } = await request('/api/auth/login', { method: 'POST', data: { email, password } });
    const { accessToken: viewerToken } = await request('/api/auth/register', {
      method: 'POST', data: { ...registration, email: secondEmail }, status: 201,
    });
    await prisma.user.create({
      data: { email: adminEmail, role: 'admin', name: 'Тестовый администратор', passwordHash: await hashPassword(password) },
    });
    let { accessToken: adminToken } = await request('/api/auth/login', {
      method: 'POST', data: { email: adminEmail, password },
    });

    const credentialsPath = '/api/auth/credentials';
    const changes = { email: updatedAdminEmail, currentPassword: password, newPassword: 'Updated-test-2026!' };
    await request(credentialsPath, { method: 'PATCH', token: buyerToken, data: changes, status: 403 });
    await request(credentialsPath, { method: 'PATCH', token: adminToken, data: { ...changes, currentPassword: 'wrong' }, status: 403 });
    await request(credentialsPath, { method: 'PATCH', token: adminToken, data: { ...changes, email }, status: 409 });
    const updatedAdmin = await request(credentialsPath, { method: 'PATCH', token: adminToken, data: changes });
    assert.equal(updatedAdmin.user.email, updatedAdminEmail);
    await request('/api/dishes?all=true', { token: adminToken, status: 401 });
    await request('/api/auth/login', { method: 'POST', data: { email: adminEmail, password }, status: 401 });
    await request('/api/auth/login', { method: 'POST', data: { email: updatedAdminEmail, password }, status: 401 });
    await request('/api/auth/login', { method: 'POST', data: { email: updatedAdminEmail, password: changes.newPassword } });
    adminToken = updatedAdmin.accessToken;

    const input = { categoryId: burger.id, name: dishName, description: 'Проверка CRUD меню', price: 2300, weight: '200 г' };
    await request('/api/dishes', { method: 'POST', data: input, status: 401 });
    await request('/api/dishes', { method: 'POST', token: buyerToken, data: input, status: 403 });
    const { dish } = await request('/api/dishes', { method: 'POST', token: adminToken, data: input, status: 201 });
    await request('/api/dishes', { method: 'POST', token: adminToken, data: input, status: 409 });
    const dishPath = `/api/dishes/${dish.id}`;
    assert.equal((await request(dishPath)).dish.name, dishName);
    await request(dishPath, { method: 'PATCH', token: adminToken, data: { available: false } });
    await request(dishPath, { status: 404 });
    const { dishes: allDishes } = await request('/api/dishes?all=true', { token: adminToken });
    assert.equal(allDishes.find(({ id }) => id === dish.id).available, false);
    await request('/api/dishes?all=true', { token: buyerToken, status: 403 });
    await request(dishPath, { method: 'PATCH', token: adminToken, data: { price: -5 }, status: 400 });
    await request(dishPath, { method: 'PATCH', token: adminToken, data: { price: 2200, available: true } });

    const checkout = { address: 'Алматы, проспект Абая, 25', phone: '+7 (701) 123-45-67', items: [{ dishId: dish.id, quantity: 3 }] };
    await request('/api/orders', { status: 401 });
    await request('/api/orders', { method: 'POST', token: buyerToken, data: { ...checkout, userId: first.user.id + 1 }, status: 400 });
    const { order } = await request('/api/orders', { method: 'POST', token: buyerToken, data: checkout, status: 201 });
    assert.equal(order.userId, first.user.id);
    assert.equal(order.status, 'NEW');
    assert.equal(order.subtotal, 6600);
    assert.equal(order.deliveryFee, 0);
    assert.equal(order.total, 6600);
    assert.equal(order.items[0].price, 2200);
    assert.ok((await request('/api/orders', { token: buyerToken })).orders.some(({ id }) => id === order.id));
    assert.ok(!(await request('/api/orders', { token: viewerToken })).orders.some(({ id }) => id === order.id));

    const orderPath = `/api/orders/${order.id}`;
    await request(orderPath, { token: viewerToken, status: 404 });
    await request(`${orderPath}/status`, { method: 'PATCH', token: buyerToken, data: { status: 'PREPARING' }, status: 403 });
    await request(`${orderPath}/status`, { method: 'PATCH', token: adminToken, data: { status: 'PREPARING' } });
    await request(dishPath, { method: 'DELETE', token: adminToken });
    await request(dishPath, { status: 404 });
    const updated = (await request(orderPath, { token: buyerToken })).order;
    assert.equal(updated.status, 'PREPARING');
    assert.equal(updated.items[0].dishId, null);
    assert.equal(updated.items[0].name, dishName);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    try {
      await prisma.order.deleteMany({ where: { user: { email: { in: [email, secondEmail] } } } });
      await prisma.dish.deleteMany({ where: { name: dishName } });
      await prisma.user.deleteMany({ where: { email: { in: [email, secondEmail, adminEmail, updatedAdminEmail] } } });
    } finally {
      await prisma.$disconnect();
    }
  }
});
