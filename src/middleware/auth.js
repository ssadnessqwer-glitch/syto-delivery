import { prisma } from '../config/prisma.js';
import { credentialStamp, readToken } from '../services/token.js';
import { publicUser } from '../services/auth.js';
import { HttpError } from './errors.js';

export async function requireAuth(req, _res, next) {
  const match = req.get('authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return next(new HttpError(401, 'Войдите в аккаунт.'));
  }

  let payload;
  try {
    payload = readToken(match[1]);
  } catch {
    return next(new HttpError(401, 'Срок сеанса истёк или токен недействителен.'));
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647) {
    return next(new HttpError(401, 'Токен недействителен.'));
  }
  const record = await prisma.user.findUnique({
    where: { id: userId },
    select: { ...publicUser, passwordHash: true },
  });
  if (!record) {
    return next(new HttpError(401, 'Аккаунт не найден.'));
  }
  const { passwordHash, ...user } = record;
  if (user.role === 'admin' && payload.credentials !== credentialStamp(user.email, passwordHash)) {
    return next(new HttpError(401, 'Данные входа изменились. Войдите снова.'));
  }
  req.user = user;
  return next();
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (req.user.role !== role) {
      return next(new HttpError(403, 'Недостаточно прав для этой операции.'));
    }
    return next();
  };
}
