const bodyLimit = 32 * 1024;
const maxId = 2147483647;

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function json(body, status = 200, headers) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  return Response.json(body, { status, headers: responseHeaders });
}

export function errorResponse(error) {
  if (error instanceof HttpError) {
    const { status, message, details } = error;
    return json({ error: { message, ...(details && { details }) } }, status);
  }

  const reason = String(error?.cause?.message || error?.message || '');
  if (/UNIQUE constraint failed/i.test(reason)) {
    return json({ error: { message: 'Запись с такими данными уже существует.' } }, 409);
  }
  if (/FOREIGN KEY constraint failed/i.test(reason)) {
    return json({ error: { message: 'Данные изменились. Обновите страницу и повторите запрос.' } }, 409);
  }
  console.error('Unexpected API error', error?.name);
  return json({ error: { message: 'Внутренняя ошибка сервера.' } }, 500);
}

export function invalid(field, message = 'Некорректное значение.') {
  throw new HttpError(400, 'Проверьте данные запроса.', [{ field, message }]);
}

export async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > bodyLimit) {
    throw new HttpError(413, 'Тело запроса слишком большое.');
  }
  if (!request.body) invalid('body');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  let body;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bodyLimit) {
        await reader.cancel();
        throw new HttpError(413, 'Тело запроса слишком большое.');
      }
      text += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'Тело запроса должно содержать корректный JSON.');
  } finally {
    reader.releaseLock();
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('body');
  return body;
}

export function validateKeys(object, allowed) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) invalid('body');
  if (Object.keys(object).some((key) => !allowed.includes(key))) invalid('body', 'Присутствуют лишние поля.');
}

export function textField(value, field, min, max) {
  if (typeof value !== 'string') invalid(field);
  const result = value.trim();
  if (result.length < min || result.length > max) invalid(field);
  return result;
}

export function integerField(value, field, min = 1, max = maxId) {
  if (!Number.isInteger(value) || value < min || value > max) invalid(field);
  return value;
}

export function routeId(value) {
  if (!/^[1-9]\d*$/.test(value)) invalid('id');
  return integerField(Number(value), 'id');
}
