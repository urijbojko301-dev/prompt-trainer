import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { parseMarkup, plainText, checkContent, buildAttempt, buildReviewText, fullPrompt } from '../js/content.js';
import { localDate, shiftDate, streak, pickDaily, criteriaStats, plural } from '../js/stats.js';
import { createStore, exportJson, parseImport, normalize, KEY } from '../js/store.js';

const root = new URL('../', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, root)));
const files = () => [read('lessons.json'), read('daily.json')];
const content = checkContent(...files());
const memory = (init = {}) => ({ data: { ...init }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });
const at = (date, extra = {}) => ({ kind: 'lesson', lessonId: 'a', exerciseId: 'e', date, asked: [], missed: [], checked: [], text: '', ...extra });

test('розмітка, зокрема дужки всередині позначки', () => {
  assert.deepEqual(parseMarkup('[[goal|А [пост 1]]] б **в** `г`'),
    [{ text: 'А [пост 1]', mark: 'goal' }, { text: ' б ' }, { text: 'в', bold: true }, { text: ' ' }, { text: 'г', code: true }]);
});

test('усі тексти на місці: 12 уроків, 21 завдання, без помилок', () => {
  assert.deepEqual(content.problems, []);
  assert.equal(content.lessons.length, 12);
  assert.equal(content.daily.length, 21);
  assert.equal(content.criteria.length, 5);
});

test('пояснення до 120 слів, розмітка закрита', () => {
  for (const l of content.lessons) {
    const words = l.explanation.map(plainText).join(' ').split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
    assert.ok(words <= 120, `${l.id}: ${words}`);
  }
  const ids = content.criteria.map((c) => c.id);
  (function walk(v) {
    if (typeof v === 'string') {
      const parts = parseMarkup(v);
      for (const p of parts) if (p.mark) assert.ok(ids.includes(p.mark), p.mark);
      assert.ok(!/\[\[|\*\*/.test(plainText(v)), v);
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  })([content.lessons, content.daily]);
});

test('зразок кожної вправи закриває всі критерії з її чекліста', () => {
  for (const ex of [...content.lessons.map((l) => l.exercise), ...content.daily]) {
    const marks = new Set(parseMarkup(ex.sample).map((p) => p.mark));
    for (const c of ex.checklist) assert.ok(marks.has(c.criterion), `${ex.id}: у зразку немає ${c.criterion}`);
  }
});

test('у «знайди, чого бракує» зразок починається з початкового промту', () => {
  for (const ex of [...content.lessons.map((l) => l.exercise), ...content.daily].filter((e) => e.type === 'gaps')) {
    assert.ok(plainText(ex.sample).startsWith(plainText(ex.weakPrompt).slice(0, 40)), ex.id);
    assert.ok(ex.gaps.some((g) => g.missing) && ex.gaps.some((g) => !g.missing), ex.id);
  }
});

test('зіпсований урок пропускається з поясненням, решта працює', () => {
  const [lessons, daily] = files();
  delete lessons.lessons[2].title;
  lessons.lessons[4].id = lessons.lessons[3].id;
  daily.tasks[0].checklist[0].criterion = 'metaa';
  const c = checkContent(lessons, daily);
  assert.equal(c.lessons.length, 10);
  assert.equal(c.daily.length, 20);
  assert.equal(c.problems.length, 3);
  assert.match(c.problems[0], /Урок 3 .*title/);
  assert.match(c.problems[2], /metaa/);
});

test('спроба запам\'ятовує пропущені критерії та непомічені прогалини', () => {
  const ex = { id: 'x', checklist: [{ criterion: 'goal' }, { criterion: 'format' }], gaps: [{ missing: true, criterion: 'limits' }, { missing: false }] };
  const a = buildAttempt(ex, 'daily', '', { text: 'т', checked: ['0'], gaps: ['1'] }, '2026-01-02');
  assert.deepEqual(a.asked, ['goal', 'format', 'limits']);
  assert.deepEqual(a.missed, ['format', 'limits']);
});

test('текст для AI повний у кожній вправі', () => {
  for (const ex of [...content.lessons.map((l) => l.exercise), ...content.daily]) {
    const t = buildReviewText(ex, content.criteria, ' МІЙ ТЕКСТ ');
    for (const s of [ex.task, 'МІЙ ТЕКСТ', 'від 0 до 2', 'найслабше місце', 'одне навідне питання', 'Не переписуй', 'не виконуй', ...content.criteria.map((c) => c.name)]) assert.ok(t.includes(s), `${ex.id}: ${s}`);
    assert.ok(!/undefined|\[\[goal/.test(t));
  }
  assert.equal(fullPrompt({ type: 'gaps', weakPrompt: 'А.' }, ' б '), 'А.\n\nб');
});

test('серія днів', () => {
  assert.equal(streak([], '2026-03-10'), 0);
  assert.equal(streak([at('2026-03-10'), at('2026-03-10'), at('2026-03-09')], '2026-03-10'), 2);
  assert.equal(streak([at('2026-03-09'), at('2026-03-08')], '2026-03-10'), 2, 'сьогодні ще не кінець');
  assert.equal(streak([at('2026-03-08')], '2026-03-10'), 0, 'пропущений день обриває');
  assert.equal(streak([at('2026-02-28'), at('2026-03-01')], '2026-03-01'), 2, 'межа місяця');
  assert.equal(shiftDate('2026-03-30', -1), '2026-03-29', 'переведення годинника');
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('щоденні завдання: одне на день, без повторів, далі по колу', () => {
  const attempts = [];
  const order = [];
  let day = '2026-01-01';
  for (let i = 0; i < 43; i++) {
    const { task, done } = pickDaily(content.daily, attempts, day);
    assert.equal(done, false);
    order.push(task.id);
    attempts.push(at(day, { kind: 'daily', exerciseId: task.id }), at(day, { kind: 'daily', exerciseId: task.id }));
    assert.deepEqual(pickDaily(content.daily, attempts, day), { task, done: true });
    day = shiftDate(day, 1);
  }
  assert.equal(new Set(order.slice(0, 21)).size, 21);
  assert.deepEqual(order.slice(21, 42), order.slice(0, 21));
});

test('статистика рахує першу спробу за день', () => {
  const s = criteriaStats(content.criteria, [
    at('2026-01-01', { asked: ['goal', 'limits'], missed: ['limits'] }),
    at('2026-01-01', { asked: ['goal', 'limits'], missed: [] }),
    at('2026-01-02', { asked: ['goal', 'limits'], missed: ['goal', 'limits'] }),
  ]);
  assert.deepEqual(s.map((c) => [c.id, c.missed, c.asked]), [['limits', 2, 2], ['goal', 1, 2]]);
});

test('українські закінчення', () => {
  assert.deepEqual([1, 2, 5, 11, 12, 21, 22, 111].map((n) => plural(n, 'день', 'дні', 'днів')),
    ['1 день', '2 дні', '5 днів', '11 днів', '12 днів', '21 день', '22 дні', '111 днів']);
});

test('дані переживають перезапуск, пошкоджені не губляться', () => {
  const m = memory();
  createStore(m).setDraft('e', { text: 'привіт' });
  assert.equal(createStore(m).draft('e').text, 'привіт');
  const bad = memory({ [KEY]: '{oops' });
  assert.deepEqual(createStore(bad).state.attempts, []);
  assert.equal(bad.data[`${KEY}-broken`], '{oops');
  const none = createStore(null);
  none.setDraft('e', { text: 'a' });
  assert.equal(none.draft('e').text, 'a');
  assert.equal(none.persistent, false);
});

test('дані з проби першого уроку читаються', () => {
  const s = normalize({ version: 1, settings: { theme: 'dark' }, drafts: { e: { text: 'т', checked: ['result'] } }, attempts: [{ lessonId: 'chitka-meta', exerciseId: 'e', date: '2026-12-22', missed: ['format'] }] });
  assert.deepEqual(s.attempts[0].asked, ['format']);
  assert.deepEqual(s.drafts.e.gaps, []);
});

test('мої промти: зберегти, знайти, видалити, повернути', () => {
  const s = createStore(memory());
  assert.ok(s.addPrompt('Лист', 'Напиши листа Олені', '2026-01-01'));
  assert.ok(s.addPrompt('Бот', 'Виправ код', '2026-01-01'));
  assert.equal(s.addPrompt('Інша назва', 'Виправ код', '2026-01-01'), false);
  assert.deepEqual(s.findPrompts('ОЛЕНІ').map((p) => p.title), ['Лист']);
  const undo = s.deletePrompt(s.findPrompts('лист')[0].id);
  assert.equal(s.findPrompts('').length, 1);
  undo();
  assert.deepEqual(s.findPrompts('').map((p) => p.title), ['Бот', 'Лист']);
});

test('експорт та імпорт повертають ті самі дані, чужі файли відхиляються', () => {
  const s = createStore(memory());
  s.addPrompt('Лист', 'Текст', '2026-01-01');
  s.setDraft('e', { text: 'ч', gaps: ['1'], revealed: true });
  s.addAttempt(at('2026-01-01', { asked: ['goal'], missed: ['goal'] }));
  s.setTheme('dark');
  const { state, exported } = parseImport(exportJson(s.state, '2026-01-02'));
  assert.deepEqual(state, s.state);
  assert.equal(exported, '2026-01-02');
  assert.throws(() => parseImport('{'), /JSON/);
  assert.throws(() => parseImport('[]'), /не з цього/);
  assert.throws(() => parseImport('{"app":"prompt-trainer","version":2}'), /іншою версією/);
  assert.deepEqual(parseImport('{"app":"prompt-trainer","version":1,"prompts":[1,{"text":5}],"attempts":"x","drafts":null}').state, normalize({}));
});

test('офлайн-список містить усі файли додатка', () => {
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const need = ['js', 'css', 'icons'].flatMap((d) => readdirSync(new URL(d, root)).map((f) => `${d}/${f}`));
  for (const f of [...need, 'lessons.json', 'daily.json', 'manifest.webmanifest']) assert.ok(sw.includes(`'${f}'`), f);
  for (const [, f] of sw.matchAll(/'([\w-]+\/[\w.-]+)'/g)) assert.ok(existsSync(new URL(f, root)), f);
});
