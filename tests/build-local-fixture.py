"""Make an isolated browser fixture, never used for production.
Run from repo: python3 tests/build-local-fixture.py /tmp/rwdent-test [--jspdf PATH]
Destination must be a new directory outside the repo. Only fake records are seeded.
"""
import argparse, pathlib, re, shutil
p=argparse.ArgumentParser();p.add_argument('destination',type=pathlib.Path);p.add_argument('--jspdf',type=pathlib.Path);p.add_argument('--pdfjs',type=pathlib.Path,help='Diretório legacy/build da versão exata do leitor PDF');args=p.parse_args()
src=pathlib.Path(__file__).resolve().parents[1];dst=args.destination.resolve()
if dst.exists() or dst==src or src in dst.parents:raise SystemExit('Escolha um diretório novo fora do repositório.')
shutil.copytree(src,dst,ignore=shutil.ignore_patterns('.git','node_modules','__pycache__'))
shutil.copyfile(src/'tests/fixtures/rw-fixture-db.js',dst/'rw-fixture-db.js')
for name in ('app.html','index.html','admin.html','anamnese.html'):
 f=dst/name;s=f.read_text()
 s=re.sub(r"(SUPABASE_URL\s*=\s*)'[^']+'",r"\1'https://fixture.invalid'",s)
 s=re.sub(r"(SUPABASE_ANON_KEY\s*=\s*)'[^']+'",r"\1'fixture-only'",s)
 s=re.sub(r'<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js[^"]+"></script>','<script src="rw-fixture-db.js"></script>',s)
 s=s.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; worker-src \'none\'; form-action \'none\'">',1)
 assert 'fixture.invalid' in s and 'rw-fixture-db.js' in s
 f.write_text(s)
(dst/'painel-tv-config.js').write_text("window.RWDENT_TV_CONFIG = Object.freeze({url:'https://fixture.invalid',anonKey:'fixture-only'});\n")
f=dst/'rw-fixture-db.js';s=f.read_text();s=s.replace('const fixed=prices.find(p=>p.id===5);','const endo=prices.find(p=>p.id===25);endo.precoFinal=987.65;endo._precoManual=true;\n   const fixed=prices.find(p=>p.id===5);');f.write_text(s)
if args.jspdf:
 shutil.copyfile(args.jspdf,dst/'fixture-jspdf.js');f=dst/'app.html';s=f.read_text();s=re.sub(r'<script src="https://(?:cdnjs\.cloudflare\.com/ajax/libs/jspdf/[^/]+|cdn\.jsdelivr\.net/npm/jspdf@[^/]+/dist)/jspdf\.umd\.min\.js"[^>]*></script>','<script src="fixture-jspdf.js"></script>',s);f.write_text(s)
if args.pdfjs:
 for name in ('pdf.min.mjs','pdf.worker.min.mjs'):
  shutil.copyfile(args.pdfjs/name,dst/('fixture-'+name))
 f=dst/'app.html';s=f.read_text().replace('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs','./fixture-pdf.min.mjs').replace('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs','./fixture-pdf.worker.min.mjs').replace("worker-src 'none'","worker-src 'self' blob:");f.write_text(s)
print(f'Fixture isolada: {dst}. Os testes Playwright bloqueiam também todas as requisições externas e /api, salvo mocks locais explícitos.')
