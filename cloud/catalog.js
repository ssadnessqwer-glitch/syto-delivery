import { requireUser } from './auth.js';
import { HttpError, integerField, invalid, json, readBody, routeId, textField, validateKeys } from './http.js';

const editable = ['categoryId', 'name', 'description', 'price', 'weight', 'imageUrl', 'available'];
const required = ['categoryId', 'name', 'description', 'price', 'weight'];
const dishSelect = [
  'SELECT d.id, d.categoryId, d.name, d.description, d.price, d.weight, d.imageUrl, d.available,',
  'c.name AS categoryName, c.slug AS categorySlug FROM "Dish" d JOIN "Category" c ON c.id = d.categoryId',
].join(' ');

function projectDish({ categoryName, categorySlug, available, ...dish }) {
  return {
    ...dish,
    available: Boolean(available),
    category: { id: dish.categoryId, name: categoryName, slug: categorySlug },
  };
}

function validateQuery(request) {
  const params = new URL(request.url).searchParams;
  const names = [...params.keys()];
  if (new Set(names).size !== names.length || names.some((name) => !['category', 'q', 'all'].includes(name))) {
    invalid('query');
  }
  const category = params.has('category') ? textField(params.get('category'), 'category', 1, 60) : null;
  const q = params.has('q') ? textField(params.get('q'), 'q', 0, 120) : '';
  const all = params.get('all');
  if (all !== null && all !== 'false' && all !== 'true') invalid('all');
  return { category, q, all: all === 'true' };
}

function validateImage(value) {
  if (value === null) return null;
  const url = textField(value, 'imageUrl', 1, 800);
  if (/^\/(?:assets|images)\/[a-z0-9_./-]+\.(?:avif|jpe?g|png|webp)$/i.test(url) && !url.includes('..')) {
    return url;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    invalid('imageUrl', 'Укажите URL изображения или путь /assets/…');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
    invalid('imageUrl', 'Укажите URL изображения или путь /assets/…');
  }
  return url;
}

function validateDish(body, partial) {
  validateKeys(body, editable);
  if (!partial) {
    for (const key of required) if (!Object.hasOwn(body, key)) invalid(key);
  }
  if (!Object.keys(body).length) invalid('body', 'Укажите хотя бы одно изменяемое поле.');
  const result = {};
  if (Object.hasOwn(body, 'categoryId')) result.categoryId = integerField(body.categoryId, 'categoryId');
  if (Object.hasOwn(body, 'name')) result.name = textField(body.name, 'name', 2, 120);
  if (Object.hasOwn(body, 'description')) result.description = textField(body.description, 'description', 2, 1000);
  if (Object.hasOwn(body, 'price')) result.price = integerField(body.price, 'price', 1, 100000);
  if (Object.hasOwn(body, 'weight')) result.weight = textField(body.weight, 'weight', 1, 48);
  if (Object.hasOwn(body, 'imageUrl')) result.imageUrl = validateImage(body.imageUrl);
  if (Object.hasOwn(body, 'available')) {
    if (typeof body.available !== 'boolean') invalid('available');
    result.available = Number(body.available);
  }
  return result;
}

async function fetchDish(db, id, includeHidden = false) {
  const suffix = includeHidden ? '' : ' AND d.available = 1';
  const dish = await db.prepare(dishSelect + ' WHERE d.id = ?' + suffix).bind(id).first();
  if (!dish) throw new HttpError(404, 'Блюдо не найдено.');
  return projectDish(dish);
}

async function checkCategory(db, categoryId) {
  if (categoryId === undefined) return;
  if (!await db.prepare('SELECT id FROM "Category" WHERE id = ?').bind(categoryId).first()) {
    throw new HttpError(404, 'Категория не найдена.');
  }
}

export async function catalogRoute(request, env, pathname) {
  const { DB: db } = env;
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (pathname === '/api/categories' && read) {
    const { results } = await db.prepare('SELECT id, name, slug FROM "Category" ORDER BY id ASC').all();
    return json({ categories: results });
  }

  if (pathname === '/api/dishes' && read) {
    const { category, q, all } = validateQuery(request);
    if (all) await requireUser(request, env, 'admin');
    const { results } = await db.prepare(
      dishSelect + ' WHERE (? = 1 OR d.available = 1) AND (? IS NULL OR c.slug = ?) ORDER BY d.id ASC',
    ).bind(Number(all), category, category).all();
    const search = q.toLowerCase();
    const dishes = search
      ? results.filter(({ name, description }) => [name, description].some((text) => text.toLowerCase().includes(search)))
      : results;
    return json({ dishes: dishes.map(projectDish) });
  }

  if (pathname === '/api/dishes' && request.method === 'POST') {
    await requireUser(request, env, 'admin');
    const dish = validateDish(await readBody(request), false);
    await checkCategory(db, dish.categoryId);
    const now = new Date().toISOString();
    const { id } = await db.prepare([
      'INSERT INTO "Dish"(categoryId, name, description, price, weight, imageUrl, available, createdAt, updatedAt)',
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    ].join(' ')).bind(
      dish.categoryId, dish.name, dish.description, dish.price, dish.weight,
      dish.imageUrl ?? null, dish.available ?? 1, now, now,
    ).first();
    return json({ dish: await fetchDish(db, id, true) }, 201);
  }

  const route = pathname.match(/^\/api\/dishes\/([^/]+)$/);
  if (!route) return null;
  if (read) return json({ dish: await fetchDish(db, routeId(route[1])) });

  if (request.method === 'PATCH') {
    await requireUser(request, env, 'admin');
    const id = routeId(route[1]);
    const dish = validateDish(await readBody(request), true);
    await checkCategory(db, dish.categoryId);
    const fields = editable.filter((field) => Object.hasOwn(dish, field));
    const assignments = fields.map((field) => '"' + field + '" = ?').join(', ');
    const result = await db.prepare('UPDATE "Dish" SET ' + assignments + ', updatedAt = ? WHERE id = ? RETURNING id')
      .bind(...fields.map((field) => dish[field]), new Date().toISOString(), id).first();
    if (!result) throw new HttpError(404, 'Блюдо не найдено.');
    return json({ dish: await fetchDish(db, id, true) });
  }

  if (request.method === 'DELETE') {
    await requireUser(request, env, 'admin');
    const { meta } = await db.prepare('DELETE FROM "Dish" WHERE id = ?').bind(routeId(route[1])).run();
    if (meta.changes !== 1) throw new HttpError(404, 'Блюдо не найдено.');
    return json({ message: 'Блюдо удалено.' });
  }

  return null;
}
