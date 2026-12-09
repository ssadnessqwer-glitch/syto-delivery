import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/errors.js';

export const delivery = { fee: 690, freeFrom: 6500 };

const itemFields = { id: true, dishId: true, name: true, price: true, quantity: true };
const orderFields = {
  id: true,
  userId: true,
  address: true,
  phone: true,
  comment: true,
  status: true,
  subtotal: true,
  deliveryFee: true,
  total: true,
  createdAt: true,
  items: { select: itemFields, orderBy: { id: 'asc' } },
};
const adminFields = { ...orderFields, user: { select: { id: true, name: true, email: true } } };

export function listOrders(user) {
  return prisma.order.findMany({
    where: user.role === 'admin' ? {} : { userId: user.id },
    select: user.role === 'admin' ? adminFields : orderFields,
    orderBy: { id: 'desc' },
  });
}

export async function getOrder(id, user) {
  const order = await prisma.order.findFirst({
    where: user.role === 'admin' ? { id } : { id, userId: user.id },
    select: user.role === 'admin' ? adminFields : orderFields,
  });
  if (!order) {
    throw new HttpError(404, 'Заказ не найден.');
  }
  return order;
}

export function createOrder(userId, { address, phone, comment, items }) {
  return prisma.$transaction(async (tx) => {
    const dishes = await tx.dish.findMany({
      where: { id: { in: items.map(({ dishId }) => dishId) }, available: true },
      select: { id: true, name: true, price: true },
    });
    if (dishes.length !== items.length) {
      throw new HttpError(409, 'Одно или несколько блюд больше недоступны. Обновите меню.');
    }

    const dishesById = new Map(dishes.map((dish) => [dish.id, dish]));
    const lines = items.map(({ dishId, quantity }) => {
      const { name, price } = dishesById.get(dishId);
      return { dishId, name, price, quantity };
    });
    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const deliveryFee = subtotal >= delivery.freeFrom ? 0 : delivery.fee;

    return tx.order.create({
      data: {
        userId,
        address,
        phone,
        comment,
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee,
        items: { create: lines },
      },
      select: orderFields,
    });
  }, { isolationLevel: 'Serializable' });
}

export function updateOrderStatus(id, status) {
  return prisma.order.update({ where: { id }, data: { status }, select: adminFields });
}
