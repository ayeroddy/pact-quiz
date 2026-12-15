/* Member-story videos (.vt): the whole thumbnail is one big play button. One tap plays with sound and shows the
   native controls; only one video plays at a time on the page (the result video included). Shared by the result
   pages and booked.html. Fires a 'TestimonialPlay' custom event once per video per page on the live domain. */
(function () {
  const LIVE = /parentingadultstoday\.com$/.test(location.hostname);
  const all = () => Array.from(document.querySelectorAll('video'));
  const played = new Set();

  function pauseOthers(except) {
    all().forEach(o => { if (o !== except && !o.paused) o.pause(); });
  }

  document.querySelectorAll('.vt').forEach((box, i, list) => {
    const v = box.querySelector('video'), btn = box.querySelector('.vt-play');
    if (!v || !btn) return;
    btn.setAttribute('aria-label', 'Play member story ' + (i + 1) + ' of ' + list.length);
    function showError() {
      let e = box.querySelector('.vt-err');
      if (!e) { e = document.createElement('div'); e.className = 'vt-err'; e.setAttribute('role', 'status'); box.appendChild(e); }
      e.textContent = 'This video can’t play right now. Please try again in a moment.';
      btn.hidden = false; v.controls = false;
    }
    btn.addEventListener('click', () => {
      const e = box.querySelector('.vt-err'); if (e) e.remove();
      btn.hidden = true; v.controls = true; v.muted = false;
      const p = v.play();
      if (p && p.catch) p.catch(err => { if (err && err.name === 'NotAllowedError') { v.controls = true; } else showError(); });
      v.focus({ preventScroll: true });
    });
    v.setAttribute('tabindex', '-1');
    v.addEventListener('play', () => {
      pauseOthers(v);
      btn.hidden = true; v.controls = true;
      if (!played.has(i)) {
        played.add(i);
        if (LIVE) { try { fbq('trackCustom', 'TestimonialPlay', { video: i + 1 }); } catch (e) {} }
      }
    });
    v.addEventListener('ended', () => { v.controls = false; btn.hidden = false; btn.setAttribute('aria-label', 'Play member story ' + (i + 1) + ' of ' + list.length + ' again'); });
    v.addEventListener('error', showError);
    const src = v.querySelector('source'); if (src) src.addEventListener('error', showError);
  });

  // Any other video that starts with sound (the result video) pauses the member stories, and the reverse.
  all().forEach(o => { if (!o.closest('.vt')) o.addEventListener('play', () => { if (!o.muted) pauseOthers(o); }); });
  window.PactVideos = { pauseOthers };
})();
