import 'dotenv/config';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';

function destination() {
  const url = new URL(process.env.SITE_IMPORT_URL ?? '');
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) {
    throw new Error('SITE_IMPORT_URL должен указывать на HTTPS-сайт.');
  }
  return new URL('/api/internal/import', url);
}

function headers() {
  const token = process.env.SITE_IMPORT_TOKEN;
  if (!token || token.length < 32) throw new Error('Укажите SITE_IMPORT_TOKEN.');
  const values = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  if (process.env.SITE_BYPASS_TOKEN) values['OAI-Sites-Authorization'] = `Bearer ${process.env.SITE_BYPASS_TOKEN}`;
  return values;
}

async function readSnapshot() {
  const prisma = new PrismaClient();
  const orderBy = { id: 'asc' };
  try {
    const [users, categories, dishes, orders, orderItems] = await prisma.$transaction([
      prisma.user.findMany({ orderBy }),
      prisma.category.findMany({ orderBy }),
      prisma.dish.findMany({ orderBy }),
      prisma.order.findMany({ orderBy }),
      prisma.orderItem.findMany({ orderBy }),
    ], { isolationLevel: 'RepeatableRead' });
    return { version: 1, users, categories, dishes, orders, orderItems };
  } finally {
    await prisma.$disconnect();
  }
}

async function transfer(url, values, body) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST', headers: values, body, signal: AbortSignal.timeout(30000), redirect: 'error',
      });
    } catch {
      if (attempt === 3) throw new Error('Не удалось подключиться к облачному импорту.');
    }
    if (response?.ok) return await response.json();
    if (response && (!([429, 502, 503, 504].includes(response.status)) || attempt === 3)) {
      throw new Error(`Облачный импорт ответил HTTP ${response.status}.`);
    }
    await response?.body?.cancel();
    await delay(attempt * 500);
  }
}

try {
  const url = destination();
  const values = headers();
  const snapshot = await readSnapshot();
  const result = await transfer(url, values, JSON.stringify(snapshot));
  console.log(JSON.stringify({ alreadyImported: Boolean(result.alreadyImported), counts: result.counts }));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Ошибка импорта.');
  process.exitCode = 1;
}
