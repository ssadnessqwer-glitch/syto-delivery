import { Router } from 'express';
import { z } from 'zod';
import { changeStatus, getOrderById, getOrders, placeOrder } from '../controllers/orders.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/validate.js';

const orderItem = z.object({
  dishId: z.number().int().min(1).max(2147483647),
  quantity: z.number().int().min(1).max(99),
}).strict();

const items = z.array(orderItem).min(1, 'Добавьте хотя бы одно блюдо.').max(40).refine(
  (lines) => new Set(lines.map(({ dishId }) => dishId)).size === lines.length,
  'Укажите каждое блюдо один раз, объединив количество порций.',
);

const orderBody = z.object({
  address: z.string().trim().min(5, 'Укажите полный адрес доставки.').max(240),
  phone: z.string().trim().max(32).refine(
    (value) => /^\+?[\d ()-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, '')),
    'Укажите корректный номер телефона.',
  ),
  comment: z.string().trim().max(500).nullable().optional(),
  items,
}).strict();

const statusBody = z.object({
  status: z.enum(['NEW', 'PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED']),
}).strict();

export const ordersRouter = Router();
ordersRouter.use(requireAuth);
ordersRouter.get('/', getOrders);
ordersRouter.post('/', validate({ body: orderBody }), placeOrder);
ordersRouter.get('/:id', validate({ params: idParam }), getOrderById);
ordersRouter.patch('/:id/status', requireRole('admin'), validate({ params: idParam, body: statusBody }), changeStatus);
