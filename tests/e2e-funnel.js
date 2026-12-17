// Usage: npm i playwright-core (once, anywhere on NODE_PATH), then from the repo root: node tests/e2e-funnel.js .
// Uses the installed Microsoft Edge. Production is never contacted: see the routing below.
// End-to-end tests for the quiz funnel. Production is never contacted:
// every request to https://quiz.parentingadultstoday.com/ is answered from the local repo (so the page runs its
// live code paths), every other host is answered by a mock or aborted, and each one is recorded.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const REPO = process.argv[2];
const SHOTS = path.join(require('os').tmpdir(), 'pact-quiz-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const ORIGIN = 'https://quiz.parentingadultstoday.com';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css' };

// Any short MP4 makes the video paths testable (e.g. one of the public member videos). Without it those checks are skipped.
const SAMPLE = process.env.SAMPLE_MP4 && fs.existsSync(process.env.SAMPLE_MP4) ? fs.readFileSync(process.env.SAMPLE_MP4) : null;
const results = [];
function check(name, cond, detail) { results.push({ name, ok: !!cond, detail: cond ? '' : (detail || '') }); }

const FBQ_STUB = `(function(){var f=window.fbq;if(!f)return;function rec(a){try{window.__rec('fbq',JSON.parse(JSON.stringify(Array.from(a))))}catch(e){}}
(f.queue||[]).forEach(rec);f.queue=[];f.callMethod=function(){rec(arguments)};})();`;
const GTAG_STUB = `(function(){var d=window.dataLayer||[];function rec(a){try{window.__rec('gtag',JSON.parse(JSON.stringify(Array.from(a))))}catch(e){}}
d.forEach(rec);d.push=function(a){rec(a);return 0};})();`;

async function newContext(browser, opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 } }, opts.device || {}));
  const log = { fbq: [], gtag: [], api: [], external: [], unexpected: [] };
  ctx.log = log;
  ctx.mock = Object.assign({ lead: 200, apply: 200, result: 404, appt: null, video: false }, opts.mock || {});
  await ctx.exposeBinding('__rec', (_src, kind, data) => { log[kind].push(data); });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    if (url.origin === ORIGIN) {
      let p = decodeURIComponent(url.pathname); if (p === '/') p = '/index.html';
      const f = path.join(REPO, p);
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
      return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
    }
    log.external.push(req.method() + ' ' + url.host + url.pathname);
    if (url.host === 'connect.facebook.net') return route.fulfill({ status: 200, contentType: 'application/javascript', body: FBQ_STUB });
    if (url.host === 'www.googletagmanager.com') return route.fulfill({ status: 200, contentType: 'application/javascript', body: GTAG_STUB });
    if (url.host.endsWith('hyros.com') || url.host === 'app.callix.io' || url.host === 'link.msgsndr.com') return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    if (url.host === 'pact-funnel-api.alex-f42.workers.dev') {
      const body = req.postData();
      log.api.push({ method: req.method(), path: url.pathname, query: url.search, body });
      const m = ctx.mock;
      if (url.pathname === '/quiz-lead') return route.fulfill({ status: typeof m.lead === 'function' ? m.lead() : m.lead, contentType: 'application/json', body: '{}' });
      if (url.pathname === '/apply') return route.fulfill({ status: m.apply, contentType: 'application/json', body: '{}' });
      if (url.pathname === '/quiz-result') return route.fulfill({ status: m.result, contentType: 'application/json', body: '{}' });
      if (url.pathname === '/quiz-appt') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(m.appt || {}) });
      if (url.pathname === '/pv') return route.fulfill({ status: 204, body: '' });
      if (url.pathname.startsWith('/watch/')) return m.video && SAMPLE ? route.fulfill({ status: 200, contentType: 'video/mp4', body: SAMPLE }) : route.fulfill({ status: 404, body: '' }); // 404 = video unavailable → fallback path
      log.unexpected.push(req.url());
      return route.fulfill({ status: 404, body: '' });
    }
    if (url.host === 'api.leadconnectorhq.com') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body><h1>MOCK CALENDAR</h1></body></html>' });
    if (url.host.endsWith('filesafe.space') && url.pathname.endsWith('.mp4') && ctx.mock.video && SAMPLE) return route.fulfill({ status: 200, contentType: 'video/mp4', body: SAMPLE });
    if (/fonts\.(googleapis|gstatic)\.com|leadconnectorhq\.com|filesafe\.space/.test(url.host)) return route.abort();
    log.unexpected.push(req.url());
    return route.abort();
  });
  return ctx;
}

// Answers by question title (substring) → option text (substring) or array for tick-all questions.
async function answer(page, plan, opts = {}) {
  for (let guard = 0; guard < 20; guard++) {
    if (await page.locator('#gate:not([hidden])').count()) return;
    if (await page.locator('#calc:not([hidden])').count()) { await page.waitForSelector('#gate:not([hidden])', { timeout: 6000 }); return; }
    const next = page.locator('#q-next');
    if (await next.count()) { await next.click(); continue; }
    const title = (await page.locator('#q-title').innerText()).replace(/^Question \d+ of \d+\.\s*/, '');
    const key = Object.keys(plan).find(k => title.includes(k));
    if (!key) throw new Error('no answer planned for: ' + title);
    const val = plan[key];
    if (Array.isArray(val)) {
      for (const v of val) await page.locator('label.opt', { hasText: v }).first().click();
      await page.locator('#q-cont').click();
    } else if (opts.keyboard) {
      const b = page.locator('button.opt', { hasText: val }).first();
      await b.focus(); await page.keyboard.press('Enter');
    } else {
      await page.locator('button.opt', { hasText: val }).first().click();
    }
    await page.waitForFunction((t) => { const e = document.getElementById('q-title'); return !e || !e.innerText.includes(t) || !document.getElementById('gate').hidden || !document.getElementById('calc').hidden; }, title.slice(0, 40), { timeout: 4000 });
  }
  throw new Error('quiz did not finish');
}

const BASE_E = { 'Who are you': 'My son', 'Where do things stand': 'stopped talking', 'How did the distance': 'no fight', 'Have you heard': ['None of these'],
  'How long since': '1 to 3 years', 'When you send': 'read late', 'Does anything': ['Nothing gets through'], 'already tried': ['A long letter'],
  'Quick check': 'Two', 'part of your situation': ['None of these'], 'mean the most': 'Hearing' };
const BASE_S = { 'Who are you': 'My daughter', 'Where do things stand': 'still talk', 'How did things start': 'no fight', 'Have you heard': ['None of these'],
  'How long has it felt': 'Under 6 months', 'already tried': ['Nothing yet'], 'Quick check': 'All three', 'part of your situation': ['None of these'], 'mean the most': 'Talking without' };
const START_TEXT = { fade: 'no fight', rupture: 'one event', rewrite: 'childhood I don', household: 'met h', shielded: 'named something', standoff: 'falling-out', unsure: 'not sure' };

async function gate(page, first = 'Pat', email = 'pat@example.com') {
  await page.fill('#g-fname', first); await page.fill('#g-email', email); await page.fill('#g-phone', '(555) 234-5678');
  await Promise.all([page.waitForURL(/call-.*\.html/, { timeout: 10000 }), page.click('#g-btn')]);
  await page.waitForSelector('#qr:not([hidden])');
}
const fbqEvents = (log, name) => log.fbq.filter(a => a[0] === 'track' && a[1] === name);
const fbqCustom = (log, name) => log.fbq.filter(a => a[0] === 'trackCustom' && a[1] === name);
const beacons = (log, name) => log.api.filter(a => a.path === '/pv' && a.body === name);
// The reader's way in: the video is unavailable in these mocks, so reaching the end of the report shows the button.
async function unlockByReading(page) {
  await page.locator('#report-end').scrollIntoViewIfNeeded();
  await page.waitForSelector('#read-done:not([hidden])', { timeout: 5000 });
  await page.click('#read-done');
  await page.waitForSelector('#cta-top:not([hidden])');
}
const hiddenSales = async (page) => ({
  ctaTop: await page.locator('#cta-top').isVisible(), after: await page.locator('#after').isVisible(),
  books: await page.locator('.js-book:visible, #cb-start:visible').count(), stories: await page.locator('.vt:visible, .rev:visible').count(),
  money: await page.locator('#appform').isVisible(), pin: await page.locator('#pin').isVisible(),
});

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

  // 1. Every pattern, estranged track, desktop
  for (const [k, slug] of [['fade', 'slow-fade'], ['rupture', 'rupture'], ['rewrite', 'rewrite'], ['household', 'new-household'], ['shielded', 'shielded-door'], ['standoff', 'standoff']]) {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/?utm_source=fb&utm_campaign=t1');
    const plan = Object.assign({}, BASE_E, { 'How did the distance': START_TEXT[k] });
    await answer(page, plan);
    const gt = await page.locator('#g-title').innerText();
    check(`[${k}] gate previews the pattern`, gt.toLowerCase().includes(slug.replace('-', ' ').replace('slow fade', 'slow fade')) || gt.includes('pattern'), gt);
    if (k === 'rupture') await page.screenshot({ path: path.join(SHOTS, 'desktop-gate.png'), fullPage: true });
    await gate(page);
    check(`[${k}] lands on call-${slug}.html with utm carried`, page.url().includes(`call-${slug}.html`) && page.url().includes('utm_campaign=t1'), page.url());
    const line = await page.locator('#qr-line').innerText();
    check(`[${k}] result line names the pattern`, /pattern/.test(line) && line.startsWith('Pat,'), line);
    const why = await page.locator('#qr-why').innerText();
    check(`[${k}] why-this-fits line shown`, why.startsWith('Why this fits'), why);
    const first = await page.locator('#qr-first').innerText();
    const expectFirst = k === 'shielded' ? 'honor the distance' : 'don’t reach out yet'; // stopped talking: capped at 49, Running Low
    check(`[${k}] first instruction fits (${expectFirst})`, first.includes(expectFirst), first);
    check(`[${k}] silence section shown`, await page.locator('#qr-silname').innerText() !== '', '');
    check(`[${k}] care note ${k === 'shielded' ? 'shown' : 'hidden'}`, (await page.locator('#qr-care').isVisible()) === (k === 'shielded'));
    const leads = ctx.log.api.filter(a => a.path === '/quiz-lead');
    check(`[${k}] one lead POST`, leads.length === 1, leads.length);
    const pl = leads[0] && JSON.parse(leads[0].body);
    check(`[${k}] lead payload shape unchanged`, pl && pl.first_name === 'Pat' && pl.email === 'pat@example.com' && pl.pattern && pl.fields && pl.fields['Quiz Pattern'] && pl.utm.utm_campaign === 't1' && pl.r && pl.hook, leads[0] && leads[0].body.slice(0, 200));
    const lead = fbqEvents(ctx.log, 'Lead');
    check(`[${k}] Meta Lead fired once with eventID = r`, lead.length === 1 && lead[0][3] && lead[0][3].eventID === pl.r, JSON.stringify(lead));
    check(`[${k}] QuizStart fired once`, ctx.log.fbq.filter(a => a[0] === 'trackCustom' && a[1] === 'QuizStart').length === 1);
    check(`[${k}] result video requested for the pattern`, ctx.log.api.some(a => a.path.startsWith('/watch/quiz/') && a.path.includes({ fade: 'FADE', rupture: 'RUP', rewrite: 'REW', household: 'NH', shielded: 'SD', standoff: 'SO' }[k] + '-PROT-')), JSON.stringify(ctx.log.api.map(a => a.path)));
    const hs = await hiddenSales(page);
    check(`[${k}] before the reveal: no booking buttons, call box, money question, stories or pinned button`, !hs.ctaTop && !hs.after && hs.books === 0 && hs.stories === 0 && !hs.money && !hs.pin, JSON.stringify(hs));
    check(`[${k}] video unavailable → message pointing to the written report`, await page.locator('#vsl-err').isVisible());
    const repTop = await page.evaluate(() => { document.getElementById('report-end').scrollIntoView(); return document.getElementById('report-card').getBoundingClientRect().top; });
    await unlockByReading(page);
    const repTop2 = await page.evaluate(() => document.getElementById('report-card').getBoundingClientRect().top);
    check(`[${k}] reveal while reading: the report does not move on screen`, Math.abs(repTop2 - repTop) < 2, repTop + ' → ' + repTop2);
    check(`[${k}] after the reveal: call box under the video, stories, method and FAQ shown`, (await page.locator('#cb-start').isVisible()) && (await page.locator('#after').isVisible()) && (await page.locator('.vt').count()) === 6);
    check(`[${k}] after the reveal: booking button replaces Play / Start over right under the video`, (await page.locator('#qv-book .btn').isVisible()) && !(await page.locator('.qv-ctrl').isVisible()) && !(await page.locator('#vsl-alt').isVisible()));
    if (k === 'rupture') {
      await page.locator('#qv-book .btn').click();
      await page.waitForTimeout(400);
      const bc = fbqCustom(ctx.log, 'BookingClick');
      check(`[${k}] the button under the video opens the money question (BookingClick where=under-video)`, (await page.locator('#appform').isVisible()) && bc.length === 1 && bc[0][2].where === 'under-video', JSON.stringify(bc));
    }
    const rv = fbqCustom(ctx.log, 'BookingReveal');
    check(`[${k}] BookingReveal once (via fallback) + reveal beacon`, rv.length === 1 && rv[0][2].via === 'fallback' && beacons(ctx.log, 'quiz-reveal').length === 1, JSON.stringify(rv));
    check(`[${k}] QuizComplete once`, fbqCustom(ctx.log, 'QuizComplete').length === 1);
    if (k === 'fade') {
      const steps = ctx.log.api.filter(a => a.path === '/pv' && /^quiz-(q-|gate-view)/.test(a.body)).map(a => a.body);
      const want = ['quiz-q-who', 'quiz-q-contact', 'quiz-q-e-start', 'quiz-q-e-heard', 'quiz-q-e-duration', 'quiz-q-e-messages', 'quiz-q-e-leaks', 'quiz-q-e-tried', 'quiz-q-e-note', 'quiz-q-e-portrait', 'quiz-q-e-situation', 'quiz-q-e-goal', 'quiz-gate-view'];
      check('[steps] estranged path: every question counted once, in order, then the email form', JSON.stringify(steps) === JSON.stringify(want), steps.join(','));
      const qs = fbqCustom(ctx.log, 'QuizStep');
      check('[steps] Meta QuizStep once per step, with question number and path', qs.length === 13 && qs[2][2].step === 'e-start' && qs[2][2].number === 3 && qs[2][2].of === 11 && qs[2][2].track === 'estranged', JSON.stringify(qs[2]));
    }
    check(`[${k}] no unexpected external requests`, ctx.log.unexpected.length === 0, ctx.log.unexpected.join(', '));
    if (k === 'rupture') await page.screenshot({ path: path.join(SHOTS, 'desktop-result-rupture.png'), fullPage: false });
    await ctx.close();
  }

  // 2. Strained track on a phone
  {
    const ctx = await newContext(browser, { device: PHONE }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await page.screenshot({ path: path.join(SHOTS, 'phone-q1.png') });
    const titles = [];
    page.on('console', () => {});
    const plan = Object.assign({}, BASE_S);
    // record the question count shown after Q2
    await page.locator('button.opt', { hasText: 'My daughter' }).click();
    await page.waitForFunction(() => document.getElementById('q-title').innerText.includes('Where do things'));
    await page.locator('button.opt', { hasText: 'still talk' }).click();
    await page.waitForFunction(() => document.getElementById('q-title').innerText.includes('How did things start'));
    const count = await page.locator('#qcount').innerText();
    check('[strained] 9 questions on this path', count === 'Question 3 of 9', count);
    await page.screenshot({ path: path.join(SHOTS, 'phone-q3-strained.png') });
    await answer(page, plan);
    const items = await page.locator('#g-list').innerText();
    check('[strained] gate promises the still-talking first step, not a silence', items.includes('still talk') && !items.includes('silence'), items);
    await page.screenshot({ path: path.join(SHOTS, 'phone-gate.png'), fullPage: true });
    await gate(page, 'Ann', 'ann@example.com');
    const pl = JSON.parse(ctx.log.api.find(a => a.path === '/quiz-lead').body);
    const ssteps = ctx.log.api.filter(a => a.path === '/pv' && /^quiz-(q-|gate-view)/.test(a.body)).map(a => a.body);
    check('[steps] still-talking path counted under quiz-q-s-*', JSON.stringify(ssteps) === JSON.stringify(['quiz-q-who', 'quiz-q-contact', 'quiz-q-s-start', 'quiz-q-s-heard', 'quiz-q-s-duration', 'quiz-q-s-tried', 'quiz-q-s-note', 'quiz-q-s-portrait', 'quiz-q-s-situation', 'quiz-q-s-goal', 'quiz-gate-view']), ssteps.join(','));
    check('[strained] payload: strained track, no messages/leaks answers', pl.track === 'strained' && pl.fields['Quiz Messages'] === '' && pl.fields['Quiz Leaks'] === '', JSON.stringify(pl.fields));
    const first = await page.locator('#qr-first').innerText();
    check('[strained] first instruction is for a relationship that still talks', first.includes('make every conversation cost less'), first);
    const sec = (await page.locator('.qr-sechead').allInnerTexts()).join(' | ');
    check('[strained] silence section replaced by "where things stand"', /where things stand/i.test(sec), sec);
    const score = await page.locator('#qr-score').innerText();
    check('[strained] calm history scores Steady', Number(score) >= 75 && (await page.locator('#qr-band').innerText()) === 'Steady', score);
    const goal = await page.locator('#cb-goal').innerText().catch(() => '');
    check('[strained] goal said back in the call box', goal.includes('talking without it feeling tense'), goal);
    const nr = await page.locator('#nr-link').getAttribute('href');
    check('[strained] not-ready block links the free training with src', nr.startsWith('https://parentingadultstoday.com/thrive') && nr.includes('src=quiz-notready-strained'), nr);
    await page.screenshot({ path: path.join(SHOTS, 'phone-result-strained.png') });
    await page.screenshot({ path: path.join(SHOTS, 'phone-result-strained-full.png'), fullPage: true });
    check('[strained] no unexpected external requests', ctx.log.unexpected.length === 0, ctx.log.unexpected.join(', '));
    await ctx.close();
  }

  // 3. Safety concern heard + addiction, unsure start, boundary
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, Object.assign({}, BASE_E, { 'How did the distance': 'no fight', 'Have you heard': ['Drinking, temper'], 'part of your situation': ['addiction'] }));
    await gate(page);
    check('[concern] fade start + drinking/temper heard → Shielded Door', page.url().includes('call-shielded-door.html'), page.url());
    check('[concern] care note with 988 shown', (await page.locator('#qr-care').innerText()).includes('988'));
    const why = await page.locator('#qr-why').innerText();
    check('[concern] why line explains the shield', why.includes('shield'), why);
    await ctx.close();
  }
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, Object.assign({}, BASE_E, { 'How did the distance': 'not sure', 'Have you heard': ['None of these'] }));
    const gt = await page.locator('#g-title').innerText();
    check('[unsure] gate says closest match', gt.includes('closest match'), gt);
    await gate(page);
    const line = await page.locator('#qr-line').innerText();
    check('[unsure] result says closest match, Slow Fade', line.includes('closest match') && page.url().includes('slow-fade'), line);
    await ctx.close();
  }
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, Object.assign({}, BASE_E, { 'Where do things stand': 'blocked', 'How did the distance': 'one event' }));
    await gate(page);
    const first = await page.locator('#qr-first').innerText();
    check('[boundary] blocked → honor the boundary, never "reach out"', first.includes('honor the boundary') && !/when you do reach out/i.test(first), first);
    await ctx.close();
  }
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, Object.assign({}, BASE_E, { 'Where do things stand': 'rarely', 'How long since': 'Under 6', 'Have you heard': ['I’m done'], 'already tried': ['Nothing yet'], 'Quick check': 'All three' }));
    await gate(page);
    const first = await page.locator('#qr-first').innerText(), band = await page.locator('#qr-band').innerText();
    check('[boundary] "I’m done. Don’t contact me" heard → honor the boundary, capped below Rebuilding', first.includes('honor the boundary') && band === 'Running Low', band + ' / ' + first);
    await ctx.close();
  }

  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, Object.assign({}, BASE_E, { 'How long since': 'More than 3', 'already tried': ['A long letter', 'Asking a relative', 'Apologizing'], 'Quick check': 'None' }));
    await gate(page);
    const first = await page.locator('#qr-first').innerText();
    const band = await page.locator('#qr-band').innerText();
    check('[overdrawn] low score → "don’t reach out yet … overdrawn"', band === 'Overdrawn' && first.includes('don’t reach out yet') && first.includes('overdrawn'), band + ' / ' + first);
    await ctx.close();
  }

  // 4. Branch switch via Back: strained → back → stopped; keyboard answering; email typo; validation
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, { 'Who are you': 'My son' }, { keyboard: true }).catch(() => {});
    // keyboard path: the plan stops after Q1 (throws on Q2): check Q2 reached via Enter
    check('[keyboard] Enter on a focused answer moves on', (await page.locator('#q-title').innerText()).includes('Where do things stand'));
    await page.locator('button.opt', { hasText: 'still talk' }).click();
    await page.waitForFunction(() => document.getElementById('q-title').innerText.includes('How did things start'));
    await page.locator('#q-back').click();
    await page.locator('button.opt', { hasText: 'stopped talking' }).click();
    await page.waitForFunction(() => document.getElementById('q-title').innerText.includes('How did the distance'));
    check('[branch] switching Q2 to "stopped" brings the estranged questions', (await page.locator('#qcount').innerText()) === 'Question 3 of 11');
    // reload mid-quiz resumes
    await page.reload();
    check('[progress] a reload resumes at the same question', (await page.locator('#q-title').innerText()).includes('How did the distance'));
    const dup = ctx.log.api.filter(a => a.path === '/pv' && a.body.startsWith('quiz-q-')).map(a => a.body);
    check('[steps] going back and reloading never counts a question twice', dup.length === new Set(dup).size, dup.join(','));
    // multi-select needs an answer
    await page.locator('button.opt', { hasText: 'one event' }).click();
    await page.waitForFunction(() => document.getElementById('q-title').innerText.includes('Have you heard'));
    await page.locator('#q-cont').click();
    check('[multi] Continue with nothing ticked asks for an answer', await page.locator('#q-err').isVisible());
    await answer(page, Object.assign({}, BASE_E));
    // gate validation + typo suggestion
    await page.click('#g-btn');
    check('[gate] empty submit shows an error and does not send', (await page.locator('#g-err').isVisible()) && !ctx.log.api.some(a => a.path === '/quiz-lead'));
    await page.fill('#g-fname', 'Lou'); await page.fill('#g-email', 'lou@example.com');
    await page.click('#g-btn');
    check('[gate] phone required: name + email without a mobile number is stopped', (await page.locator('#g-err').innerText()).includes('mobile number') && !ctx.log.api.some(a => a.path === '/quiz-lead'));
    await page.fill('#g-phone', '555-12');
    await page.click('#g-btn');
    check('[gate] a too-short mobile number is stopped', (await page.locator('#g-err').isVisible()) && !ctx.log.api.some(a => a.path === '/quiz-lead'));
    await page.fill('#g-phone', '+1 (555) 123-4567');
    await page.fill('#g-email', 'lou@gmial.com'); await page.locator('#g-email').blur();
    const sug = await page.locator('#g-suggest').innerText();
    check('[gate] gmial.com → suggests gmail.com', sug.includes('lou@gmail.com'), sug);
    await page.click('#g-fix');
    check('[gate] "Yes, fix it" corrects the email', (await page.inputValue('#g-email')) === 'lou@gmail.com');
    await Promise.all([page.waitForURL(/call-rupture/), page.click('#g-btn')]);
    await page.waitForSelector('#qr:not([hidden])');
    const pl = JSON.parse(ctx.log.api.find(a => a.path === '/quiz-lead').body);
    check('[branch] no strained-branch answers leak into the estranged payload', pl.track === 'estranged' && pl.fields['Quiz Start'] === 'rupture', JSON.stringify(pl.fields));
    await ctx.close();
  }

  // 5. Lead not saved → no Lead on the quiz page; result page re-sends, then counts it once
  {
    let n = 0;
    const ctx = await newContext(browser, { mock: { lead: () => (++n <= 2 ? 503 : 200) } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E);
    await gate(page);
    await page.waitForTimeout(800);
    const leads = ctx.log.api.filter(a => a.path === '/quiz-lead');
    check('[lead-fail] quiz retried once, result page re-sent (3 POSTs)', leads.length === 3, leads.length);
    const lead = fbqEvents(ctx.log, 'Lead');
    check('[lead-fail] Lead counted exactly once, after the save', lead.length === 1, JSON.stringify(lead));
    check('[lead-fail] pending lead cleared', (await page.evaluate(() => localStorage.getItem('wh_pending_lead'))) === null);
    await page.reload(); await page.waitForSelector('#qr:not([hidden])'); await page.waitForTimeout(400);
    check('[lead-fail] reload adds no second Lead', fbqEvents(ctx.log, 'Lead').length === 1);
    await ctx.close();
  }
  {
    const ctx = await newContext(browser, { mock: { lead: 503 } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E);
    await gate(page);
    await page.waitForTimeout(600);
    check('[lead-down] worker down: result still shows, no Lead counted', (await page.locator('#qr').isVisible()) && fbqEvents(ctx.log, 'Lead').length === 0);
    check('[lead-down] lead kept for a later retry', (await page.evaluate(() => !!localStorage.getItem('wh_pending_lead'))));
    await ctx.close();
  }

  // 5b. Ad click ids: Google ids ride to the result page and into /apply (booked-call upload); Meta ids go with the lead
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/?utm_source=google&utm_campaign=g1&gclid=G-123_abc&gbraid=B-9&wbraid=W-8&fbclid=F-77');
    await answer(page, BASE_E);
    await gate(page);
    const u = new URL(page.url());
    check('[click] result URL keeps gclid, gbraid, wbraid, fbclid and utm', ['gclid', 'gbraid', 'wbraid', 'fbclid', 'utm_source'].every(k => u.searchParams.get(k)), page.url());
    const pl = JSON.parse(ctx.log.api.find(a => a.path === '/quiz-lead').body);
    check('[click] lead carries the page and an fbc built from fbclid (same eventID r as the browser Lead)', pl.page === ORIGIN + '/' && /^fb\.1\.\d{13}\.F-77$/.test(pl.fbc || '') && fbqEvents(ctx.log, 'Lead')[0][3].eventID === pl.r, JSON.stringify({ page: pl.page, fbc: pl.fbc, fbp: pl.fbp }));
    check('[click] Google ids kept with the quiz result on this device', await page.evaluate(() => JSON.parse(localStorage.getItem('wh_quiz')).click.gclid === 'G-123_abc'));
    // A later visit from the result email on the same device: no ids in the URL, the stored ones still go with /apply
    await page.goto(ORIGIN + '/call-rupture.html?r=' + pl.r);
    await page.waitForSelector('#qr:not([hidden])');
    await unlockByReading(page);
    await page.click('#cb-start');
    await page.locator('#appform .opt', { hasText: 'We can invest' }).click();
    await page.click('#subbtn');
    await page.waitForSelector('#approved:not([hidden])');
    const ap = JSON.parse(ctx.log.api.find(a => a.path === '/apply').body);
    check('[click] /apply carries gclid, gbraid, wbraid for the booked-call upload', ap.gclid === 'G-123_abc' && ap.gbraid === 'B-9' && ap.wbraid === 'W-8', JSON.stringify(ap));
    check('[click] SubmitApplication still fires at the application, not as a booking', fbqEvents(ctx.log, 'SubmitApplication').length === 1 && fbqEvents(ctx.log, 'Schedule').length === 0);
    await ctx.close();
  }

  // 6. Qualification: qualified → calendar + one conversion; apply fails → calendar, no conversion; can't invest → resources, change answer
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, Object.assign({}, BASE_E, { 'part of your situation': ['spouse and I'] }));
    await gate(page);
    await unlockByReading(page);
    check('[call] spouse-split shows the couple story next to the call', await page.locator('[data-proof=c]').isVisible() && !(await page.locator('[data-proof=b]').isVisible()));
    await page.click('#cb-start');
    check('[call] BookingClick recorded once', fbqCustom(ctx.log, 'BookingClick').length === 1);
    check('[call] book tap opens the money question', await page.locator('#appform').isVisible());
    check('[call] name/email not asked again on the quiz device', !(await page.locator('#app-contact').isVisible()));
    await page.click('#subbtn');
    check('[call] submit without an answer shows an error', await page.locator('#err').isVisible());
    await page.locator('#appform .opt', { hasText: 'We can invest' }).click();
    await page.click('#subbtn');
    await page.waitForSelector('#approved:not([hidden])');
    const app = ctx.log.api.filter(a => a.path === '/apply');
    const ap = JSON.parse(app[0].body);
    check('[call] one /apply with the mapped quiz answers', app.length === 1 && ap.qualified === true && ap.answers.money === 'can-invest' && ap.answers.relationship === 'silence', app[0].body);
    check('[call] SubmitApplication once', fbqEvents(ctx.log, 'SubmitApplication').length === 1);
    check('[call] Google Ads conversion once', ctx.log.gtag.filter(a => a[0] === 'event' && a[1] === 'conversion').length === 1);
    const src = await page.locator('#calframe').getAttribute('src');
    check('[call] calendar loads prefilled with name and email', src.startsWith('https://api.leadconnectorhq.com/widget/booking/') && src.includes('email=pat%40example.com'), src);
    check('[phone] quiz already holds a full number: not asked again, handed to the calendar as +1 and ten digits', src.includes('phone=%2B15552345678') && !(await page.locator('#app-phone').isVisible()), src);
    check('[call] calendar help line shown', await page.locator('.cal-help').isVisible());
    await page.screenshot({ path: path.join(SHOTS, 'desktop-calendar.png') });
    await ctx.close();
  }
  {
    const ctx = await newContext(browser, { mock: { apply: 500 } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await unlockByReading(page);
    await page.click('#cb-start');
    await page.locator('#appform .opt', { hasText: 'plan for it' }).click();
    await page.click('#subbtn');
    await page.waitForSelector('#approved:not([hidden])');
    check('[apply-fail] application not saved: calendar still shown, no conversions', fbqEvents(ctx.log, 'SubmitApplication').length === 0 && ctx.log.gtag.filter(a => a[1] === 'conversion').length === 0);
    check('[apply-fail] retried once', ctx.log.api.filter(a => a.path === '/apply').length === 2);
    await ctx.close();
  }
  {
    const ctx = await newContext(browser, { device: PHONE }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await unlockByReading(page);
    await page.click('#cb-start');
    await page.locator('#appform .opt', { hasText: 'invest anything' }).click();
    await page.click('#subbtn');
    await page.waitForSelector('#received:not([hidden])');
    const book = await page.locator('#dq-book').getAttribute('href');
    check('[dq] can’t invest → book ($9) and free training offered', book.startsWith('https://book.parentingadultstoday.com/') && book.includes('src=quiz-dq') && (await page.locator('#dq-thrive').isVisible()), book);
    check('[dq] no conversion events', fbqEvents(ctx.log, 'SubmitApplication').length === 0 && ctx.log.gtag.filter(a => a[1] === 'conversion').length === 0);
    await page.screenshot({ path: path.join(SHOTS, 'phone-dq.png'), fullPage: false });
    check('[dq] ApplicationDisqualified recorded', fbqCustom(ctx.log, 'ApplicationDisqualified').length === 1);
    await page.reload(); await page.waitForSelector('#qr:not([hidden])');
    check('[returning] already unlocked for this result: call shown straight away, no second reveal event', (await page.locator('#cb-start').isVisible()) && fbqCustom(ctx.log, 'BookingReveal').length === 1);
    await page.click('#cb-start');
    check('[dq] same person after reload: still no calendar', await page.locator('#received').isVisible());
    await page.click('#dq-change');
    check('[dq] "Picked the wrong answer?" reopens the question', (await page.locator('#appform').isVisible()) && !(await page.locator('#received').isVisible()));
    await page.locator('#appform .opt', { hasText: 'payment option' }).click();
    await page.click('#subbtn');
    await page.waitForSelector('#approved:not([hidden])');
    const apps = ctx.log.api.filter(a => a.path === '/apply').map(a => JSON.parse(a.body));
    check('[dq] changed answer: second application flagged changed_from=cant-invest, no conversion events', apps.length === 2 && apps[1].changed_from === 'cant-invest' && apps[1].qualified === true && fbqEvents(ctx.log, 'SubmitApplication').length === 0 && ctx.log.gtag.filter(a => a[1] === 'conversion').length === 0, JSON.stringify(apps.map(a => [a.answers.money, a.changed_from])));
    // another person on the same device is not locked out
    await page.evaluate(() => { const q = JSON.parse(localStorage.getItem('wh_quiz')); q.email = 'other@example.com'; localStorage.setItem('wh_quiz', JSON.stringify(q)); localStorage.setItem('wh_call_dq', JSON.stringify({ email: 'pat@example.com', ts: Date.now() })); });
    await page.reload(); await page.waitForSelector('#qr:not([hidden])');
    await page.click('#cb-start');
    check('[dq] someone else on the same device still gets the question', await page.locator('#appform').isVisible());
    await ctx.close();
  }

  // 6b. Watching: only active, audible, advancing playback counts; pauses and seeking add nothing; 40 s reveals the call
  if (!SAMPLE) check('[video] SAMPLE_MP4 not set: watching checks skipped', false, 'set SAMPLE_MP4 to any MP4 of 40+ seconds');
  else {
    const ctx = await newContext(browser, { mock: { video: true } }); const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await page.waitForTimeout(5000);
    const pre = await page.evaluate(() => { const v = document.getElementById('qvvideo'); return { muted: v.muted, playing: !v.paused, t: v.currentTime }; });
    check('[video] muted autoplay runs but counts for nothing', pre.muted && pre.playing && pre.t > 2 && !(await page.locator('#cta-top').isVisible()) && fbqCustom(ctx.log, 'VideoWatch').length === 0, JSON.stringify(pre));
    const lk0 = await page.locator('#qv-locktext').innerText();
    check('[video] locked button under the video says to tap for sound', (await page.locator('#qv-lockbtn').isVisible()) && (await page.locator('#qv-lockbtn').isDisabled()) && /Tap the video for sound/.test(lk0), lk0);
    await page.locator('#qvwrap').scrollIntoViewIfNeeded();
    await page.click('#qvwrap');
    await page.waitForTimeout(300);
    check('[video] tap: restarts from the top with sound, VideoUnmute + beacon once', (await page.evaluate(() => { const v = document.getElementById('qvvideo'); return !v.muted && v.currentTime < 2; })) && fbqCustom(ctx.log, 'VideoUnmute').length === 1 && beacons(ctx.log, 'quiz-unmute').length === 1);
    await page.waitForFunction(() => true, null, { timeout: 100 });
    const w10 = Date.now(); while (!fbqCustom(ctx.log, 'VideoWatch').some(a => a[2].seconds === 10) && Date.now() - w10 < 20000) await page.waitForTimeout(250);
    check('[video] 10 s milestone after about 10 s of watching', fbqCustom(ctx.log, 'VideoWatch').some(a => a[2].seconds === 10), (Date.now() - w10) + ' ms');
    await page.waitForTimeout(5000); // ~15 s watched
    const lk1 = await page.locator('#qv-locktext').innerText(), fill = await page.locator('#qv-lockbtn').evaluate(e => parseInt(e.style.getPropertyValue('--p')));
    check('[video] while watching with sound: countdown and the button filling up', /Unlocks in \d+ seconds/.test(lk1) && fill >= 30 && fill <= 45, lk1 + ' / ' + fill + '%');
    await page.click('#qv-toggle'); // pause
    await page.waitForTimeout(15000);
    check('[video] while paused nothing is counted (no 30 s milestone, still hidden)', !fbqCustom(ctx.log, 'VideoWatch').some(a => a[2].seconds === 30) && !(await page.locator('#cta-top').isVisible()));
    await page.click('#qv-toggle'); // resume
    const r0 = Date.now(); while (!fbqCustom(ctx.log, 'VideoWatch').some(a => a[2].seconds === 30) && Date.now() - r0 < 30000) await page.waitForTimeout(250);
    const took = (Date.now() - r0) / 1000;
    check('[video] after resuming, the 30 s milestone needs ~15 more seconds', took >= 12 && took <= 20, took + ' s');
    await page.evaluate(() => { const v = document.getElementById('qvvideo'); v.currentTime = v.duration - 2; });
    await page.waitForTimeout(4000);
    check('[video] seeking to the end does not reveal the call', !(await page.locator('#cta-top').isVisible()) && !fbqCustom(ctx.log, 'VideoWatch').some(a => a[2].seconds === 40));
    const y0 = await page.evaluate(() => window.scrollY);
    await page.click('#qv-restart');
    const s0 = Date.now(); while (!(await page.locator('#cta-top').isVisible()) && Date.now() - s0 < 45000) await page.waitForTimeout(250);
    const t2 = (Date.now() - s0) / 1000;
    check('[video] reveal after 40 s of real watching in total (~33 s before the restart)', (await page.locator('#cta-top').isVisible()) && t2 >= 4 && t2 <= 12, t2 + ' s after restart');
    check('[video] the reveal does not move the page or stop the video', Math.abs((await page.evaluate(() => window.scrollY)) - y0) < 2 && (await page.evaluate(() => !document.getElementById('qvvideo').paused)));
    check('[video] the locked button is gone once the real one shows', !(await page.locator('#qv-lock').isVisible()));
    check('[video] booking button appears right under the video, in view while watching', await page.locator('#qv-book .btn').isVisible() && await page.locator('#qv-book .btn').evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
    await page.click('#qvwrap'); await page.waitForTimeout(300);
    check('[video] tapping the video still pauses it after the reveal', await page.evaluate(() => document.getElementById('qvvideo').paused));
    const rv = fbqCustom(ctx.log, 'BookingReveal');
    check('[video] BookingReveal once via video; 40 s and reveal beacons once', rv.length === 1 && rv[0][2].via === 'video' && beacons(ctx.log, 'quiz-watch40').length === 1 && beacons(ctx.log, 'quiz-reveal').length === 1, JSON.stringify(rv));
    check('[video] no page errors', errs.length === 0, errs.join(' | '));
    await page.screenshot({ path: path.join(SHOTS, 'desktop-revealed.png') });
    await ctx.close();
  }

  // 6b2. A reader who reaches the end early sees a countdown, not nothing
  if (SAMPLE) {
    const ctx = await newContext(browser, { device: PHONE, mock: { video: true } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await page.locator('#report-end').scrollIntoViewIfNeeded();
    await page.waitForSelector('#read-done:not([hidden])', { timeout: 4000 }).catch(() => {});
    const t1 = await page.locator('#read-done').innerText().catch(() => '');
    check('[reader] end reached early: disabled button with a countdown', (await page.locator('#read-done').isDisabled()) && /unlocks in \d+ seconds/.test(t1), t1);
    const lk = await page.locator('#qv-locktext').innerText();
    check('[reader] the countdown at the end of the report matches the one under the video', lk.match(/(\d+) seconds/) && Math.abs(parseInt(lk.match(/(\d+) seconds/)[1]) - parseInt(t1.match(/\d+/)[0])) <= 1, lk + ' | ' + t1);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); // past the report: the countdown keeps going
    await page.waitForTimeout(3200);
    const t2 = await page.locator('#read-done').innerText();
    check('[reader] countdown keeps running after scrolling past the report', parseInt(t2.match(/\d+/)[0]) < parseInt(t1.match(/\d+/)[0]), t1 + ' → ' + t2);
    check('[reader] still hidden before the countdown ends', !(await page.locator('#cta-top').isVisible()));
    await ctx.close();
  }

  // 6c. Member-story videos: one tap anywhere on the thumbnail plays; only one video plays at a time
  if (SAMPLE) for (const dev of [{ name: 'desktop' }, { name: 'phone', device: PHONE }]) {
    const ctx = await newContext(browser, { device: dev.device, mock: { video: true } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await page.evaluate(() => localStorage.setItem('wh_unlocked', JSON.parse(localStorage.getItem('wh_quiz')).r));
    await page.reload(); await page.waitForSelector('#after:not([hidden])');
    const vt = page.locator('.vt');
    await vt.nth(0).scrollIntoViewIfNeeded();
    const box = await vt.nth(0).boundingBox();
    if (dev.device) await page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height * 0.8); else await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.8);
    await page.waitForTimeout(1500);
    const st1 = await vt.nth(0).locator('video').evaluate(v => ({ playing: !v.paused && v.currentTime > 0.3, muted: v.muted, controls: v.controls }));
    check(`[stories ${dev.name}] a tap anywhere on the thumbnail plays it with sound and controls`, st1.playing && !st1.muted && st1.controls, JSON.stringify(st1));
    await vt.nth(1).locator('.vt-play').click();
    await page.waitForTimeout(1200);
    const both = await page.evaluate(() => Array.from(document.querySelectorAll('.vt video')).map(v => !v.paused));
    check(`[stories ${dev.name}] starting another pauses the first (one at a time)`, both[0] === false && both[1] === true, JSON.stringify(both));
    await page.locator('#qvwrap').scrollIntoViewIfNeeded(); await page.click('#qvwrap'); await page.waitForTimeout(800);
    check(`[stories ${dev.name}] Catherine's video with sound pauses the member story`, (await page.evaluate(() => Array.from(document.querySelectorAll('.vt video')).every(v => v.paused))));
    check(`[stories ${dev.name}] TestimonialPlay once per video`, fbqCustom(ctx.log, 'TestimonialPlay').length === 2);
    const lbl = await vt.nth(2).locator('.vt-play').getAttribute('aria-label');
    check(`[stories ${dev.name}] play buttons are labelled`, lbl === 'Play member story 3 of 6', lbl);
    await ctx.close();
  }

  // 6c. Phone before the calendar (GoHighLevel's own form let bookings through with no number): asked only when the quiz
  //     holds no full number, required for a call, handed to the calendar and the booked page as +1 and ten digits.
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await page.evaluate(() => { const q = JSON.parse(localStorage.getItem('wh_quiz')); q.phone = '555-12'; localStorage.setItem('wh_quiz', JSON.stringify(q)); });
    await page.reload(); await page.waitForSelector('#qr:not([hidden])');
    await unlockByReading(page);
    await page.click('#cb-start');
    check('[phone] no full number from the quiz: phone field shown before the calendar', await page.locator('#app-phone').isVisible());
    await page.locator('#appform .opt', { hasText: 'We can invest' }).click();
    await page.click('#subbtn');
    const e1 = await page.locator('#err').innerText();
    check('[phone] call without a number is stopped, nothing sent', /phone number/.test(e1) && !ctx.log.api.some(a => a.path === '/apply'), e1);
    await page.fill('#cphone', '415 555 2671');
    await page.click('#subbtn');
    await page.waitForSelector('#approved:not([hidden])');
    const src = await page.locator('#calframe').getAttribute('src');
    const wc = await page.evaluate(() => JSON.parse(localStorage.getItem('wh_call')));
    const ap = JSON.parse(ctx.log.api.find(a => a.path === '/apply').body);
    check('[phone] typed number goes to the calendar and the booked page as +14155552671, not to /apply', src.includes('phone=%2B14155552671') && wc.phone === '+14155552671' && ap.phone !== '+14155552671', src + ' ' + JSON.stringify(wc) + ' ' + ap.phone);
    await ctx.close();
  }
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/');
    await answer(page, BASE_E); await gate(page);
    await page.evaluate(() => { const q = JSON.parse(localStorage.getItem('wh_quiz')); delete q.phone; localStorage.setItem('wh_quiz', JSON.stringify(q)); });
    await page.reload(); await page.waitForSelector('#qr:not([hidden])');
    await unlockByReading(page);
    await page.click('#cb-start');
    await page.locator('#appform .opt', { hasText: 'invest anything' }).click();
    await page.click('#subbtn');
    await page.waitForSelector('#received:not([hidden])');
    check('[phone] "can\'t invest" needs no phone number', ctx.log.api.filter(a => a.path === '/apply').length === 1);
    await ctx.close();
  }

  // 7. Stale result: a saved result never stands in for another link's result
  {
    const ctx = await newContext(browser); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/call-rupture.html');
    await page.evaluate(() => localStorage.setItem('wh_quiz', JSON.stringify({ r: '11111111-1111-1111-1111-111111111111', first: 'Old', email: 'old@example.com', who: 'son', track: 'estranged', pattern: { name: 'The Rupture' }, silence: 'hardened', safety: 12, band: { key: 'overdrawn', label: 'Overdrawn' } })));
    await page.goto(ORIGIN + '/call-rupture.html?r=22222222-2222-2222-2222-222222222222');
    await page.waitForSelector('#qr:not([hidden])');
    const line = await page.locator('#qr-line').innerText();
    check('[stale] another result id: old name and score not shown', !line.includes('Old') && !(await page.locator('.qr-score').isVisible()), line);
    check('[stale] lookup attempted, then retake offered', ctx.log.api.some(a => a.path === '/quiz-result') && (await page.locator('#qr-retake').isVisible()));
    await page.goto(ORIGIN + '/call-standoff.html');
    await page.waitForSelector('#qr:not([hidden])');
    check('[stale] saved Rupture result not used on the Standoff page', !(await page.locator('#qr-line').innerText()).includes('Old'));
    await ctx.close();
  }

  // 8. Booked page: Schedule only for a confirmed appointment
  {
    const start = new Date(Date.now() + 2 * 864e5).toISOString(), end = new Date(Date.now() + 2 * 864e5 + 30 * 6e4).toISOString();
    const ctx = await newContext(browser, { mock: { appt: { start, end } } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/booked.html');
    await page.evaluate(() => localStorage.setItem('wh_call', JSON.stringify({ first: 'Pat', email: 'pat@example.com', phone: '+14155552671', ts: Date.now() })));
    await page.reload(); await page.waitForTimeout(1200);
    const ask1 = ctx.log.api.filter(a => a.path === '/quiz-appt').map(a => JSON.parse(a.body));
    check('[booked] phone from the call page sent with the lookup, then dropped from the device', ask1.length === 1 && ask1[0].phone === '+14155552671' && !(await page.evaluate(() => JSON.parse(localStorage.getItem('wh_call')).phone)), JSON.stringify(ask1));
    check('[booked] confirmed appointment → Schedule once', fbqEvents(ctx.log, 'Schedule').length === 1 && String(fbqEvents(ctx.log, 'Schedule')[0][3].eventID).startsWith('qsched:'));
    const when = await page.locator('#bk-when').innerText();
    check('[booked] call time shown in the parent’s time zone', when.startsWith('Your call:'), when);
    check('[booked] calendar buttons shown', await page.locator('#bk-cal').isVisible());
    check('[booked] YES fallback shown', await page.locator('.bk-fallback', { hasText: 'info@' }).isVisible());
    await page.screenshot({ path: path.join(SHOTS, 'phone-booked.png') }).catch(() => {});
    await page.reload(); await page.waitForTimeout(1200);
    check('[booked] reload adds no second Schedule', fbqEvents(ctx.log, 'Schedule').length === 1);
    check('[booked] reload does not send the phone again', ctx.log.api.filter(a => a.path === '/quiz-appt').slice(1).every(a => !JSON.parse(a.body).phone));
    await ctx.close();
  }
  {
    const ctx = await newContext(browser, { mock: { appt: {} } }); const page = await ctx.newPage();
    await page.goto(ORIGIN + '/booked.html');
    await page.evaluate(() => localStorage.setItem('wh_call', JSON.stringify({ first: 'Pat', email: 'pat@example.com', ts: Date.now() })));
    await page.reload(); await page.waitForTimeout(9500); // three lookups, 4 s apart
    check('[booked] no appointment found → no browser Schedule', fbqEvents(ctx.log, 'Schedule').length === 0);
    check('[booked] lookup retried 3 times', ctx.log.api.filter(a => a.path === '/quiz-appt').length === 3);
    check('[booked] no call time: step 2 points to the confirmation email', await page.locator('#bk-calhelp').isVisible());
    await ctx.close();
  }

  await browser.close();
  const failed = results.filter(r => !r.ok);
  for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : '  → ' + String(r.detail).slice(0, 300)));
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
