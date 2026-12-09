import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/errors.js';

const dishFields = {
  id: true,
  categoryId: true,
  name: true,
  description: true,
  price: true,
  weight: true,
  imageUrl: true,
  available: true,
  category: true,
};

export function listCategories() {
  return prisma.category.findMany({ orderBy: { id: 'asc' }, select: { id: true, name: true, slug: true } });
}

export function listDishes({ category, q, all }) {
  const search = q?.replace(/[\\%_]/g, '\\$&');
  const where = {
    ...(all !== 'true' && { available: true }),
    ...(category && { category: { slug: category } }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ],
    }),
  };

  return prisma.dish.findMany({ where, select: dishFields, orderBy: { id: 'asc' } });
}

export async function getDish(id) {
  const dish = await prisma.dish.findFirst({ where: { id, available: true }, select: dishFields });
  if (!dish) {
    throw new HttpError(404, 'Блюдо не найдено.');
  }
  return dish;
}

async function checkCategory(categoryId) {
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) {
    throw new HttpError(404, 'Категория не найдена.');
  }
}

export async function createDish(data) {
  await checkCategory(data.categoryId);
  return prisma.dish.create({ data, select: dishFields });
}

export async function updateDish(id, data) {
  if (data.categoryId !== undefined) {
    await checkCategory(data.categoryId);
  }
  return prisma.dish.update({ where: { id }, data, select: dishFields });
}

export async function deleteDish(id) {
  await prisma.dish.delete({ where: { id } });
}
