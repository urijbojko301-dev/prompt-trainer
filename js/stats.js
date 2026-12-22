// Серія днів, щоденне завдання і статистика. Лише обчислення, без екрана.

// Місцева дата, а не UTC: інакше вечірнє заняття потрапило б в інший день.
export function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftDate(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

// Якщо сьогодні ще нічого не зроблено, вчорашня серія досі жива.
export function streak(attempts, today) {
  const days = new Set(attempts.map((a) => a.date));
  let day = days.has(today) ? today : shiftDate(today, -1);
  let count = 0;
  while (days.has(day)) { count += 1; day = shiftDate(day, -1); }
  return count;
}

// Сьогоднішнє завдання: те, що вже зроблене сьогодні, або перше з тих, які робив найменше разів.
export function pickDaily(tasks, attempts, today) {
  const daily = attempts.filter((a) => a.kind === 'daily');
  const doneToday = tasks.find((t) => daily.some((a) => a.exerciseId === t.id && a.date === today));
  if (doneToday) return { task: doneToday, done: true };
  const times = (t) => new Set(daily.filter((a) => a.exerciseId === t.id).map((a) => a.date)).size;
  let best = null;
  for (const t of tasks) if (!best || times(t) < times(best)) best = t;
  return { task: best, done: false };
}

// Рахуємо першу спробу за день: після зразка другу зробити легше, і вона прикрасила б картину.
export function criteriaStats(criteria, attempts) {
  const seen = new Set();
  const first = attempts.filter((a) => {
    const key = `${a.exerciseId} ${a.date}`;
    return !seen.has(key) && seen.add(key);
  });
  return criteria
    .map((c) => {
      const asked = first.filter((a) => a.asked.includes(c.id)).length;
      const missed = first.filter((a) => a.missed.includes(c.id)).length;
      return { ...c, asked, missed, share: asked ? missed / asked : 0 };
    })
    .filter((c) => c.asked)
    .sort((a, b) => b.share - a.share || b.missed - a.missed);
}

// plural(3, 'день', 'дні', 'днів') -> '3 дні'
export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  const word = a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  return `${n} ${word}`;
}
