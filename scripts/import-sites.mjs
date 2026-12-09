import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const tables = [
  ['User', 'users'],
  ['Category', 'categories'],
  ['Dish', 'dishes'],
  ['Order', 'orders'],
  ['OrderItem', 'orderItems'],
];

export async function importSnapshot(db, snapshot) {
  if (snapshot?.version !== 1 || !tables.every(([, key]) => Array.isArray(snapshot[key]))) {
    throw new Error('Ожидается экспорт Sites версии 1 со всеми пятью таблицами.');
  }

  return db.$transaction(async (tx) => {
    const tableNames = tables.map(([name]) => `"${name}"`).join(', ');
    await tx.$executeRawUnsafe(`LOCK TABLE ${tableNames} IN ACCESS EXCLUSIVE MODE`);
    for (const [table] of tables) {
      const [row] = await tx.$queryRawUnsafe(`SELECT EXISTS(SELECT FROM "${table}") AS populated`);
      if (row.populated) throw new Error('Для импорта нужна пустая база после применения миграций.');
    }

    const counts = {};
    for (const [table, key] of tables) {
      const rows = snapshot[key];
      // PostgreSQL converts the D1 values using the destination table's column types.
      counts[key] = await tx.$executeRawUnsafe(
        `INSERT INTO "${table}" SELECT * FROM jsonb_populate_recordset(NULL::"${table}", $1::jsonb)`,
        JSON.stringify(rows),
      );
      const [row] = await tx.$queryRawUnsafe(`SELECT COALESCE(MAX("id"), 0) AS maximum FROM "${table}"`);
      await tx.$executeRawUnsafe(`ALTER SEQUENCE "${table}_id_seq" RESTART WITH ${row.maximum + 1}`);
    }
    return counts;
  }, { timeout: 60_000 });
}

async function main() {
  await import('dotenv/config');
  const { PrismaClient } = await import('@prisma/client');
  const file = process.argv[2];
  if (!file || !process.env.DATABASE_URL) {
    throw new Error('Укажите DATABASE_URL и путь к экспорту Sites.');
  }
  const db = new PrismaClient();
  try {
    const snapshot = JSON.parse(await readFile(file, 'utf8'));
    const counts = await importSnapshot(db, snapshot);
    console.log(JSON.stringify(counts));
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    // Prisma errors can include record values. Keep them out of logs.
    console.error(error.constructor === Error ? error.message : 'Импорт не выполнен. Проверьте подключение и схему PostgreSQL.');
    process.exitCode = 1;
  }
}
