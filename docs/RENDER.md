# Развёртывание «Сыто» на Render и Neon

| Компонент | Где открыть | Что там находится |
| --- | --- | --- |
| Веб-сайт | [syto-delivery.onrender.com](https://syto-delivery.onrender.com/) | Витрина, корзина, аккаунт, админка и REST API |
| Сервер | [Render Dashboard](https://dashboard.render.com/) → `syto-delivery` | Node.js, журналы работы и переменные окружения |
| База | [Neon Console](https://console.neon.tech/) → проект PostgreSQL для «Сыто» | Пользователи, категории, блюда, заказы и позиции |

## Где посмотреть таблицы

Откройте проект базы в Neon Console, выберите ветку и базу, к которым подключён Render, затем откройте **Tables** или **SQL Editor**. Схема `public` содержит `User`, `Category`, `Dish`, `Order` и `OrderItem`. Заказы и состав хранятся в таблицах `Order` и `OrderItem`. Чтобы проверить данные на примере каталога, выполните запрос на чтение.

```sql
SELECT "id", "name", "price", "available"
FROM public."Dish"
ORDER BY "id"
LIMIT 10;
```

Prisma берёт параметры подключения из `DATABASE_URL` в окружении сервиса `syto-delivery` на Render. Найти параметры базы можно также через **Connect** в Neon. Строка подключения содержит пароль. Для переноса между сервисами используйте настройки окружения и держите значение вне Git.

## Настройка нового экземпляра

1. Создайте проект PostgreSQL в Neon. В **Connect** выберите требуемую ветку, базу и роль с доступом к схеме. Скопируйте строку PostgreSQL для `DATABASE_URL` с параметрами шифрования, которые выдаёт Neon.
2. Подключите репозиторий `syto-delivery` к Render. Для Blueprint возьмите `render.yaml` из корня репозитория. При ручной настройке установите команды из таблицы.
3. В **Environment** добавьте `DATABASE_URL` и `JWT_SECRET`. Для `JWT_SECRET` используйте случайное значение длиной от 32 символов. Для внешнего сервиса задайте `HOST=0.0.0.0` и используйте порт из окружения Render.
4. Дождитесь успешного применения миграций. Если база новая, однократно выполните `npm run db:seed` в среде, которая подключена к этой базе. Для начального администратора задайте `SEED_ADMIN_EMAIL` и `SEED_ADMIN_PASSWORD` при запуске seed. Для действующей базы меню берётся из сохранённых записей.

| Параметр Render | Значение |
| --- | --- |
| Runtime | Node.js |
| Build Command | `npm ci --include=dev && npm run db:generate` |
| Start Command | `npm run db:migrate && npm start` |
| Health Check Path | `/api/categories` |

[Переменные окружения Render](https://render.com/docs/configure-environment-variables) · [Подключение к PostgreSQL в Neon](https://neon.com/docs/connect/connect-from-any-app)

## Проверка после запуска

Откройте [главную страницу](https://syto-delivery.onrender.com/) и [ответ API с категориями](https://syto-delivery.onrender.com/api/categories). Категории запрашиваются из PostgreSQL. Ответ `200` с массивом `categories` подтверждает, что Express отвечает и Prisma читает базу. Если запрос завершается ошибкой, откройте **Logs** сервиса на Render и проверьте подключение и результат миграций.
