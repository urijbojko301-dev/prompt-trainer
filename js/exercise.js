// Вправа, перевірка й підсумок. Однакові для уроків і щоденних завдань.
import { h, rich, show, actions, toast, copyOrShow } from './ui.js';
import { fullPrompt, missedItems, buildAttempt, buildReviewText } from './content.js';
import { localDate, streak, plural } from './stats.js';

const TITLES = {
  gaps: 'Знайди, чого бракує',
  rewrite: 'Перепиши слабкий промт',
  scratch: 'Напиши промт з нуля',
};

// flow описує, звідки прийшла вправа:
// { ex, kind, lessonId, title, base, first, steps, home, homeName, next }
export function createExercise(store, criteria) {
  const tag = (id) => h('span', { class: `tag ${id}` }, criteria.find((c) => c.id === id).name);
  const link = (flow, step) => `#${flow.base}-${step}`;

  function frame(flow, step, body, ...buttons) {
    show(h('div', { class: 'wrap page' },
      h('div', { class: 'top' },
        h('a', { href: flow.home }, flow.homeName),
        h('span', { class: 'soft' }, `${flow.steps[step - 1]}, ${step} з ${flow.steps.length}`)),
      h('div', { class: 'steps', 'aria-hidden': 'true' }, flow.steps.map((_, i) => h('i', { class: i < step ? 'on' : null }))),
      body), actions(buttons));
  }

  const back = (flow, step) => h('a', { class: 'btn', href: step === 1 ? flow.home : link(flow, step - 1) }, 'Назад');

  function choice(ex, key, i, attrs, ...content) {
    return h('label', { class: 'check' },
      h('input', {
        type: 'checkbox', checked: store.draft(ex.id)[key].includes(String(i)),
        onchange: (e) => {
          const rest = store.draft(ex.id)[key].filter((x) => x !== String(i));
          store.setDraft(ex.id, { [key]: e.target.checked ? [...rest, String(i)] : rest });
          attrs.onpick?.();
        },
      }),
      h('span', {}, content));
  }

  function gapResult(gap, picked) {
    const good = Boolean(gap.missing) === picked;
    const verdict = gap.missing
      ? (picked ? 'Так, цього бракує' : 'Не помічено: цього бракує')
      : (picked ? 'Ні, це не прогалина' : 'Так, це не прогалина');
    return h('li', { class: `gap ${good ? 'right' : 'wrong'}` },
      h('strong', {}, gap.text),
      h('div', { class: 'verdict' }, `${good ? '✓' : '✗'} ${verdict}`),
      h('div', {}, gap.why),
      gap.missing && tag(gap.criterion));
  }

  function exerciseStep(flow) {
    const { ex } = flow;
    const step = flow.first;
    const draft = store.draft(ex.id);
    const hunting = ex.type === 'gaps' && !draft.revealed;
    const error = h('p', { class: 'error', role: 'alert', hidden: true },
      hunting ? 'Познач хоча б один пункт.' : 'Спершу напиши свій варіант.');
    const fail = (el) => { error.hidden = false; error.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }); };

    const intro = [
      h('h1', {}, TITLES[ex.type]),
      ex.situation.map((p) => h('p', {}, rich(p))),
      ex.material && [h('h2', {}, ex.material.title), h('div', { class: 'prompt' }, rich(ex.material.text))],
      ex.weakPrompt && [h('h2', {}, ex.type === 'gaps' ? 'Промт' : 'Слабкий промт'), h('div', { class: 'prompt weak' }, rich(ex.weakPrompt))],
    ];

    if (hunting) {
      const reveal = h('button', {
        class: 'btn primary', type: 'button',
        onclick: () => {
          if (!store.draft(ex.id).gaps.length) { fail(); return; }
          store.setDraft(ex.id, { revealed: true });
          exerciseStep(flow);
          document.getElementById('gaps').scrollIntoView();
        },
      }, 'Показати відповіді');
      frame(flow, step, h('div', {}, intro,
        h('h2', {}, 'Чого справді бракує?'),
        h('p', { class: 'soft' }, 'Познач прогалини, які зіпсують відповідь. Є й зайві пункти.'),
        h('div', { class: 'checks' }, ex.gaps.map((g, i) => choice(ex, 'gaps', i, { onpick: () => { error.hidden = true; } }, g.text))),
        error), back(flow, step), reveal);
      return;
    }

    const area = h('textarea', { id: 'answer', placeholder: ex.type === 'gaps' ? 'Твоє доповнення' : 'Твій промт', autocomplete: 'off' });
    area.value = draft.text;
    area.addEventListener('input', () => { store.setDraft(ex.id, { text: area.value }); error.hidden = true; });

    frame(flow, step, h('div', {}, intro,
      ex.type === 'gaps' && [
        h('h2', { id: 'gaps' }, 'Прогалини'),
        h('ul', { class: 'gaps' }, ex.gaps.map((g, i) => gapResult(g, draft.gaps.includes(String(i))))),
      ],
      h('label', { class: 'field', for: 'answer' }, ex.type === 'gaps' ? 'Твоє доповнення' : 'Твій варіант'),
      h('p', { class: 'task' }, ex.task),
      area, error,
      h('p', { class: 'soft after' }, 'Текст зберігається сам.'),
      h('details', {}, h('summary', {}, 'Показати підказку'), h('p', {}, ex.hint)),
      draft.finished && h('button', {
        class: 'btn wide', type: 'button',
        onclick: () => { store.clearDraft(ex.id); exerciseStep(flow); },
      }, 'Почати з чистого аркуша')),
    back(flow, step),
    h('button', {
      class: 'btn primary', type: 'button',
      onclick: () => { if (area.value.trim()) location.hash = link(flow, step + 1); else fail(area); },
    }, 'Перевірити себе'));
  }

  function checkStep(flow) {
    const { ex } = flow;
    const step = flow.first + 1;
    const draft = store.draft(ex.id);
    if (!draft.text.trim()) { location.replace(link(flow, flow.first)); return; }
    const mine = fullPrompt(ex, draft.text);

    frame(flow, step, h('div', {},
      h('h1', {}, 'Перевір себе'),
      h('p', {}, 'Перечитай свій промт і познач лише те, що в ньому справді написано.'),
      h('div', { class: 'prompt after' }, mine),
      h('h2', {}, 'Що є в моєму промті'),
      h('div', { class: 'checks' }, ex.checklist.map((item, i) => choice(ex, 'checked', i, {}, item.text, h('br'), tag(item.criterion)))),
      h('h2', {}, 'Зразкова відповідь'),
      h('div', { class: 'prompt' }, rich(ex.sample)),
      ex.sampleNote && h('p', { class: 'after' }, ex.sampleNote),
      h('h2', {}, 'Друга думка від AI'),
      h('p', {}, 'Скопіюй і встав у будь-який чат з AI. Він поставить оцінки за 5 критеріями й одне питання, але не перепише промт за тебе.'),
      h('button', {
        class: 'btn wide', type: 'button',
        onclick: () => copyOrShow(buildReviewText(ex, criteria, draft.text), 'Скопійовано. Встав у чат з AI'),
      }, 'Скопіювати для перевірки'),
      h('button', {
        class: 'btn wide', type: 'button',
        onclick: () => toast(store.addPrompt(flow.title, mine, localDate()) ? 'Збережено в «Мої промти»' : 'Цей промт уже збережено'),
      }, 'Зберегти в «Мої промти»')),
    back(flow, step),
    h('button', {
      class: 'btn primary', type: 'button',
      onclick: () => {
        const today = localDate();
        store.addAttempt(buildAttempt(ex, flow.kind, flow.lessonId, store.draft(ex.id), today));
        store.setDraft(ex.id, { finished: today });
        location.hash = link(flow, step + 1);
      },
    }, 'Завершити'));
  }

  function doneStep(flow) {
    const { ex } = flow;
    const last = store.state.attempts.filter((a) => a.exerciseId === ex.id).at(-1);
    if (!last) { location.replace(link(flow, 1)); return; }
    const missed = missedItems(ex, last.checked);
    const days = streak(store.state.attempts, localDate());
    show(h('div', { class: 'wrap page' },
      h('h1', {}, flow.kind === 'daily' ? 'Завдання виконано' : 'Урок пройдено'),
      h('p', {}, `У твоєму промті є ${ex.checklist.length - missed.length} з ${ex.checklist.length} пунктів. Серія: ${plural(days, 'день', 'дні', 'днів')}.`),
      missed.length
        ? [h('h2', {}, 'Чого ще бракує'),
          h('ul', { class: 'diffs' }, missed.map((m) => h('li', {}, tag(m.criterion), h('div', {}, m.text)))),
          h('p', { class: 'later' }, 'Допиши це, поки пам\'ятаєш. Текст на місці.')]
        : h('p', {}, 'Усе на місці. Якщо ще не питав AI, повернися до перевірки й скопіюй промт: AI може помітити те, що ти пропустив.')),
    missed.length
      ? actions(h('a', { class: 'btn', href: flow.home }, 'Готово'), h('a', { class: 'btn primary', href: link(flow, flow.first) }, 'Допрацювати промт'))
      : actions(h('a', { class: 'btn', href: link(flow, flow.first + 1) }, 'Назад'), h('a', { class: 'btn primary', href: flow.next.href }, flow.next.name)));
  }

  return { frame, back, link, tag, exerciseStep, checkStep, doneStep };
}
