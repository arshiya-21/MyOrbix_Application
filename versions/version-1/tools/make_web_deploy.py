"""Build versions/version-1/deploy-web: the public website only (landing, sign-in, request pages
and the files they use), ready for Vercel. The app (studio, trace, maintenance) is not included.
On this copy, sign-in shows a message instead of opening the app, and the demo login is removed."""
import pathlib
import re
import shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = ROOT / "deploy-web"
PAGES = ["landing.html", "login.html", "request.html"]

# keep the Vercel link (.vercel) so re-deploys go to the same project; clear everything else
OUT.mkdir(exist_ok=True)
for p in OUT.iterdir():
    if p.name == ".vercel":
        continue
    shutil.rmtree(p) if p.is_dir() else p.unlink()

needed = set()
for page in PAGES:
    text = (APP / page).read_text(encoding="utf-8")
    needed.update(re.findall(r'(?:src|href|data-logo)="(assets/[^"#?]+)"', text))
    needed.update(re.findall(r"url\((assets/[^)'\"]+)\)", text))
needed.add("assets/landing/login-bg.webp")
# files loaded by scripts at run time (e.g. the Ask MyOrbix chatbot loads its own stylesheet)
for js in [n for n in list(needed) if n.endswith(".js")]:
    jt = (APP / js).read_text(encoding="utf-8", errors="ignore")
    for ref in re.findall(r"['\"]([\w./-]+\.(?:css|png|webp|svg))['\"]", jt):
        needed.add(ref if ref.startswith("assets/") else "assets/" + ref)

for rel in sorted(needed):
    src = APP / rel
    if not src.exists():
        print("missing (skipped):", rel)
        continue
    dst = OUT / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)

for page in PAGES:
    text = (APP / page).read_text(encoding="utf-8")
    if page == "login.html":
        text, n = re.subn(r"DEMO=\{email:'[^']*',hash:'[0-9a-f]*',name:'[^']*'\}", "DEMO={email:'',hash:'',name:''}", text)
        if n != 1:
            raise SystemExit("login.html: demo login line not found, so it could not be removed. Update make_web_deploy.py.")
        hook = ("<script>window.ORBIX_LOGIN_SUBMIT=function(){return Promise.reject(new Error("
                "'Sign-in opens once your plant is set up with MPM. Request an invite to get started.'))};</script>")
        text = text.replace("</head>", hook + "\n</head>", 1)
    (OUT / page).write_text(text, encoding="utf-8")

shutil.copy2(OUT / "landing.html", OUT / "index.html")
(OUT / "vercel.json").write_text('{\n  "cleanUrls": false,\n  "trailingSlash": false\n}\n', encoding="utf-8")
files = [p for p in OUT.rglob("*") if p.is_file()]
print(f"deploy-web: {len(files)} files, {sum(p.stat().st_size for p in files) / 1e6:.1f} MB")
