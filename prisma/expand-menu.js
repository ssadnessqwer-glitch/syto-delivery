import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { expandedMenu } from './expanded-menu.js';
import { insertMenu } from './menu-seed.js';

const db = new PrismaClient();

try {
  const { count } = await db.$transaction((tx) => insertMenu(tx, expandedMenu));
  console.log(`Расширенное меню подготовлено. Добавлено новых позиций: ${count} из ${expandedMenu.length}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
