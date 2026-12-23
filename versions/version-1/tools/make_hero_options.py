"""Build hero layout previews (hero-a/b/c.html) from landing.html.
Only the hero markup is rearranged; words, buttons, globe and facts stay the same."""
import re, pathlib
APP = pathlib.Path(__file__).resolve().parent.parent / "app"
src = (APP / "landing.html").read_text(encoding="utf-8")

m = re.search(r'<section class="hero dots">.*?</section>', src, re.S)
hero = m.group(0)
H1 = re.search(r'<h1 .*?</h1>', hero, re.S).group(0)
SUB = re.search(r'<p class="sub.*?</p>', hero, re.S).group(0)
CTAS = re.search(r'<div class="ctas.*?</div>', hero, re.S).group(0)
GLOBE = re.search(r'<figure class="globe".*?</figure>', hero, re.S).group(0)
CAP = re.search(r'<figcaption>.*?</figcaption>', GLOBE, re.S).group(0)
FACTS = re.findall(r'<div><dt>.*?</dd></div>', hero, re.S)
assert len(FACTS) == 4

DESK = "@media (min-width:1181px) and (min-height:600px)"
BASE = """
.hx{text-align:left}
.hx h1{margin:0;max-width:none}
.hx .sub{margin:18px 0 0;max-width:620px}
.hx .ctas{justify-content:flex-start;margin-top:26px}
.hx .hfacts{margin-top:28px}
.hx .gstage{max-width:520px;margin:0 auto}
.hopt-tag{position:fixed;left:16px;bottom:16px;z-index:60;font:600 12px var(--f);letter-spacing:.04em;background:#141414;color:#fff;padding:8px 12px;border-radius:4px}
.hopt-tag a{color:#C8DC7A;margin-left:10px;text-decoration:none}
"""
FIT = """
  .hx{min-height:100vh;min-height:100svh;box-sizing:border-box;padding:104px 0 20px;display:flex;flex-direction:column}
  .hx>.wrap{flex:1;display:flex;flex-direction:column;justify-content:center;width:100%;box-sizing:border-box}
  .hx .gstage{max-width:none}
"""

V = {}
# A: text left, globe right, the four facts in one row along the bottom
V["a"] = dict(name="Split: text left, globe right", html=f'''<section class="hero dots hx hx-a">
  <div class="wrap">
    <div class="ha-top"><div class="ha-txt">{H1}
    {SUB}
    {CTAS}</div>
      {GLOBE}
    </div>
    <dl class="hfacts ha-facts rv">{"".join(FACTS)}</dl>
  </div>
</section>''', css=BASE + f"""
{DESK}{{{FIT}
  .ha-top{{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:40px;align-items:center}}
  .hx-a .gstage{{width:min(100%,calc(100svh - 380px));min-width:300px}}
  .ha-facts{{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0 32px;margin-top:22px}}
  .ha-facts div{{border-bottom:0;padding:14px 0 0}}
}}""")

# B: text left on top of a large globe that runs off the right edge
V["b"] = dict(name="Large globe off the right edge", html=f'''<section class="hero dots hx hx-b">
  <div class="wrap">
    <div class="hb-txt">{H1}
    {SUB}
    {CTAS}
    <dl class="hfacts hb-facts rv">{"".join(FACTS)}</dl></div>
  </div>
  <div class="hb-g">{GLOBE}</div>
</section>''', css=BASE + f"""
{DESK}{{{FIT}
  .hx-b{{position:relative;overflow:hidden}}
  .hb-txt{{position:relative;z-index:2;max-width:660px}}
  .hb-facts{{display:grid;grid-template-columns:1fr 1fr;gap:0 32px}}
  .hb-facts div{{padding:14px 0}}
  .hb-g{{position:absolute;z-index:1;top:94px;bottom:16px;right:0;left:50%;display:flex;align-items:center;justify-content:flex-end;pointer-events:none}}
  .hb-g .globe{{pointer-events:auto;width:min(calc(100svh - 150px),56vw);margin-right:calc(min(calc(100svh - 150px),56vw) * -0.16)}}
  .hb-g .gstage{{width:100%}}
  .hb-g figcaption{{width:84%;justify-content:center}}
}}""")

# C: centred text, globe rises from the bottom edge like a horizon; facts either side
V["c"] = dict(name="Centred text, globe rising from the bottom", html=f'''<section class="hero dots hx hx-c">
  <div class="wrap">
    <div class="hc-txt">{H1}
    {SUB}
    {CTAS}</div>
    <div class="hc-stage">
      <dl class="hfacts rv">{FACTS[0]}{FACTS[1]}</dl>
      {GLOBE.replace(CAP, "")}
      <dl class="hfacts rv">{FACTS[2]}{FACTS[3]}</dl>
    </div>
  </div>
  <div class="hc-cap globe">{CAP.replace("figcaption", "div")}</div>
</section>''', css=BASE + f"""
.hx-c .hc-txt{{text-align:center}}
.hx-c h1{{max-width:980px;margin:0 auto}}
.hx-c .sub{{margin:18px auto 0;max-width:760px}}
.hx-c .ctas{{justify-content:center}}
{DESK}{{
  .hx-c{{height:100vh;height:100svh;box-sizing:border-box;padding:104px 0 0;overflow:hidden;position:relative;display:flex;flex-direction:column}}
  .hx-c>.wrap{{flex:1;display:flex;flex-direction:column;min-height:0;width:100%;box-sizing:border-box}}
  .hx-c .sub{{margin-top:16px}}
  .hx-c .ctas{{margin-top:24px}}
  .hc-stage{{flex:1;min-height:0;display:grid;grid-template-columns:1fr minmax(0,min(600px,40vw)) 1fr;gap:48px;align-items:start;margin-top:28px}}
  .hc-stage .hfacts{{margin-top:24px}}
  .hc-stage .gstage{{width:100%;max-width:none}}
  .hc-cap{{position:absolute;left:0;right:0;bottom:14px;z-index:3;display:flex;justify-content:center;pointer-events:none}}
  .hc-cap>div{{display:flex;gap:6px 18px;font-size:12.5px;color:var(--mu);background:rgba(255,255,255,.9);padding:6px 14px;border:1px solid var(--ln);border-radius:4px}}
  .hc-cap span{{display:inline-flex;align-items:center;gap:8px}}
}}""")

for k, v in V.items():
    others = " ".join(f'<a href="hero-{o}.html">{o.upper()}</a>' for o in V if o != k)
    tag = f'<div class="hopt-tag">Hero option {k.upper()} · {v["name"]}{others}<a href="landing.html">Current</a></div>'
    out = src.replace(hero, v["html"], 1)
    out = out.replace("</body>", f'<style id="hero-option">{v["css"]}\n</style>\n{tag}\n</body>', 1)
    (APP / f"hero-{k}.html").write_text(out, encoding="utf-8")
    print("wrote", f"hero-{k}.html")
