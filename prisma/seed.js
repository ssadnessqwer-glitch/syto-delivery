import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { hashPassword } from '../src/services/password.js';
import { expandedMenu } from './expanded-menu.js';
import { insertMenu } from './menu-seed.js';

const db = new PrismaClient();

const menu = [
  {
    category: { slug: 'burgers', name: 'Бургеры' },
    dish: {
      name: 'Чизбургер «Сыто»',
      description: 'Говяжья котлета, чеддер, маринованные огурцы и фирменный соус в мягкой булочке бриошь.',
      price: 2790,
      weight: '320 г',
      imageUrl: '/assets/burger.webp',
    },
  },
  {
    category: { slug: 'pizza', name: 'Пицца' },
    dish: {
      name: 'Пепперони',
      description: 'Пикантная пепперони, моцарелла и томатный соус на тонком тесте с воздушным бортиком.',
      price: 3490,
      weight: '480 г',
      imageUrl: '/assets/pizza.webp',
    },
  },
  {
    category: { slug: 'bowls', name: 'Боулы' },
    dish: {
      name: 'Боул с курицей',
      description: 'Курица на гриле, рис, авокадо, огурцы и морковь с кунжутной заправкой.',
      price: 2890,
      weight: '390 г',
      imageUrl: '/assets/bowl.webp',
    },
  },
  {
    category: { slug: 'snacks', name: 'Закуски' },
    dish: {
      name: 'Крылышки BBQ',
      description: 'Запечённые куриные крылышки в дымной глазури барбекю с кунжутом.',
      price: 2390,
      weight: '280 г',
      imageUrl: '/assets/wings.webp',
    },
  },
  {
    category: { slug: 'desserts', name: 'Десерты' },
    dish: {
      name: 'Баскский чизкейк',
      description: 'Нежный сливочный чизкейк с тёмной карамельной корочкой.',
      price: 1690,
      weight: '160 г',
      imageUrl: '/assets/cheesecake.webp',
    },
  },
  {
    category: { slug: 'drinks', name: 'Напитки' },
    dish: {
      name: 'Домашний лимонад',
      description: 'Цитрусовый лимонад с лимоном, свежей мятой и льдом.',
      price: 990,
      weight: '330 мл',
      imageUrl: '/assets/lemonade.webp',
    },
  },
];

async function seed() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (Boolean(email) !== Boolean(password)) {
    throw new Error('Укажите обе переменные SEED_ADMIN_EMAIL и SEED_ADMIN_PASSWORD или оставьте обе пустыми.');
  }
  if (email && (!z.string().max(254).email().safeParse(email).success || password.length < 8 || password.length > 128)) {
    throw new Error('Проверьте адрес электронной почты и длину пароля администратора (8–128 символов).');
  }
  const passwordHash = email ? await hashPassword(password) : undefined;

  await db.$transaction(async (tx) => {
    if (email && !await tx.user.findFirst({ where: { role: 'admin' }, select: { id: true } })) {
      await tx.user.createMany({
        data: { email, name: 'Администратор', role: 'admin', passwordHash },
        skipDuplicates: true,
      });
      const admin = await tx.user.findUniqueOrThrow({ where: { email }, select: { role: true } });
      if (admin.role !== 'admin') {
        throw new Error('Этот адрес принадлежит обычному пользователю. Укажите отдельный адрес администратора.');
      }
    }

    await insertMenu(tx, [...menu, ...expandedMenu]);
  });
  console.log('Тестовое меню подготовлено.');
}

try {
  await seed();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
