// Test della v27 nel browser: GLM (cloud di Ollama) al posto di Gemma nel pannello Chiedi. Bridge VERO + Ollama finto.
// Uso: server statico su http://localhost:8088, poi: node tests/glm-app.mjs
import fs from 'node:fs';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { sleep, OUT } from './cdp.mjs';
import { browser, device } from './touch.mjs';
import { startOllama } from './fakeollama.mjs';
const APP = process.env.APP || 'http://localhost:8088/index.html';
const ORIGIN = new URL(APP).origin;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra !== '' && !cond ? '  — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); };
const PY = execFileSync('/usr/bin/which', ['python3']).toString().trim();
const TOKEN = execFileSync(PY, ['-c', 'import secrets;print(secrets.token_urlsafe(32))']).toString().trim();
const procs = [];
function bridge(port, ollama) {
  const home = fs.mkdtempSync(os.tmpdir() + '/sb-glm-');
  fs.writeFileSync(home + '/token', TOKEN + '\n', { mode: 0o600 });
  fs.writeFileSync(home + '/config.json', JSON.stringify({ port, ollama_url: 'http://127.0.0.1:' + ollama, backup_dir: '', allowed_origins: ['https://bifulcma.github.io', ORIGIN] }));
  procs.push(spawn(PY, [new URL('../studio-bridge/bridge.py', import.meta.url).pathname], { env: { ...process.env, STUDIO_BRIDGE_HOME: home }, stdio: 'ignore' }));
}
const GLM = 'glm-5.3-flash:cloud';
const olA = await startOllama(11941, { models: ['qwen3:14b', 'gemma3:4b', GLM], delay: 5 });
const olB = await startOllama(11942, { models: ['qwen3:14b', 'gemma3:4b'], delay: 5 });
bridge(8741, 11941); bridge(8742, 11942);
for (const p of [8741, 8742]) for (let i = 0; i < 80; i++) { try { if ((await fetch('http://127.0.0.1:' + p + '/')).ok) break; } catch {} await sleep(100); }
const HTML = `<!doctype html><html lang="it"><meta charset="utf-8"><style>@page{size:A4;margin:22mm}</style><h1>Quaderno di prova</h1><p>La grazia non spezza il lógos umano.</p></html>`;
const P = await browser(9398, 'strip');
const q = (expr) => P.eval('return ' + expr);
const srcs = () => q(`[...document.querySelectorAll('.ask-src button')].filter((b) => !b.hidden && b.dataset.src !== 'argon').map((b) => b.dataset.src + (b.classList.contains('on') ? '*' : '')).join(' ')`);
async function open(port, src) {
  await P.goto(APP); await P.waitFor('window.__penna && document.getElementById("btn-new-nb")');
  await P.eval(`localStorage.setItem('penna.ai', JSON.stringify({ url: 'http://127.0.0.1:${port}', token: ${JSON.stringify(TOKEN)}, privacy: 1, src: ${JSON.stringify(src)}, model: {} })); return 1`);
  await P.reload(); await P.waitFor('window.__penna && document.getElementById("btn-new-nb")');
  await P.waitFor(`__penna.ask.cfg.health && __penna.ask.cfg.health.at && 'glm' in __penna.ask.cfg.health && __penna.ask.cfg.health.qwen`, 10000, 'salute del bridge');
  await sleep(300);
  if (await q(`document.getElementById('notebook').hidden`)) { await P.setFiles('#pdf-input', [OUT + '/Glm.pdf']); await P.waitFor(`!document.getElementById('notebook').hidden && __penna.nb.pages[0] && __penna.nb.pages[0].wrap.dataset.rendered==='1'`, 20000, 'PDF aperto'); }
  await P.eval(`__penna.ask.open(false); return 1`); await sleep(300);
}
try {
  await P.goto('file://' + (() => { fs.writeFileSync(OUT + '/glm.html', HTML); return OUT + '/glm.html'; })());
  fs.writeFileSync(OUT + '/Glm.pdf', Buffer.from((await P.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })).data, 'base64'));
  await device(P, 1024, 768);

  // 1. Mac con GLM: nel pannello GLM al posto di Gemma; chi usava Gemma passa a GLM
  await open(8741, 'gemma');
  ok('app v27 o successiva', +(await q(`__penna.version`)).slice(1) >= 27);
  ok('pannello: Muse, GLM, Claude (Gemma non si vede); GLM scelto al posto di Gemma', (await srcs()) === 'qwen glm* claude', await srcs());
  ok('il pulsante dice «GLM · cloud, veloce»', (await q(`document.querySelector('.ask-src [data-src="glm"]').textContent`)) === 'GLMcloud, veloce');
  // la prima volta: avviso che GLM lavora fuori dal Mac
  P.eval(`__penna.ask.st.scope='page'; __penna.ask.run({ question: 'Di cosa parla?' }); return 1`);
  await P.waitFor(`document.getElementById('dlg').open`, 5000, 'avviso');
  ok('prima domanda a GLM: avviso «GLM lavora fuori dal Mac» (server di Ollama), niente è ancora partito', (await q(`document.getElementById('dlg-title').textContent`)) === 'GLM lavora fuori dal Mac' && /server di Ollama/.test(await q(`document.getElementById('dlg-text').textContent`)) && olA.st.requests.length === 0);
  await P.eval(`document.querySelector('#dlg-options button').click(); return 1`);
  await sleep(300); await P.waitFor(`!__penna.ask.st.busy`, 20000, 'risposta');
  const sent = await q(`__penna.ask.st.sent`);
  ok('la domanda parte con provider «glm» e a Ollama arriva il modello cloud', sent.provider === 'glm' && olA.st.requests.at(-1).model === GLM && (await q(`__penna.ask.st.answer`)).length > 10 && !(await q(`__penna.ask.st.error`)), await q(`__penna.ask.st.error`));
  ok('sopra la risposta: «GLM · glm-5.3-flash:cloud · Pagina 1»', /^GLM · glm-5\.3-flash:cloud · Pagina 1/.test(await q(`document.getElementById('ask-info').textContent`)), await q(`document.getElementById('ask-info').textContent`));
  await P.eval(`__penna.ask.run({ question: 'E poi?' }); return 1`); await sleep(300); await P.waitFor(`!__penna.ask.st.busy`, 20000, 'risposta');
  ok('seconda domanda: nessun avviso, parte subito', olA.st.requests.length === 2 && !(await q(`document.getElementById('dlg').open`)));
  // impostazioni: GLM tra «Chi risponde di solito» e nello stato
  await P.eval(`__penna.ask.close(); __penna.ask.test && 1; return 1`);
  ok('scelta ricordata: «glm»', (await q(`JSON.parse(localStorage.getItem('penna.ai')).src`)) === 'glm');

  // 2. Mac senza GLM: tutto come prima, con Gemma
  await open(8742, 'gemma');
  await P.eval(`document.querySelector('.ask-src [data-src="gemma"]').click(); return 1`); await sleep(150);
  ok('Mac senza GLM: Muse, Gemma, Claude come prima (GLM non si vede)', (await srcs()) === 'qwen gemma* claude', await srcs());
  await P.eval(`__penna.ask.st.scope='page'; __penna.ask.run({ question: 'Di cosa parla?' }); return 1`); await sleep(300); await P.waitFor(`!__penna.ask.st.busy`, 20000, 'risposta');
  ok('la domanda va a Gemma, senza avvisi', olB.st.requests.at(-1).model === 'gemma3:4b' && !(await q(`document.getElementById('dlg').open`)));
} catch (e) {
  fail++; console.log('FAIL eccezione: ' + (e.stack || e));
} finally {
  for (const p of procs) p.kill(); await olA.close(); await olB.close(); try { await P.close(); } catch {}
  console.log('\nRISULTATO: ' + pass + '/' + (pass + fail) + ' ok');
  process.exit(fail ? 1 : 0);
}
