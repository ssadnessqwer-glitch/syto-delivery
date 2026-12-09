import { config } from './config/env.js';
import { prisma } from './config/prisma.js';
import { createApp } from './app.js';

try {
  await prisma.$connect();
  const server = createApp().listen(config.port, config.host, () => {
    const hostname = config.host.includes(':') ? `[${config.host}]` : config.host;
    console.log(`Сайт запущен: http://${hostname}:${config.port}`);
  });

  server.on('error', async (error) => {
    console.error('Не удалось запустить HTTP-сервер:', error.message);
    await prisma.$disconnect();
    process.exitCode = 1;
  });

  function stopServer() {
    server.close(async () => {
      await prisma.$disconnect();
    });
  }

  process.once('SIGINT', stopServer);
  process.once('SIGTERM', stopServer);
} catch {
  console.error('Не удалось подключиться к PostgreSQL. Проверьте DATABASE_URL и доступность базы.');
  await prisma.$disconnect();
  process.exitCode = 1;
}
