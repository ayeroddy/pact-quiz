/* Result pages (call-<slug>.html): the result video, the delayed call reveal, the Clarity Call application and
   the calendar. quiz-result.js renders the result and fires 'quiz-result'; this file does the rest.

   Reveal rule (Dec 2026): the call box, the member stories, the method, the FAQ and every booking button stay
   hidden until the parent has actively watched 40 seconds of Catherine's video: playing, with sound, on a visible
   tab, while the video is actually advancing. Muted autoplay, pauses, buffering and seeking forward add nothing.
   Readers get the same reveal once they have spent time with the written report and reached its end; if the
   video cannot play, reaching the end of the report is enough. A parent who already unlocked it keeps it. */
(function () {
  const API = 'https://pact-funnel-api.alex-f42.workers.dev';
  const LIVE = !!window.LIVE;
  // Relationship Clarity Call [Q]: the quiz applicants' own calendar (created Nov 30 2026)
  const CAL = 'https://api.leadconnectorhq.com/widget/booking/erXCe41fFI0OjFkV0DsR';
  const SRC = 'quiz-call';
  const UNLOCK_SEC = 40;  // seconds of watching (or reading the report) that reveal the call (Dec 16)
  // One countdown for both ways in: active watching and time with the written report in view add to the same
  // clock (never both at once), so the number under the video and the one under the report always match.
  const $ = id => document.getElementById(id);
  const v = $('qvvideo'), wrap = $('qvwrap'), sound = $('qvsound'), paused = $('qvpaused'), bar = $('qvprog');
  let quiz = null, pagePattern = '', known = null, needContact = true, tapped = false;
  let unlocked = false, unmuted = false, active = 0, progress = 0, videoFailed = false, lastSource = '';

  /* ───── tracking: custom events for the funnel's steps (live domain only), each once per page load ───── */
  const sent = new Set();
  function track(key, name, params, beacon) {
    if (sent.has(key)) return; sent.add(key);
    if (!LIVE) return;
    if (name) { try { fbq('trackCustom', name, params || {}); } catch (e) {} }
    if (beacon) { try { navigator.sendBeacon(API + '/pv', beacon); } catch (e) {} }
  }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, val) { try { localStorage.setItem(k, val); } catch (e) {} }
  const rid = () => (quiz && quiz.r ? String(quiz.r) : '');

  /* ───── the reveal ───── */
  function unlock(via) {
    if (unlocked) return;
    unlocked = true;
    // Keep what the parent is looking at in place: the call box opens above the report, so if they are already
    // reading below it, scroll by exactly the height it adds (no jump, no unexpected scrolling).
    const ref = $('report'), before = ref.getBoundingClientRect().top;
    // The booking button takes the place of Play / Start over, right under Catherine's video, where the eyes are.
    document.querySelector('.qv-ctrl').hidden = true; $('vsl-alt').hidden = true; $('qv-lock').hidden = true; $('qv-book').hidden = false;
    $('vsl-err').textContent = 'The video won’t play right now. Your full written report is just below.';
    $('qv-book').classList.add('reveal');
    $('cta-top').hidden = false; $('after').hidden = false; $('readgate').hidden = true;
    $('cta-top').classList.add('reveal'); $('after').classList.add('reveal');
    const delta = ref.getBoundingClientRect().top - before;
    if (before < 0 && delta) window.scrollBy(0, delta);
    if (via !== 'returning') {
      if (rid()) put('wh_unlocked', rid());
      track('reveal', 'BookingReveal', { via: via, pattern: pagePattern }, 'quiz-reveal');
    }
    if (via === 'reading') { const h = $('next-h'); if (h) h.focus({ preventScroll: true }); }
  }

  /* ───── the result video ───── */
  document.addEventListener('quiz-result', e => {
    const d = e.detail.data; quiz = d; pagePattern = e.detail.pattern;
    $('qv-pat').textContent = e.detail.pattern.replace(/^The /, 'the ') + ' pattern';
    $('qv-sil').textContent = e.detail.silence ? ' with ' + e.detail.silence : '';
    v.src = QuizVideo.url(e.detail.pattern, d && d.silence, d && d.hook);
    // Muted preview; it counts for nothing. Where the phone blocks autoplay (e.g. Low Power Mode), say "tap to play" instead.
    const blocked = () => { if (!unmuted) document.querySelector('.qv-sub').textContent = 'Tap to play Catherine’s video with sound.'; };
    const pp = v.play && v.play(); if (pp && pp.catch) pp.catch(blocked);
    setTimeout(() => { if (v.paused && !unmuted) blocked(); }, 2500);
    // Already unlocked by this parent (same result id): show everything straight away.
    if (rid() && get('wh_unlocked') === rid()) unlock('returning');
    // Watching resumes where it left off after a reload (same result, same tab).
    try { const w = JSON.parse(sessionStorage.getItem('wh_watch') || 'null'); if (w && w.r === rid()) { active = +w.a || 0; progress = Math.min(UNLOCK_SEC, +w.s || 0); } } catch (err) {}
  });

  function setToggle() {
    const t = $('qv-toggle');
    if (!unmuted) { t.textContent = '▶ Play with sound'; return; }
    t.textContent = v.paused ? (v.ended ? '↺ Watch again' : '▶ Play') : '❚❚ Pause';
  }
  function startWithSound() {
    unmuted = true; v.currentTime = 0; v.muted = false; v.volume = 1; sound.classList.add('off');
    const p = v.play(); if (p && p.catch) p.catch(() => {});
    wrap.setAttribute('aria-label', 'Pause or play Catherine’s video');
    if (window.PactVideos) PactVideos.pauseOthers(v);
    track('unmute', 'VideoUnmute', { pattern: pagePattern }, 'quiz-unmute');
    // Tapped but nothing plays after 12 s: offer the written report instead.
    setTimeout(() => { if (v.currentTime < 0.5) failVideo('slow'); }, 12000);
    setToggle();
  }
  function togglePlay() {
    if (!unmuted) { startWithSound(); return; }
    if (v.paused) { if (v.ended) v.currentTime = 0; v.play().catch(() => {}); paused.style.display = 'none'; }
    else { v.pause(); paused.style.display = 'flex'; }
  }
  wrap.addEventListener('click', togglePlay);
  wrap.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePlay(); } });
  $('qv-toggle').addEventListener('click', togglePlay);
  $('qv-restart').addEventListener('click', () => { if (!unmuted) { startWithSound(); return; } v.currentTime = 0; v.play().catch(() => {}); paused.style.display = 'none'; });
  ['play', 'pause', 'ended'].forEach(ev => v.addEventListener(ev, setToggle));
  v.addEventListener('play', () => { if (unmuted) { paused.style.display = 'none'; track('play', 'VideoPlay', { pattern: pagePattern }); } });
  v.addEventListener('pause', () => { if (unmuted && !v.ended) paused.style.display = 'flex'; });
  v.addEventListener('timeupdate', () => { if (v.duration) bar.style.width = (100 * v.currentTime / v.duration) + '%'; });
  v.addEventListener('ended', () => { paused.style.display = 'none'; });
  v.addEventListener('error', () => failVideo('error'));

  function failVideo(why) {
    if (videoFailed || (v.currentTime > 0.5 && why !== 'error')) return;
    videoFailed = true;
    sound.classList.add('off');
    $('vsl-err').hidden = false; $('vsl-alt').hidden = true;
    track('vfail', 'VideoError', { reason: why });
    checkReader();
  }

  // Active watching: wall-clock time while the video really plays with sound on a visible tab.
  let lastT = null, lastWall = 0;
  const MILESTONES = [10, 30, 40, 60, 120];
  setInterval(() => {
    const now = performance.now();
    const playing = unmuted && !v.paused && !v.ended && !v.muted && v.volume > 0 && v.readyState >= 3 && document.visibilityState === 'visible';
    const dt = lastT == null ? 0 : Math.min((now - lastWall) / 1000, 0.5);
    let source = '';
    if (playing && lastT != null) {
      const dm = v.currentTime - lastT;
      if (dm > 0 && dm <= 1.5) { active += dt; source = 'video'; } // a seek (or a stall) adds nothing
    }
    if (!source && !unlocked && (reportInView || endSeen) && document.visibilityState === 'visible') source = 'reading';
    if (source && !unlocked) { progress += dt; lastSource = source; }
    lastT = v.currentTime; lastWall = now;
    MILESTONES.forEach(s => { if (active >= s) track('w' + s, 'VideoWatch', { seconds: s, pattern: pagePattern }, s === UNLOCK_SEC ? 'quiz-watch40' : null); });
    if (v.duration) [25, 50, 75, 95].forEach(p => { if (active >= v.duration * p / 100) track('p' + p, 'VideoProgress', { percent: p, pattern: pagePattern }); });
    if (progress >= UNLOCK_SEC && source === 'video') unlock('video');
    lockState(playing, source);
    checkReader();
    if (source && Math.round(progress * 4) % 20 === 0) { try { sessionStorage.setItem('wh_watch', JSON.stringify({ r: rid(), s: progress, a: active })); } catch (e) {} }
    pin();
  }, 250);

  // The locked button under the video says what unlocks it and fills up as the parent watches.
  let lockMsg = '';
  function lockState(playing, source) {
    if (unlocked) return;
    const left = Math.max(1, Math.ceil(UNLOCK_SEC - progress));
    let msg;
    if (videoFailed) msg = 'The video won’t play right now. Your next step appears at the end of your report below.';
    else if (progress >= UNLOCK_SEC) msg = 'Ready: press play, or reach the end of your report below.';
    else if (source === 'reading') msg = 'Reading your report counts too. Unlocks in ' + left + ' seconds.';
    else if (!unmuted) msg = progress > 0 ? 'Tap the video for sound to keep going. Unlocks in ' + left + ' seconds.' : 'Tap the video for sound. This unlocks after ' + UNLOCK_SEC + ' seconds of Catherine’s video.';
    else if (v.paused || v.ended) msg = 'Paused. Press play to keep going. Unlocks in ' + left + ' seconds.';
    else msg = playing ? 'Unlocks in ' + left + ' seconds. Keep watching.' : 'Loading… ' + left + ' seconds to go.';
    if (msg !== lockMsg) { lockMsg = msg; $('qv-locktext').textContent = msg; }
    $('qv-lockbtn').style.setProperty('--p', Math.min(100, Math.round(100 * progress / UNLOCK_SEC)) + '%');
  }

  /* ───── readers: time with the report in view, then the end of the report ───── */
  let reportInView = false, endSeen = false;
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (en.target.id === 'report-card') reportInView = en.isIntersecting && en.intersectionRect.height >= Math.min(window.innerHeight * 0.4, en.boundingClientRect.height * 0.6);
    if (en.target.id === 'report-end' && en.isIntersecting) { endSeen = true; checkReader(); }
  }), { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
  io.observe($('report-card')); io.observe($('report-end'));
  // At the end of the report: the same countdown as under the video, then a button that reveals the call.
  function checkReader() {
    if (unlocked || !endSeen) return;
    const b = $('read-done'); b.hidden = false;
    const left = Math.ceil(UNLOCK_SEC - progress);
    if (videoFailed || left <= 0) { if (b.disabled !== false || !b.dataset.ready) { b.disabled = false; b.dataset.ready = '1'; b.textContent = 'I’ve read my report. Show my next step'; } }
    else { b.disabled = true; const t = 'Your next step unlocks in ' + left + ' seconds'; if (b.textContent !== t) b.textContent = t; }
  }
  $('read-done').addEventListener('click', () => unlock(videoFailed ? 'fallback' : 'reading'));

  /* ───── pinned call button on phones: after the reveal, while the video plays and the call box is off screen ───── */
  // ctrlVisible: the video's own buttons (before the reveal) or the booking button that replaces them (after) is on screen.
  let ctaVisible = false, ctrlVisible = false;
  new IntersectionObserver(es => es.forEach(en => { ctaVisible = en.isIntersecting; }), { threshold: 0 }).observe($('cta-top'));
  const ctrlIo = new IntersectionObserver(es => { ctrlVisible = es.some(en => en.isIntersecting); }, { threshold: 0, rootMargin: '0px 0px -110px 0px' });
  ctrlIo.observe(document.querySelector('.qv-ctrl')); ctrlIo.observe($('qv-book'));
  function pin() {
    const show = unlocked && window.innerWidth < 700 && !v.paused && unmuted && !ctaVisible && !ctrlVisible && $('appform').hidden && $('approved').hidden && $('received').hidden;
    $('pin').hidden = !show;
  }

  /* ───── the Clarity Call application ───── */
  // The survey is qualifying only (one question, the investment one). Nothing the quiz already has is asked again:
  // the quiz answers on this device are mapped onto the application's own values and sent along for the closer.
  function fromQuiz(q) {
    const a = q && q.a; if (!a) return null;
    let relationship = ({ stopped: 'silence', blocked: 'silence', thin: 'cold', strained: 'tense' })[a.contact];
    const durPts = ({ '<6m': 1, '6-12m': 2, '1-3y': 3, '3y+': 3 })[a.duration];
    if (!relationship || !durPts) return null;
    // New Household = replies come through the partner. It only relabels a silence (same routing weight).
    if (relationship === 'silence' && pagePattern === 'The New Household') relationship = 'gatekeeper';
    const grandchildren = (a.situation || []).includes('grandchildren') ? 'blocked' : 'none';
    const TRIED = { letter: 'letters', space: 'waiting' }; // the rest already share the application's names
    return { relationship, duration: a.duration, grandchildren, tried: (a.tried || []).map(t => TRIED[t] || t),
      severity: ({ silence: 3, gatekeeper: 3, cold: 2, tense: 1 })[relationship] + durPts + (grandchildren === 'blocked' ? 3 : 0) };
  }
  // "We can't invest anything right now" is remembered for 30 days for that person (their email), not the whole device.
  // A number the team can dial, in the shape the booking form takes: +1 and ten digits for the US and Canada, or a
  // number typed with a + and another country's code. Anything else comes back empty.
  const fullPhone = p => { const raw = String(p || '').trim(), d = raw.replace(/\D/g, '');
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? '+1' + d : /^1[2-9]\d{2}[2-9]\d{6}$/.test(d) ? '+' + d
      : (raw[0] === '+' && d[0] !== '1' && d.length >= 8 && d.length <= 15) ? '+' + d : ''; };
  const DQ_KEY = 'wh_call_dq';
  function dq() {
    try {
      const x = JSON.parse(get(DQ_KEY) || 'null');
      if (!x || typeof x !== 'object' || !(Date.now() - x.ts < 30 * 864e5)) return false;
      return !!(quiz && quiz.email && x.email === String(quiz.email).trim().toLowerCase());
    } catch (e) { return false; }
  }
  function showReceived(name) {
    $('cb-intro').hidden = true; $('appform').hidden = true;
    $('rc-name').textContent = name || (quiz && quiz.first) || 'friend';
    $('received').hidden = false;
  }
  const btnHtml = $('subbtn').innerHTML;
  let changedFromDq = false;
  function changeAnswer() {
    try { localStorage.removeItem(DQ_KEY); } catch (e) {}
    changedFromDq = true; // the worker gets told, and no conversion fires for it
    $('received').hidden = true; $('cb-intro').hidden = true; $('appform').hidden = false;
    document.querySelectorAll('input[name=money]').forEach(i => { i.checked = false; i.closest('.opt').classList.remove('sel'); });
    const b = $('subbtn'); b.disabled = false; b.innerHTML = btnHtml;
    $('appform').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('dq-change').addEventListener('click', changeAnswer);

  function openSurvey(scroll, where) {
    if (!unlocked) unlock('click');
    track('click-' + where, 'BookingClick', { where: where, pattern: pagePattern });
    known = fromQuiz(quiz);
    // Name and email came from the quiz gate on this device: do not ask again. Another device has neither.
    needContact = !(quiz && quiz.first && quiz.email);
    $('app-contact').hidden = !needContact;
    if (needContact && quiz && quiz.first && !$('fname').value) $('fname').value = quiz.first;
    $('app-phone').hidden = !!fullPhone(quiz && quiz.phone);
    if (dq()) { showReceived(); }
    else {
      // Book tapped and the money question is on screen: counted once per page load (the /quiz/kpi funnel).
      if (!tapped) { tapped = true; if (LIVE) { try { navigator.sendBeacon(API + '/pv', 'quiz-open'); } catch (err) {} } }
      $('cb-intro').hidden = true; $('appform').hidden = false;
    }
    pin();
    // Bring the question to the top of the screen (the tap below the video scrolls too: the intro above it just closed).
    setTimeout(() => (dq() ? $('received') : $('appform')).scrollIntoView({ behavior: scroll ? 'smooth' : 'auto', block: 'start' }), 40);
  }
  $('cb-start').addEventListener('click', () => openSurvey(false, 'below-video'));
  document.querySelectorAll('.js-book').forEach(b => b.addEventListener('click', e => { e.preventDefault(); openSurvey(true, b.dataset.where || 'page'); }));

  document.addEventListener('change', e => {
    if (e.target.matches('.callbox .opt input[type=radio]')) {
      e.target.closest('.opts').querySelectorAll('.opt').forEach(o => o.classList.remove('sel'));
      e.target.closest('.opt').classList.add('sel');
      $('err').hidden = true;
    }
  });
  function val(name) { const el = document.querySelector(`input[name=${name}]:checked`); return el ? el.value : null; }
  function pts(name) { const el = document.querySelector(`input[name=${name}]:checked`); return el ? Number(el.dataset.pts || 0) : 0; }

  // POST /apply, one retry. true = saved (2xx).
  async function postApp(payload) {
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(API + '/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true });
        if (r.ok) return true;
        if (r.status >= 400 && r.status < 500) return false;
      } catch (err) {}
    }
    return false;
  }
  let sending = false;
  $('appform').addEventListener('submit', async e => {
    e.preventDefault();
    if (sending) return;
    const fail = msg => { $('err').textContent = msg; $('err').hidden = false; };
    if (!val('money')) return fail('Please choose an answer above.');
    const first = needContact ? $('fname').value.trim() : quiz.first;
    const email = needContact ? $('email').value.trim() : quiz.email;
    if (!first || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Please add your first name and email so we can confirm your call.');
    const callPhone = fullPhone(quiz && quiz.phone) || fullPhone($('cphone').value);
    if (val('money') !== 'cant-invest' && !callPhone) return fail('Please add the best phone number for your call, with the area code.');
    $('err').hidden = true;
    const answers = known ? { relationship: known.relationship, duration: known.duration, grandchildren: known.grandchildren, tried: known.tried } : {};
    answers.money = val('money');
    const payload = {
      first_name: first, last_name: '', email, phone: (quiz && quiz.phone) || '',
      src: SRC, answers,
      score: (known ? known.severity : 0) + pts('money'),
      qualified: val('money') !== 'cant-invest',
    };
    if (known) payload.severity = known.severity;
    // Google click ids (this page's URL, or kept with the quiz result): /apply stores them for the booked-call upload.
    const QS = new URLSearchParams(location.search);
    for (const k of ['gclid', 'gbraid', 'wbraid']) { const v = QS.get(k) || (quiz && quiz.click && quiz.click[k]); if (v) payload[k] = String(v).slice(0, 200); }
    if (changedFromDq) payload.changed_from = 'cant-invest'; // first answered "can't invest", then changed it on the page
    sending = true;
    const btn = $('subbtn'); btn.disabled = true; btn.textContent = 'One moment…';
    // /apply records the answer, the tags and the App fields. Every qualified quiz applicant books on the quiz calendar.
    const saved = LIVE ? await postApp(payload) : false;
    sending = false;
    $('appform').hidden = true;
    if (!payload.qualified) {
      // No calendar, and no Lead/conversion events (they would teach the ad platforms to find more who can't invest).
      put(DQ_KEY, JSON.stringify({ email: String(payload.email).trim().toLowerCase(), ts: Date.now() }));
      if (saved) track('dq', 'ApplicationDisqualified', { pattern: pagePattern }, 'quiz-dq');
      showReceived(payload.first_name);
      setTimeout(() => $('received').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      return;
    }
    // Conversions count only an application the worker saved, once per person (a reload or a second submit adds nothing).
    const appId = 'app:' + String(payload.email).trim().toLowerCase();
    if (LIVE && saved && !changedFromDq && get('wh_app_fired') !== appId) {
      try { fbq('track', 'SubmitApplication', { content_name: 'Clarity Call Application' }); } catch (err) {} // not 'Lead': on the quiz funnel Lead = the email gate only
      try { gtag('set', 'user_data', { email: payload.email, phone_number: payload.phone }); gtag('event', 'conversion', { 'send_to': 'AW-18385634480/KAjGCJfLwOAcELCJ-r5E' }); } catch (err) {}
      put('wh_app_fired', appId);
    }
    $('ap-name').textContent = payload.first_name;
    // booked.html (where the [Q] calendar sends them after booking) greets them by name, confirms the booking, and sends
    // the phone to the worker so the contact has it even when the booking form sent none.
    put('wh_call', JSON.stringify({ first: payload.first_name, email: payload.email, phone: callPhone, ts: Date.now() }));
    $('approved').hidden = false;
    pin();
    const cal = $('calframe');
    if (!LIVE) {
      // Preview / test copy: never load the real booking calendar (a click there books a real appointment).
      const ph = document.createElement('div'); ph.className = 'cal-preview'; ph.id = 'calpreview';
      ph.innerHTML = '<b>Preview:</b> the Relationship Clarity Call calendar loads here on the live site.<br><br><a href="booked.html">See the page parents land on after they book →</a>';
      cal.replaceWith(ph);
    } else {
      // Pass the applicant through so the GHL booking form arrives prefilled — they only pick a time and confirm.
      const who = { first_name: payload.first_name, email: payload.email, phone: callPhone };
      cal.src = CAL + '?' + new URLSearchParams(who).toString();
      // GHL's own embed script (iframe-resizer) grows the frame to the widget's full height, so nothing scrolls inside it.
      new MutationObserver(() => { if (cal.style.height) cal.classList.add('sized'); }).observe(cal, { attributes: true, attributeFilter: ['style'] });
      if (!window.__ghlEmbed) { window.__ghlEmbed = true; const sc = document.createElement('script'); sc.src = 'https://link.msgsndr.com/js/form_embed.js'; document.body.appendChild(sc); }
    }
    setTimeout(() => $('approved').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  });
})();
