// Підключається в <head> до стилів, щоб екран не блимав світлою темою.
(function () {
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  try {
    choice = JSON.parse(localStorage.getItem('prompt-trainer')).settings.theme || 'auto';
  } catch { /* перший запуск або сховище недоступне */ }

  function apply() {
    const system = root.dataset.theme || (dark.matches ? 'dark' : 'light');
    const mode = choice === 'auto' ? system : choice;
    if (root.dataset.mode !== mode) root.dataset.mode = mode;
  }

  window.setTheme = (value) => { choice = value; apply(); };
  dark.addEventListener('change', apply);
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  apply();
})();
