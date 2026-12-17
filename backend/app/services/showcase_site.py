"""Builds the showcase website: one static index.html (plus img/), no build step, no server.

Every text is HTML-escaped. The page loads Mermaid from the jsDelivr CDN to draw the diagrams; everything else
(navigation, tabs, counters, lightbox, theme) is a few lines of plain JavaScript inside the page.
"""
import base64
import html
import io
import re
import zipfile
from datetime import datetime, timezone

import json

from app.services import project_info_service, public_ask_service, showcase_service as sc

TOKEN_RE = re.compile(r"(dapi[0-9a-f]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})", re.I)
MIME = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}
GROUPS = [  # nav entry, title, section keys
    ("overview", "Overview", ["agenda", "business_problem"]),
    ("solution", "Solution", ["implementation", "how_it_works", "key_features"]),
    ("architecture", "Architecture", ["architecture"]),
    ("data", "Data", ["data_ingestion", "transformations", "data_quality"]),
    ("results", "Results", []),
    ("build", "Build", ["implementation_details", "phases", "project_structure"]),
    ("challenges", "Challenges", []),
    ("scope", "Scope", ["in_scope", "out_of_scope", "assumptions"]),
    ("security", "Security & next", ["security_notes", "future_improvements"]),
]


def text_to_html(text: str) -> str:
    """Plain text to safe HTML: '- ' lines become a list, '1. ' lines a numbered list, the rest paragraphs."""
    out, items, kind, para = [], [], "", []

    def flush_list():
        nonlocal items, kind
        if items:
            out.append(f"<{kind}>" + "".join(f"<li>{i}</li>" for i in items) + f"</{kind}>")
        items, kind = [], ""

    def flush_para():
        nonlocal para
        if para:
            out.append("<p>" + "<br>".join(para) + "</p>")
        para = []

    for raw in (text or "").split("\n"):
        line = raw.strip()
        bullet = re.match(r"^[-*•]\s+(.*)", line)
        number = re.match(r"^\d+[.)]\s+(.*)", line)
        if bullet or number:
            flush_para()
            want = "ul" if bullet else "ol"
            if kind and kind != want:
                flush_list()
            kind = want
            items.append(html.escape((bullet or number).group(1)))
        elif not line:
            flush_list()
            flush_para()
        else:
            flush_list()
            para.append(html.escape(line))
    flush_list()
    flush_para()
    return "".join(out)


def _image_src(image: dict, inline: bool, blobs: dict) -> str:
    if inline:
        ext = image["file"].rsplit(".", 1)[-1]
        return f"data:{MIME.get(ext, 'image/png')};base64," + base64.b64encode(blobs[image["id"]]).decode()
    return f"img/{image['file']}"


def _gallery(images: list[dict], inline: bool, blobs: dict) -> str:
    cards = []
    for image in images:
        if image["id"] not in blobs:
            continue
        caption = html.escape(image.get("caption") or sc.IMAGE_KINDS.get(image.get("kind"), ""))
        cards.append(
            f'<figure class="shot reveal"><button type="button" class="zoom" aria-label="Enlarge: {caption}">'
            f'<img src="{_image_src(image, inline, blobs)}" alt="{caption}" loading="lazy"></button>'
            f"<figcaption>{caption}</figcaption></figure>")
    return f'<div class="gallery">{"".join(cards)}</div>' if cards else ""


def render(data: dict, info: dict, facts: dict, blobs: dict, inline: bool, ask: dict | None = None) -> str:
    name = html.escape(info.get("name") or facts["catalog"])
    tagline = html.escape(info.get("tagline") or "")
    sections = data["sections"]
    titles = {k: t for k, t, _ in sc.FIELDS}
    images = data["images"]
    by_kind = lambda *kinds: [i for i in images if i.get("kind") in kinds]  # noqa: E731
    pipeline, model = sc.pipeline_diagram(facts), sc.model_diagram(facts)

    blocks, nav = [], []
    for anchor, title, keys in GROUPS:
        parts = []
        cols = anchor == "scope"
        for key in keys:
            body = text_to_html(sections.get(key, ""))
            if body:
                wide = " wide" if len(keys) == 1 else ""  # a section with one text box uses the full width
                parts.append(f'<article class="card{wide} reveal"><h3>{html.escape(titles[key])}</h3>{body}</article>')
        if anchor == "architecture":
            tabs, panes = [], []
            for i, (label, code) in enumerate((("Pipeline flow", pipeline), ("Data model", model))):
                if code:
                    tabs.append(f'<button type="button" role="tab" class="tab" data-tab="d{i}">{label}</button>')
                    panes.append(f'<div class="pane" id="d{i}" role="tabpanel"><pre class="mermaid">'
                                 f"{html.escape(code)}</pre></div>")
            if tabs:
                parts.append('<article class="card wide reveal"><h3>Diagrams</h3>'
                             f'<div class="tabs" role="tablist">{"".join(tabs)}</div>{"".join(panes)}</article>')
            gallery = _gallery(by_kind("pipeline"), inline, blobs)
            if gallery:
                parts.append(f'<article class="card wide reveal"><h3>Pipeline</h3>{gallery}</article>')
        if anchor == "results":
            gallery = _gallery(by_kind("dashboard"), inline, blobs)
            if gallery:
                parts.append(f'<article class="card wide reveal"><h3>Dashboards</h3>{gallery}</article>')
        if anchor == "results" and ask:
            parts.append(_ask_card(ask))
        if anchor == "build":
            gallery = _gallery(by_kind("page", "other"), inline, blobs)
            if gallery:
                parts.append(f'<article class="card wide reveal"><h3>Screenshots</h3>{gallery}</article>')
        if anchor == "challenges" and data["errors"]:
            rows = []
            for i, e in enumerate(data["errors"], 1):
                cause = f'<p><b>Cause:</b> {html.escape(e["cause"])}</p>' if e.get("cause") else ""
                fix = f'<p><b>Fix:</b> {html.escape(e["fix"])}</p>' if e.get("fix") else ""
                rows.append(f'<details class="err"><summary><span class="num">{i}</span>{html.escape(e["problem"])}'
                            f"</summary>{cause}{fix}</details>")
            parts.append(f'<article class="card wide reveal"><h3>Errors faced and how they were fixed</h3>{"".join(rows)}</article>')
        if parts:
            nav.append(f'<a href="#{anchor}" data-nav="{anchor}">{title}</a>')
            grid = "grid three" if cols else "grid"
            blocks.append(f'<section id="{anchor}"><h2 class="reveal">{title}</h2><div class="{grid}">{"".join(parts)}</div></section>')

    stats = "".join(f'<div class="stat"><span class="count" data-to="{s["value"]}">0</span><span>{html.escape(s["label"])}</span></div>'
                    for s in sc.stats(facts))
    agenda = html.escape(sections.get("agenda", "").split("\n")[0]) if sections.get("agenda") else ""
    built = datetime.now(timezone.utc).strftime("%d %b %Y")
    return PAGE.format(name=name, tagline=tagline, agenda=agenda, stats=stats, nav="".join(nav),
                       body="".join(blocks), built=built, catalog=html.escape(facts["catalog"]),
                       ask_css=ASK_CSS if ask else "", ask_cta='<a class="ghost" href="#ask">Ask the data</a>' if ask else "", ask_script=_ask_script(ask) if ask else "")


def _ask_card(ask: dict) -> str:
    chips = "".join(f'<span class="chip">{html.escape(t)}</span>' for t in ask["tables"])
    ideas = "".join(f'<button type="button" class="idea">{html.escape(q)}</button>' for q in ask.get("examples") or [])
    return ('<article class="card wide reveal" id="ask"><h3>Ask the data</h3>'
            '<p>Ask a question in plain English. AI writes a read-only query on these summary tables and draws the '
            f'answer. Each answer is added to the dashboard below.</p><div class="chips">{chips}</div>'
            '<form class="askform" id="askform" autocomplete="off"><input id="askq" maxlength="300" '
            'placeholder="e.g. Which region has the highest revenue?" aria-label="Your question">'
            '<button type="button" id="askgo">Ask</button></form>'
            f'<div class="ideas">{ideas}</div><p class="askmsg" id="askmsg" role="status"></p>'
            '<div class="answers" id="answers"></div></article>')


def _ask_script(ask: dict) -> str:
    config = json.dumps({"api": ask["api"], "catalog": ask["catalog"], "token": ask["token"]}).replace("<", "\\u003c")
    return f'<script id="ask-config" type="application/json">{config}</script>' + ASK_SCRIPT


def _blobs(images: list[dict]) -> dict:
    blobs = {}
    for image in images:
        try:
            blobs[image["id"]] = sc.image_bytes(image)
        except Exception:  # noqa: BLE001 - a missing file only drops that picture
            continue
    return blobs


def _ask(api_url: str) -> dict | None:
    if not api_url:
        return None
    try:
        config = public_ask_service.site_config()
    except Exception:  # noqa: BLE001 - the question box is optional; the rest of the site still builds
        return None
    return {**config, "api": api_url.rstrip("/")} if config else None


def build(inline: bool, api_url: str = "") -> tuple[str, dict]:
    """(index.html, {img/file: bytes}). inline=True puts the images inside the page (for the in-app preview).
    api_url is this API's public address, for the "Ask the data" box (left out when it is off)."""
    data = sc.load()
    info = project_info_service.get_info()
    facts = sc.facts()
    blobs = _blobs(data["images"])
    page = render(data, info, facts, blobs, inline, _ask(api_url))
    if TOKEN_RE.search(page):
        raise ValueError("Stopped: the site text contains something that looks like a token. Remove it and save.")
    files = {} if inline else {f"img/{i['file']}": blobs[i["id"]] for i in data["images"] if i["id"] in blobs}
    return page, files


def site_files(api_url: str = "") -> dict[str, bytes]:
    page, images = build(inline=False, api_url=api_url)
    readme = ("# Project showcase\n\nA static website made by DataFlow. Open index.html, or host this folder anywhere "
              "for free: drag it into vercel.com/new, run `npx vercel deploy --prod` inside it, or push it to a "
              "GitHub repository and turn on GitHub Pages.\n")
    return {"index.html": page.encode(), "README.md": readme.encode(), **images}


def build_zip(api_url: str = "") -> tuple[bytes, str]:
    files = site_files(api_url)
    slug = re.sub(r"[^a-z0-9]+", "-", (project_info_service.get_info().get("name") or "project").lower()).strip("-")
    folder = f"{slug or 'project'}-showcase"
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for path, content in files.items():
            archive.writestr(f"{folder}/{path}", content)
    return buffer.getvalue(), f"{folder}.zip"


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{name}</title>
<meta name="description" content="{agenda}">
<style>
:root {{ --bg:#f8fafc; --card:#ffffff; --text:#0f172a; --muted:#475569; --line:#e2e8f0; --accent:#4f46e5; --soft:#eef2ff; }}
[data-theme=dark] {{ --bg:#0b1120; --card:#111827; --text:#e5e7eb; --muted:#9ca3af; --line:#1f2937; --accent:#818cf8; --soft:#1e1b4b; }}
* {{ box-sizing:border-box; }}
html {{ scroll-behavior:smooth; }}
body {{ margin:0; font:16px/1.65 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--text); }}
header.top {{ position:sticky; top:0; z-index:10; backdrop-filter:blur(8px); background:color-mix(in srgb,var(--bg) 85%,transparent); border-bottom:1px solid var(--line); }}
.bar {{ max-width:1120px; margin:auto; display:flex; align-items:center; gap:16px; padding:10px 20px; }}
.brand {{ font-weight:700; white-space:nowrap; }}
nav {{ display:flex; gap:4px; overflow-x:auto; flex:1; }}
nav a {{ color:var(--muted); text-decoration:none; padding:6px 10px; border-radius:8px; font-size:14px; white-space:nowrap; }}
nav a.on, nav a:hover {{ background:var(--soft); color:var(--accent); }}
.theme {{ border:1px solid var(--line); background:var(--card); color:var(--text); border-radius:8px; padding:6px 10px; cursor:pointer; }}
.hero {{ max-width:1120px; margin:auto; padding:72px 20px 40px; }}
.hero h1 {{ font-size:clamp(32px,5vw,52px); line-height:1.1; margin:0 0 12px; }}
.hero .tag {{ font-size:20px; color:var(--accent); margin:0 0 12px; }}
.hero .lead {{ font-size:18px; color:var(--muted); max-width:760px; }}
.stats {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin-top:32px; }}
.stat {{ background:var(--card); border:1px solid var(--line); border-radius:14px; padding:16px; display:flex; flex-direction:column; }}
.stat .count {{ font-size:32px; font-weight:700; color:var(--accent); }}
.stat span:last-child {{ color:var(--muted); font-size:14px; }}
.cta {{ margin-top:24px; display:flex; gap:10px; flex-wrap:wrap; }}
.cta a {{ text-decoration:none; padding:10px 16px; border-radius:10px; font-weight:600; }}
.cta a.primary {{ background:var(--accent); color:#fff; }}
.cta a.ghost {{ border:1px solid var(--line); color:var(--text); }}
main {{ max-width:1120px; margin:auto; padding:0 20px 80px; }}
section {{ padding-top:48px; scroll-margin-top:64px; }}
section h2 {{ font-size:28px; margin:0 0 16px; }}
.grid {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:16px; }}
.grid.three {{ grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); }}
.card {{ background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px 22px; }}
.card.wide {{ grid-column:1/-1; }}
.card h3 {{ margin:0 0 8px; font-size:18px; }}
.card p, .card li {{ color:var(--muted); }}
.card ul, .card ol {{ padding-left:20px; margin:8px 0; }}
.tabs {{ display:flex; gap:6px; margin:8px 0 12px; }}
.tab {{ border:1px solid var(--line); background:transparent; color:var(--text); padding:6px 12px; border-radius:999px; cursor:pointer; }}
.tab.on {{ background:var(--accent); color:#fff; border-color:var(--accent); }}
.pane {{ overflow-x:auto; }}
.pane.hide {{ display:none; }}
.mermaid {{ background:transparent; margin:0; }}
.gallery {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:14px; }}
.shot {{ margin:0; }}
.shot button {{ padding:0; border:1px solid var(--line); border-radius:12px; overflow:hidden; cursor:zoom-in; width:100%; background:none; }}
.shot img {{ display:block; width:100%; height:170px; object-fit:cover; transition:transform .3s; }}
.shot button:hover img {{ transform:scale(1.04); }}
.shot figcaption {{ font-size:14px; color:var(--muted); margin-top:6px; }}
.err {{ border:1px solid var(--line); border-radius:12px; padding:10px 14px; margin:8px 0; }}
.err summary {{ cursor:pointer; font-weight:600; list-style:none; display:flex; gap:10px; align-items:center; }}
.err .num {{ background:var(--soft); color:var(--accent); border-radius:999px; min-width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; font-size:13px; }}
.err p {{ margin:8px 0 0 36px; }}
.lightbox {{ position:fixed; inset:0; background:rgba(0,0,0,.85); display:none; align-items:center; justify-content:center; z-index:50; cursor:zoom-out; padding:24px; }}
.lightbox.open {{ display:flex; }}
.lightbox img {{ max-width:100%; max-height:100%; border-radius:8px; }}
.reveal {{ opacity:0; transform:translateY(16px); transition:opacity .5s, transform .5s; }}
.reveal.in {{ opacity:1; transform:none; }}
footer {{ border-top:1px solid var(--line); color:var(--muted); font-size:14px; text-align:center; padding:24px; }}
.top-btn {{ position:fixed; right:18px; bottom:18px; border:none; background:var(--accent); color:#fff; width:42px; height:42px; border-radius:50%; font-size:18px; cursor:pointer; opacity:0; transition:opacity .3s; }}
.top-btn.show {{ opacity:1; }}
{ask_css}
@media (prefers-reduced-motion: reduce) {{ .reveal {{ opacity:1; transform:none; transition:none; }} html {{ scroll-behavior:auto; }} }}
</style>
</head>
<body>
<header class="top"><div class="bar"><span class="brand">{name}</span><nav>{nav}</nav>
<button type="button" class="theme" id="theme" aria-label="Switch light or dark theme">Dark</button></div></header>
<div class="hero">
<h1>{name}</h1>
<p class="tag">{tagline}</p>
<p class="lead">{agenda}</p>
<div class="cta"><a class="primary" href="#solution">How it works</a><a class="ghost" href="#architecture">Architecture</a>{ask_cta}</div>
<div class="stats">{stats}</div>
</div>
<main>{body}</main>
<footer>Built with DataFlow on Databricks · catalog {catalog} · updated {built}</footer>
<div class="lightbox" id="lightbox" role="dialog" aria-label="Enlarged image"><img alt=""></div>
<button type="button" class="top-btn" id="top" aria-label="Back to top">↑</button>
<script>
(function () {{
  var root = document.documentElement, store = {{}};
  try {{ store = window.localStorage; }} catch (e) {{}}
  var saved = store && store.getItem ? store.getItem('showcase-theme') : null;
  var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  var themeBtn = document.getElementById('theme');
  function paint() {{ root.dataset.theme = dark ? 'dark' : 'light'; themeBtn.textContent = dark ? 'Light' : 'Dark'; }}
  paint();
  themeBtn.onclick = function () {{
    dark = !dark; paint();
    try {{ store.setItem('showcase-theme', root.dataset.theme); }} catch (e) {{}}
  }};
  var seen = new IntersectionObserver(function (list) {{
    list.forEach(function (e) {{ if (e.isIntersecting) {{ e.target.classList.add('in'); seen.unobserve(e.target); }} }});
  }}, {{ threshold: 0.08 }});
  document.querySelectorAll('.reveal').forEach(function (el) {{ seen.observe(el); }});
  var links = document.querySelectorAll('nav a');
  var spy = new IntersectionObserver(function (list) {{
    list.forEach(function (e) {{
      if (e.isIntersecting) links.forEach(function (a) {{ a.classList.toggle('on', a.dataset.nav === e.target.id); }});
    }});
  }}, {{ rootMargin: '-45% 0px -50% 0px' }});
  document.querySelectorAll('main section').forEach(function (s) {{ spy.observe(s); }});
  document.querySelectorAll('.count').forEach(function (el) {{
    var to = +el.dataset.to, start = null;
    function step(t) {{ if (!start) start = t; var p = Math.min((t - start) / 900, 1); el.textContent = Math.round(to * p); if (p < 1) requestAnimationFrame(step); }}
    requestAnimationFrame(step);
  }});
  var box = document.getElementById('lightbox');
  document.querySelectorAll('.zoom').forEach(function (b) {{
    b.onclick = function () {{ var img = b.querySelector('img'); box.querySelector('img').src = img.src; box.querySelector('img').alt = img.alt; box.classList.add('open'); }};
  }});
  box.onclick = function () {{ box.classList.remove('open'); }};
  document.addEventListener('keydown', function (e) {{ if (e.key === 'Escape') box.classList.remove('open'); }});
  var top = document.getElementById('top');
  window.addEventListener('scroll', function () {{ top.classList.toggle('show', window.scrollY > 600); }});
  top.onclick = function () {{ window.scrollTo(0, 0); }};
  window.showTab = function (id) {{
    document.querySelectorAll('.tab').forEach(function (t) {{ t.classList.toggle('on', t.dataset.tab === id); }});
    document.querySelectorAll('.pane').forEach(function (p) {{ p.classList.toggle('hide', p.id !== id); }});
  }};
  document.querySelectorAll('.tab').forEach(function (t) {{ t.onclick = function () {{ window.showTab(t.dataset.tab); }}; }});
}})();
</script>
<script type="module">
const first = document.querySelector('.tab');
try {{
  const mermaid = (await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs')).default;
  mermaid.initialize({{ startOnLoad: false, securityLevel: 'strict', theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default' }});
  await mermaid.run({{ querySelector: '.mermaid' }});
}} catch (e) {{
  document.querySelectorAll('.mermaid').forEach(function (el) {{ el.style.whiteSpace = 'pre'; }});
}}
if (first) window.showTab(first.dataset.tab);
</script>
{ask_script}
</body>
</html>
"""

# The "Ask the data" box. Plain JavaScript: answers are drawn with SVG built from DOM nodes and textContent,
# never innerHTML, so nothing a visitor or the data says can run as code on the page.
ASK_CSS = """
.chips { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0; }
.chip { background:var(--soft); color:var(--accent); border-radius:999px; padding:2px 10px; font-size:13px; }
.askform { display:flex; gap:8px; margin:12px 0 8px; }
.askform input { flex:1; min-width:0; border:1px solid var(--line); background:var(--bg); color:var(--text); border-radius:10px; padding:10px 12px; font:inherit; }
.askform button { background:var(--accent); color:#fff; border:none; border-radius:10px; padding:10px 18px; font-weight:600; cursor:pointer; }
.askform button:disabled { opacity:.6; cursor:wait; }
.ideas { display:flex; flex-wrap:wrap; gap:6px; }
.idea { border:1px dashed var(--line); background:transparent; color:var(--muted); border-radius:999px; padding:4px 12px; font-size:13px; cursor:pointer; }
.idea:hover { color:var(--accent); border-color:var(--accent); }
.askmsg { min-height:1.4em; color:var(--muted); font-size:14px; }
.askmsg.bad { color:#dc2626; }
.answers { display:grid; grid-template-columns:repeat(auto-fill,minmax(320px,1fr)); gap:14px; margin-top:8px; }
.answer { border:1px solid var(--line); border-radius:14px; padding:14px 16px; background:var(--bg); position:relative; }
.answer h4 { margin:0 26px 8px 0; font-size:15px; }
#ask { scroll-margin-top:72px; }
.answer .x { position:absolute; top:8px; right:10px; border:none; background:none; color:var(--muted); cursor:pointer; font-size:18px; }
.answer .kpi { font-size:40px; font-weight:700; color:var(--accent); margin:8px 0 0; }
.answer .kpil { color:var(--muted); font-size:13px; }
.answer svg { width:100%; height:auto; display:block; }
.answer svg text { fill:var(--muted); font-size:11px; }
.answer details { margin-top:8px; font-size:13px; color:var(--muted); }
.answer pre { white-space:pre-wrap; word-break:break-word; background:var(--card); border:1px solid var(--line); border-radius:8px; padding:8px; }
.answer table { border-collapse:collapse; width:100%; font-size:13px; }
.answer th, .answer td { border-bottom:1px solid var(--line); padding:4px 6px; text-align:left; }
.tablewrap { max-height:260px; overflow:auto; }
"""

ASK_SCRIPT = """<script>
(function () {
  var cfg = JSON.parse(document.getElementById('ask-config').textContent);
  var form = document.getElementById('askform'), q = document.getElementById('askq'), go = document.getElementById('askgo');
  var msg = document.getElementById('askmsg'), list = document.getElementById('answers');
  var SVG = 'http://www.w3.org/2000/svg';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = document.createElementNS(SVG, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function fmt(v) { var n = Number(v); if (!isFinite(n)) return String(v); return Math.abs(n) >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 0 }) : String(Math.round(n * 100) / 100); }
  function say(text, bad) { msg.textContent = text; msg.className = 'askmsg' + (bad ? ' bad' : ''); }
  function table(cols, rows) {
    var wrap = el('div', 'tablewrap'), t = el('table'), head = el('tr');
    cols.forEach(function (c) { head.appendChild(el('th', '', c)); }); t.appendChild(head);
    rows.forEach(function (r) { var tr = el('tr'); cols.forEach(function (c) { tr.appendChild(el('td', '', r[c] === null ? '' : fmt(r[c]))); }); t.appendChild(tr); });
    wrap.appendChild(t); return wrap;
  }
  function bars(rows, label, value) {
    var w = 460, rowH = 26, left = 120, max = Math.max.apply(null, rows.map(function (r) { return Math.abs(Number(r[value])) || 0; })) || 1;
    var s = sv('svg', { viewBox: '0 0 ' + w + ' ' + (rows.length * rowH + 6), role: 'img' });
    rows.forEach(function (r, i) {
      var y = i * rowH + 4, len = Math.max(2, (Math.abs(Number(r[value])) || 0) / max * (w - left - 70));
      var name = sv('text', { x: left - 6, y: y + 15, 'text-anchor': 'end' }); name.textContent = String(r[label] === null ? 'null' : r[label]).slice(0, 18); s.appendChild(name);
      s.appendChild(sv('rect', { x: left, y: y + 3, width: len, height: rowH - 9, rx: 4, fill: 'var(--accent)' }));
      var val = sv('text', { x: left + len + 6, y: y + 15 }); val.textContent = fmt(r[value]); s.appendChild(val);
    });
    return s;
  }
  function line(rows, label, value) {
    var w = 460, h = 200, pad = 34, data = rows.slice().sort(function (a, b) { return String(a[label]) < String(b[label]) ? -1 : 1; });
    var nums = data.map(function (r) { return Number(r[value]) || 0; });
    var lo = Math.min.apply(null, nums.concat(0)), hi = Math.max.apply(null, nums) || 1;
    var x = function (i) { return pad + (data.length < 2 ? (w - 2 * pad) / 2 : i * (w - 2 * pad) / (data.length - 1)); };
    var y = function (v) { return h - pad - (v - lo) / ((hi - lo) || 1) * (h - 2 * pad); };
    var s = sv('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img' });
    s.appendChild(sv('line', { x1: pad, y1: h - pad, x2: w - pad, y2: h - pad, stroke: 'var(--line)' }));
    s.appendChild(sv('polyline', { points: nums.map(function (v, i) { return x(i) + ',' + y(v); }).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }));
    nums.forEach(function (v, i) { s.appendChild(sv('circle', { cx: x(i), cy: y(v), r: 3, fill: 'var(--accent)' })); });
    [[0, 'start'], [data.length - 1, 'end']].forEach(function (p) {
      if (!data[p[0]]) return; var t = sv('text', { x: x(p[0]), y: h - 10, 'text-anchor': p[1] }); t.textContent = String(data[p[0]][label]).slice(0, 10); s.appendChild(t);
    });
    var top = sv('text', { x: 4, y: y(hi) + 4 }); top.textContent = fmt(hi); s.appendChild(top);
    return s;
  }
  function show(a) {
    var card = el('div', 'answer'), close = el('button', 'x', '×');
    close.type = 'button'; close.setAttribute('aria-label', 'Remove this answer'); close.onclick = function () { card.remove(); };
    card.appendChild(close); card.appendChild(el('h4', '', a.question));
    var c = a.chart || { type: 'table' };
    if (!a.rows.length) card.appendChild(el('p', '', 'No rows matched.'));
    else if (c.type === 'kpi') { card.appendChild(el('p', 'kpi', fmt(a.rows[0][c.value]))); card.appendChild(el('p', 'kpil', c.value)); }
    else if (c.type === 'bar') card.appendChild(bars(a.rows, c.label, c.value));
    else if (c.type === 'line') card.appendChild(line(a.rows, c.label, c.value));
    else card.appendChild(table(a.columns, a.rows));
    if (a.rows.length && c.type !== 'table') { var d = el('details'); d.appendChild(el('summary', '', 'Table')); d.appendChild(table(a.columns, a.rows)); card.appendChild(d); }
    var sql = el('details'); sql.appendChild(el('summary', '', 'SQL')); sql.appendChild(el('pre', '', a.sql)); card.appendChild(sql);
    list.insertBefore(card, list.firstChild);
  }
  function ask(text) {
    text = text.trim(); if (text.length < 3) { say('Type a question first.', true); return; }
    go.disabled = true; say('Thinking… The first question can take up to a minute while the server wakes up.');
    fetch(cfg.api + '/api/public/ask/' + encodeURIComponent(cfg.catalog), {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: cfg.token, question: text })
    }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (r) { if (!r.ok) throw new Error(r.body.detail || 'That did not work.'); show(r.body); say(''); q.value = ''; })
      .catch(function (e) { say(e.message === 'Failed to fetch' ? 'The server could not be reached. Try again in a minute.' : e.message, true); })
      .then(function () { go.disabled = false; });
  }
  // Click and Enter instead of a form submit, so it also works in the sandboxed in-app preview
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  go.addEventListener('click', function () { ask(q.value); });
  q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ask(q.value); } });
  document.querySelectorAll('.idea').forEach(function (b) { b.onclick = function () { q.value = b.textContent; ask(b.textContent); }; });
})();
</script>"""
