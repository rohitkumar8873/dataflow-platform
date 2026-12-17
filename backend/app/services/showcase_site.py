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

from app.services import project_info_service, showcase_service as sc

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


def render(data: dict, info: dict, facts: dict, blobs: dict, inline: bool) -> str:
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
                       body="".join(blocks), built=built, catalog=html.escape(facts["catalog"]))


def _blobs(images: list[dict]) -> dict:
    blobs = {}
    for image in images:
        try:
            blobs[image["id"]] = sc.image_bytes(image)
        except Exception:  # noqa: BLE001 - a missing file only drops that picture
            continue
    return blobs


def build(inline: bool) -> tuple[str, dict]:
    """(index.html, {img/file: bytes}). inline=True puts the images inside the page (for the in-app preview)."""
    data = sc.load()
    info = project_info_service.get_info()
    facts = sc.facts()
    blobs = _blobs(data["images"])
    page = render(data, info, facts, blobs, inline)
    if TOKEN_RE.search(page):
        raise ValueError("Stopped: the site text contains something that looks like a token. Remove it and save.")
    files = {} if inline else {f"img/{i['file']}": blobs[i["id"]] for i in data["images"] if i["id"] in blobs}
    return page, files


def site_files() -> dict[str, bytes]:
    page, images = build(inline=False)
    readme = ("# Project showcase\n\nA static website made by DataFlow. Open index.html, or host this folder anywhere "
              "for free: drag it into vercel.com/new, run `npx vercel deploy --prod` inside it, or push it to a "
              "GitHub repository and turn on GitHub Pages.\n")
    return {"index.html": page.encode(), "README.md": readme.encode(), **images}


def build_zip() -> tuple[bytes, str]:
    files = site_files()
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
<div class="cta"><a class="primary" href="#solution">How it works</a><a class="ghost" href="#architecture">Architecture</a></div>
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
</body>
</html>
"""
