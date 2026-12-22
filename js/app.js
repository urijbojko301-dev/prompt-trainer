import { createStore, exportJson, parseImport } from './store.js';
import { checkContent } from './content.js';
import { localDate, shiftDate, streak, pickDaily, criteriaStats, plural } from './stats.js';
import { h, rich, show, tabs, actions, toast, copyOrShow, ask } from './ui.js';
import { createExercise } from './exercise.js';

let storage = null;
try { storage = window.localStorage; } catch { /* сховище заборонене */ }
const store = createStore(storage);
let content;
let exercise;

function notices() {
  return [
    !store.persistent && 'Браузер не дозволяє зберігати дані. Після закриття прогрес зникне.',
    ...content.problems,
  ].filter(Boolean);
}

// ---------- Уроки ----------

const LESSON_STEPS = ['Пояснення', 'Приклад', 'Вправа', 'Перевірка'];

function lessonState(lesson) {
  if (store.isLessonDone(lesson.id)) return 'Пройдено';
  const draft = store.draft(lesson.exercise.id);
  return draft.text || draft.gaps.length ? 'Продовжити' : 'Почати';
}

function lessonsScreen() {
  const { lessons } = content;
  const next = lessons.find((l) => !store.isLessonDone(l.id));
  show(h('div', {},
    h('header', { class: 'hero' }, h('div', { class: 'wrap' },
      h('h1', {}, 'Тренажер промтів'),
      h('div', { class: 'paper' },
        h('s', {}, 'Допоможи з постом'),
        h('mark', { class: 'goal' }, 'Напиши один пост'), ' для ',
        h('mark', { class: 'context' }, 'каналу про Python'), ', ',
        h('mark', { class: 'format' }, 'до 100 слів')),
      next && h('a', { class: 'btn wide', href: `#urok-${next.id}-1` }, `Урок ${lessons.indexOf(next) + 1}: ${next.title}`))),
    h('div', { class: 'wrap page' },
      !next && lessons.length > 0 && h('p', { class: 'soft' }, 'Усі уроки пройдено. Тримай форму щоденними завданнями.'),
      lessons.map((lesson, i) => {
        const done = store.isLessonDone(lesson.id);
        return h('a', { class: `card${done ? ' finished' : ''}`, href: `#urok-${lesson.id}-1` },
          h('span', { class: 'num' }, done ? '✓' : String(i + 1)),
          h('strong', {}, done ? `${i + 1}. ${lesson.title}` : lesson.title),
          h('span', { class: 'soft' }, lesson.summary),
          h('span', { class: 'state' }, lessonState(lesson)));
      }))), tabs('uroky'), notices());
}

function lessonFlow(lesson) {
  const next = content.lessons[content.lessons.indexOf(lesson) + 1];
  return {
    ex: lesson.exercise, kind: 'lesson', lessonId: lesson.id, title: lesson.title,
    base: `urok-${lesson.id}`, first: 3, steps: LESSON_STEPS, home: '#uroky', homeName: 'До уроків',
    next: next ? { href: `#urok-${next.id}-1`, name: 'Наступний урок' } : { href: '#prohres', name: 'До прогресу' },
  };
}

function explanationStep(lesson, flow) {
  const blocks = [];
  for (const line of lesson.explanation) {
    if (!line.startsWith('- ')) { blocks.push(h('p', {}, rich(line))); continue; }
    if (blocks.at(-1)?.tagName !== 'UL') blocks.push(h('ul'));
    blocks.at(-1).append(h('li', {}, rich(line.slice(2))));
  }
  exercise.frame(flow, 1, h('div', { class: 'lead' }, h('h1', {}, lesson.title), blocks),
    exercise.back(flow, 1), h('a', { class: 'btn primary', href: exercise.link(flow, 2) }, 'До прикладу'));
}

function exampleStep(lesson, flow) {
  const ex = lesson.example;
  exercise.frame(flow, 2, h('div', {},
    h('h1', {}, 'Погано → добре'),
    h('p', {}, ex.situation),
    ex.material && [h('h2', {}, ex.material.title), h('div', { class: 'prompt' }, rich(ex.material.text))],
    h('h2', {}, 'Погано'),
    h('div', { class: 'prompt weak' }, rich(ex.bad)),
    h('p', { class: 'after soft' }, ex.badResult),
    h('h2', {}, 'Добре'),
    h('div', { class: 'prompt' }, rich(ex.good)),
    h('h2', {}, 'У чому різниця'),
    h('ul', { class: 'diffs' }, ex.differences.map((d) => h('li', {}, exercise.tag(d.criterion), h('div', {}, d.text))))),
  exercise.back(flow, 2), h('a', { class: 'btn primary', href: exercise.link(flow, 3) }, 'До вправи'));
}

// ---------- Щодня ----------

function dailyFlow(task) {
  return {
    ex: task, kind: 'daily', lessonId: '', title: task.title,
    base: `den-${task.id}`, first: 1, steps: ['Вправа', 'Перевірка'], home: '#shchodnia', homeName: 'Щодня',
    next: { href: '#shchodnia', name: 'Готово' },
  };
}

const WEEKDAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

function dailyScreen() {
  const today = localDate();
  const { attempts } = store.state;
  const { task, done } = pickDaily(content.daily, attempts, today);
  const count = streak(attempts, today);
  const dates = new Set(attempts.map((a) => a.date));
  const week = [-6, -5, -4, -3, -2, -1, 0].map((n) => shiftDate(today, n));
  const status = dates.has(today) ? 'Сьогодні вже зараховано.'
    : count ? 'Виконай будь-яку вправу сьогодні, щоб не перервати серію.'
      : 'Виконай одну вправу, і серія почнеться.';

  show(h('div', {},
    h('header', { class: 'hero' }, h('div', { class: 'wrap' },
      h('h1', {}, count ? `${plural(count, 'день', 'дні', 'днів')} поспіль` : 'Почни серію'),
      h('p', {}, status),
      h('ol', { class: 'week' }, week.map((d) => {
        const on = dates.has(d);
        const [y, m, n] = d.split('-').map(Number);
        const name = WEEKDAYS[new Date(y, m - 1, n).getDay()];
        return h('li', { class: on ? 'on' : null, 'aria-label': `${name}: ${on ? 'є вправа' : 'немає вправи'}` }, h('i', {}, on ? '✓' : ''), name);
      })))),
    h('div', { class: 'wrap page' },
      h('h2', { class: 'first' }, 'Завдання на 5 хвилин'),
      task
        ? [h('div', { class: 'today' }, h('strong', {}, task.title), h('p', {}, rich(task.situation[0]))),
          h('a', { class: 'btn primary wide', href: `#den-${task.id}-${done ? 3 : 1}` }, done ? 'Виконано. Переглянути' : 'Почати'),
          done && h('p', { class: 'soft after' }, 'Нове завдання з\'явиться завтра.')]
        : h('p', {}, 'У daily.json немає завдань.'))), tabs('shchodnia'), notices());
}

// ---------- Мої промти ----------

function promptsScreen() {
  const list = h('div', { class: 'prompts', 'aria-live': 'polite' });
  const search = h('input', { type: 'search', id: 'search', placeholder: 'Пошук', 'aria-label': 'Пошук у моїх промтах', autocomplete: 'off' });

  function draw() {
    const found = store.findPrompts(search.value);
    search.hidden = store.state.prompts.length === 0;
    list.replaceChildren(...(found.length ? found.map((p) =>
      h('article', { class: 'saved' },
        h('details', {}, h('summary', {}, h('strong', {}, p.title), h('span', { class: 'peek' }, p.text)), h('div', { class: 'prompt' }, p.text)),
        h('div', { class: 'pair' },
          h('button', { class: 'btn', type: 'button', onclick: () => copyOrShow(p.text, 'Промт скопійовано') }, 'Скопіювати'),
          h('button', {
            class: 'btn', type: 'button', 'aria-label': `Видалити «${p.title}»`,
            onclick: () => {
              const undo = store.deletePrompt(p.id);
              draw();
              toast('Промт видалено', { name: 'Повернути', run: () => { undo(); draw(); } });
            },
          }, 'Видалити'))))
      : [h('p', { class: 'soft' }, store.state.prompts.length
        ? 'Нічого не знайдено. Спробуй інше слово.'
        : 'Тут поки порожньо. Збережи промт після вправи або додай свій.')]));
  }
  search.addEventListener('input', draw);
  draw();
  show(h('div', { class: 'wrap page' }, h('h1', {}, 'Мої промти'),
    h('a', { class: 'btn primary wide', href: '#novyi-prompt' }, 'Додати промт'), search, list), tabs('prompty'), notices());
}

function newPromptScreen() {
  const DRAFT = 'novyi-prompt'; // чернетка, щоб текст не зник, коли перемкнешся в інший додаток
  const DRAFT_TITLE = 'novyi-prompt-nazva';
  const title = h('input', { type: 'text', id: 'title', autocomplete: 'off', maxlength: 80 });
  const text = h('textarea', { id: 'text' });
  title.value = store.draft(DRAFT_TITLE).text;
  text.value = store.draft(DRAFT).text;
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  title.addEventListener('input', () => store.setDraft(DRAFT_TITLE, { text: title.value }));
  text.addEventListener('input', () => { store.setDraft(DRAFT, { text: text.value }); error.hidden = true; });
  const save = () => {
    const body = text.value.trim();
    const name = title.value.trim() || body.split('\n')[0].slice(0, 60);
    const problem = !body ? 'Встав або напиши текст промту.'
      : !store.addPrompt(name, body, localDate()) ? 'Такий промт уже збережено.' : '';
    if (problem) { error.textContent = problem; error.hidden = false; text.focus(); return; }
    store.clearDraft(DRAFT);
    store.clearDraft(DRAFT_TITLE);
    location.hash = 'prompty';
    toast('Промт збережено');
  };
  show(h('div', { class: 'wrap page' }, h('h1', {}, 'Новий промт'),
    h('label', { class: 'field', for: 'title' }, 'Назва'), title,
    h('p', { class: 'soft after' }, 'Можна лишити порожньою: візьму перший рядок промту.'),
    h('label', { class: 'field', for: 'text' }, 'Текст промту'), text, error),
  actions(h('a', { class: 'btn', href: '#prompty' }, 'Назад'), h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Зберегти')));
}

// ---------- Прогрес ----------

const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function exportData() {
  const today = localDate();
  const file = new File([exportJson(store.state, today)], `prompty-${today}.json`, { type: 'application/json' });
  // На iPhone додаток з головного екрана надійніше віддає файл через меню «Поширити».
  if (isIos && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Файл з даними передано на збереження');
}

function describe(state) {
  const lessons = new Set(state.attempts.filter((a) => a.kind === 'lesson').map((a) => a.lessonId)).size;
  return [plural(lessons, 'пройдений урок', 'пройдені уроки', 'пройдених уроків'),
    plural(state.attempts.length, 'виконана вправа', 'виконані вправи', 'виконаних вправ'),
    plural(state.prompts.length, 'збережений промт', 'збережені промти', 'збережених промтів')].join(', ');
}

async function importData(input) {
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  let data;
  try { data = parseImport(await file.text()); }
  catch (e) { await ask({ title: 'Не вдалося імпортувати', body: h('p', {}, `${e.message} Твої дані не змінилися.`), no: 'Закрити' }); return; }
  const ok = await ask({
    title: 'Замінити всі дані?',
    body: h('div', {},
      h('p', {}, h('strong', {}, 'У файлі: '), `${describe(data.state)}.${data.exported ? ` Збережено ${data.exported.split('-').reverse().join('.')}.` : ''}`),
      h('p', {}, h('strong', {}, 'Зараз на телефоні: '), `${describe(store.state)}.`),
      h('p', {}, 'Теперішні дані зникнуть, повернути їх не можна.')),
    yes: 'Замінити', no: 'Скасувати',
  });
  if (!ok) return;
  store.replaceAll(data.state);
  window.setTheme(store.state.settings.theme);
  progressScreen();
  toast('Дані імпортовано');
}

function progressScreen() {
  const { lessons, criteria } = content;
  const done = lessons.filter((l) => store.isLessonDone(l.id)).length;
  const stats = criteriaStats(criteria, store.state.attempts);

  const themes = [['auto', 'Як у телефоні'], ['light', 'Світла'], ['dark', 'Темна']];
  const buttons = themes.map(([value, name]) =>
    h('button', {
      class: 'btn', type: 'button', 'aria-pressed': String(store.state.settings.theme === value),
      onclick: (e) => {
        store.setTheme(value);
        window.setTheme(value);
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      },
    }, name));
  const file = h('input', { type: 'file', id: 'import', accept: '.json,application/json', hidden: true, onchange: (e) => importData(e.target) });

  show(h('div', { class: 'wrap page' },
    h('h1', {}, 'Прогрес'),
    h('p', {}, `Пройдено ${done} з ${plural(lessons.length, 'уроку', 'уроків', 'уроків')}`),
    h('ol', { class: 'dots' }, lessons.map((l, i) => {
      const on = store.isLessonDone(l.id);
      return h('li', {}, h('a', { class: on ? 'on' : null, href: `#urok-${l.id}-1`, 'aria-label': `${i + 1}. ${l.title}: ${on ? 'пройдено' : 'не пройдено'}` }, on ? '✓' : String(i + 1)));
    })),
    h('h2', {}, 'Що я пропускаю найчастіше'),
    stats.length
      ? [h('ul', { class: 'stats' }, stats.map((c) =>
        h('li', {},
          h('div', { class: 'row' }, h('strong', {}, c.name), h('span', {}, `${c.missed} з ${c.asked}`)),
          h('div', { class: 'track' }, h('i', { class: c.id, style: `width:${Math.round(c.share * 100)}%` })),
          c.missed > 0 && h('p', { class: 'soft' }, c.question)))),
      h('p', { class: 'soft after' }, 'Скільки вправ пройшло без цього критерію. Рахується перша спроба за день.')]
      : h('p', { class: 'soft' }, 'Заверши першу вправу, і тут з\'явиться статистика.'),
    h('h2', {}, 'Тема'),
    h('div', { class: 'choice', role: 'group', 'aria-label': 'Тема' }, buttons),
    h('h2', {}, 'Мої дані'),
    h('p', {}, 'Усе зберігається лише на цьому телефоні. Раз на тиждень роби копію.'),
    h('div', { class: 'pair' },
      h('button', { class: 'btn', type: 'button', onclick: exportData }, 'Експорт'),
      h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, 'Імпорт')), file), tabs('prohres'), notices());
}

// ---------- Переходи ----------

function route() {
  const hash = location.hash.slice(1);
  const [, kind, id, number] = hash.match(/^(urok|den)-(.+)-([1-5])$/) || [];
  const step = Number(number);

  if (kind === 'urok') {
    const lesson = content.lessons.find((l) => l.id === id);
    if (lesson) {
      const flow = lessonFlow(lesson);
      if (step === 1) explanationStep(lesson, flow);
      else if (step === 2) exampleStep(lesson, flow);
      else [exercise.exerciseStep, exercise.checkStep, exercise.doneStep][step - 3](flow);
      return;
    }
  }
  if (kind === 'den' && step <= 3) {
    const task = content.daily.find((t) => t.id === id);
    if (task) {
      // Коли завдання повертається по колу, починаємо його з чистого аркуша.
      const { finished } = store.draft(id);
      if (step === 1 && finished && finished !== localDate()) store.clearDraft(id);
      [exercise.exerciseStep, exercise.checkStep, exercise.doneStep][step - 1](dailyFlow(task));
      return;
    }
  }
  const screens = { shchodnia: dailyScreen, prompty: promptsScreen, 'novyi-prompt': newPromptScreen, prohres: progressScreen };
  (screens[hash] || lessonsScreen)();
}

async function load(name) {
  const response = await fetch(name);
  if (!response.ok) throw new Error(`${name} не відкрився (код ${response.status}).`);
  try { return JSON.parse(await response.text()); }
  catch (e) { throw new Error(`У ${name} помилка запису, можливо зайва або пропущена кома чи лапки. ${e.message}`); }
}

async function start() {
  try {
    let dailyError = '';
    const [lessons, daily] = await Promise.all([
      load('lessons.json'),
      load('daily.json').catch((e) => { dailyError = e.message; return null; }),
    ]);
    content = checkContent(lessons, daily);
    if (dailyError) content.problems.push(dailyError);
  } catch (e) {
    show(h('div', { class: 'wrap page' }, h('h1', {}, 'Уроки не відкрилися'), h('p', {}, e.message),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => location.reload() }, 'Спробувати ще раз')));
    return;
  }
  exercise = createExercise(store, content.criteria);
  addEventListener('hashchange', route);
  // Додаток могли залишити відкритим на ніч: оновлюємо «Щодня», коли до нього повертаються.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && location.hash === '#shchodnia') route(); });
  route();
  navigator.storage?.persist?.().catch(() => {}); // просимо браузер не чистити дані
}

start();
navigator.serviceWorker?.register('sw.js').catch(() => { /* без офлайну, але працює */ });
