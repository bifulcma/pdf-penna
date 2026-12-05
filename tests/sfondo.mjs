// Test della v28 nel browser (05/12/2026): Safari su iPad annulla la scrittura nell'archivio quando l'app va in secondo piano
// («Salvataggio non riuscito: Archivio interrotto (app in secondo piano) (AbortError)»). Ora il tratto torna in coda,
// si salva al ritorno in primo piano e l'errore non compare; compare solo se la scrittura fallisce 3 volte ad app aperta.
// Uso: server statico su http://localhost:8088, poi: node tests/sfondo.mjs
import fs from 'node:fs';
import { sleep, OUT } from './cdp.mjs';
import { browser, device, pen, rect } from './touch.mjs';
const APP = process.env.APP || 'http://localhost:8088/index.html';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra !== '' && !cond ? '  — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); };
const HTML = `<!doctype html><html lang="it"><meta charset="utf-8"><style>@page{size:A4;margin:22mm}</style><p>Pagina di prova.</p></html>`;
const P = await browser(9397, 'strip');
const q = (expr) => P.eval('return ' + expr);
// Safari finto: le prossime N scritture sulle pagine vengono annullate (errore null, come su iPad); hidden comandabile
const SAFARI = `(() => {
  window.__abortN = 0; window.__hid = false;
  const orig = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (s, mode, ...r) {
    const t = orig.call(this, s, mode, ...r);
    if (mode === 'readwrite' && [].concat(s).includes('pages') && window.__abortN > 0) { window.__abortN--; queueMicrotask(() => { try { t.abort(); } catch {} }); }
    return t;
  };
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hid });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__hid ? 'hidden' : 'visible') });
  window.__vis = (h) => { window.__hid = h; document.dispatchEvent(new Event('visibilitychange')); };
  return 1; })()`;
const saved = () => q(`__penna.D.get('pages', __penna.nb.pages[0].rec.id).then((p) => p.strokes.length)`);
const state = () => q(`({ save: document.getElementById('save-state').dataset.state, err: !document.getElementById('errbox').hidden, msg: document.getElementById('err-msg').textContent })`);
try {
  await P.goto('file://' + (() => { fs.writeFileSync(OUT + '/sfondo.html', HTML); return OUT + '/sfondo.html'; })());
  const pr = await P.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  fs.writeFileSync(OUT + '/Sfondo.pdf', Buffer.from(pr.data, 'base64'));
  await device(P, 1024, 768);
  await P.goto(APP); await P.waitFor('window.__penna && document.getElementById("btn-new-nb")');
  await P.setFiles('#pdf-input', [OUT + '/Sfondo.pdf']);
  await P.waitFor(`!document.getElementById('notebook').hidden && __penna.nb.pages[0] && __penna.nb.pages[0].wrap.dataset.rendered==='1'`, 20000, 'PDF aperto');
  ok('app v28 o successiva', +(await q(`__penna.version`)).slice(1) >= 28);
  await P.eval(SAFARI);
  const pg = await rect(P, '.page');
  const line = (y) => Array.from({ length: 40 }, (_, i) => [Math.round(pg.x + 100 + i * 4), Math.round(pg.y + y)]);

  // 1. tratto, poi subito l'app va in secondo piano e Safari annulla la scrittura
  await P.eval(`window.__abortN = 1; return 1`);
  await pen(P, line(150));
  await P.eval(`__vis(true); return 1`);
  await sleep(600);
  let s = await state();
  ok('in secondo piano: scrittura annullata, nessun errore a schermo', !s.err, s);
  ok('in secondo piano: risulta «non salvato» e il tratto non è ancora nell’archivio', s.save === 'dirty' && (await saved()) === 0, { s, saved: await saved() });
  // 2. torno in primo piano: si salva da solo
  await P.eval(`__vis(false); return 1`);
  await sleep(800);
  s = await state();
  ok('di nuovo in primo piano: il tratto è salvato nell’archivio', (await saved()) === 1, await saved());
  ok('di nuovo in primo piano: «Salvato», nessun errore', s.save === 'saved' && !s.err, s);

  // 3. un annullamento ad app aperta: si riprova da solo dopo 1,5 s, nessun errore
  await P.eval(`window.__abortN = 1; return 1`);
  await pen(P, line(250));
  await sleep(4500);
  s = await state();
  ok('un annullamento ad app aperta: riprova da sola e salva', (await saved()) === 2 && s.save === 'saved' && !s.err, { s, saved: await saved() });

  // 4. annullata sempre: dopo 3 tentativi l'errore compare (e il tratto resta in coda)
  await P.eval(`window.__abortN = 100; return 1`);
  await pen(P, line(350));
  await sleep(7000);
  s = await state();
  ok('sempre annullata ad app aperta: dopo 3 tentativi compare l’errore', s.err && /Salvataggio non riuscito/.test(s.msg) && s.save === 'dirty', s);
  await P.eval(`window.__abortN = 0; document.getElementById('errbox').hidden = true; __vis(true); __vis(false); return 1`);
  await sleep(800);
  s = await state();
  ok('quando l’archivio torna a funzionare il tratto in coda si salva', (await saved()) === 3 && s.save === 'saved', { s, saved: await saved() });
} catch (e) {
  fail++; console.log('FAIL eccezione: ' + (e && e.stack || e));
} finally {
  try { await P.close(); } catch {}
  console.log(`\n${pass} ok, ${fail} falliti`);
  process.exit(fail ? 1 : 0);
}
