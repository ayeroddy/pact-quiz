// node --test tests/   (no dependencies)
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../quiz-score.js');
const V = require('../quiz-video.js');

const estranged = (o) => Object.assign({ who: 'son', contact: 'stopped', start: 'fade', heard: ['none'], duration: '1-3y',
  messages: 'read-late', leaks: ['none'], tried: ['letter'], portrait: 'two', situation: ['none'], goal: 'voice' }, o);
const strained = (o) => Object.assign({ who: 'daughter', contact: 'strained', start: 'fade', heard: ['none'], duration: '<6m',
  tried: ['nothing'], portrait: 'three', situation: ['none'], goal: 'ease' }, o);

test('each Q3 answer gives its own pattern, clearly', () => {
  for (const [k, slug] of [['fade', 'slow-fade'], ['rupture', 'rupture'], ['rewrite', 'rewrite'], ['household', 'new-household'], ['shielded', 'shielded-door'], ['standoff', 'standoff']]) {
    const r = Q.score(estranged({ start: k, heard: [k] }));
    assert.strictEqual(r.pattern.slug, slug);
    assert.strictEqual(r.confidence, 'clear');
  }
});

test('a named safety concern always routes to The Shielded Door', () => {
  const r = Q.score(estranged({ start: 'fade', heard: ['shielded'] }));
  assert.strictEqual(r.pattern.key, 'shielded');
  assert.strictEqual(r.concern, true);
  assert.strictEqual(r.confidence, 'mixed');
  assert.strictEqual(Q.score(estranged({ start: 'unsure', heard: ['shielded', 'fade'] })).pattern.key, 'shielded');
});

test('"not sure" with nothing heard is Slow Fade, marked unsure', () => {
  const r = Q.score(estranged({ start: 'unsure', heard: ['none'] }));
  assert.strictEqual(r.pattern.key, 'fade');
  assert.strictEqual(r.confidence, 'unsure');
});

test('"not sure" plus one thing heard takes that pattern', () => {
  const r = Q.score(estranged({ start: 'unsure', heard: ['household'] }));
  assert.strictEqual(r.pattern.key, 'household');
  assert.strictEqual(r.confidence, 'mixed');
});

test('what was heard elsewhere marks the result mixed but keeps the Q3 pattern', () => {
  const r = Q.score(estranged({ start: 'rupture', heard: ['rewrite', 'standoff'] }));
  assert.strictEqual(r.pattern.key, 'rupture');
  assert.strictEqual(r.confidence, 'mixed');
});

test('strained track: no silence questions, testing silence for the video, track tag', () => {
  const r = Q.score(strained());
  assert.strictEqual(r.track, 'strained');
  assert.strictEqual(r.silence, 'testing');
  assert.ok(r.tags.includes('quiz-track-strained'));
  assert.strictEqual(r.fields['Quiz Messages'], '');
});

test('a still-talking parent with a calm history scores Steady, not Overdrawn', () => {
  const r = Q.score(strained());
  assert.ok(r.safety >= 75, r.safety);
  assert.strictEqual(r.band.key, 'steady');
});

test('the worst answers land at 14, Overdrawn (same as before the rescale)', () => {
  const r = Q.score(estranged({ contact: 'blocked', duration: '3y+', tried: ['letter', 'relative', 'apologise', 'talk'], portrait: 'none' }));
  assert.strictEqual(r.safety, 14);
  assert.strictEqual(r.band.key, 'overdrawn');
  assert.strictEqual(r.boundary, true);
});

test('rescaled score matches the old scale (count question removed)', () => {
  // old: stopped 14 + 1-3y 12 + letter 6 + count 1-3 6 + two 4 = 42 → 58. New without count: (14+12+6+4)=36*86/68=45.5 → 46 → 54.
  assert.strictEqual(Q.safetyScore(estranged({ count: '1-3' })), 58); // saved answers that still carry the count
  assert.strictEqual(Q.safetyScore(estranged()), 54);
});

test('silence: leaks rule out hardened; blocked + nothing gets through is hardened', () => {
  assert.strictEqual(Q.score(estranged({ messages: 'blocked', leaks: ['none'], duration: '3y+' })).silence, 'hardened');
  assert.strictEqual(Q.score(estranged({ messages: 'blocked', leaks: ['sibling'], duration: '3y+' })).silence, 'testing');
  assert.strictEqual(Q.score(estranged({ messages: 'read-no-reply', leaks: ['watches'], duration: '<6m' })).silence, 'testing');
});

test('boundary flag: blocked by contact or by messages', () => {
  assert.strictEqual(Q.score(estranged({ contact: 'blocked' })).boundary, true);
  assert.strictEqual(Q.score(estranged({ messages: 'blocked' })).boundary, true);
  assert.strictEqual(Q.score(estranged()).boundary, false);
});

test('priority tag: long guarded silence with grandchildren', () => {
  const r = Q.score(estranged({ duration: '3y+', messages: 'blocked', situation: ['grandchildren'] }));
  assert.ok(r.tags.includes('quiz-priority'));
});

test('payload fields keep the CRM names', () => {
  const r = Q.score(estranged());
  for (const k of ['Quiz Who', 'Quiz Contact', 'Quiz Goal', 'Quiz Start', 'Quiz Heard', 'Quiz Duration', 'Quiz Messages', 'Quiz Leaks', 'Quiz Tried', 'Quiz Count', 'Quiz Portrait', 'Quiz Situation', 'Quiz Pattern', 'Quiz Silence', 'Quiz Safety Score'])
    assert.ok(k in r.fields, k);
});

test('every pattern × silence × hook has a video file name', () => {
  for (const p of Object.values(Q.PATTERNS)) for (const s of ['testing', 'protective', 'hardened']) for (const h of ['H1', 'H2'])
    assert.match(V.file(p.name, s, h), /^(FADE|RUP|REW|NH|SD|SO)-(TEST|PROT|HARD)-H[12]\.mp4$/);
});
