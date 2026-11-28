# BRIEF 16 — GLM 5.3 Flash (cloud di Ollama) al posto di Gemma, per le ricerche (MB 27/11/26, v27 · bridge 9)

Marco: «Mettiamo GLM 5.3 Flash su Penna via Ollama cloud al posto di Gemma», per le ricerche («Cerca sul web»).

- **Bridge 9**: sorgente `glm` = il modello di Ollama che contiene «glm» (`glm-5.3-flash:cloud`; `glm_model` per sceglierne uno).
  Stessa strada di Qwen e Gemma (Ollama del Mac, Tavily per il web, foto della pagina); a un modello cloud non si passa
  `num_ctx`. `/health` → `glm { ok, default, models, num_ctx, cloud }` e `web_glm`. I modelli cloud e i GLM non compaiono
  più tra i modelli di «Qwen (gira sul Mac)».
- **App v27**: se il bridge annuncia GLM, nel pannello Chiedi il pulsante «GLM · cloud, veloce» prende il posto di «Gemma»
  (anche in Impostazioni); chi aveva scelto Gemma passa a GLM. Mac senza GLM: tutto come prima, con Gemma.
  La prima volta: avviso «GLM lavora fuori dal Mac» (domanda, testo e foto della pagina vanno ai server di Ollama).
- **Sul Mac Studio**: `ollama pull glm-5.3-flash:cloud` (fatto; Ollama è collegato all'account, piano Pro). Gemma resta
  installata: per riaverla nel pannello basta `ollama rm glm-5.3-flash:cloud`.

Prove vere (27/11): domanda col web in 10 s (3 ricerche mirate, 6 fonti, risposta con citazioni); «Trascrivi» in 4 s
(Gemma: 16 s), trascrizione corretta su una nota di prova.

Test: `node tests/glm.mjs` (bridge, 13) · `node tests/glm-app.mjs` (browser, 10). `immagini.mjs` ora non parte su questo Mac:
la sua porta 8797 è occupata da un altro servizio (non c'entra con questa modifica).
