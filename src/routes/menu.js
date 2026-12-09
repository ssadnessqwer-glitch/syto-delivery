import { Router } from 'express';
import { z } from 'zod';
import { addDish, changeDish, getCategories, getDishById, getDishes, removeDish } from '../controllers/menu.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/validate.js';

function isImageUrl(value) {
  if (/^\/(?:assets|images)\/[a-z0-9_./-]+\.(?:avif|jpe?g|png|webp)$/i.test(value) && !value.includes('..')) {
    return true;
  }
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

const admin = requireRole('admin');
const dishQuery = z.object({
  category: z.string().trim().min(1).max(60).optional(),
  q: z.string().trim().max(120).optional(),
  all: z.enum(['true', 'false']).optional(),
}).strict();

const dishBody = z.object({
  categoryId: z.number().int().min(1).max(2147483647),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(1000),
  price: z.number().int().min(1).max(100000),
  weight: z.string().trim().min(1).max(48),
  imageUrl: z.string().trim().max(800).refine(isImageUrl, 'Укажите URL изображения или путь /assets/…').nullable().optional(),
  available: z.boolean().optional(),
}).strict();

const dishPatch = dishBody.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Укажите хотя бы одно изменяемое поле.',
);

export const menuRouter = Router();
menuRouter.get('/categories', getCategories);
menuRouter.get('/dishes', validate({ query: dishQuery }), (req, _res, next) => {
  if (req.validated.query.all === 'true') {
    return next('route');
  }
  return next();
}, getDishes);
menuRouter.get('/dishes', validate({ query: dishQuery }), requireAuth, admin, getDishes);
menuRouter.get('/dishes/:id', validate({ params: idParam }), getDishById);
menuRouter.post('/dishes', requireAuth, admin, validate({ body: dishBody }), addDish);
menuRouter.patch('/dishes/:id', requireAuth, admin, validate({ params: idParam, body: dishPatch }), changeDish);
menuRouter.delete('/dishes/:id', requireAuth, admin, validate({ params: idParam }), removeDish);
