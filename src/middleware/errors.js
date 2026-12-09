export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFound(_req, _res, next) {
  next(new HttpError(404, 'Маршрут не найден.'));
}

export function handleError(error, _req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof HttpError) {
    const { status, message, details } = error;
    return res.status(status).json({ error: { message, ...(details && { details }) } });
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Тело запроса должно содержать корректный JSON.' } });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: { message: 'Тело запроса слишком большое.' } });
  }
  if (error.code === 'P2002') {
    return res.status(409).json({ error: { message: 'Запись с такими данными уже существует.' } });
  }
  if (error.code === 'P2003' || error.code === 'P2034') {
    return res.status(409).json({ error: { message: 'Данные изменились. Обновите страницу и повторите запрос.' } });
  }
  if (error.code === 'P2025') {
    return res.status(404).json({ error: { message: 'Запись не найдена.' } });
  }
  if (error.status === 400) {
    return res.status(400).json({ error: { message: 'Некорректный запрос.' } });
  }

  console.error('Ошибка обработки запроса:', error);
  return res.status(500).json({ error: { message: 'Внутренняя ошибка сервера.' } });
}
