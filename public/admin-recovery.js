const token = location.hash.slice(1);
const form = document.querySelector('#recovery-form');
const status = document.querySelector('#recovery-status');

if (/^[0-9a-f]{64}$/.test(token)) {
  history.replaceState(null, '', location.pathname);
  form.hidden = false;
  status.textContent = 'Укажите свою почту и пароль длиной от 12 символов.';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { email, password, confirmation } = Object.fromEntries(new FormData(form));
    if (password !== confirmation) {
      status.textContent = 'Пароли не совпадают.';
      return;
    }

    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const response = await fetch('/api/auth/admin-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, email, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        status.textContent = data.error?.message || 'Не удалось сохранить данные входа.';
        return;
      }
      form.reset();
      form.hidden = true;
      status.textContent = 'Данные сохранены. Вернитесь на сайт и войдите с новой почтой и паролем.';
    } catch {
      status.textContent = 'Не удалось связаться с сервером. Попробуйте ещё раз.';
    } finally {
      button.disabled = false;
    }
  });
}
