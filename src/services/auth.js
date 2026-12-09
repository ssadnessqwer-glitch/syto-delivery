import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/errors.js';
import { hashPassword, verifyPassword } from './password.js';
import { issueToken } from './token.js';

export const publicUser = { id: true, name: true, email: true, role: true };

export async function register({ name, email, password }) {
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { name, email, passwordHash, role: 'user' },
    select: publicUser,
  });
  return { user, accessToken: issueToken(user) };
}

export async function login({ email, password }) {
  const record = await prisma.user.findUnique({
    where: { email },
    select: { ...publicUser, passwordHash: true },
  });
  const { passwordHash, ...user } = record ?? {};
  const dummyHash = 'scrypt$' + '0'.repeat(32) + '$' + '0'.repeat(128);
  const valid = await verifyPassword(password, passwordHash ?? dummyHash);
  if (!record || !valid) {
    throw new HttpError(401, 'Неверная почта или пароль.');
  }
  return { user, accessToken: issueToken(user, passwordHash) };
}

export async function updateAdminCredentials(id, { email, currentPassword, newPassword }) {
  const current = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: { email: true, passwordHash: true },
  });
  if (!await verifyPassword(currentPassword, current.passwordHash)) {
    throw new HttpError(403, 'Текущий пароль указан неверно.');
  }
  if (email === current.email && (!newPassword || newPassword === currentPassword)) {
    throw new HttpError(400, 'Укажите новую почту или новый пароль.');
  }

  const passwordHash = newPassword && newPassword !== currentPassword
    ? await hashPassword(newPassword)
    : current.passwordHash;
  try {
    const user = await prisma.user.update({
      where: { id, role: 'admin', email: current.email, passwordHash: current.passwordHash },
      data: { email, passwordHash },
      select: publicUser,
    });
    return { user, accessToken: issueToken(user, passwordHash) };
  } catch (error) {
    if (error.code === 'P2025') {
      throw new HttpError(409, 'Данные входа уже изменены. Войдите снова.');
    }
    throw error;
  }
}
