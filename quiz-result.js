/* silence-<pattern>.html and call-<pattern>.html — render the "What Kind of Silence Is This?" result block.
   The page itself fixes the pattern (window.QUIZ_PATTERN). Score, silence and first name come from
   localStorage.wh_quiz (written by quiz.html on the same device) or, on the live domain,
   GET /quiz-result?r=<opaque id> — never the URL.
   Copy is condensed from Welcome Home ch. 3 (patterns) and ch. 4 (silences). Dec 2026 additions (the
   "why this fits" line, the first instruction by score and boundary, the still-talking section, the
   safety note and the not-ready block) are drafts for Catherine's review. */
(function () {
  const API = 'https://pact-funnel-api.alex-f42.workers.dev';
  const LIVE = /parentingadultstoday\.com$/.test(location.hostname);
  const QS = new URLSearchParams(location.search);
  const THRIVE = 'https://parentingadultstoday.com/thrive';  // Catherine's free live training (90 minutes, Zoom)
  const BOOK = 'https://book.parentingadultstoday.com/';     // Welcome Home, $9 advance edition

  const WHO = {
    son:      { they:'he',   them:'him',  their:'his',   themselves:'himself',    child:'your son',      is:'is',  has:'has',  wants:'wants', lives:'lives', finds:'finds', looks:'looks', needs:'needs' },
    daughter: { they:'she',  them:'her',  their:'her',   themselves:'herself',    child:'your daughter', is:'is',  has:'has',  wants:'wants', lives:'lives', finds:'finds', looks:'looks', needs:'needs' },
    children: { they:'they', them:'them', their:'their', themselves:'themselves', child:'your children', is:'are', has:'have', wants:'want',  lives:'live',  finds:'find',  looks:'look',  needs:'need'  },
  };
  function pron(text, who) {
    const p = WHO[who] || WHO.children;
    return String(text).replace(/\{(\w+)\}/g, (m, k) => {
      const lk = k.charAt(0).toLowerCase() + k.slice(1);
      if (!(lk in p)) return m;
      const w = p[lk];
      return k.charAt(0) === k.charAt(0).toUpperCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

  const PATTERNS = {
    'The Slow Fade': {
      what: 'There was no fight. The calls just got shorter, then rarer, and one day you noticed the door had been closed for a year. Nothing was slammed. Contact had quietly started to cost {them} something — a current of expectation, a running tally of how little you talk — and {they} began avoiding the toll booth, not you.',
      backs: ['The big gesture — the long letter naming the estrangement, the "we need to talk about us" summit, the tearful holiday confrontation. A child avoiding weight will not walk toward a heavier version of it.',
              'Guilt, however gentle: "we never hear from you," "you have time for everyone but us."',
              'Waiting it out. The Slow Fade is the one pattern that never reverses on its own.'],
      hope: 'Of the six, this pattern moves on the kindest timelines. There is no wound to heal — only a toll to remove.' },
    'The Rupture': {
      what: 'Everyone can name the date. There was a before, there was that day, and there has been silence since. But the event is the door, not the house: ruptures detonate along a fault line that was building for years. Explaining that day — however gently — is experienced by {them} as the day continuing by other means.',
      backs: ['Any contact that carries your version of the event — the context, what you really meant, how it was blown out of proportion.',
              'Recruiting relatives to speak for you. Every ambassador says you are still building a case, not a bridge.',
              'Going back in while the heat is still high. Early contact reliably re-burns the site.'],
      hope: 'Ruptures carry the hottest emotions of any pattern — and heat, unlike emptiness, means the relationship still matters to both of you.' },
    'The Rewrite': {
      what: 'A letter, an email, or a final call described a childhood you don’t recognize — often in words like toxic, boundaries, or narcissist. You feel accused, so you do what accused people do: defend the record. But the record is not what’s at stake. {They} {is} telling you how it felt to be {them} in your house, in the only vocabulary {they} {has} for it. Two people can leave the same room with two true stories.',
      backs: ['Correcting the record, point by point — at any length, on any timeline.',
              '"You’re forgetting all the good." "Who put these ideas in your head?" Disparaging the therapy confirms, in one sentence, the exact unsafety the letter named.',
              'Treating {their} feelings as a case to be won.'],
      hope: 'When you stop defending the record, you become the rarest thing in {their} reckoning: a parent it is safe to be honest with.' },
    'The New Household': {
      what: 'The distance arrived with a person. Contact thinned after the serious relationship, the engagement, the marriage. Holidays got renegotiated, then surrendered, and replies now come through {their} partner. {They} didn’t disappear behind a partner — {they} chose a household, and a household has a door. In healthy families that shift is called growing up. It only becomes estrangement when the old household and the new one go to war over it.',
      backs: ['Going around the partner to reach {them}. It always gets back, and the fog thickens.',
              'Criticizing the partner to {them} — even gently, even when you’re right.',
              'Asking {them} to choose. {They} will choose the household {they} {lives} in. {They} {is} supposed to.'],
      hope: 'Nothing here is broken. The work is becoming safe to the whole household — side door by side door.' },
    'The Shielded Door': {
      what: 'The silence is a shield, and {they} {is} holding it for a reason {they} can name, even if {they} never fully named it to you: a parent’s drinking, rage, or untreated depression; relentless criticism; conflict between the parents; something toward the grandchildren that crossed a line. The distance is not drift, protest, or story. It is protection — of {themselves}, {their} marriage, or most often {their} children.',
      backs: ['Minimizing: "it was one Christmas."',
              'Negotiating the boundary: "just supervised visits, then."',
              'Demanding trust on a schedule. Trust in this pattern is not owed. It is re-earned at the pace of the person who was harmed.'],
      hope: 'Time helps in this pattern — but only time with real, sustained change inside it. Shields read patterns, not performances.' },
    'The Standoff': {
      what: 'Nobody in this pattern thinks of themselves as estranged. They think of themselves as owed an apology. The last contact ended over a concrete grievance — money, a business, a will, a betrayal, words that can’t be unsaid — and both sides retreated to positions with remarkably similar shapes: I’d talk tomorrow if they would just acknowledge what they did. Standoffs don’t resolve by justice. Nobody wins one.',
      backs: ['The conditional overture: "I’ll apologize for my part if you’ll own yours." The other side always hears it in the original language.',
              'Waiting for {them} to move first — the pattern where parents wait the longest and lose the most.',
              'Keeping score. Every day spent being right is a day not spent being close.'],
      hope: 'Standoffs resolve when one person decides the relationship matters more than the ruling and goes first — without surrendering dignity or truth. When this pattern moves, it often moves fastest of all.' },
  };
  const PATTERN_KEY = { 'The Slow Fade': 'fade', 'The Rupture': 'rupture', 'The Rewrite': 'rewrite', 'The New Household': 'household', 'The Shielded Door': 'shielded', 'The Standoff': 'standoff' };

  const SILENCES = {
    testing: { name: 'a testing silence',
      what: 'A testing silence is a question: what happens when I stop holding this relationship up by myself? {They} {has} stepped back to watch. Messages are still read, sometimes within minutes; news still leaks through a sibling or the family group chat. {They} {has} not sealed the house — {they} {wants} to find out whether you can hear anything quieter than a slammed door.',
      ask: 'It asks for the hardest thing right now: not reaching out. Met with pursuit — more messages, guilt, escalation — it gets its answer (nothing has changed) and it hardens. Met with a real pause and then a well-built re-entry, it can move in weeks.',
      time: 'Honest timeline: weeks to a few months. The most responsive of the three silences, and the most easily spoiled by speed.' },
    protective: { name: 'a protective silence',
      what: 'A protective silence is not a question. It is a bandage. {They} stepped away not to see what you’ll do, but to stop a bleeding of {their} own — {their} peace, {their} marriage, {their} footing as a parent. Messages go unread for weeks, or get read late in flat batches. There are no tests and no signals, because {their} attention is turned inward.',
      ask: 'It asks for honored distance on a longer clock, with rare, feather-light signals that the door is open and costs nothing to walk through. Pressure of any kind is the very cost this silence exists to escape. One daughter told her mother afterward: "I didn’t have enough of me left to be anyone’s daughter that year."',
      time: 'Honest timeline: months to a year or more — and it tracks {their} repair, not your effort.' },
    hardened: { name: 'a hardened silence',
      what: 'A hardened silence has stopped being a response and become a settlement: the number blocked for years, mail returned, a wedding you learned about afterward. Early silences have temperature — anger, grief, vigilance. This one is room temperature. {They} {has} built a life that no longer requires resolving it.',
      ask: 'Catherine will not soften this: it is the slowest ground in the book, and no method — hers or anyone’s — can promise it turns. But it turns more often than parents believe, and almost never because of something a parent sends. It opens from the inside — a birth, a divorce, a diagnosis, {their} own child asking "why don’t we see Grandma?" — and everything then depends on what {they} {finds} when {they} {looks} out: a parent still campaigning, or a parent visibly changed, at peace, and findable.',
      time: 'Honest timeline: years. The work is to be worth discovering when contact becomes thinkable. Catherine’s own father got his opening at year twenty.' },
  };

  // What the parent told us, said back in their own terms (the "why this fits" line).
  const START_SAID = {
    fade: 'there was no fight, and the calls just got shorter',
    rupture: 'there was one event everyone can name',
    rewrite: 'a letter or talk described a childhood you don’t recognize',
    household: 'the distance started after {they} met {their} partner',
    shielded: '{they} named something in your family {they} {needs} distance from',
    standoff: 'it began with a falling-out over money, property or a betrayal',
  };
  const HEARD_SAID = {
    fade: '“We’re just really busy”',
    rupture: '“I’m done. Don’t contact me”',
    rewrite: 'words like toxic, boundaries or trauma',
    household: 'plans and replies coming through {their} partner',
    shielded: 'drinking, temper, or how the grandkids were treated',
    standoff: '“Not until you apologize”',
  };
  const TRIED_SAID = { letter: 'a long letter explaining your side', apologise: 'apologizing more than once', relative: 'asking a relative to step in',
    talk: 'a heartfelt talk', gifts: 'cards and gifts', space: 'giving {them} space', therapy: 'therapy or counseling' };
  const GOAL_SAID = { voice: 'hearing {their} voice again', grandchildren: 'seeing your grandchildren', sleep: 'sleeping without replaying it all',
    'done-everything': 'knowing you’ve done everything you can', ease: 'talking without it feeling tense' };

  const BAND_LABEL = { overdrawn: 'Overdrawn', 'running-low': 'Running Low', rebuilding: 'Rebuilding', steady: 'Steady' };
  const PAGE_PATTERN = PATTERNS[window.QUIZ_PATTERN] ? window.QUIZ_PATTERN : null;
  // call-<slug>.html (v2: video + Clarity Call, no book) sets window.QUIZ_PAGE = 'call'.
  const CALL = window.QUIZ_PAGE === 'call';

  function carry() {
    const out = new URLSearchParams();
    for (const [k, v] of QS) if (/^utm_/i.test(k) || k === 'fbclid' || k === 'src') out.set(k, v);
    return out.toString();
  }
  function withSrc(url, src) {
    const extra = new URLSearchParams(carry()); extra.set('src', src);
    return url + (url.includes('?') ? '&' : '?') + extra.toString();
  }
  function el(id) { return document.getElementById(id); }
  function text(id, s) { const e = el(id); if (e) e.textContent = s; }
  function list(items) { return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]; }
  const arr = (v) => Array.isArray(v) ? v : (v ? [v] : []);
  function patName(d) { return d ? (typeof d.pattern === 'string' ? d.pattern : d.pattern && d.pattern.name) : null; }

  function whyLine(d, pName, who) {
    const a = d && d.a; if (!a) return '';
    const key = PATTERN_KEY[pName], heard = arr(a.heard), start = START_SAID[a.start] ? a.start : null;
    const concern = a.start === 'shielded' || heard.includes('shielded');
    if (key === 'shielded' && concern && a.start !== 'shielded' && heard.includes('shielded'))
      return pron('Why this fits: you told us ' + HEARD_SAID.shielded + ' came up. When safety is part of the story, the distance usually works as a shield, whatever else started it.', who);
    if (start === key) {
      let s = 'Why this fits: you told us ' + START_SAID[key];
      if (heard.includes(key)) s += ', and you’ve heard ' + HEARD_SAID[key];
      s += '.';
      const elsewhere = heard.filter(h => h !== key && h !== 'none' && HEARD_SAID[h]);
      if (elsewhere.length && !heard.includes(key)) s += ' Some of what you’ve heard points to other patterns too. That’s common, and a Clarity Call can help sort out which one leads.';
      return pron(s, who);
    }
    if (!start && heard.includes(key)) return pron('You weren’t sure how it started, but you’ve heard ' + HEARD_SAID[key] + ', which is the clearest sign of this pattern.', who);
    if (!start && key === 'fade') return 'Your answers didn’t point clearly to one pattern, so this is the closest match: the Slow Fade is the most common of the six. A Clarity Call can pin down which one fits your family.';
    return '';
  }

  // The first instruction depends on the boundary, the track and the score (it used to say "overdrawn" to everyone).
  function firstInstruction(d, pName, who, bandKey) {
    const a = (d && d.a) || {};
    const concern = d && (d.concern || PATTERN_KEY[pName] === 'shielded');
    const boundary = d && (d.boundary || a.contact === 'blocked' || a.messages === 'blocked');
    if (d && d.track === 'strained' && !concern)
      return '<b>The first instruction: make every conversation cost less.</b> You still talk, so each one is a chance to make a deposit instead of a withdrawal. For now, keep calls shorter and warmer, and leave out the past, advice and “we never see you.” Catherine’s video above explains why.';
    if (concern)
      return pron('<b>The first instruction: honor the distance.</b> {They} named a reason for it, so don’t reach out to argue it, explain it or test it, and don’t send messages through relatives. Real, steady change on your side is what speaks in this pattern. Catherine’s video above explains where that starts.', who);
    if (boundary)
      return pron('<b>The first instruction: honor the boundary.</b> {They} asked for no contact, so don’t reach out, and don’t send messages through relatives or friends. Respecting it is the first deposit you can make right now. What to do instead starts in Catherine’s video above, and gets specific to your family on a Clarity Call.', who);
    if (bandKey === 'rebuilding' || bandKey === 'steady')
      return '<b>The first instruction: pause before your next message.</b> Your Safety Account isn’t empty, which is good news, but the next contact matters more than the last one. When you do reach out, keep it short and warm, with no explanations, no requests and no pressure to reply. Catherine’s video above shows when and how.';
    const state = bandKey === 'running-low' ? 'already running low' : 'already overdrawn';
    return '<b>The first instruction: don’t reach out yet.</b> Every message, even a loving one, is a withdrawal from an account that is ' + state + '. What to do instead starts in Catherine’s video above, and gets specific to your family on a Clarity Call.';
  }

  function render(d) {
    const extra = carry();
    if (extra) document.querySelectorAll('a[href^="checkout.html"]').forEach(a => { a.href += (a.href.includes('?') ? '&' : '?') + extra; });

    const who = d && WHO[d.who] ? d.who : null;
    const first = d && d.first ? String(d.first).trim() : '';
    const dataPat = patName(d);
    const pName = PAGE_PATTERN || (PATTERNS[dataPat] ? dataPat : 'The Slow Fade');
    const P = PATTERNS[pName];
    const strained = !!(d && d.track === 'strained');
    const S = !strained && d && SILENCES[d.silence] ? SILENCES[d.silence] : null;
    const safety = d && Number.isInteger(d.safety) ? d.safety : null;
    const bandKey = d && d.band && typeof d.band === 'object' ? d.band.key : (d && typeof d.band === 'string' ? (Object.keys(BAND_LABEL).find(k => BAND_LABEL[k] === d.band) || '') : '');
    const bandLabel = d ? (typeof d.band === 'string' ? d.band : (d.band && (d.band.label || BAND_LABEL[d.band.key])) || '') : '';
    const a = (d && d.a) || {};

    text('qr-child', who ? pron('{child}', who) : 'your child');
    if (safety != null) {
      text('qr-score', String(safety));
      text('qr-band', bandLabel);
      el('qr-fill').style.left = Math.max(2, Math.min(98, safety)) + '%';
      const bar = document.querySelector('.qr-bar');
      if (bar) { bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', 'Safety Account ' + safety + ' out of 100: ' + bandLabel); }
    } else {
      // No result for this device or link: the pattern still reads.
      document.querySelectorAll('.qr-score, .qr-bar, .qr-bands').forEach(e => { e.hidden = true; });
      document.querySelector('.qr-note').textContent = 'We couldn’t load your Safety Account score on this device. Your pattern is below, and your full result is in the email we sent you. Or retake the quiz in about two minutes.';
      const retake = el('qr-retake'); if (retake) retake.hidden = false;
    }
    // The call page names the silence in the video heading right under this line, so the line stays short there.
    const lead = d && d.confidence === 'unsure' ? (first ? first + ', your' : 'Your') + ' closest match is ' : (first ? first + ', your' : 'Your') + ' family is in ';
    const line = lead + pName.replace(/^The /, 'the ') + ' pattern' + (S && !CALL ? ', with ' + S.name + '.' : '.');
    text('qr-line', line);
    const why = whyLine(d, pName, who);
    if (el('qr-why')) { el('qr-why').textContent = why; el('qr-why').hidden = !why; }
    text('qr-what', pron(P.what, who) + ' ' + pron(P.hope, who));
    document.querySelectorAll('.qr-pn').forEach(e => { e.textContent = pName; });
    el('qr-backs').innerHTML = P.backs.map(b => '<li>' + esc(pron(b, who)) + '</li>').join('');
    if (el('qr-first')) el('qr-first').innerHTML = firstInstruction(d, pName, who, bandKey);

    if (S) {
      text('qr-silname', S.name.replace(/^a /, ''));
      text('qr-silwhat', pron(S.what, who));
      text('qr-silask', CALL ? pron(S.ask, who).replace('the slowest ground in the book', 'the slowest ground of the three') : pron(S.ask, who));
      text('qr-siltime', pron(S.time, who));
    } else if (strained && CALL) {
      // Still talking: no silence to name. Say where things stand instead.
      const sec = el('qr-silname').closest('.qr-sec');
      sec.querySelector('.qr-sechead').textContent = 'Where things stand: you still talk';
      text('qr-silwhat', pron('You still talk to {them}, and that changes the first step. The door is open. The work now is to step out of the manager’s chair before a strained relationship hardens into a silent one.', who));
      ['qr-silask', 'qr-siltime'].forEach(id => { if (el(id)) el(id).hidden = true; });
    } else {
      el('qr-silname').closest('.qr-sec').hidden = true;
    }

    // Safety note: harm named, or addiction / mental health in the family. The call stays available; the team reviews fit.
    const concern = (d && d.concern) || PATTERN_KEY[pName] === 'shielded' || arr(a.situation).includes('addiction-mh');
    if (el('qr-care')) el('qr-care').hidden = !concern;

    // What they already tried, said back before the "why none of it worked" explanation.
    const tried = arr(a.tried).filter(t => TRIED_SAID[t]).map(t => pron(TRIED_SAID[t], who));
    if (el('qr-tried') && tried.length) { el('qr-tried').textContent = 'You told us you’ve tried ' + list(tried) + '. Each one made sense. Here is why it didn’t work.'; el('qr-tried').hidden = false; }

    // What would mean the most to them, said back where the call is offered.
    const goal = d && GOAL_SAID[d.goal] ? pron(d.goal === 'done-everything' && strained ? 'knowing you’re doing the right things' : GOAL_SAID[d.goal], who) : '';
    if (el('cb-goal') && goal) { el('cb-goal').textContent = 'You told us what would mean the most right now: ' + goal + '. That’s where your call starts.'; el('cb-goal').hidden = false; }

    // Proof next to the call: the couple's story for a parent whose spouse sees it differently, else the two contact stories.
    const spouse = arr(a.situation).includes('spouse-split');
    document.querySelectorAll('[data-proof]').forEach(q => { q.hidden = spouse ? q.dataset.proof === 'b' : q.dataset.proof === 'c'; });

    // Not ready for a call: Catherine's free live training (both tracks).
    const nr = el('qr-notready');
    if (nr) {
      el('nr-link').href = withSrc(THRIVE, strained ? 'quiz-notready-strained' : 'quiz-notready');
      if (strained) text('nr-text', pron('Start with Catherine’s free live training: how to step out of the manager’s chair before a strained relationship with {them} hardens into a closed one.', who));
    }
    // "Can't invest right now": the book (the call page shows this inside the call box).
    if (el('dq-book')) el('dq-book').href = withSrc(BOOK, 'quiz-dq');
    if (el('dq-thrive')) el('dq-thrive').href = withSrc(THRIVE, 'quiz-dq');

    // Book pages: still-talking parents get the training recommendation. Call pages: everyone is offered the call.
    if (!CALL && strained) strainedMode(d, who, S);
    el('qr').hidden = false;
    // The call page picks its video (pattern + silence + hook) and prefills its application from this.
    document.dispatchEvent(new CustomEvent('quiz-result', { detail: { data: d, pattern: pName, silence: S ? S.name : null } }));
  }

  // Book pages only (silence-<slug>.html on the book domain): still talking, but tense: the live training fits
  // them, not the book. Same diagnosis on top; the recommendation and the button change, the book page is hidden.
  function strainedMode(d, who, S) {
    const thrive = withSrc(THRIVE, 'quiz-strained');
    const silName = S ? S.name : 'a silence that has not hardened';
    const rec = document.createElement('p');
    rec.className = 'qr-rec';
    rec.innerHTML = pron('You still talk to {them}, and that changes the first step. Your silence is <b>' + silName + '</b>, which means the door is open. The fastest help is <b>Catherine’s free live training</b>: how to step out of the manager’s chair before a strained silence hardens into a closed one. Save your seat below.', who);
    let cta = el('qr-cta');
    if (!cta) { cta = document.createElement('a'); cta.className = 'qr-btn'; cta.id = 'qr-cta'; el('qr-what').after(cta); }
    cta.before(rec);
    cta.href = thrive;
    cta.innerHTML = '<span>Save my seat at Catherine’s free live training<small>Free · live on Zoom · spouses welcome</small></span>';
    const under = document.querySelector('.qr-under'); if (under) under.textContent = 'No camera, no talking, and no one is told you came.';
    const mech = el('qr-mech');
    if (mech) mech.innerHTML = 'Every relationship runs on an account of safety. Every contact is a deposit or a withdrawal. While you still talk, every conversation is a chance to make a deposit instead of a withdrawal, and most loving parents do not know which one they are making. <b>That is what the live training teaches.</b> Save your seat above.';
    document.querySelectorAll('body > *').forEach(e => {
      const tag = e.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'footer' || e.id === 'qr') return;
      if (e.classList.contains('helpbar') || e.classList.contains('logobar')) return;
      e.hidden = true; e.style.display = 'none';
    });
    document.title = 'Your Result — Catherine’s Free Live Training';
  }

  // A lead the quiz could not save (network, worker down): send it again from here, and count the Lead only once it is saved.
  async function retryLead(d) {
    if (!LIVE || !d || d.lead !== 'pending') return;
    let p = null; try { p = JSON.parse(localStorage.getItem('wh_pending_lead') || 'null'); } catch (e) {}
    if (!p || p.r !== d.r) return;
    try {
      const res = await fetch(API + '/quiz-lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: true });
      if (!res.ok) return;
    } catch (e) { return; }
    d.lead = 'saved';
    try { localStorage.setItem('wh_quiz', JSON.stringify(d)); localStorage.removeItem('wh_pending_lead'); } catch (e) {}
    try {
      if (localStorage.getItem('wh_lead_fired') !== d.r && window.fbq) {
        fbq('track', 'Lead', { content_name: 'Silence Quiz' }, { eventID: d.r });
        localStorage.setItem('wh_lead_fired', d.r);
      }
    } catch (e) {}
  }

  async function load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem('wh_quiz') || 'null'); } catch (e) {}
    if (d && typeof d !== 'object') d = null;
    const r = (QS.get('r') || '').toLowerCase();
    const want = /^[0-9a-f-]{36}$/.test(r);
    if (want && d && d.r !== r) d = null; // a saved result from another quiz never stands in for this link's result
    // Another device (or storage cleared): resolve the opaque id on the live domain only.
    if (want && !d && LIVE) {
      try {
        const res = await fetch(API + '/quiz-result?r=' + encodeURIComponent(r));
        if (res.ok) { const j = await res.json(); if (j && typeof j === 'object') { d = j; d.r = r; } }
      } catch (e) {}
    }
    // No link id: a saved result only counts when it belongs to this page's pattern.
    if (!want && d && PAGE_PATTERN && patName(d) && patName(d) !== PAGE_PATTERN) d = null;
    render(d);
    retryLead(d);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
