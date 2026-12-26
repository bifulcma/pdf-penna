// Test del bridge 9 (27/11/2026): sorgente GLM = un modello cloud di Ollama (glm-5.3-flash:cloud), anche col web.
// Finto Ollama + finto Tavily, nessun modello vero. Uso: node tests/glm.mjs
import { startBridge, stopBridges, req, ask, GH } from './bridgekit.mjs';
import { startOllama } from './fakeollama.mjs';
import { startTavily, KEY } from './faketavily.mjs';
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'OK   ' : 'FAIL ') + n + (!c && x !== '' ? '  — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) : '')); };
const GLM = 'glm-5.3-flash:cloud';
const JPEG = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const ol = await startOllama(11951, { models: ['qwen3:14b', 'gemma3:4b', GLM, 'glm-ocr:latest', 'altro-modello:cloud'], delay: 5, planDelay: 5 });
const ol2 = await startOllama(11952, { models: ['qwen3:14b', 'gemma3:4b'], delay: 5 });
const tv = await startTavily(11953, { delay: 5 });
const text = (r) => r.events.filter((e) => e.name === 'text').map((e) => e.data.t).join('');
try {
  const b = await startBridge('glm', { port: 8751, ollama_url: 'http://127.0.0.1:11951', tavily_url: 'http://127.0.0.1:11953' }, {}, { 'tavily.key': KEY + '\n' });
  const h = (await req(b, 'GET', '/health', { origin: GH })).json;
  ok('health: versione 9, GLM annunciato con il suo modello cloud (non glm-ocr)', h.version === '9' && h.glm && h.glm.ok && h.glm.default === GLM && h.glm.models.join() === GLM && h.glm.cloud === true && h.glm.num_ctx === 262144, h.glm);
  ok('health: web_glm come gli altri modelli di Ollama (chiave Tavily)', h.web_glm && h.web_glm.ok === true, h.web_glm);
  ok('i modelli cloud e i GLM non compaiono sotto Muse («gira sul Mac»); Gemma resta com’era', h.qwen.models.join() === 'qwen3:14b' && h.gemma.ok && h.gemma.default === 'gemma3:4b', [h.qwen.models, h.gemma]);

  let r = await ask(b, { provider: 'glm', model: '', messages: [{ role: 'user', content: 'Che cosa dice questa pagina?' }], images: [JPEG] });
  let sent = ol.st.requests.at(-1);
  ok('domanda a GLM: risposta in streaming, con il nome del modello', r.status === 200 && text(r).includes('libertà') && r.events.find((e) => e.name === 'meta').data.model === GLM, r.raw.slice(0, 200));
  ok('a Ollama: modello cloud, la foto della pagina, e nessun num_ctx (il contesto lo decide il server)', sent.model === GLM && sent.messages.at(-1).images[0] === JPEG && !('num_ctx' in (sent.options || {})), sent.options);
  r = await ask(b, { provider: 'qwen', model: '', messages: [{ role: 'user', content: 'Ciao' }] });
  ok('Muse non cambia: modello locale, con il suo num_ctx', ol.st.requests.at(-1).model === 'qwen3:14b' && ol.st.requests.at(-1).options.num_ctx > 0);

  const n0 = tv.st ? tv.st.requests.length : 0;
  r = await ask(b, { provider: 'glm', model: '', web: true, web_ctx: { title: 'Storia della Chiesa', question: 'Quando fu approvata la Compagnia di Gesù?', quote: '', near: '', page: 1 }, messages: [{ role: 'user', content: 'Quando fu approvata la Compagnia di Gesù?' }] });
  const plan = ol.st.plans.at(-1), q = r.events.find((e) => e.name === 'queries'), src = r.events.find((e) => e.name === 'sources');
  ok('GLM col web: sceglie lui le ricerche (modello cloud, senza num_ctx)', plan && plan.model === GLM && !('num_ctx' in plan.options) && q && q.data.list.length >= 1, plan && plan.options);
  ok('GLM col web: Tavily cercato, fonti numerate, risposta che le cita', (tv.st ? tv.st.requests.length : 1) > n0 && src && src.data.list.length >= 2 && /1540/.test(text(r)) && ol.st.requests.at(-1).messages.at(-1).content.includes('Fonti dal web'), r.raw.slice(-300));

  r = await ask(b, { provider: 'glm', model: 'qwen3:14b', messages: [{ role: 'user', content: 'x' }] });
  ok('GLM con un modello che non è suo: rifiutato', r.status === 400, r.raw);
  r = await ask(b, { provider: 'glm', model: GLM, messages: [{ role: 'user', content: 'x' }] });
  ok('GLM con il suo modello scritto per intero: va', r.status === 200);
  ok('registro: niente testo delle domande', !/Compagnia di Gesù|questa pagina/.test(b.log()) && /ask glm /.test(b.log()));

  // Mac senza GLM: la sorgente non c'è, l'app tiene Gemma
  const b2 = await startBridge('senza', { port: 8752, ollama_url: 'http://127.0.0.1:11952' });
  const h2 = (await req(b2, 'GET', '/health', { origin: GH })).json;
  ok('senza modello GLM: glm.ok = false con il comando da lanciare', h2.glm.ok === false && /ollama pull glm-5\.3-flash:cloud/.test(h2.glm.error) && h2.gemma.ok, h2.glm);
  r = await ask(b2, { provider: 'glm', model: '', messages: [{ role: 'user', content: 'x' }] });
  ok('domanda a GLM senza modello: 503 con il messaggio', r.status === 503 && /ollama pull/.test(r.json.error), r.raw);
} catch (e) {
  fail++; console.log('FAIL eccezione: ' + (e.stack || e));
} finally {
  await stopBridges(); await ol.close(); await ol2.close(); await tv.close();
  console.log('\nRISULTATO: ' + pass + '/' + (pass + fail) + ' ok');
  process.exit(fail ? 1 : 0);
}
