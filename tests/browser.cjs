// Проходить увесь додаток у справжньому браузері. Запуск: node tests/browser.cjs [папка для знімків] [частина]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '..'), out = process.argv[2];
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f)));
const { lessons } = read('lessons.json'), { tasks } = read('daily.json');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const BASE = '/trainer/'; // як на GitHub Pages: додаток у підпапці
const makeServer = (net = {}) => http.createServer((q, r) => setTimeout(() => {
  const name = q.url.split('?')[0].replace(BASE, '') || 'index.html';
  const f = path.join(root, name);
  if (!q.url.startsWith(BASE) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(net.override?.[name] ?? fs.readFileSync(f));
}, net.delay || 0));
const listen = (s, port = 0) => new Promise((ok) => s.listen(port, () => ok(s.address().port)));

const layout = () => {
  const w = document.documentElement.clientWidth, list = [];
  if (document.documentElement.scrollWidth > w) list.push('сторінка ширша за екран');
  for (const e of document.querySelectorAll('#screen *, #bar *, dialog, dialog *')) {
    if (e.closest('.paper')) continue;
    const b = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (b.width && (b.left < -0.5 || b.right > w + 0.5)) list.push(`${e.tagName}.${e.className} за краєм`);
    if (e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline' && e.clientWidth) list.push(`${e.tagName}.${e.className} не вміщує: ${e.textContent.slice(0, 40)}`);
    if (e.matches('a,button,summary,label.check') && b.width && b.height < 44) list.push(`${e.textContent}: висота ${b.height}`);
    if (e.matches('input[type=text],input[type=search],textarea') && parseFloat(s.fontSize) < 16) list.push(`${e.id}: дрібний шрифт у полі`);
  }
  return list;
};

(async () => {
  const shared = makeServer();
  const url = `http://localhost:${await listen(shared)}${BASE}`;
  const browser = await chromium.launch();

  // part: 'uroky' проходить уроки, промти й імпорт, 'den' проходить 21 щоденне завдання
  async function walk(scheme, width, part) {
    const ctx = await browser.newContext({ viewport: { width, height: 667 }, colorScheme: scheme, hasTouch: true, acceptDownloads: true });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = [];
    ctx.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
    ctx.on('weberror', (e) => errors.push(String(e.error())));
    ctx.on('response', (r) => r.status() >= 400 && errors.push(r.url()));
    let page = await ctx.newPage();
    await page.clock.install({ time: new Date(2026, 2, 28, 21, 0) });
    const shot = async (name) => {
      assert.deepEqual(await page.evaluate(layout), [], `${scheme} ${width} ${name}`);
      if (out) await page.screenshot({ path: `${out}/${scheme}-${width}-${name}.png`, fullPage: true });
    };
    const main = () => page.click('.actions .primary');

    // Одна вправа від початку до кінця
    async function doExercise(ex, name) {
      await page.waitForSelector('.actions .primary');
      if (ex.type === 'gaps') {
        await main(); assert.ok(await page.isVisible('.error'), 'без вибору не пускає');
        for (const [i, g] of ex.gaps.entries()) if (g.missing) await page.click(`.check >> nth=${i}`);
        await shot(`${name}-a`);
        await main(); await page.waitForSelector('.gaps');
        assert.equal(await page.locator('.gap.wrong').count(), 0);
      }
      await main(); assert.ok(await page.isVisible('.error'), 'порожню відповідь не пропускає');
      await page.click('summary');
      await page.fill('#answer', `Моя відповідь на ${ex.id}\nдругий рядок`);
      await shot(`${name}-b`);
      await main(); await page.waitForSelector('text=Перевір себе >> visible=true');
      for (let i = 1; i < ex.checklist.length; i++) await page.click(`.checks .check >> nth=${i}`);
      await page.click('text=Скопіювати для перевірки'); await page.waitForSelector('#toast.show');
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      assert.ok(clip.includes(`Моя відповідь на ${ex.id}`) && clip.includes(ex.task));
      await shot(`${name}-c`);
      await main(); await page.waitForSelector(`text=є ${ex.checklist.length - 1} з ${ex.checklist.length}`);
      await shot(`${name}-d`);
    }

    async function finish() { assert.deepEqual(errors, []); await ctx.close(); console.log('ok', part, scheme, width); }

    await page.goto(url); await page.waitForSelector('.card'); await shot('uroky-start');
    for (const t of ['Щодня', 'Мої промти', 'Прогрес']) { await page.click(`.tabs >> text=${t}`); await shot(`pusto-${t}`); }
    await page.click('.tabs >> text=Уроки');
    if (part === 'den') {
    // Щоденні завдання: 21 день поспіль, через переведення годинника
    for (const [i, t] of tasks.entries()) {
      await page.click('.tabs >> text=Щодня'); await page.waitForSelector('.today');
      assert.equal(await page.textContent('.today strong'), t.title);
      await page.click('text=Почати'); await doExercise(t, `den-${i + 1}`);
      await page.click('.actions >> text=Готово'); await page.waitForSelector('.week');
      assert.match(await page.textContent('h1'), new RegExp(`^${i + 1} `)); if (i === 4) await shot('seriia');
      await page.clock.setSystemTime(new Date(2026, 2, 29 + i, 7, 30)); await page.click('.tabs >> text=Уроки');
    }
    // Коло почалося знову: чистий аркуш, а серія жива
    await page.click('.tabs >> text=Щодня'); await page.waitForSelector('.today'); assert.equal(await page.textContent('.today strong'), tasks[0].title);
    await page.click('text=Почати'); await page.waitForSelector('.checks'); assert.equal(await page.locator('.gaps').count(), 0); await page.goBack(); await page.waitForSelector('.today');
    await page.clock.setSystemTime(new Date(2026, 3, 20)); await page.click('.tabs >> text=Уроки'); await page.waitForSelector('.card'); await page.click('.tabs >> text=Щодня'); await page.waitForSelector('.week');
    assert.equal(await page.textContent('h1'), 'Почни серію', 'пропущений день обриває серію');

      return finish();
    }

    // 12 уроків підряд, без перезавантаження
    for (const [i, l] of lessons.entries()) {
      await page.click('.hero .btn'); await page.waitForSelector('.lead');
      assert.equal(await page.textContent('h1'), l.title); await shot(`urok-${i + 1}-1`);
      await main(); await page.waitForSelector('.diffs'); await shot(`urok-${i + 1}-2`);
      await main(); await doExercise(l.exercise, `urok-${i + 1}-3`);
      await page.click('.actions >> text=Готово'); await page.waitForSelector('.card');
    }
    assert.equal(await page.locator('.card.finished').count(), 12); await shot('uroky-kinets');

    // Мої промти
    await page.goto(`${url}#urok-kontekst-4`); await page.click('text=Зберегти в «Мої промти»');
    await page.click('text=Зберегти в «Мої промти»'); await page.waitForSelector('text=уже збережено');
    await page.goto(`${url}#prompty`); await page.click('text=Додати промт'); await page.waitForSelector('#text'); await shot('novyi');
    await page.click('text=Зберегти'); assert.ok(await page.isVisible('.error'));
    await page.fill('#text', `Склади план <b>тренувань</b> ${'довгеслово'.repeat(12)}`); await page.reload();
    assert.match(await page.inputValue('#text'), /^Склади план/, 'чернетка на місці');
    await page.click('text=Зберегти'); await page.waitForSelector('.saved'); await shot('prompty');
    assert.equal(await page.locator('.saved').count(), 2); assert.equal(await page.locator('.saved b').count(), 0);
    await page.fill('#search', 'ТРЕНУВ'); assert.equal(await page.locator('.saved').count(), 1);
    await page.click('.saved summary'); await shot('prompty-vidkryto');
    await page.click('.saved >> text=Скопіювати');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Склади план/);
    await page.click('.saved >> text=Видалити'); await page.waitForSelector('text=Нічого не знайдено');
    await page.click('text=Повернути'); await page.waitForSelector('.saved');
    await page.fill('#search', 'ййй'); await shot('prompty-nemaie');

    // Експорт, імпорт, перезапуск
    await page.goto(`${url}#prohres`); await page.click('text=Темна'); await shot('prohres');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=Експорт')]);
    const file = path.join(require('os').tmpdir(), `trainer-export-${scheme}-${width}.json`); await download.saveAs(file);
    assert.match(download.suggestedFilename(), /^prompty-2026-03-28\.json$/);
    const before = await page.evaluate(() => localStorage.getItem('prompt-trainer'));
    await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('text=Пройдено 0 з 12');
    await page.setInputFiles('#import', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await page.waitForSelector('text=не з цього тренажера'); await shot('import-chuzhyi'); await page.click('text=Закрити');
    await page.setInputFiles('#import', file); await page.waitForSelector('dialog'); await shot('import');
    await page.click('text=Скасувати'); assert.ok(await page.isVisible('text=Пройдено 0 з 12'));
    await page.setInputFiles('#import', file); await page.click('dialog >> text=Замінити >> nth=-1');
    await page.waitForSelector('text=Пройдено 12 з 12');
    assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('prompt-trainer'))), JSON.parse(before), 'імпорт повернув усе');
    await page.close(); page = await ctx.newPage(); await page.goto(`${url}#prohres`);
    await page.waitForSelector('text=Пройдено 12 з 12');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'dark');
    await finish();
  }

  // Окремий сервер, який можна вимкнути, зіпсувати й сповільнити
  async function offline() {
  const net = {}; let server = makeServer(net);
  const port = await listen(server), url = `http://localhost:${port}${BASE}`;
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const errors = []; ctx.on('weberror', (e) => errors.push(String(e.error())));
  let page = await ctx.newPage();
  await page.goto(url); await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
  await page.close();
  await new Promise((r) => { server.close(r); server.closeAllConnections(); });
  await ctx.setOffline(true);
  page = await ctx.newPage(); await page.goto(url); await page.waitForSelector('.card');
  assert.equal(await page.locator('.card').count(), 12);
  assert.ok(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('800 32px Onest', 'Ж'))));
  await page.click('.hero .btn'); await page.waitForSelector('.lead'); await page.click('.tabs, .actions .primary');
  await page.goto(`${url}#shchodnia`); await page.waitForSelector('.today'); console.log('ok офлайн');

  // Новий урок у JSON з'являється без зміни коду
  await ctx.setOffline(false); server = makeServer(net); await listen(server, port);
  const extra = read('lessons.json');
  extra.lessons.push({ ...extra.lessons[0], id: 'mii-urok', title: 'Мій урок', exercise: { ...extra.lessons[0].exercise, id: 'moia-vprava' } });
  net.override = { 'lessons.json': JSON.stringify(extra) };
  await page.goto(url); await page.reload(); await page.waitForSelector('.card >> text=Мій урок'); console.log('ok новий урок');
  // Помилка в JSON: зрозуміле пояснення, а офлайн лишається остання робоча копія
  net.override = { 'lessons.json': '{"criteria": [,' };
  await page.reload(); await page.waitForSelector('text=У lessons.json помилка запису');
  await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.card >> text=Мій урок'); console.log('ok помилка в JSON');
  // Дуже повільна мережа: беремо збережене
  await ctx.setOffline(false); net.override = {}; net.delay = 20000; const t0 = Date.now();
  await page.goto('about:blank'); await page.goto(url, { waitUntil: 'commit' }); await page.waitForSelector('.card'); const took = Date.now() - t0;
  assert.ok(took < 5000, `повільна мережа: ${took} мс`); console.log('ok повільна мережа', took, 'мс');
  assert.deepEqual(errors, []);
  await ctx.close(); server.closeAllConnections(); server.close();
  }

  const only = process.argv[3]; // необов'язково: офлайн, uroky або den
  const jobs = [['офлайн', offline], ...[['light', 375], ['dark', 375], ['light', 320]].flatMap(([s, w]) => ['uroky', 'den'].map((part) => [part, () => walk(s, w, part)]))];
  await Promise.all(jobs.filter(([name]) => !only || name === only).map(([, run]) => run()));
  await browser.close(); shared.closeAllConnections(); shared.close();
})().catch((e) => { console.error(e); process.exit(1); });
