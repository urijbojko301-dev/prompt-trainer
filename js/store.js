// Усі дані користувача. Живуть лише в localStorage цього телефона.
export const KEY = 'prompt-trainer';
const APP = 'prompt-trainer';

const text = (v) => (typeof v === 'string' ? v : '');
const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const objects = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const EMPTY_DRAFT = { text: '', checked: [], gaps: [], revealed: false, finished: '' };

function cleanDraft(d) {
  return { text: text(d?.text), checked: texts(d?.checked), gaps: texts(d?.gaps), revealed: d?.revealed === true, finished: text(d?.finished) };
}

// Приводить будь-які збережені або імпортовані дані до правильного вигляду.
export function normalize(raw) {
  const theme = raw?.settings?.theme;
  return {
    version: 1,
    settings: { theme: ['light', 'dark'].includes(theme) ? theme : 'auto' },
    drafts: Object.fromEntries(Object.entries(raw?.drafts && typeof raw.drafts === 'object' ? raw.drafts : {})
      .map(([id, d]) => [id, cleanDraft(d)])),
    attempts: objects(raw?.attempts)
      .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && text(a.exerciseId))
      .map((a) => ({
        kind: a.kind === 'daily' ? 'daily' : 'lesson',
        lessonId: text(a.lessonId), exerciseId: a.exerciseId, date: a.date, text: text(a.text),
        checked: texts(a.checked), asked: texts(a.asked?.length ? a.asked : a.missed), missed: texts(a.missed),
      })),
    prompts: objects(raw?.prompts)
      .filter((p) => text(p.text).trim())
      .map((p, i) => ({ id: text(p.id) || `import-${i}`, title: text(p.title) || 'Без назви', text: p.text, date: text(p.date) })),
  };
}

export function exportJson(state, date) {
  return JSON.stringify({ app: APP, exported: date, ...state }, null, 2);
}

export function parseImport(json) {
  let raw;
  try { raw = JSON.parse(json); } catch { throw new Error('Це не файл JSON або його пошкоджено.'); }
  if (raw?.app !== APP) throw new Error('Це файл не з цього тренажера.');
  if (raw.version !== 1) throw new Error('Файл створено іншою версією тренажера.');
  return { state: normalize(raw), exported: text(raw.exported) };
}

export function createStore(storage) {
  let state = normalize({});
  let persistent = true;

  try {
    const raw = storage.getItem(KEY);
    if (raw) {
      try { state = normalize(JSON.parse(raw)); }
      catch { storage.setItem(`${KEY}-broken`, raw); } // не губимо пошкоджені дані
    }
  } catch { persistent = false; }

  function save() {
    try { storage.setItem(KEY, JSON.stringify(state)); persistent = true; }
    catch { persistent = false; }
  }

  return {
    get state() { return state; },
    get persistent() { return persistent; },
    replaceAll(next) { state = next; save(); },
    setTheme(theme) { state.settings.theme = theme; save(); },

    draft(id) { return state.drafts[id] || { ...EMPTY_DRAFT }; },
    setDraft(id, changes) { state.drafts[id] = { ...this.draft(id), ...changes }; save(); },
    clearDraft(id) { delete state.drafts[id]; save(); },

    addAttempt(attempt) { state.attempts.push(attempt); save(); },
    isLessonDone(id) { return state.attempts.some((a) => a.kind === 'lesson' && a.lessonId === id); },

    addPrompt(title, body, date) {
      if (state.prompts.some((p) => p.text === body)) return false;
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      state.prompts.unshift({ id, title, text: body, date });
      save();
      return true;
    },
    deletePrompt(id) {
      const index = state.prompts.findIndex((p) => p.id === id);
      const [prompt] = state.prompts.splice(index, 1);
      save();
      return () => { state.prompts.splice(index, 0, prompt); save(); }; // повернути назад
    },
    findPrompts(query) {
      const q = query.trim().toLocaleLowerCase('uk');
      return state.prompts.filter((p) => `${p.title}\n${p.text}`.toLocaleLowerCase('uk').includes(q));
    },
  };
}
