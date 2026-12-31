export const CSS_ALL = `
/* ---- variáveis e superfícies ---- */
.px-glass-scope, .px-page, .px-modal, .px-qam {
  --px-h: 44px; --px-r: 14px; --px-line: rgba(255,255,255,.12);
  --px-s1: #1b1d24; --px-s2: #13151a; --px-foc: #4b6bff; }
.px-qam { --px-h: 34px; }
.px-panel { background: linear-gradient(180deg, var(--px-s1), var(--px-s2)); border: 1px solid var(--px-line);
  border-radius: 14px; padding: 14px; box-shadow: 0 6px 16px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.05); }
.px-title { font-size: 15px; font-weight: 700; margin-right: 8px; }
.px-label { font-size: 11px; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase; opacity: .8; margin-bottom: 6px; }
.px-hint { padding: 6px 14px 12px; opacity: .7; font-size: 12px; }
.px-via { margin-top: 6px; font-size: 10px; opacity: .5; }

/* ---- layout ---- */
.px-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.px-col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.px-grid2 { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 10px; align-items: start; }
.px-btnrow { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; width: 100%; align-items: stretch; }
.px-btnrow.g2 { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.px-btnrow.g3 { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.px-full { margin-top: 40px; height: calc(100vh - 80px); box-sizing: border-box; padding: 4px 16px; display: flex;
  flex-direction: column; gap: 8px; overflow: hidden; background: #12141f; }
.px-scroll { height: calc(100vh - 190px); overflow-y: auto; padding: 4px 16px 36px; box-sizing: border-box; }
.px-modal { --px-h: 36px; width: 100%; box-sizing: border-box; padding: 4px 6px; display: flex; flex-direction: column; gap: 8px; }
.px-modal-actions { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; margin-top: 6px; }

/* ---- botão padrão (GButton): fundo escuro, borda em degradê, altura fixa ---- */
.px-own { transition: box-shadow 140ms ease, border-color 140ms ease, background-color 140ms ease; }
.px-btnrow .px-own, .px-modal-actions .px-own, .px-qam .px-own, .px-modal .px-own:not(.px-opt) {
  height: var(--px-h) !important; min-height: var(--px-h) !important; padding: 0 10px !important; margin: 0 !important;
  box-sizing: border-box !important; display: flex !important; align-items: center !important; justify-content: center !important;
  gap: 6px; line-height: 1.1 !important; white-space: nowrap; overflow: hidden; width: auto !important; min-width: 0 !important;
  border-radius: var(--px-r) !important; flex: none !important; }
.px-qam .px-own { margin: 6px 0 !important; width: 100% !important; }
.px-own svg { font-size: 13px; opacity: .85; flex: none; }
.px-full .px-own { width: auto !important; min-width: 0 !important; height: auto !important; min-height: 30px; margin: 0 !important;
  padding: 2px 12px !important; font-size: 11px !important; }
.px-modal .px-own { font-size: 13px; }
.px-modal .px-hint { padding: 2px 8px 6px; }
.px-modal .px-label { margin-bottom: 4px; }
.px-shots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.px-shots .px-msg-thumb-btn { display: block; margin: 0; }
.px-shots .px-msg-thumb { width: 100%; margin: 0; }
.px-modal .px-own.px-opt { min-height: var(--px-h); height: auto; padding: 6px 12px; white-space: normal;
  justify-content: flex-start; text-align: left; border-radius: var(--px-r); }
.px-glow { background: linear-gradient(#171a33, #171a33) padding-box, linear-gradient(90deg, #4b6bff, #b45cff) border-box !important;
  border: 2px solid transparent !important; border-radius: 14px !important; color: #fff !important;
  box-shadow: 0 0 10px rgba(110,100,255,.22) !important; }
.px-glow.px-on { background: linear-gradient(135deg, #2f3f98, #5f3aa8) padding-box, linear-gradient(90deg, #7f9bff, #d08cff) border-box !important; }
.px-glow.gpfocus, .px-glow:focus-visible {
  border-color: transparent !important; box-shadow: 0 0 0 2px rgba(255,255,255,.85), 0 0 14px 2px rgba(120,110,255,.55) !important; }

/* ---- foco de cards e itens focáveis (D-pad) ---- */
.px-focusable.gpfocus, .px-focusable:focus-visible, .px-panel.gpfocus {
  border-color: var(--px-foc) !important; outline: none !important;
  box-shadow: 0 0 0 2px var(--px-foc), 0 0 10px 1px rgba(75,107,255,.35), inset 0 0 0 1px rgba(255,255,255,.12) !important; }

/* ---- vidro nos controles nativos do Steam (melhor esforço) ---- */
.px-glass-scope .DialogButton:not(.px-own), .px-glass-scope .DialogDropDown {
  border-radius: 16px !important; border: 1px solid rgba(255,255,255,.28) !important;
  background: linear-gradient(135deg, rgba(255,255,255,.18), rgba(255,255,255,.05)) !important;
  backdrop-filter: blur(14px) saturate(140%); box-shadow: 0 2px 6px rgba(0,0,0,.35) !important; }
.px-glass-scope [class*="gamepaddialog_Field_"], .px-glass-scope [class*="gamepaddialog_FieldChildren"] {
  background: transparent !important; box-shadow: none !important; }

/* ---- assinatura: só texto, sem animação e sem foco ---- */
.px-sign { text-align: center; opacity: .35; font-size: 11px; letter-spacing: 1px; padding: 14px 0 4px; pointer-events: none; }
.px-sign-fixed { position: fixed; left: 0; right: 0; bottom: 6px; text-align: center; opacity: .3; font-size: 11px;
  letter-spacing: 1px; pointer-events: none; z-index: 1; }

/* ---- chat no menu rápido ---- */
.px-chat { display: flex; flex-direction: column; gap: 6px; padding: 0 16px; box-sizing: border-box; overflow: hidden; }
.px-list { flex: 1; min-height: 0; overflow-y: auto; scroll-behavior: smooth; padding: 4px 4px 4px 2px; }
.px-list::-webkit-scrollbar { display: block; width: 6px; }
.px-list::-webkit-scrollbar-thumb { background: rgba(255,255,255,.4); border-radius: 3px; }
.px-msg { display: flex; align-items: flex-start; gap: 6px; }
.px-msg.user { justify-content: flex-end; }
.px-bot { flex: none; margin-top: 8px; opacity: .8; }
.px-bubble { max-width: 88%; min-width: 0; padding: 8px 10px; border-radius: 14px; font-size: 12px; line-height: 1.35;
  white-space: pre-wrap; overflow-wrap: anywhere; background: rgba(124,92,255,.28); border: 1px solid var(--px-line); }
.px-msg.user .px-bubble { background: linear-gradient(135deg, #4b6bff, #6a55e8); }
.px-controls { display: flex; flex-direction: column; gap: 6px; }
.px-chat .px-controls .px-own { margin: 0 !important; font-size: 12px; }
.px-chat .px-bubble .px-own { margin: 6px 0 0 !important; height: auto !important; font-size: 11px; }
.px-input { position: relative; }
.px-input input { padding-right: 14px !important; }
.px-input-icons { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); display: flex; gap: 12px; opacity: .8; }

/* ---- visual neutro SteamOS ---- */
.px-glass-scope { --px-foc: #f1f5f9; color: #f1f5f9; }
.px-glass-scope .DialogButton.px-own { background: #1f252f !important; border: 1px solid rgba(255,255,255,.14) !important;
  border-radius: 10px !important; color: #fff !important; box-shadow: none !important; }
.px-glass-scope .px-own svg { color: inherit; opacity: 1; }
.px-glass-scope .DialogButton.px-on { border-color: #60a5fa !important; background: #1e3a5f !important; }
.px-glass-scope .DialogButton.px-rec { border: 2px solid #f0525f !important; background: #3a2029 !important; }
.px-glass-scope .px-rec svg { color: #ff6b78; }
.px-glass-scope .DialogButton.px-own.gpfocus, .px-glass-scope .DialogButton.px-own:focus-visible {
  background: #3b4554 !important; box-shadow: 0 0 0 2px #fff !important; }
.px-glass-scope .px-sign, .px-glass-scope .px-sign-fixed { color: #f1f5f9; opacity: .75; }
.px-glass-scope .px-bubble { background: #252c37; border-color: rgba(255,255,255,.1); color: #fff; }
.px-glass-scope .px-msg.user .px-bubble { background: #1e3a5f; }
.px-input, .px-wave { min-height: 40px; }
.px-wave { display: flex; align-items: center; gap: 6px; height: 40px; box-sizing: border-box; flex: none; padding: 0 4px 0 10px;
  border-radius: 10px; background: #1f252f; border: 1px solid rgba(255,255,255,.14); font-size: 11px; white-space: nowrap; }
.px-wave em { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #f0525f; }
.px-wave b { color: #ff8b94; font-weight: 500; }
.px-wave span { flex: none; width: 42px; height: 24px; display: flex; align-items: center; gap: 2px; }
.px-wave i { flex: 1; height: 100%; border-radius: 2px; background: #67d4f0; transform: scaleY(.1); transition: transform 60ms linear; }
.px-wave small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #cbd5e1; font-size: 11px; }
.px-glass-scope .px-wave .DialogButton.px-own { width: 32px !important; min-width: 0 !important; height: 32px !important;
  min-height: 0 !important; padding: 0 !important; margin: 0 !important; background: transparent !important; border: 0 !important; flex: none !important; }
.px-chatbox { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.px-glass-scope .px-btnrow .DialogButton.px-own { min-width: 0 !important; gap: 4px; padding: 0 4px !important; white-space: nowrap; }
.px-chat .px-controls .px-settings { padding-top: 4px; }
.px-chat .px-controls .px-settings .px-own { margin: 5px 0 !important; }

/* ---- 0.1.11: campo escuro, Print verde, miniatura e atalhos de jogo ---- */
.px-glass-scope .px-input input { background: #1f252f !important; border: 1px solid rgba(255,255,255,.18) !important;
  border-radius: 22px !important; color: #f1f5f9 !important; height: 40px; box-sizing: border-box; }
.px-glass-scope .px-input input::placeholder { color: #aab4c3 !important; opacity: 1; }
.px-glass-scope .px-input input:focus { border-color: #fff !important; }
.px-input.px-has-shot input { padding-left: 64px !important; }
.px-chip { position: absolute; left: 6px; top: 50%; transform: translateY(-50%); z-index: 2; width: 48px; height: 30px;
  border-radius: 6px; background: #2b3340; border: 1px solid rgba(255,255,255,.25); display: flex; align-items: center; justify-content: center; }
.px-chip img { width: 100%; height: 100%; object-fit: cover; border-radius: 5px; }
.px-chip b { position: absolute; top: -7px; left: -7px; width: 16px; height: 16px; border-radius: 50%; background: #fff; color: #111;
  font-size: 13px; line-height: 16px; text-align: center; }
.px-chip em { position: absolute; bottom: -6px; right: -6px; min-width: 16px; height: 16px; border-radius: 8px; background: #2563eb;
  color: #fff; font-size: 11px; font-style: normal; line-height: 16px; text-align: center; }
.px-full .px-chip { position: relative; left: auto; top: auto; transform: none; flex: none; }
.px-glass-scope .DialogButton.px-ok { background: #22b455 !important; border-color: #4ade80 !important; color: #fff !important;
  box-shadow: 0 0 10px rgba(34,197,94,.45) !important; }
.px-glass-scope .DialogButton.px-own.px-ok.gpfocus, .px-glass-scope .DialogButton.px-own.px-ok:focus-visible {
  background: #22b455 !important; box-shadow: 0 0 0 2px #fff, 0 0 10px rgba(34,197,94,.45) !important; }
.px-msg-thumb { display: block; width: 96px; max-width: 100%; border-radius: 8px; margin-bottom: 6px; border: 1px solid rgba(255,255,255,.2); }
.px-quick { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 14px; background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.12); }
.px-quick-title { display: flex; align-items: center; gap: 8px; font-size: 11px; opacity: .85; padding: 0 2px 2px; min-width: 0; }
.px-quick-title span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.px-glass-scope .px-quick .DialogButton.px-own { height: auto !important; min-height: 34px !important; margin: 0 !important;
  padding: 6px 10px !important; justify-content: flex-start !important; text-align: left; white-space: normal !important; font-size: 12px; }
.px-q { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.px-q-t { font-size: 14px; font-weight: 700; }
.px-sub { display: block; font-size: 11px; opacity: .72; line-height: 1.25; }
.px-glass-scope .px-quick .DialogButton.px-own.px-on { justify-content: center !important; }

/* ---- 0.1.13: tela cheia, foto clicável ---- */
.px-msg-thumb-btn { display: inline-block; border-radius: 8px; margin-bottom: 6px; }
.px-msg-thumb-btn.gpfocus, .px-msg-thumb-btn:focus-visible { box-shadow: 0 0 0 2px #fff !important; }
.px-full .px-full-chat { flex: 1; min-height: 0; }
.px-full .px-list { padding: 4px 12px; }
.px-full .px-bubble { max-width: 68%; font-size: 14px; line-height: 1.45; padding: 10px 14px; }
.px-full .px-msg-thumb { width: 220px; }
.px-full .px-quick { max-width: 560px; }
.px-full .px-input > div:not(.px-chip) { flex: 1 1 auto; min-width: 0; }
.px-full .px-input input { width: 100%; box-sizing: border-box; }

.px-qz-row { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.px-qz-row .px-btnrow { margin: 0; }
/* 0.4.43: pergunta compacta — rótulo e opções na mesma linha, botões menores */
.px-qz-row.compact { flex-direction: row; align-items: center; gap: 8px; margin-top: 0; }
.px-qz-row.compact .px-label { flex: none; width: 104px; margin: 0; font-size: 10px; letter-spacing: .8px; }
.px-qz-row.compact .px-btnrow { flex: 1; min-width: 0; gap: 6px; }
.px-modal .px-qz-row.compact .px-own { height: 30px !important; min-height: 30px !important; font-size: 12px; padding: 0 4px !important; }

/* ---- 0.1.16: selo do jogo, atalhos recolhidos e compositor ---- */
.px-badge-row { display: flex; justify-content: center; padding: 2px 0 6px; }
.px-badge-row .px-badge { display: inline-flex; align-items: center; gap: 8px; padding: 4px 16px; border-radius: 999px;
  background: rgba(32,120,110,.55); border: 1px solid rgba(94,234,212,.45); font-weight: 700; font-size: 13px; color: #e8fffb; }
.px-full .px-badge-row { padding: 0; }
.px-composer { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 18px;
  background: rgba(14,20,30,.55); border: 1px solid rgba(255,255,255,.2); }
.px-glass-scope .px-composer .px-input input { background: transparent !important; border-color: transparent !important; }
.px-composer .px-btnrow { margin: 0; }

/* ---- 0.1.18: cabeçalho de 3 colunas, rolagem só no chat, configurações separadas ---- */
.px-head { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; gap: 8px; flex: none; }
.px-head-mid { display: flex; justify-content: center; min-width: 0; }
.px-head .px-badge-row { padding: 0; }
.px-glass-scope .px-head .DialogButton.px-own { width: 44px !important; min-width: 0 !important; padding: 0 !important;
  margin: 0 !important; justify-content: center !important; }
.px-settings-view { display: flex; flex-direction: column; gap: 6px; flex: 1; min-height: 0; }
.px-settings-scroll { flex: 1; min-height: 0; overflow-y: auto; }
.px-chat .px-controls { flex: none; }
.px-chat .px-sign { flex: none; padding: 4px 0 2px; }

/* ---- 0.1.19: chat ocupa quase tudo; base compacta e fixa ---- */
.px-qam.px-chat { --px-h: 32px; gap: 4px; }
.px-chat .px-controls { gap: 4px; padding: 2px 4px 4px; }
.px-chat .px-head { padding: 4px 4px 0; }
.px-chat .px-composer { padding: 6px; gap: 4px; }
.px-glass-scope .px-composer .px-input input { height: 36px !important; }
.px-chat .px-controls .px-own { height: 32px !important; min-height: 0 !important; }
.px-glass-scope .px-head .DialogButton.px-own { height: 36px !important; }
.px-chat .px-sign { font-size: 10px; padding: 2px 0 0; }

/* ---- 0.1.20: mensagens do sistema e troca de modelo ---- */
.px-msg.system { justify-content: center; }
.px-sys { max-width: 94%; padding: 8px 10px; border-radius: 12px; font-size: 11px; line-height: 1.35; text-align: center;
  background: rgba(255,255,255,.07); border: 1px dashed rgba(255,255,255,.3); color: #cbd5e1; overflow-wrap: anywhere; }
.px-pick { display: flex; align-items: center; gap: 8px; margin-top: 6px; text-align: left; }
.px-pick-drop { flex: 1; min-width: 0; }
.px-glass-scope .px-pick .DialogButton.px-own { flex: none; width: 64px !important; min-width: 0 !important; margin: 0 !important; }

/* ---- 0.3.0: seletor de IA e instalação ---- */
.px-tabs { display: flex; gap: 4px; width: 100%; padding: 4px; box-sizing: border-box; border-radius: 16px;
  background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.12); }
.px-glass-scope .px-tabs .DialogButton.px-own { flex: 1 0 auto !important; min-width: 0 !important; width: auto !important; font-size: 12px !important;
  height: 34px !important; margin: 0 !important; padding: 0 4px !important; background: transparent !important;
  border: 2px solid transparent !important; border-radius: 12px !important; display: flex !important;
  align-items: center !important; justify-content: center !important; }
.px-glass-scope .px-tabs .DialogButton.px-own.px-on { background: #2b3340 !important; border-color: #4b6bff !important;
  box-shadow: 0 0 10px rgba(75,107,255,.55) !important; }
.px-glass-scope .px-tabs .DialogButton.px-own.gpfocus { background: #3b4554 !important; box-shadow: 0 0 0 2px #fff !important; }
.px-tabs { overflow-x: auto; }
.px-glass-scope .px-tabs .DialogButton.px-own:last-child { flex: 0 0 30px !important; }
.px-order { display: grid; grid-template-columns: minmax(0, 1fr) 40px 40px; gap: 4px; margin-bottom: 4px; }
.px-glass-scope .px-order .DialogButton.px-own { min-width: 0 !important; width: 100% !important; margin: 0 !important; padding: 0 6px !important; height: 34px !important; }
.px-ai-card { display: flex; flex-direction: column; gap: 8px; }
.px-bar { height: 6px; border-radius: 3px; overflow: hidden; background: rgba(255,255,255,.14); }
.px-bar i { display: block; height: 100%; background: linear-gradient(90deg, #4b6bff, #b45cff); transition: width 120ms linear; }

/* ---- 0.4.14: textos longos quebram linha nas configurações e no chat; abas cabem no menu rápido ---- */
.px-glass-scope .px-settings .DialogButton.px-own, .px-glass-scope .px-sys .DialogButton.px-own { white-space: normal !important;
  height: auto !important; min-height: 34px !important; padding: 5px 8px !important; font-size: 13px !important; line-height: 1.2 !important; text-align: center; }
.px-glass-scope .px-settings .px-tabs { gap: 2px; padding: 3px; }
.px-glass-scope .px-settings .px-tabs .DialogButton.px-own { flex: 1 1 auto !important; white-space: nowrap !important; padding: 0 2px !important; font-size: 11px !important; }
.px-glass-scope .px-settings .px-tabs .DialogButton.px-own:last-child { flex: 0 0 24px !important; }

@media (prefers-reduced-motion: reduce) { .px-own { transition: none; } }
`;
