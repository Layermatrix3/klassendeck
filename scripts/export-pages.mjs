import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { join } from 'node:path';
const target = process.argv[2] || 'docs/lernspiele';
await mkdir(target, { recursive:true });
for (const module of ['woerterflotte','kommasprung']) {
  await mkdir(join(target,module), { recursive:true });
  const files = module === 'woerterflotte'
    ? ['index.html','manifest.json','sw.js','css','js','assets','data']
    : ['index.html','style.css','design.css','game.js'];
  for (const file of files) await cp(join('apps',module,file),join(target,module,file),{recursive:true});
  const htmlPath=join(target,module,'index.html');
  const html=(await readFile(htmlPath,'utf8')).replaceAll('href="/shared/','href="../shared/').replaceAll('href="/"','href="../"').replaceAll('src="/woerterflotte/','src="../woerterflotte/');
  await writeFile(htmlPath,html);
}
await mkdir(join(target,'shared/styles'),{recursive:true});
await cp('shared/styles/learning.css',join(target,'shared/styles/learning.css'));
const swPath=join(target,'woerterflotte/sw.js');
const sw=(await readFile(swPath,'utf8')).replaceAll('/shared/styles/learning.css','../shared/styles/learning.css').replace('woerterflotte-klassendeck-v1','woerterflotte-pages-v1');
await writeFile(swPath,sw);
await writeFile(join(target,'index.html'),`<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f5f5f7"><title>KlassenDeck – Lernspiele</title><link rel="stylesheet" href="./style.css"></head>
<body><main><header><span class="brand">KlassenDeck</span><span class="label">LERNEN & SPIELEN</span></header>
<section class="hero"><p class="eyebrow">DEIN DIGITALER KLASSENRAUM</p><h1>Spielend lernen.</h1><p>Entdecke die Lernspiele von KlassenDeck. Wähle ein Spiel und starte direkt – ohne Anmeldung.</p></section>
<section class="games" aria-label="Lernspiele">
<a class="game" href="./woerterflotte/"><img src="./woerterflotte/assets/radar.svg" alt=""><div><span class="eyebrow">DEUTSCH · WORTSCHATZ</span><h2>WörterFlotte</h2><p>Fremdwörter lernen und Schiffe versenken.</p></div><span class="arrow" aria-hidden="true">→</span></a>
<a class="game" href="./kommasprung/"><span class="icon" aria-hidden="true">,</span><div><span class="eyebrow">DEUTSCH · GRAMMATIK</span><h2>KommaSprung</h2><p>Springe an die richtige Stelle im Satz.</p></div><span class="arrow" aria-hidden="true">→</span></a>
</section>
<aside><strong>Für Lehrkräfte</strong><p>Beide Spiele können direkt im Unterricht genutzt werden. Der zentrale Lehrkraftbereich mit Anmeldung und Kontoverwaltung folgt mit dem KlassenDeck-Server. Online-Spiele benötigen Internet.</p></aside>
<footer>KlassenDeck · Browser-Version · <a href="../">Bisherige Version</a></footer></main></body></html>`);
await writeFile(join(target,'style.css'),`:root{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color-scheme:light dark;--bg:#f4f5f8;--card:#fff;--text:#1d2330;--muted:#636d7e;--accent:#0066c7;--line:#e1e4eb}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);min-height:100vh}main{max-width:980px;padding:24px;margin:auto}header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0 30px}.brand{font-weight:750;font-size:23px;letter-spacing:-.7px}.label,.eyebrow{font-size:11px;letter-spacing:1.2px;font-weight:700;color:var(--accent)}.hero{background:var(--card);border:1px solid var(--line);border-radius:32px;padding:clamp(25px,6vw,65px);box-shadow:0 12px 50px #26385a0d}.hero h1{font-size:clamp(42px,8vw,76px);letter-spacing:-.065em;line-height:1;margin:14px 0}.hero p:not(.eyebrow){color:var(--muted);max-width:48ch;font-size:18px;line-height:1.55}.games{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:20px 0}.game{display:flex;align-items:center;gap:16px;padding:24px;background:var(--card);border:1px solid var(--line);border-radius:25px;text-decoration:none;color:var(--text);box-shadow:0 10px 30px #26385a08;transition:transform .15s}.game:hover{transform:translateY(-2px)}.game img,.icon{width:64px;height:64px;border-radius:20px;flex-shrink:0}.icon{background:linear-gradient(135deg,#9c88fc,#674ccf);color:#fff;font-size:85px;line-height:.38;text-align:center;padding-top:15px;font-weight:700}.game h2{margin:7px 0;font-size:22px;letter-spacing:-.04em}.game p,aside p{font-size:14px;line-height:1.5;color:var(--muted);margin:0}.arrow{margin-left:auto;color:var(--accent);font-size:24px}aside{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:24px}aside p{margin-top:8px}footer{color:var(--muted);padding:24px 0;font-size:13px}a{color:var(--accent)}a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}@media(max-width:720px){.games{grid-template-columns:1fr}main{padding:18px}.game{padding:20px}}@media(prefers-color-scheme:dark){:root{--bg:#15181d;--card:#252a32;--text:#f4f5f7;--muted:#b4bdcb;--accent:#7bbcff;--line:#393f47}}`);
await writeFile(join(target,'.nojekyll'),'');
console.log('Public build: '+target);
