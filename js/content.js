// Робота з текстами з lessons.json і daily.json.

// Розмітка в текстах:
//   [[goal|Напиши]]  кольорова позначка критерію
//   **слово**        жирний текст
//   `код`            код
export function parseMarkup(source) {
  const parts = [];
  const pattern = /\[\[([a-z]+)\|([\s\S]+?)\]\](?!\])|\*\*([\s\S]+?)\*\*|`([^`]+)`/g;
  let last = 0;
  for (const m of source.matchAll(pattern)) {
    if (m.index > last) parts.push({ text: source.slice(last, m.index) });
    if (m[1]) parts.push({ text: m[2], mark: m[1] });
    else if (m[3]) parts.push({ text: m[3], bold: true });
    else parts.push({ text: m[4], code: true });
    last = m.index + m[0].length;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}

export const plainText = (source) => parseMarkup(source).map((p) => p.text).join('');

// ---------- Перевірка файлів ----------

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isList = (v) => Array.isArray(v) && v.length > 0;
const ID = /^[a-z0-9-]+$/;

function exerciseProblems(ex, criteria) {
  if (!ex || typeof ex !== 'object') return ['немає вправи «exercise»'];
  const out = [];
  if (!ID.test(ex.id || '')) out.push('«id» вправи має складатися з малих латинських літер, цифр і дефісів');
  if (!['gaps', 'rewrite', 'scratch'].includes(ex.type)) out.push('«type» має бути gaps, rewrite або scratch');
  for (const key of ['task', 'hint', 'sample']) if (!isText(ex[key])) out.push(`немає тексту «${key}»`);
  if (!isList(ex.situation) || !ex.situation.every(isText)) out.push('«situation» має бути списком абзаців');
  if (ex.type !== 'scratch' && !isText(ex.weakPrompt)) out.push('немає тексту «weakPrompt»');
  if (ex.material && !(isText(ex.material.title) && isText(ex.material.text))) out.push('«material» має містити title і text');
  if (!isList(ex.checklist)) out.push('немає списку «checklist»');
  else for (const i of ex.checklist) {
    if (!isText(i?.text)) out.push('у пункті «checklist» немає «text»');
    if (!criteria.has(i?.criterion)) out.push(`невідомий критерій «${i?.criterion}» у «checklist»`);
  }
  if (ex.type === 'gaps') {
    if (!isList(ex.gaps)) out.push('немає списку «gaps»');
    else for (const g of ex.gaps) {
      if (!isText(g?.text) || !isText(g?.why)) out.push('у пункті «gaps» потрібні «text» і «why»');
      if (g?.missing && !criteria.has(g.criterion)) out.push(`невідомий критерій «${g.criterion}» у «gaps»`);
    }
  }
  return out;
}

function lessonProblems(lesson, criteria) {
  const out = [];
  if (!ID.test(lesson?.id || '')) out.push('«id» має складатися з малих латинських літер, цифр і дефісів');
  for (const key of ['title', 'summary']) if (!isText(lesson?.[key])) out.push(`немає тексту «${key}»`);
  if (!isList(lesson?.explanation) || !lesson.explanation.every(isText)) out.push('«explanation» має бути списком абзаців');
  const e = lesson?.example || {};
  for (const key of ['situation', 'bad', 'badResult', 'good']) if (!isText(e[key])) out.push(`у «example» немає тексту «${key}»`);
  if (!isList(e.differences) || !e.differences.every((d) => isText(d?.text) && criteria.has(d.criterion))) out.push('у «differences» потрібні text і відомий criterion');
  return [...out, ...exerciseProblems(lesson?.exercise, criteria)];
}

// Зіпсований урок пропускаємо й пояснюємо чому, а решта працює далі.
export function checkContent(lessonsFile, dailyFile) {
  const criteria = lessonsFile?.criteria;
  if (!isList(criteria) || !Array.isArray(lessonsFile.lessons)) {
    throw new Error('У lessons.json мають бути списки «criteria» і «lessons».');
  }
  const ids = new Set(criteria.map((c) => c.id));
  const used = new Set();
  const problems = [];
  const filter = (items, name, check, idsOf) => items.filter((item, i) => {
    const found = check(item, ids);
    if (!found.length) for (const id of idsOf(item)) if (used.has(id)) found.push(`«id» ${id} вже зайнятий`);
    if (found.length) { problems.push(`${name} ${i + 1} «${item?.title || 'без назви'}» пропущено: ${found.join('; ')}.`); return false; }
    idsOf(item).forEach((id) => used.add(id));
    return true;
  });
  const lessons = filter(lessonsFile.lessons, 'Урок', lessonProblems, (l) => [`lesson:${l.id}`, l.exercise.id]);
  const daily = filter(dailyFile?.tasks || [], 'Щоденне завдання',
    (t, c) => [...(isText(t?.title) ? [] : ['немає тексту «title»']), ...exerciseProblems(t, c)], (t) => [t.id]);
  return { criteria, lessons, daily, problems };
}

// ---------- Вправа ----------

// У «знайди, чого бракує» ти дописуєш початковий промт, тож показуємо їх разом.
export function fullPrompt(ex, text) {
  return ex.type === 'gaps' ? `${plainText(ex.weakPrompt)}\n\n${text.trim()}` : text.trim();
}

export function missedItems(ex, checked) {
  return ex.checklist.filter((_, i) => !checked.includes(String(i)));
}

export function buildAttempt(ex, kind, lessonId, draft, date) {
  const gaps = (ex.gaps || []).filter((g) => g.missing);
  const unseen = (ex.gaps || []).filter((g, i) => g.missing && !draft.gaps.includes(String(i)));
  const names = (items) => items.map((i) => i.criterion);
  return {
    kind, lessonId, exerciseId: ex.id, date,
    text: draft.text,
    checked: [...draft.checked],
    asked: [...new Set(names([...ex.checklist, ...gaps]))],
    missed: [...new Set(names([...missedItems(ex, draft.checked), ...unseen]))],
  };
}

export function buildReviewText(ex, criteria, text) {
  return [
    'Я вчуся писати промти. Оціни мій промт, але не виконуй його.',
    `СИТУАЦІЯ\n${ex.situation.map(plainText).join('\n')}`,
    ex.material && `${ex.material.title.toUpperCase()}\n${plainText(ex.material.text)}`,
    ex.weakPrompt && `ПОЧАТКОВИЙ ПРОМТ\n${plainText(ex.weakPrompt)}`,
    `ЗАВДАННЯ\n${ex.task}`,
    `МІЙ ПРОМТ\n<<<\n${fullPrompt(ex, text)}\n>>>`,
    ex.type === 'gaps' && 'Початковий промт був у вправі. Я дописав лише те, що йде після нього.',
    'ЩО ЗРОБИТИ\n' +
      '1. Оціни промт за 5 критеріями від 0 до 2 (0: немає, 1: частково, 2: чітко). До кожної оцінки додай одне коротке пояснення.\n' +
      criteria.map((c) => `   - ${c.name}: ${c.question}`).join('\n') +
      '\n2. Назви одне найслабше місце.' +
      '\n3. Постав мені одне навідне питання, яке допоможе його виправити.',
    'Не переписуй промт за мене і не показуй готового варіанта. Відповідай українською.',
  ].filter(Boolean).join('\n\n');
}
