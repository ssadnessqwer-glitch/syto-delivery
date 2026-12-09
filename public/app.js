const $ = (id) => document.getElementById(id);
const formats = {
  money: new Intl.NumberFormat('ru-KZ'),
  date: new Intl.DateTimeFormat('ru-KZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' }),
};
const delivery = { fee: 690, freeAt: 6500 };
const maxQuantity = 99;
const maxLineItems = 40;
const drinkCategories = new Set(['tea', 'coffee', 'drinks', 'cold-drinks']);
const categoryOrder = ['burgers', 'pizza', 'european', 'asian', 'soups', 'salads', 'bowls', 'snacks', 'desserts', 'tea', 'coffee', 'drinks', 'cold-drinks'];
const positionPlural = new Intl.PluralRules('ru');
const positionForms = { one: 'позиция', few: 'позиции', many: 'позиций', other: 'позиций' };
const statuses = {
  NEW: 'Принят',
  PREPARING: 'Готовится',
  ON_THE_WAY: 'В пути',
  DELIVERED: 'Доставлен',
  CANCELLED: 'Отменён',
};
const secrets = { session: 'syto.session.v1', cart: 'syto.cart.v1' };
const cartDialog = $('cart-dialog');
const accountDialog = $('account-dialog');
const adminDialog = $('admin-dialog');
const draft = { address: '', phone: '', comment: '' };
let session = readStorage(sessionStorage, secrets.session, null, (value) => (
  typeof value?.accessToken === 'string' && Boolean(value?.user?.id)
));
let cart = new Map(readStorage(localStorage, secrets.cart, [], (value) => (
  Array.isArray(value) && value.every((item) =>
    Array.isArray(item) && typeof item[0] === 'string' && Number.isInteger(item[1])
    && item[1] >= 1 && item[1] <= maxQuantity)
)));
let categories = [];
let dishes = [];
let catalogLoaded = false;
let activeCollection = 'all';
let activeCategory = '';
let cartOrder = null;
let authMode = 'login';
let returnToCart = false;
let adminTab = 'dishes';
let adminData = [];
let editDish = null;
let confirmId = '';
let toastTimeout;
let accountRequest = 0;
let adminRequest = 0;
let catalogRequest = 0;
let orderPending = false;
let authPending = false;
let adminMutationPending = false;

function readStorage(storage, key, fallback, accepts) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return accepts(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // The current tab remains functional when storage is unavailable.
  }
}

function setSession(value) {
  session = value;
  writeStorage(sessionStorage, secrets.session, value);
  renderHeader();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function money(amount) {
  return `${formats.money.format(amount)} ₸`;
}

function orderNumber(order) {
  return `№${String(order.id).slice(-8).toUpperCase()}`;
}

function dishImage(dish, className, eager = false) {
  const path = dish.imageUrl;
  const validLocal = typeof path === 'string' && /^\/(?:assets|images)\/[a-z0-9._/-]+$/i.test(path) && !path.split('/').includes('..');
  const validRemote = typeof path === 'string' && /^https?:\/\/[^\s]+$/i.test(path);
  const image = validLocal || validRemote ? `<img src="${escapeHtml(path)}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">` : '';
  return `<span class="dish-image ${className}" aria-hidden="true">${icon('bowl')}${image}</span>`;
}

function toast(message) {
  clearTimeout(toastTimeout);
  $('toast').textContent = message;
  $('toast').classList.add('is-visible');
  toastTimeout = setTimeout(() => $('toast').classList.remove('is-visible'), 2300);
}

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && session?.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Не удалось связаться с сервером. Попробуйте ещё раз.');
  }

  const content = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && headers.Authorization === `Bearer ${session?.accessToken}`) {
      setSession(null);
      throw new Error('Срок действия входа истёк. Войдите в аккаунт снова.');
    }
    throw new Error(content?.error?.message || 'Запрос не выполнен. Попробуйте ещё раз.');
  }
  if (!content) throw new Error('Сервер вернул неожиданный ответ.');
  return content;
}

function renderHeader() {
  const quantity = [...cart.values()].reduce((sum, number) => sum + number, 0);
  $('cart-count').textContent = quantity;
  $('cart-button').setAttribute('aria-label', `Корзина · товаров: ${quantity}`);
  $('account-label').textContent = session ? 'Аккаунт' : 'Войти';
}

function saveCart() {
  writeStorage(localStorage, secrets.cart, [...cart]);
  renderHeader();
}

async function loadCatalog() {
  const sequence = ++catalogRequest;
  if (!catalogLoaded) {
    $('menu-status').textContent = 'Загружаем меню…';
    $('menu-status').hidden = false;
  }
  try {
    const [categoryResult, dishResult] = await Promise.all([request('/categories'), request('/dishes')]);
    if (sequence !== catalogRequest) return;
    categories = categoryResult.categories;
    dishes = dishResult.dishes;
    catalogLoaded = true;
    if (activeCategory && !dishes.some((dish) => dish.category.slug === activeCategory)) activeCategory = '';
    $('menu-controls').hidden = false;
    const availableIds = new Set(dishes.map((dish) => String(dish.id)));
    let changed = false;
    for (const id of cart.keys()) {
      if (availableIds.has(id)) continue;
      cart.delete(id);
      changed = true;
    }
    if (changed) {
      saveCart();
      if (cartDialog.open) renderCart();
      toast('Недоступные блюда убраны из корзины.');
    }
    renderCategories();
    renderCatalog();
  } catch (error) {
    if (catalogLoaded || sequence !== catalogRequest) return;
    $('menu-status').innerHTML = `<span>${escapeHtml(error.message)}</span><br><button class="button button-neutral" type="button" id="retry-menu">Загрузить снова</button>`;
    $('retry-menu').addEventListener('click', loadCatalog, { once: true });
  }
}

function collectionFor(slug) {
  return drinkCategories.has(slug) ? 'drinks' : 'food';
}

function categoryLabel(category) {
  return category.slug === 'drinks' && normalize(category.name) === 'напитки'
    ? 'Холодные напитки'
    : category.name;
}

function renderCategories() {
  const availableSlugs = new Set(dishes.map((dish) => dish.category.slug));
  const list = categories
    .filter(({ slug }) => availableSlugs.has(slug) && (activeCollection === 'all' || collectionFor(slug) === activeCollection))
    .sort((left, right) => {
      const leftOrder = categoryOrder.indexOf(left.slug);
      const rightOrder = categoryOrder.indexOf(right.slug);
      return (leftOrder < 0 ? categoryOrder.length : leftOrder)
        - (rightOrder < 0 ? categoryOrder.length : rightOrder);
    });

  $('categories').hidden = list.length === 0;
  $('categories').innerHTML = list.map((category) => `
    <button type="button" class="category" data-category="${escapeHtml(category.slug)}">
      ${escapeHtml(categoryLabel(category))}
    </button>`).join('');
  markActiveCategory();
}

function selectCollection(collection) {
  activeCollection = collection;
  activeCategory = '';
  for (const button of $('menu-collections').querySelectorAll('[data-collection]')) {
    button.setAttribute('aria-pressed', String(button.dataset.collection === collection));
  }
  renderCategories();
  renderCatalog();
}

function markActiveCategory() {
  for (const button of $('categories').querySelectorAll('button')) {
    const active = button.dataset.category === activeCategory;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function normalize(value) {
  return String(value ?? '').toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

function menuCount(count) {
  return `${count} ${positionForms[positionPlural.select(count)]}`;
}

function menuCard(dish, eager) {
  return `
    <article class="dish-card">
      ${dishImage(dish, 'menu-dish-image', eager)}
      <div class="dish-info">
        <div class="dish-heading"><h4>${escapeHtml(dish.name)}</h4><span class="dish-weight">${escapeHtml(dish.weight)}</span></div>
        <p class="dish-description">${escapeHtml(dish.description)}</p>
        <div class="dish-actions">
          <span class="dish-price">${money(dish.price)}</span>
          <button type="button" class="button button-subtle dish-add" data-add="${escapeHtml(dish.id)}" aria-label="Добавить в корзину: ${escapeHtml(dish.name)}">${icon('plus')}<span>В корзину</span></button>
        </div>
      </div>
    </article>`;
}

function renderCatalog() {
  if (!catalogLoaded) return;

  const terms = normalize($('menu-search').value.trim()).split(/\s+/).filter(Boolean);
  const matches = dishes.filter((dish) => {
    const { category } = dish;
    if (activeCollection !== 'all' && collectionFor(category.slug) !== activeCollection) return false;
    if (activeCategory && category.slug !== activeCategory) return false;
    const description = normalize(`${dish.name} ${dish.description} ${categoryLabel(category)}`);
    return terms.every((term) => description.includes(term));
  });
  $('menu-total').textContent = menuCount(matches.length);
  $('menu-status').hidden = matches.length > 0;
  $('menu-status').textContent = terms.length ? 'Ничего не найдено. Попробуйте изменить запрос или выбрать другой раздел.' : 'В этом разделе пока нет позиций.';

  const selectedCategory = categories.find(({ slug }) => slug === activeCategory);
  const groups = [
    { key: 'food', title: 'Блюда' },
    { key: 'drinks', title: 'Напитки' },
  ];
  $('dish-grid').innerHTML = groups.map(({ key, title }) => {
    const entries = matches.filter((dish) => collectionFor(dish.category.slug) === key);
    if (!entries.length) return '';

    const heading = selectedCategory ? categoryLabel(selectedCategory) : title;
    return `
      <section class="menu-group" aria-labelledby="menu-group-${key}">
        <div class="menu-group-heading">
          <h3 id="menu-group-${key}">${escapeHtml(heading)}</h3>
        </div>
        <div class="dish-grid">${entries.map((dish, index) => menuCard(dish, index < 6 && (key === 'food' || activeCollection === 'drinks'))).join('')}</div>
      </section>`;
  }).join('');
}

function changeQuantity(id, delta) {
  const dish = dishes.find((entry) => String(entry.id) === id);
  if (!dish) return false;
  if (orderPending || (!cart.has(id) && cart.size >= maxLineItems)) return false;
  const value = (cart.get(id) ?? 0) + delta;
  if (value > maxQuantity) return false;
  if (value > 0) cart.set(id, value);
  else cart.delete(id);
  cartOrder = null;
  saveCart();
  return true;
}

function openCart() {
  if (!cartDialog.open) cartDialog.showModal();
  renderCart();
}

function renderCart(focusId, focusDelta) {
  const content = $('cart-content');
  if (cartOrder) {
    content.innerHTML = `
      <div class="success-box">
        <span class="success-icon">${icon('check')}</span>
        <h3>Заказ ${escapeHtml(orderNumber(cartOrder))} принят</h3>
        <p>Адрес доставки: ${escapeHtml(cartOrder.address)}</p>
        <p>К оплате при получении: <strong>${money(cartOrder.total)}</strong></p>
        <button type="button" class="button button-primary full-button" data-cart-action="orders">${session?.user.role === "admin" ? "Открыть аккаунт" : "Посмотреть мои заказы"}</button>
      </div>`;
    content.querySelector('button').focus({ preventScroll: true });
    return;
  }
  if (!catalogLoaded && cart.size) {
    content.innerHTML = '<p class="empty-state">Загрузите меню, чтобы проверить состав корзины.</p><button type="button" class="button button-primary full-button" data-cart-action="retry">Загрузить меню</button>';
    return;
  }
  const entries = dishes
    .filter((dish) => cart.has(String(dish.id)))
    .map((dish) => ({ dish, quantity: cart.get(String(dish.id)) }));
  if (!entries.length) {
    content.innerHTML = `
      <p class="empty-state">Корзина пуста. Добавьте любимые блюда из меню.</p>
      <a class="button button-primary full-button" href="#menu" data-cart-action="menu">Перейти к меню</a>`;
    if (focusId) content.querySelector('a').focus({ preventScroll: true });
    return;
  }
  const subtotal = entries.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0);
  const fee = subtotal >= delivery.freeAt ? 0 : delivery.fee;
  content.innerHTML = `
    <ul class="cart-list">${entries.map(({ dish, quantity }) => `
      <li class="cart-item">
        ${dishImage(dish, 'cart-item-image')}
        <div class="cart-item-info"><strong>${escapeHtml(dish.name)}</strong><p class="muted">${money(dish.price * quantity)}</p></div>
        <div class="quantity">
          <button type="button" class="icon-button" data-quantity="-1" data-id="${escapeHtml(dish.id)}" aria-label="Уменьшить количество: ${escapeHtml(dish.name)}">${icon('minus')}</button>
          <span class="quantity-number">${quantity}</span>
          <button type="button" class="icon-button" data-quantity="1" data-id="${escapeHtml(dish.id)}" aria-label="Увеличить количество: ${escapeHtml(dish.name)}" ${quantity >= maxQuantity ? 'disabled' : ''}>${icon('plus')}</button>
        </div>
      </li>`).join('')}</ul>
    <div class="cart-totals">
      <div class="cart-total-line"><span>Блюда</span><span>${money(subtotal)}</span></div>
      <div class="cart-total-line"><span>Доставка</span><span>${fee ? money(fee) : 'Бесплатно'}</span></div>
      <div class="cart-total-line"><span>Итого</span><span>${money(subtotal + fee)}</span></div>
    </div>
    ${fee ? `<p class="form-note">Бесплатная доставка от ${money(delivery.freeAt)}.</p>` : ''}
    ${checkoutForm()}
  `;
  if (focusId) {
    const buttons = [...content.querySelectorAll('[data-quantity]')];
    const previousButton = buttons.find((button) => button.dataset.id === focusId && button.dataset.quantity === focusDelta && !button.disabled);
    const sameDish = buttons.find((button) => button.dataset.id === focusId && !button.disabled);
    (previousButton || sameDish || buttons[0])?.focus({ preventScroll: true });
  }
}

function checkoutForm() {
  if (!session) return `
    <p class="form-note">Войдите или зарегистрируйтесь, чтобы оформить заказ.</p>
    <button type="button" class="button button-primary full-button" data-cart-action="auth">Войти и продолжить</button>`;
  return `
    <form class="form" id="checkout-form">
      <h3>Данные доставки</h3>
      <label>Адрес в Алматы<input name="address" autocomplete="street-address" required minlength="5" maxlength="240" placeholder="Улица, дом, квартира" value="${escapeHtml(draft.address)}"></label>
      <label>Телефон<input name="phone" type="tel" autocomplete="tel" required minlength="7" maxlength="32" placeholder="+7 777 123 45 67" value="${escapeHtml(draft.phone)}"></label>
      <label>Комментарий<textarea name="comment" maxlength="500" placeholder="Подъезд, этаж или домофон">${escapeHtml(draft.comment)}</textarea></label>
      <p class="form-note">Оплата при получении.</p>
      <p class="form-message" role="alert" hidden></p>
      <button type="submit" class="button button-primary full-button">Оформить заказ</button>
    </form>`;
}

function setFormMessage(form, message) {
  const field = form.querySelector('.form-message');
  if (!field) return;
  field.textContent = message;
  field.hidden = !message;
}

function setBusy(form, busy) {
  form.setAttribute('aria-busy', String(busy));
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = busy;
}

async function placeOrder(form) {
  const items = dishes
    .filter((dish) => cart.has(String(dish.id)))
    .map((dish) => ({ dishId: dish.id, quantity: cart.get(String(dish.id)) }));
  if (!items.length) return;
  const values = Object.fromEntries(new FormData(form));
  const body = { address: values.address.trim(), phone: values.phone.trim(), items };
  if (values.comment.trim()) body.comment = values.comment.trim();
  setFormMessage(form, '');
  setBusy(form, true);
  orderPending = true;
  try {
    const { order } = await request('/orders', { method: 'POST', auth: true, body });
    cart.clear();
    saveCart();
    Object.keys(draft).forEach((key) => { draft[key] = ''; });
    cartOrder = order;
    orderPending = false;
    if (cartDialog.open) renderCart();
    else toast(`Заказ ${orderNumber(order)} принят`);
  } catch (error) {
    if (!session && cartDialog.open) {
      renderCart();
      const message = document.createElement('p');
      message.className = 'form-message';
      message.role = 'alert';
      message.textContent = error.message;
      $('cart-content').prepend(message);
    } else {
      setFormMessage(form, error.message);
    }
  } finally {
    orderPending = false;
    setBusy(form, false);
  }
}

function openAccount(mode = 'login', afterCart = false) {
  authMode = mode;
  returnToCart = afterCart;
  if (!accountDialog.open) accountDialog.showModal();
  renderAccount();
}

function renderAccount(message = '') {
  accountRequest += 1;
  if (session) {
    $('account-title').textContent = 'Мой аккаунт';
    const profile = session.user;
    $('account-content').innerHTML = `
      <div class="account-summary"><div><strong>${escapeHtml(profile.name)}</strong><p class="muted">${escapeHtml(profile.email)}</p></div><button class="button button-neutral" type="button" data-account-action="logout">Выйти</button></div>
      ${profile.role === 'admin'
        ? '<button class="button button-primary full-button" type="button" data-account-action="admin">Открыть панель управления</button>'
        : '<h3>Мои заказы</h3><div id="account-orders" role="status"><p class="muted">Загружаем заказы…</p></div>'}`;
    if (profile.role !== 'admin') loadAccountOrders(accountRequest);
    return;
  }
  const registering = authMode === 'register';
  $('account-title').textContent = registering ? 'Создать аккаунт' : 'Войти в аккаунт';
  $('account-content').innerHTML = `
    <form class="form" id="auth-form">
      ${registering ? '<label>Имя<input name="name" autocomplete="name" required minlength="2" maxlength="80"></label>' : ''}
      <label>Электронная почта<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
      <label>Пароль<input name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" required ${registering ? 'minlength="8"' : ''} maxlength="128"></label>
      <p class="form-message" role="alert" ${message ? '' : 'hidden'}>${escapeHtml(message)}</p>
      <button class="button button-primary full-button" type="submit">${registering ? 'Зарегистрироваться' : 'Войти'}</button>
    </form>
    <div class="auth-switch"><span>${registering ? 'Уже есть аккаунт?' : 'Нет аккаунта?'}</span><button class="link-button" type="button" data-account-action="switch">${registering ? 'Войти' : 'Зарегистрироваться'}</button></div>
    ${returnToCart ? '<button class="button button-neutral full-button" type="button" data-account-action="cart">Вернуться в корзину</button>' : ''}`;
}

async function authenticate(form) {
  const path = authMode === 'register' ? '/auth/register' : '/auth/login';
  const values = Object.fromEntries(new FormData(form));
  values.email = values.email.trim();
  if (values.name) values.name = values.name.trim();
  setFormMessage(form, '');
  setBusy(form, true);
  authPending = true;
  try {
    const result = await request(path, { method: 'POST', body: values });
    setSession(result);
    if (returnToCart && accountDialog.open) {
      returnToCart = false;
      accountDialog.close();
      openCart();
    } else if (accountDialog.open) {
      renderAccount();
    }
  } catch (error) {
    setFormMessage(form, error.message);
  } finally {
    authPending = false;
    setBusy(form, false);
  }
}

async function loadAccountOrders(sequence) {
  try {
    const { orders } = await request('/orders', { auth: true });
    if (sequence !== accountRequest || !accountDialog.open) return;
    $('account-orders').innerHTML = ordersMarkup(orders);
  } catch (error) {
    if (sequence !== accountRequest || !accountDialog.open) return;
    if (!session) renderAccount(error.message);
    else {
      $('account-orders').innerHTML = `<p class="form-message">${escapeHtml(error.message)}</p><button class="link-button" type="button" data-account-action="refresh-orders">Повторить</button>`;
    }
  }
}

function ordersMarkup(orders, admin = false) {
  if (!orders.length) return '<p class="empty-state">Заказов пока нет.</p>';
  return `<ul class="order-list">${orders.map((order) => {
    const date = new Date(order.createdAt);
    const options = Object.entries(statuses).map(([value, label]) =>
      `<option value="${value}" ${value === order.status ? 'selected' : ''}>${label}</option>`).join('');
    return `
      <li class="order-card">
        <div class="order-line"><strong>Заказ ${escapeHtml(orderNumber(order))}</strong><strong>${money(order.total)}</strong></div>
        <div class="order-line"><time class="muted" datetime="${escapeHtml(order.createdAt)}">${Number.isNaN(date.valueOf()) ? '' : formats.date.format(date)}</time><span class="order-status ${order.status === 'CANCELLED' ? 'status-cancelled' : ''}">${escapeHtml(statuses[order.status] || order.status)}</span></div>
        ${admin && order.user ? `<p class="muted">${escapeHtml(order.user.name)} · ${escapeHtml(order.phone)}</p>` : ''}
        <p class="muted order-address">${escapeHtml(order.address)}</p>
        ${admin && order.comment ? `<p class="muted order-address">${escapeHtml(order.comment)}</p>` : ''}
        <ul class="order-items">${order.items.map((item) => `<li>${escapeHtml(item.name)} × ${escapeHtml(item.quantity)}</li>`).join('')}</ul>
        ${admin ? `<form class="form" data-order-status="${escapeHtml(order.id)}">
          <div class="status-control"><label class="sr-only" for="status-${escapeHtml(order.id)}">Статус заказа ${escapeHtml(orderNumber(order))}</label><select name="status" id="status-${escapeHtml(order.id)}">${options}</select>
          <button class="button button-neutral" type="submit">Сохранить статус</button></div><p class="form-message" role="alert" hidden></p>
        </form>` : ''}
      </li>`;
  }).join('')}</ul>`;
}


function openAdmin() {
  if (!session || session.user.role !== 'admin') return;
  if (!categories.length) loadCatalog();
  adminTab = 'dishes';
  adminDialog.showModal();
  loadAdmin();
}

async function loadAdmin() {
  const sequence = ++adminRequest;
  adminData = [];
  editDish = null;
  confirmId = '';
  if (adminTab === 'credentials') {
    renderAdmin();
    return;
  }
  renderAdmin({ loading: true });
  try {
    const result = await request(adminTab === 'dishes' ? '/dishes?all=true' : '/orders', { auth: true });
    if (sequence !== adminRequest || !adminDialog.open) return;
    adminData = adminTab === 'dishes' ? result.dishes : result.orders;
    renderAdmin();
  } catch (error) {
    if (sequence !== adminRequest || !adminDialog.open) return;
    renderAdmin({ error: error.message });
  }
}

function renderAdmin({ loading = false, error, notice, focusForm = false } = {}) {
  const showDishes = adminTab === 'dishes';
  const showSettings = adminTab === 'credentials';
  const content = $('admin-content');
  const focusTab = content.contains(document.activeElement) ? document.activeElement.dataset.adminTab : null;
  if (!session) {
    content.innerHTML = `<p class="form-message">${escapeHtml(error || 'Войдите в аккаунт снова.')}</p><button type="button" class="button button-primary" data-admin-action="login">Войти</button>`;
    return;
  }
  content.innerHTML = `
    <div class="admin-actions" aria-label="Разделы управления">
      <button type="button" class="category ${showDishes ? 'is-active' : ''}" data-admin-tab="dishes" aria-pressed="${showDishes}">Меню</button>
      <button type="button" class="category ${adminTab === 'orders' ? 'is-active' : ''}" data-admin-tab="orders" aria-pressed="${adminTab === 'orders'}">Заказы</button>
      <button type="button" class="category ${showSettings ? 'is-active' : ''}" data-admin-tab="credentials" aria-pressed="${showSettings}">Настройки входа</button>
    </div>
    ${notice ? `<p class="muted" role="status">${escapeHtml(notice)}</p>` : ''}
    ${loading ? '<p class="muted" role="status">Загружаем данные…</p>' : ''}
    ${error ? `<p class="form-message" role="alert">${escapeHtml(error)}</p><button type="button" class="button button-neutral" data-admin-action="retry">Повторить</button>` : ''}
    ${loading || error ? '' : showSettings ? credentialsMarkup() : showDishes ? adminDishesMarkup() : ordersMarkup(adminData, true)}`;
  if (focusForm) content.querySelector('#dish-form [name="name"]')?.focus({ preventScroll: true });
  else if (focusTab) content.querySelector('[data-admin-tab][aria-pressed="true"]')?.focus({ preventScroll: true });
}

function credentialsMarkup() {
  return `
    <form class="form admin-form-box" id="credentials-form">
      <h3>Почта и пароль администратора</h3>
      <label>Почта для входа<input name="email" type="email" autocomplete="username" maxlength="254" required value="${escapeHtml(session.user.email)}"></label>
      <label>Текущий пароль<input name="currentPassword" type="password" autocomplete="current-password" maxlength="128" required></label>
      <label>Новый пароль<input name="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128"></label>
      <label>Повторите новый пароль<input name="confirmPassword" type="password" autocomplete="new-password" maxlength="128"></label>
      <p class="form-note">Чтобы поменять только почту, оставьте оба поля нового пароля пустыми.</p>
      <p class="form-message" role="alert" hidden></p>
      <button class="button button-primary" type="submit">Сохранить настройки</button>
    </form>`;
}

async function saveCredentials(form) {
  $('admin-content').querySelector(':scope > [role="status"]')?.remove();
  const { email, currentPassword, newPassword, confirmPassword } = Object.fromEntries(new FormData(form));
  if (newPassword !== confirmPassword) {
    setFormMessage(form, 'Новые пароли не совпадают.');
    return;
  }
  const body = { email: email.trim(), currentPassword };
  if (newPassword) body.newPassword = newPassword;
  await runAdminMutation(form, async () => {
    const result = await request('/auth/credentials', { method: 'PATCH', auth: true, body });
    setSession(result);
    if (adminDialog.open && form.isConnected) {
      renderAdmin({ notice: 'Данные для входа обновлены.' });
    }
  });
}

function adminDishesMarkup() {
  return `
    ${editDish ? editDishMarkup(editDish) : '<button type="button" class="button button-primary" data-admin-action="add">Добавить блюдо</button>'}
    ${adminData.length
      ? `<ul class="admin-list">${adminData.map((dish) => `
        <li class="admin-entry">
          <div><strong>${escapeHtml(dish.name)}</strong><p class="muted">${money(dish.price)} · ${dish.available ? 'В меню' : 'Скрыто'}</p></div>
          <div class="admin-actions">
            <button type="button" class="button button-neutral" data-admin-action="edit" data-id="${escapeHtml(dish.id)}" aria-label="Изменить: ${escapeHtml(dish.name)}">Изменить</button>
            <button type="button" class="button button-subtle" data-admin-action="confirm" data-id="${escapeHtml(dish.id)}" aria-label="Удалить: ${escapeHtml(dish.name)}">Удалить</button>
          </div>
          ${String(dish.id) === confirmId ? `
            <form class="form confirm-delete" data-delete-dish="${escapeHtml(dish.id)}">
              <p>Удалить «${escapeHtml(dish.name)}» из меню?</p>
              <div class="admin-actions">
                <button type="submit" class="button button-subtle">Да, удалить</button>
                <button type="button" class="button button-neutral" data-admin-action="cancel-delete">Отмена</button>
              </div>
              <p class="form-message" role="alert" hidden></p>
            </form>` : ''}
        </li>`).join('')}</ul>`
      : '<p class="empty-state">Блюд пока нет.</p>'}`;
}

function editDishMarkup(dish) {
  return `
    <form id="dish-form" class="form admin-form-box" data-id="${escapeHtml(dish.id)}">
      <h3>${dish.id ? 'Изменить блюдо' : 'Новое блюдо'}</h3>
      <div class="form-grid">
        <label>Название<input name="name" required minlength="2" maxlength="120" value="${escapeHtml(dish.name)}"></label>
        <label>Категория<select name="categoryId" required>
          <option value="">Выберите категорию</option>
          ${categories.map((category) => `<option value="${escapeHtml(category.id)}" ${String(category.id) === String(dish.categoryId) ? 'selected' : ''}>${escapeHtml(category.name)}</option>`).join('')}
        </select></label>
        <label>Цена, ₸<input name="price" type="number" min="1" max="100000" step="1" required value="${escapeHtml(dish.price)}"></label>
        <label>Вес или объём<input name="weight" maxlength="48" required placeholder="330 г" value="${escapeHtml(dish.weight)}"></label>
      </div>
      <label>Описание<textarea name="description" required minlength="2" maxlength="1000">${escapeHtml(dish.description)}</textarea></label>
      <label>Путь к фото<input name="imageUrl" maxlength="700" placeholder="/assets/burger.webp" value="${escapeHtml(dish.imageUrl)}"></label>
      <label class="checkbox-field"><input name="available" type="checkbox" ${dish.available ? 'checked' : ''}> Показывать в меню</label>
      <p class="form-message" role="alert" hidden></p>
      <div class="admin-actions">
        <button class="button button-primary" type="submit">Сохранить блюдо</button>
        <button class="button button-neutral" type="button" data-admin-action="cancel-edit">Отмена</button>
      </div>
    </form>`;
}

async function saveDish(form) {
  const value = Object.fromEntries(new FormData(form));
  const category = categories.find((entry) => String(entry.id) === value.categoryId);
  if (!category) {
    setFormMessage(form, 'Выберите категорию.');
    return;
  }
  const body = {
    categoryId: category.id,
    name: value.name.trim(),
    price: Number(value.price),
    weight: value.weight.trim(),
    description: value.description.trim(),
    imageUrl: value.imageUrl.trim() || null,
    available: value.available === 'on',
  };
  const id = form.dataset.id;
  await runAdminMutation(form, async () => {
    const path = id ? `/dishes/${encodeURIComponent(id)}` : '/dishes';
    const { dish } = await request(path, { method: id ? 'PATCH' : 'POST', auth: true, body });
    if (adminDialog.open && adminTab === 'dishes' && $('dish-form') === form) {
      adminData = id ? adminData.map((entry) => String(entry.id) === id ? dish : entry) : [dish, ...adminData];
      editDish = null;
      renderAdmin({ notice: id ? 'Блюдо обновлено.' : 'Блюдо добавлено.' });
      $('admin-content').querySelector('[data-admin-action="add"]')?.focus();
    }
    await loadCatalog();
  });
}

async function removeDish(form) {
  const id = form.dataset.deleteDish;
  await runAdminMutation(form, async () => {
    await request(`/dishes/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true });
    if (adminDialog.open && adminTab === 'dishes' && form.isConnected) {
      adminData = adminData.filter((dish) => String(dish.id) !== id);
      if (String(editDish?.id) === id) editDish = null;
      confirmId = '';
      renderAdmin({ notice: 'Блюдо удалено.' });
      $('admin-content').querySelector('[data-admin-action="add"]')?.focus();
    }
    await loadCatalog();
  });
}

async function updateStatus(form) {
  const id = form.dataset.orderStatus;
  const status = new FormData(form).get('status');
  await runAdminMutation(form, async () => {
    const { order } = await request(`/orders/${encodeURIComponent(id)}/status`, { method: 'PATCH', auth: true, body: { status } });
    if (!adminDialog.open || adminTab !== 'orders' || !form.isConnected) return;
    adminData = adminData.map((entry) => String(entry.id) === id ? order : entry);
    renderAdmin({ notice: 'Статус заказа обновлён.' });
    $('admin-content').querySelectorAll('[data-order-status]').forEach((element) => {
      if (element.dataset.orderStatus === id) element.querySelector('select')?.focus();
    });
  });
}

async function runAdminMutation(form, mutate) {
  if (adminMutationPending) return;
  adminMutationPending = true;
  setFormMessage(form, '');
  setBusy(form, true);
  try {
    await mutate();
  } catch (error) {
    if (!session && adminDialog.open) renderAdmin({ error: error.message });
    else setFormMessage(form, error.message);
  } finally {
    adminMutationPending = false;
    setBusy(form, false);
  }
}

function handleCartAction(event) {
  const quantity = event.target.closest('[data-quantity]');
  if (quantity) {
    if (changeQuantity(quantity.dataset.id, Number(quantity.dataset.quantity))) {
      renderCart(quantity.dataset.id, quantity.dataset.quantity);
    }
    return;
  }
  switch (event.target.closest('[data-cart-action]')?.dataset.cartAction) {
    case 'menu':
      cartDialog.close();
      break;
    case 'auth':
      cartDialog.close();
      openAccount('login', true);
      $('auth-form')?.querySelector('input')?.focus();
      break;
    case 'orders':
      cartDialog.close();
      openAccount();
      break;
    case 'retry':
      loadCatalog().then(() => { if (cartDialog.open) renderCart(); });
      break;
    default:
      break;
  }
}

function handleAccountAction(event) {
  switch (event.target.closest('[data-account-action]')?.dataset.accountAction) {
    case 'switch':
      authMode = authMode === 'login' ? 'register' : 'login';
      renderAccount();
      $('auth-form')?.querySelector('input')?.focus();
      break;
    case 'logout':
      setSession(null);
      Object.keys(draft).forEach((key) => { draft[key] = ''; });
      renderAccount();
      $('auth-form')?.querySelector('input')?.focus();
      break;
    case 'admin':
      accountDialog.close();
      openAdmin();
      break;
    case 'cart':
      accountDialog.close();
      openCart();
      break;
    case 'refresh-orders':
      renderAccount();
      break;
    default:
      break;
  }
}

function handleAdminAction(event) {
  if (adminMutationPending) return;
  const tab = event.target.closest('[data-admin-tab]');
  if (tab && tab.dataset.adminTab !== adminTab) {
    adminTab = tab.dataset.adminTab;
    loadAdmin();
    return;
  }
  const control = event.target.closest('[data-admin-action]');
  if (!control) return;
  const { adminAction, id } = control.dataset;
  switch (adminAction) {
    case 'add':
      confirmId = '';
      editDish = { available: true };
      renderAdmin({ focusForm: true });
      break;
    case 'edit':
      confirmId = '';
      editDish = adminData.find((dish) => String(dish.id) === id);
      renderAdmin({ focusForm: true });
      break;
    case 'cancel-edit':
      editDish = null;
      renderAdmin();
      $('admin-content').querySelector('[data-admin-action="add"]')?.focus();
      break;
    case 'confirm':
      editDish = null;
      confirmId = id;
      renderAdmin();
      $('admin-content').querySelector('.confirm-delete button')?.focus();
      break;
    case 'cancel-delete':
      confirmId = '';
      renderAdmin();
      break;
    case 'retry':
      loadAdmin();
      break;
    case 'login':
      adminDialog.close();
      openAccount();
      break;
    default:
      break;
  }
}

$('cart-button').addEventListener('click', openCart);
$('account-button').addEventListener('click', () => {
  openAccount();
  $('auth-form')?.querySelector('input')?.focus();
});
$('menu-search').addEventListener('input', renderCatalog);
$('menu-collections').addEventListener('click', (event) => {
  const control = event.target.closest('[data-collection]');
  if (control) selectCollection(control.dataset.collection);
});
for (const link of document.querySelectorAll('[data-menu-link]')) {
  link.addEventListener('click', () => {
    $('menu-search').value = '';
    selectCollection(link.dataset.menuLink);
  });
}
$('categories').addEventListener('click', (event) => {
  const category = event.target.closest('[data-category]');
  if (!category) return;
  activeCategory = activeCategory === category.dataset.category ? '' : category.dataset.category;
  markActiveCategory();
  renderCatalog();
});
$('dish-grid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-add]');
  if (!button) return;
  if (changeQuantity(button.dataset.add, 1)) toast('Добавлено в корзину');
  else toast(orderPending ? 'Заказ оформляется' : 'Достигнут предел количества блюд в корзине');
});

$('cart-content').addEventListener('click', handleCartAction);
$('cart-content').addEventListener('input', (event) => {
  const key = event.target.name;
  if (Object.hasOwn(draft, key)) draft[key] = event.target.value;
});
$('cart-content').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!orderPending && event.target.id === 'checkout-form') placeOrder(event.target);
});
$('account-content').addEventListener('click', handleAccountAction);
$('account-content').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!authPending && event.target.id === 'auth-form') authenticate(event.target);
});
$('admin-content').addEventListener('click', handleAdminAction);
$('admin-content').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'credentials-form') saveCredentials(form);
  else if (form.id === 'dish-form') saveDish(form);
  else if (form.dataset.deleteDish) removeDish(form);
  else if (form.dataset.orderStatus) updateStatus(form);
});
for (const dialog of [cartDialog, accountDialog, adminDialog]) {
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom) dialog.close();
  });
}
document.addEventListener('error', (event) => {
  if (event.target instanceof HTMLImageElement && event.target.parentElement?.classList.contains('dish-image')) event.target.remove();
}, true);
renderHeader();
loadCatalog();
