import { Router } from 'express';
import { z } from 'zod';
import { changeAdminLogin, loginUser, registerUser } from '../controllers/auth.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const email = z.string().trim().toLowerCase().max(254).email('Укажите корректный адрес электронной почты.');
const password = z.string().min(1, 'Введите пароль.').max(128);
const loginBody = z.object({ email, password }).strict();
const registerBody = z.object({
  email,
  name: z.string().trim().min(2, 'Имя должно содержать не менее двух символов.').max(80),
  password: password.min(8, 'Пароль должен содержать не менее восьми символов.'),
}).strict();

export const authRouter = Router();
authRouter.post('/register', validate({ body: registerBody }), registerUser);
authRouter.post('/login', validate({ body: loginBody }), loginUser);

const loginUpdate = z.object({
  email,
  currentPassword: password,
  newPassword: password.min(8, 'Новый пароль должен содержать не менее восьми символов.').optional(),
}).strict();
authRouter.patch('/credentials', requireAuth, requireRole('admin'), validate({ body: loginUpdate }), changeAdminLogin);
