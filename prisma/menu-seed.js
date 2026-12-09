export async function insertMenu(tx, menu) {
  const categories = new Map(menu.map(({ category }) => [category.slug, category]));
  await tx.category.createMany({
    data: [...categories.values()],
    skipDuplicates: true,
  });

  const storedCategories = await tx.category.findMany({
    where: { slug: { in: [...categories.keys()] } },
    select: { id: true, slug: true },
  });
  const categoryIds = new Map(storedCategories.map(({ id, slug }) => [slug, id]));

  return tx.dish.createMany({
    data: menu.map(({ category, dish }) => ({ ...dish, categoryId: categoryIds.get(category.slug) })),
    skipDuplicates: true,
  });
}
