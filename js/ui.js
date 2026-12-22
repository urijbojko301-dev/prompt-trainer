// Спільні цеглинки для всіх екранів.
import { parseMarkup } from './content.js';

const screen = document.getElementById('screen');
const bar = document.getElementById('bar');
const toastBox = document.getElementById('toast');

// h('p', { class: 'soft' }, 'текст') створює елемент. Текст завжди вставляється як текст, не як HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value != null) el.setAttribute(key, value);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

export function rich(source) {
  return parseMarkup(source).map((p) => {
    if (p.mark) return h('mark', { class: p.mark }, p.text);
    if (p.bold) return h('strong', {}, p.text);
    if (p.code) return h('code', {}, p.text);
    return p.text;
  });
}

const TABS = [
  ['uroky', 'Уроки', 'M4 5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2zm0 15a2 2 0 0 0 2 1h14v-3'],
  ['shchodnia', 'Щодня', 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4'],
  ['prompty', 'Мої промти', 'M6 3h12v18l-6-4-6 4z'],
  ['prohres', 'Прогрес', 'M5 20v-6M12 20V9M19 20V4'],
];

function icon(path) {
  const make = (name, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const svg = make('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(make('path', { d: path }));
  return svg;
}

export function tabs(current) {
  return h('nav', { class: 'tabs', 'aria-label': 'Головне меню' },
    TABS.map(([id, name, path]) =>
      h('a', { href: `#${id}`, 'aria-current': id === current ? 'page' : null }, icon(path), name)));
}

export const actions = (...buttons) => h('div', { class: 'actions' }, buttons);

// Колір рядка стану телефона збігається з верхом екрана.
function paintStatusBar() {
  const top = screen.querySelector('.hero') || document.body;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(top).backgroundColor;
}
new MutationObserver(paintStatusBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });

export function show(view, bottom, notices = []) {
  screen.replaceChildren(...notices.map((n) => h('p', { class: 'notice' }, n)), view);
  bar.replaceChildren(...(bottom ? [bottom] : []));
  window.scrollTo(0, 0);
  paintStatusBar();
  const title = screen.querySelector('h1');
  if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
}

let toastTimer;
export function toast(message, action) {
  clearTimeout(toastTimer);
  const hide = () => toastBox.classList.remove('show');
  toastBox.replaceChildren(h('span', {}, message),
    ...(action ? [h('button', { type: 'button', onclick: () => { hide(); action.run(); } }, action.name)] : []));
  toastBox.classList.add('show');
  toastTimer = setTimeout(hide, action ? 6000 : 2500);
}

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = h('textarea', { style: 'position:fixed;top:0;opacity:0', readonly: true });
    area.value = text;
    document.body.append(area);
    area.select();
    area.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* повернемо false */ }
    area.remove();
    return ok;
  }
}

// Вікно з текстом. Повертає true, якщо натиснуто головну кнопку.
export function ask({ title, body, yes, no }) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { 'aria-label': title },
      h('h2', {}, title), body,
      h('div', { class: 'stack' },
        yes && h('button', { class: 'btn primary', type: 'button', onclick: () => dialog.close('yes') }, yes),
        h('button', { class: 'btn', type: 'button', autofocus: true, onclick: () => dialog.close('') }, no)));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'yes'); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function copyOrShow(text, done) {
  if (await copy(text)) { toast(done); return; }
  const area = h('textarea', { readonly: true, 'aria-label': 'Текст для копіювання' });
  area.value = text;
  await ask({ title: 'Скопіюй вручну', body: h('div', {}, h('p', {}, 'Браузер не дозволив скопіювати. Виділи текст і скопіюй сам.'), area), no: 'Закрити' });
}
