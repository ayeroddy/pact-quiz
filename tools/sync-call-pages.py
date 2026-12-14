"""Copy call-rupture.html (the template) to the other five call-<pattern>.html pages.

The six result pages are identical apart from the <title> and the window.QUIZ_PATTERN line, so edit
call-rupture.html only, then run:  python tools/sync-call-pages.py
(This replaces the older build-quiz-pages.py step for the call pages: do not regenerate them from an older template.)
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = {
    'slow-fade': 'The Slow Fade', 'rupture': 'The Rupture', 'rewrite': 'The Rewrite',
    'new-household': 'The New Household', 'shielded-door': 'The Shielded Door', 'standoff': 'The Standoff',
}
src = (ROOT / 'call-rupture.html').read_text(encoding='utf-8')
assert src.count('<title>Your Result: The Rupture') == 1 and src.count('window.QUIZ_PATTERN = "The Rupture"') == 1
for slug, name in PAGES.items():
    out = src.replace('<title>Your Result: The Rupture', '<title>Your Result: ' + name)
    out = out.replace('window.QUIZ_PATTERN = "The Rupture"', 'window.QUIZ_PATTERN = "' + name + '"')
    (ROOT / ('call-' + slug + '.html')).write_text(out, encoding='utf-8', newline='')
    print('wrote call-' + slug + '.html')
