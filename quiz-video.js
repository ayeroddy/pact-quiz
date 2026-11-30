/* Quiz result page v2 — which of the 36 result videos a visitor sees.
   PATTERN-STATE-HOOK.mp4: 6 patterns × 3 silences × 2 hooks (H1/H2 = two openings of the
   same video, split 50/50 at the quiz gate — never a quiz answer). Served from R2 through the
   worker's /watch/quiz/ route. Pure: loaded by call-<slug>.html via <script src> and by
   tests/quiz-video.test.js via require(). */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.QuizVideo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BASE = 'https://pact-funnel-api.alex-f42.workers.dev/watch/quiz/';
  const PATTERN = { 'The Slow Fade': 'FADE', 'The Rupture': 'RUP', 'The Rewrite': 'REW',
    'The New Household': 'NH', 'The Shielded Door': 'SD', 'The Standoff': 'SO' };
  const SILENCE = { testing: 'TEST', protective: 'PROT', hardened: 'HARD' };
  const HOOK = { H1: 'H1', H2: 'H2' };

  // Unknowns fall back the same way the result card does: Slow Fade, testing silence, hook 1.
  function file(pattern, silence, hook) {
    return (PATTERN[pattern] || 'FADE') + '-' + (SILENCE[silence] || 'TEST') + '-' + (HOOK[hook] || 'H1') + '.mp4';
  }
  function url(pattern, silence, hook) { return BASE + file(pattern, silence, hook); }

  return { BASE, PATTERN, SILENCE, HOOK, file, url };
});
