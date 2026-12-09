import { createDish, deleteDish, getDish, listCategories, listDishes, updateDish } from '../services/menu.js';

export async function getCategories(_req, res) {
  res.json({ categories: await listCategories() });
}

export async function getDishes(req, res) {
  res.json({ dishes: await listDishes(req.validated.query) });
}

export async function getDishById(req, res) {
  res.json({ dish: await getDish(req.validated.params.id) });
}

export async function addDish(req, res) {
  res.status(201).json({ dish: await createDish(req.validated.body) });
}

export async function changeDish(req, res) {
  res.json({ dish: await updateDish(req.validated.params.id, req.validated.body) });
}

export async function removeDish(req, res) {
  await deleteDish(req.validated.params.id);
  res.json({ message: 'Блюдо удалено.' });
}
