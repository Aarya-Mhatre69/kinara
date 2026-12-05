"""Assemble the deployable static site in dist/ — a straight copy of the app (index.html + src/v2 + data + baked area).

  python tools/build_dist.py            # builds dist/ (minified bundle) and kinara-dist.zip
  python tools/build_dist.py --plain    # copies the readable source modules instead (debugging)
  python -m http.server 5174 --directory dist

There is ONE app: index.html in the project root. dist/ is only a trimmed copy of it (no raw data, no archived prototypes).
Deploy dist/ to any static host, e.g.
  Cloudflare Pages:  upload kinara-dist.zip in the dashboard, or  npx wrangler pages deploy dist --project-name kinara
  GitHub Pages:      see .github/workflows/pages.yml
"""
import json, os, re, shutil, subprocess, sys, zipfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DIST = os.path.join(ROOT, 'dist')
AREA = 'uran'

if os.path.exists(DIST):
    shutil.rmtree(DIST)
os.makedirs(DIST)

def cp(src, dst=None):
    s = os.path.join(ROOT, src); d = os.path.join(DIST, dst or src)
    os.makedirs(os.path.dirname(d), exist_ok=True)
    (shutil.copytree if os.path.isdir(s) else shutil.copy2)(s, d)

cp('index.html')
# every module the app imports (discovered, not hand-listed, so nothing can go missing)
seen = set()
def walk(rel):
    if rel in seen: return
    seen.add(rel); cp(rel)
    if not rel.endswith('.js'): return
    src = open(os.path.join(ROOT, rel), encoding='utf8').read()
    for m in re.findall(r"""from\s+['"](\.{1,2}/[^'"]+)['"]""", src) + re.findall(r"""new URL\(['"](\.{1,2}/[^'"]+)['"]""", src):
        walk(os.path.normpath(os.path.join(os.path.dirname(rel), m)).replace('\\', '/'))
walk('src/v2/main.js')
if '--plain' not in sys.argv:
    # Production: ship one minified bundle (+ the worker) instead of the readable modules. three.js still comes from the CDN import map.
    for rel in list(seen):
        if rel.endswith('.js'): os.remove(os.path.join(DIST, rel))
    shutil.rmtree(os.path.join(DIST, 'src'), ignore_errors=True)
    ext = ['--external:three', '--external:three/*', '--external:https://*']
    for entry in ('main', 'worker'):
        subprocess.run(f'npx -y esbuild@0.24.0 src/v2/{entry}.js --bundle --minify --format=esm --target=es2022 --legal-comments=none --outfile=dist/app/{entry}.js ' + ' '.join(ext), cwd=ROOT, shell=True, check=True)
    ip = os.path.join(DIST, 'index.html'); h = open(ip, encoding='utf8').read()
    assert 'src="src/v2/main.js"' in h; open(ip, 'w', encoding='utf8').write(h.replace('src="src/v2/main.js"', 'src="app/main.js"'))
    seen = {'app/main.js', 'app/worker.js'}
cp(f'areas/{AREA}')
cp('docs/ATTRIBUTION.md', 'ATTRIBUTION.md')
if os.path.exists(os.path.join(ROOT, 'docs/media/kinara.mp4')): cp('docs/media/kinara.mp4', 'media/kinara.mp4')  # the showcase film, linked from the README
open(os.path.join(DIST, '.nojekyll'), 'w').close()
json.dump({'cleanUrls': True, 'headers': [{'source': '/areas/(.*)', 'headers': [{'key': 'Cache-Control', 'value': 'public, max-age=86400'}]}, {'source': '/(.*)', 'headers': [{'key': 'X-Content-Type-Options', 'value': 'nosniff'}]}]}, open(os.path.join(DIST, 'vercel.json'), 'w'), indent=1)
open(os.path.join(DIST, '_headers'), 'w').write(
    '/areas/*\n  Cache-Control: public, max-age=86400\n/src/*\n  Cache-Control: public, max-age=300\n/*\n  X-Content-Type-Options: nosniff\n')

zpath = os.path.join(ROOT, 'kinara-dist.zip')
if os.path.exists(zpath): os.remove(zpath)
with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED) as z:
    for dp, _, fs in os.walk(DIST):
        for f in fs:
            full = os.path.join(dp, f); z.write(full, os.path.relpath(full, DIST))

total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DIST) for f in fs)
count = sum(len(fs) for _, _, fs in os.walk(DIST))
print(f'dist/: {count} files, {total/1e6:.2f} MB  ·  kinara-dist.zip {os.path.getsize(zpath)/1e6:.2f} MB')
print('modules:', ', '.join(sorted(s for s in seen if s.endswith('.js'))))
