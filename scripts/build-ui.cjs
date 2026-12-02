/**
 * Builds src/ui.js: Claude prototype shell + live Pipeline board + Microsoft auth.
 * Sample data stays only on Today/Pipeline/Past Clients/Partners/Scoreboard (badged).
 * Pipeline board uses real D1 APIs only — never mixes sample names into live data.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(__dirname, '_proto_css.txt'), 'utf8');
const protoJs = fs.readFileSync(path.join(__dirname, '_proto_js.txt'), 'utf8');
// Email templates: app/templates/first-payment-<purpose>.txt (add a file to add a template)
const TEMPLATE_DIR = path.join(ROOT, 'templates');
const FIRST_PAYMENT_TEMPLATES = {};
if (fs.existsSync(TEMPLATE_DIR)) {
  for (const f of fs.readdirSync(TEMPLATE_DIR)) {
    const m = /^first-payment-([a-z0-9_-]+)\.txt$/.exec(f);
    if (m) FIRST_PAYMENT_TEMPLATES[m[1]] = fs.readFileSync(path.join(TEMPLATE_DIR, f), 'utf8');
  }
}
// Post-close templates: app/templates/postclose-<slot>.txt (empty file = "Template Coming Soon")
const POSTCLOSE_TEMPLATES = {};
if (fs.existsSync(TEMPLATE_DIR)) {
  for (const f of fs.readdirSync(TEMPLATE_DIR)) {
    const m = /^postclose-([a-z0-9_-]+)\.txt$/.exec(f);
    if (m) POSTCLOSE_TEMPLATES[m[1]] = fs.readFileSync(path.join(TEMPLATE_DIR, f), 'utf8');
  }
}
const liveJs = fs.readFileSync(path.join(__dirname, 'loan-dashboard.js'), 'utf8')
  .replace('/*__FIRST_PAYMENT_TEMPLATES__*/{}', JSON.stringify(FIRST_PAYMENT_TEMPLATES))
  .replace('/*__POSTCLOSE_TEMPLATES__*/{}', JSON.stringify(POSTCLOSE_TEMPLATES));

const CRM_JS = fs.readFileSync(path.join(__dirname, 'crm.js'), 'utf8');
const CRM_CSS = fs.readFileSync(path.join(__dirname, 'crm.css'), 'utf8');
const WEEKLY_JS = fs.readFileSync(path.join(__dirname, 'weekly-tracker.js'), 'utf8');
const WEEKLY_CSS = fs.readFileSync(path.join(__dirname, 'weekly-tracker.css'), 'utf8');
const EXTRA_CSS = `

/* Smart Alerts + Birthday (10-27-2026; who + source email 10-28-2026) */
.sa-panel .sa-h{background:#08384F;color:#fff;border-radius:10px 10px 0 0;padding:10px 14px;margin:-1px -1px 0}
.sa-panel .sa-h h2{color:#fff;margin:0;font-size:16px}
.sa-panel .sa-h span{color:#C0E1FC}
.sma-list{display:flex;flex-direction:column;gap:10px;padding:10px 12px 12px}
.sma-row{display:flex;gap:12px;justify-content:space-between;align-items:flex-start;border:1px solid #d9e6ee;border-radius:10px;padding:10px 12px;background:#fbfdff}
.sma-main{flex:1;min-width:0}
.sma-top{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
.sma-who{font-weight:700;color:#08384F;font-size:14.5px;background:none;border:0;padding:0;cursor:pointer;text-align:left;font-family:inherit}
.sma-who.link:hover{text-decoration:underline}
.sma-who.nolink{cursor:default}
.sma-role{font-size:11px;font-weight:700;letter-spacing:.02em;border-radius:999px;padding:2px 8px;border:1px solid}
.sma-role.partner{background:#FFF4DE;border-color:#E9C47A;color:#7A5200}
.sma-role.client{background:#E5F5EA;border-color:#8CC9A0;color:#1C5E33}
.sma-role.past{background:#EEF0FA;border-color:#A9B2E0;color:#2F3B86}
.sma-email{font-size:12px;color:#5b6b75}
.sma-cat{background:#C0E1FC;border-color:#7EB6D9;color:#08384F}
.sma-due{font-size:12px;color:#5b6b75}
.sma-due.over{color:#B42318;font-weight:600}
.sma-text{margin-top:4px;font-size:13.5px;color:#08384F}
.sma-src{margin-top:8px;border-left:3px solid #7EB6D9;background:#F3F8FC;border-radius:0 8px 8px 0;padding:7px 10px;font-size:12.5px;color:#2b3a44}
.sma-src .sma-meta{color:#5b6b75;font-size:12px;margin-bottom:3px}
.sma-src .sma-subj{font-weight:600;color:#08384F;margin-bottom:2px}
.sma-src .sma-snip{line-height:1.45}
.rr-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:6px 0 4px}.rr-grid div{background:#fff;border:1px solid #DCE7EF;border-radius:6px;padding:4px 7px}.rr-grid span{display:block;font-size:10.5px;color:#5b6b76;text-transform:none}.rr-grid b{font-size:13.5px;color:#14324a}.rr-grid b small{font-weight:500;color:#5b6b76;font-size:11px}.rr-grid .rr-new{color:#0b6b3a}.rr-grid .rr-save{color:#0b6b3a}.rr-assume{font-size:11.5px;color:#5b6b76;line-height:1.4}.rr-card .rr-table{width:100%;border-collapse:collapse;font-size:12.5px}.rr-card .rr-table th{font-size:11px;color:#5b6b76;font-weight:600;text-align:left;padding:4px 8px;border-bottom:1px solid #E3EAF0}.rr-card .rr-table td{padding:5px 8px;border-bottom:1px solid #F0F4F7}.rr-card .rr-foot{font-size:11px;color:#6b7a85;padding:6px 8px 2px}
.sma-src mark{background:#FFE58F;color:inherit;padding:0 1px;border-radius:2px}
.sma-src a{color:#08384F;font-weight:600}
.sma-data{margin:2px 0 0;padding-left:18px}
.sma-data li{margin:1px 0}
.sma-data .ld-link{background:none;border:0;padding:0;color:#08384F;font-weight:600;cursor:pointer;font-family:inherit;font-size:inherit;text-decoration:underline}
.sma-acts{display:flex;flex-direction:column;gap:6px;align-items:stretch;min-width:132px}
.ru-list{display:flex;flex-direction:column;gap:8px;padding:4px 0 2px}
.ru-task{align-items:flex-start}
.ru-task .task-b{flex:1}
.ru-acts{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}
.ru-confirm{background:#FFF4DE;border:1px solid #E9C47A;color:#7A5200;font-weight:700}
.ru-note{padding:0 2px 8px;line-height:1.45}
.ru-missing{list-style:none;margin:0;padding:4px 2px 10px}
.ru-missing li{padding:6px 0;border-bottom:1px solid #E3EAF0;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.ru-missing li:last-child{border-bottom:0}
.ru-missing-main{min-width:0}
.ru-na-btn{flex:0 0 auto;white-space:nowrap}
.ru-na-done{opacity:.78}
.ru-na-mark{color:#1C5E33;font-weight:600}
.ba-na{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-weight:700;font-size:14px;cursor:pointer}
.ba-na input{width:16px;height:16px;accent-color:#08384F}
.ba-na-hint{margin:0 0 10px}
.ru-loan{font-weight:700;color:#08384F;font-size:14px}
.ru-modal{max-width:720px}
.ru-note-box{margin:10px 0 8px;padding:10px 12px;border:1px solid #d9e6ee;border-radius:10px;background:#fbfdff}
.ru-note-acts{margin:6px 0 0;display:flex;flex-wrap:wrap;gap:6px}
.ru-ai-box{margin-top:8px}
.ru-ai-status{margin:6px 0 0;line-height:1.45}
.ru-ai-status.ok{color:#1C5E33}
.ru-ai-status.err{color:#B42318}
.ru-noted{background:#E5F5EA;border-color:#8CC9A0;color:#1C5E33}
.ru-ai{background:#EEF0FA;border-color:#A9B2E0;color:#2F3B86}
#ruVer{font-weight:600;margin-left:6px}
.ru-missing-panel .empty{padding-bottom:12px}
.bday-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rl-btn svg{vertical-align:-2px}
.rl-list h3{margin-top:14px}
.rl-row{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;border:1px solid #d9e6ee;border-left:4px solid #b7791f;border-radius:10px;padding:8px 10px;background:#fffdf7;margin:6px 0}
.rl-top{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.rl-note{margin-top:3px;font-size:13px;color:var(--ink)}
.rl-acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.rl-acts .rl-del{color:var(--alert)}
.rl-picks{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px}
.rl-pick{border:1px solid #c7d7e2;background:#f4f8fb;color:#08384F;border-radius:999px;padding:5px 11px;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.rl-pick.on{background:#08384F;color:#fff;border-color:#08384F}
.rl-date-row{display:flex;gap:10px;align-items:center}
.rl-date-row input{max-width:150px}
.rl-help{margin:6px 0 10px}
.rl-src{border-left-color:#b7791f}
.rl-we-hint{margin:-4px 0 8px;color:#7a5a12}
.lu-panel{margin-top:0}
aside.td-col-side{position:static;max-height:none}
.nl-box{border:1px solid #d6cdef;background:#faf8ff;border-radius:10px;padding:8px 10px;margin:4px 0 8px}
.nl-head{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;margin-bottom:6px}
.nl-head b{color:#08384F}
.nl-ctrls{display:flex;gap:6px;align-items:center;flex-wrap:wrap;position:relative}
.nl-ctrls input[type=text]{width:120px;min-height:34px}
.nl-ctrls .btn{min-height:34px}
.nl-native{position:absolute;left:0;top:100%;width:1px;height:1px;opacity:0;pointer-events:none;border:0;padding:0}
.nl-clear{color:var(--alert)}
.nl-chip{display:inline-block;margin-left:6px;font-size:11px;font-weight:700;color:#4b3a7a;background:#f3f0fa;border:1px solid #d6cdef;border-radius:999px;padding:0 7px;white-space:nowrap;vertical-align:1px}
.lu-tag.nl{background:#f3f0fa;color:#4b3a7a;border-color:#b9a9e6}
.nl-fu{margin:6px 12px 2px;border:1px solid #f0d9a8;background:#fffaf0;border-radius:10px;padding:6px 8px}
.nl-fu-h{font-size:12px;font-weight:700;color:#7a5a12;margin:2px 4px 2px}
.nl-fu ul{list-style:none;margin:0;padding:0}
.nl-fu-row{flex-direction:row!important;justify-content:space-between;align-items:center;padding:5px 4px!important}
.lu-filters{display:flex;gap:6px;padding:10px 12px 4px;flex-wrap:wrap}
.lu-f{border:1px solid #c7d7e2;background:#f4f8fb;color:#08384F;border-radius:999px;padding:4px 11px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.lu-f.on{background:#08384F;color:#fff;border-color:#08384F}
.lu-list{list-style:none;margin:0;padding:4px 8px 8px;max-height:520px;overflow-y:auto}
.lu-row{border-bottom:1px solid #e6eef3}
.lu-row:last-child{border-bottom:0}
.lu-row{padding:8px 6px;cursor:pointer;border-radius:8px}
.lu-row:hover,.lu-row:focus-visible{background:#f2f7fa;outline:none}
.lu-text{font-size:13.5px;line-height:1.4;color:var(--ink);white-space:pre-wrap;word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:2px 0}
.lu-text.open{display:block;-webkit-line-clamp:unset;overflow:visible}
.lu-toggle{background:none;border:0;padding:0;margin:0 0 2px;font:inherit;font-size:12.5px;font-weight:700;color:#1d4f86;cursor:pointer;text-decoration:underline}
.lu-detail{font-size:12.5px;color:#41525e;margin-top:1px}
.lu-by{color:#5b6f7c;font-weight:400}
.lu-email .lu-line b{color:#4b3a7a}
.lu-new .lu-line b{color:#1f6b3a}
.lu-nl .lu-line b{color:#4b3a7a}
.lu-open{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;background:none;border:0;padding:8px 6px;font:inherit;color:inherit;cursor:pointer;border-radius:8px}
.lu-open:hover,.lu-open:focus-visible{background:#f2f7fa}
.lu-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lu-name{color:#08384F;text-decoration:underline;text-underline-offset:2px}
.lu-tag{font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px;border:1px solid}
.lu-tag.stage{background:#e8f1fb;color:#1d4f86;border-color:#bcd3ee}
.lu-tag.note{background:#f3f0fa;color:#4b3a7a;border-color:#d6cdef}
.lu-tag.new{background:#e9f6ee;color:#1f6b3a;border-color:#bfe2cb}
.lu-line{font-size:13px}
.lu-note{color:var(--ink)}
.lu-arrow{color:#6b7f8c;margin:0 2px}
.lu-meta{font-size:12px;color:#6b7f8c}
.lu-more{padding:4px 12px 12px;text-align:center}
@media (max-width:720px){.bday-row{grid-template-columns:1fr}.sma-row{flex-direction:column}.sma-acts{flex-direction:row;flex-wrap:wrap}}

/* Buyer's Agent + Attach Document For AI (10-26-2026) */
.ba-box{border:1px solid #d9e6ee;border-radius:10px;padding:10px 12px;background:#fbfdff}
.ba-acts{flex-wrap:wrap;margin-top:6px}
.we-docs{border:1px dashed #7EB6D9;border-radius:10px;padding:8px 10px;margin:8px 0;background:#f7fbfe}
.we-docs-h{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.we-doc-btn{cursor:pointer;display:inline-flex;align-items:center}
.we-ns{font-size:11px;font-weight:700;letter-spacing:.02em;color:#08384F;background:#C0E1FC;border:1px solid #7EB6D9;border-radius:999px;padding:2px 8px}
.we-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0}
.we-chips:empty{display:none}
.we-chip{display:inline-flex;align-items:center;gap:8px;max-width:100%;background:#fff;border:1px solid #7EB6D9;border-radius:999px;padding:3px 4px 3px 10px;font-size:12.5px;color:#08384F}
.we-chip b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}
.we-chip .sub{font-size:11.5px;white-space:normal}
.we-chip-err{border-color:#e0a1a1;background:#fff6f6}
.we-chip-x{border:0;background:#08384F;color:#fff;border-radius:50%;width:20px;height:20px;line-height:18px;font-size:14px;cursor:pointer;padding:0;flex:none}
.we-doc-note{margin:6px 0 0;font-size:12px}
.we-doc-warn{flex-basis:100%;margin:2px 0 0;font-size:12px;color:#8a5a00}

/* Send As + signatures (10-26-2026) */
.sa-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:2px 0 10px}
.sa-lab{font-weight:700;color:#08384F;font-size:13px}
.sa-seg{display:inline-flex;border:1px solid #7EB6D9;border-radius:999px;overflow:hidden;background:#fff}
.sa-opt{border:0;background:transparent;padding:6px 14px;font:inherit;font-size:13px;color:#08384F;cursor:pointer}
.sa-opt+.sa-opt{border-left:1px solid #7EB6D9}
.sa-opt.on{background:#08384F;color:#fff;font-weight:600}
.sa-opt:focus-visible{outline:2px solid #7EB6D9;outline-offset:-2px}
.sa-one{font-weight:600;color:#08384F;font-size:13px}
.sa-from{font-size:12px;color:#5b6b75}
.sa-hint{background:#C0E1FC;border:1px solid #7EB6D9;color:#08384F;border-radius:8px;padding:8px 10px;font-size:12.5px;line-height:1.45;margin:0 0 10px}
.sig-box{border:1px solid #d9e6ee;border-radius:10px;padding:10px 12px;margin:12px 0 0;background:#f7fbfe}
.sig-h{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;margin-bottom:8px}
.sig-inc{display:inline-flex;align-items:center;gap:6px;color:#08384F;font-size:13px;cursor:pointer}
.sig-prev{background:#fff;border:1px solid #e3edf3;border-radius:6px;overflow:auto;max-width:100%}
.sig-frame{display:block;width:100%;height:260px;border:0;background:#fff}
.sig-none{padding:10px;color:#5b6b75;font-size:13px}
.sig-tip{margin:6px 0 0;font-size:12px}
.sig-modal{max-width:760px}
.sig-paste{min-height:70px;max-height:220px;overflow:auto;border:1px dashed #7EB6D9;border-radius:8px;padding:8px;background:#fff}
.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px}
.ma-acts{flex-wrap:wrap}
.ma-draft{white-space:nowrap}

/* CRM: filters + select + broadcast + write email */
.crm-bar{padding:10px 16px 8px;border-top:1px solid var(--rule);background:var(--card)}
.crm-ctl{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:flex-end}
.crm-ctl .crm-q{flex:1 1 220px;max-width:280px;min-height:36px;padding:7px 10px}
.crm-dd{position:relative}
.crm-dd>summary{list-style:none;cursor:pointer;min-height:36px;display:inline-flex;align-items:center;gap:4px;padding:6px 26px 6px 11px;border:1px solid var(--rule);border-radius:8px;background:var(--field);font-size:13px;color:var(--ink);white-space:nowrap;position:relative}
.crm-dd>summary::-webkit-details-marker{display:none}
.crm-dd>summary::after{content:'';position:absolute;right:10px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--muted);border-bottom:1.5px solid var(--muted);transform:translateY(-70%) rotate(45deg)}
.crm-dd>summary b{color:#08384F;background:#C0E1FC;border-radius:999px;padding:0 6px;font-size:11.5px}
.crm-dd[open]>summary{border-color:#7EB6D9;box-shadow:0 0 0 2px rgba(126,182,217,.35)}
.crm-dd-menu{position:absolute;z-index:40;top:calc(100% + 4px);left:0;min-width:220px;max-width:320px;max-height:300px;overflow:auto;background:var(--card);border:1px solid var(--rule);border-top:3px solid #08384F;border-radius:10px;box-shadow:0 12px 30px rgba(4,32,45,.18);padding:6px}
.crm-dd-find{width:100%;box-sizing:border-box;margin:0 0 4px;font:inherit;font-size:13px;padding:6px 8px;border:1px solid var(--rule);border-radius:6px;background:var(--field);color:var(--ink)}
.crm-dd-opt{display:flex;align-items:center;gap:7px;padding:5px 6px;border-radius:6px;font-size:13px;cursor:pointer}
.crm-dd-opt[hidden]{display:none}
.crm-dd-opt:hover{background:var(--wash)}
.crm-dd-opt input{accent-color:#08384F}
.crm-dd-opt span{flex:1;min-width:0;overflow-wrap:anywhere}
.crm-dd-opt i{font-style:normal;color:var(--muted);font-size:11.5px}
.crm-rng,.crm-sel{display:inline-flex;flex-direction:column;gap:2px;font-size:11.5px;color:var(--muted);font-weight:600}
.crm-rng{flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px;border:1px solid var(--rule);border-radius:8px;padding:3px 6px 3px 10px;background:var(--field);min-height:36px;box-sizing:border-box}
.crm-rng>span{width:auto;margin-right:2px;white-space:nowrap}
.crm-rng b{color:var(--muted);font-weight:400}
.crm-rng input{width:74px;font:inherit;font-size:13px;color:var(--ink);background:transparent;border:1px solid transparent;border-radius:6px;padding:4px 6px}
.crm-rng input:focus{border-color:#7EB6D9;outline:none;background:#fff}
.crm-dt input{width:128px}
.crm-sel{flex-direction:row;align-items:center;gap:6px;border:1px solid var(--rule);border-radius:8px;padding:2px 4px 2px 10px;background:var(--field);min-height:36px;box-sizing:border-box}
.crm-sel select{width:auto;border:0;background:transparent;padding:5px 4px;font-size:13px;min-height:0}
.crm-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 14px;margin-top:8px}
.crm-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:28px}
.crm-chip{display:inline-flex;align-items:center;gap:4px;background:#C0E1FC;color:#08384F;border:1px solid #7EB6D9;border-radius:999px;padding:2px 4px 2px 10px;font-size:12.5px;font-weight:600}
.crm-chip button{border:0;background:transparent;color:#08384F;font-size:15px;line-height:1;width:20px;height:20px;border-radius:50%;cursor:pointer;padding:0}
.crm-chip button:hover{background:#7EB6D9}
.crm-clear{font-size:12.5px;margin-left:4px}
.crm-nofilter{display:inline;font-size:12.5px}
.crm-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.crm-count{font-size:13px;font-weight:600;color:#08384F}
.crm-selcount{font-size:12.5px;color:var(--muted);border:1px solid var(--rule);border-radius:999px;padding:2px 10px}
.crm-selcount.on{background:#08384F;color:#fff;border-color:#08384F}
.crm-bc-btn{min-height:34px;padding:6px 12px;font-size:13px;gap:2px}
.crm-bc-btn:disabled{opacity:.45;cursor:not-allowed}
.crm-cb-cell{width:28px;text-align:center;cursor:default}
.ld-table th.crm-cb-cell,.ld-table td.crm-cb-cell{padding-left:10px;padding-right:2px;width:24px}
.crm-cb,.crm-cb-all{width:16px;height:16px;accent-color:#08384F;cursor:pointer;margin:0;vertical-align:middle}
.ld-table th .crm-cb-all{accent-color:#C0E1FC}
.ld-table td.rate-cell{font-weight:600;color:#08384F}
.prog-cell{white-space:nowrap}
.prog-pill{font-size:11px;background:#C0E1FC;color:#08384F;border-color:#7EB6D9}
.prog-pill.prog-doc{background:#08384F;color:#fff;border-color:#08384F}
.pc-row{display:grid;grid-template-columns:28px minmax(0,1.5fr) minmax(0,1fr) minmax(0,.9fr) minmax(0,.8fr) minmax(0,1fr) minmax(0,.9fr);gap:8px;padding:11px 16px;border-top:1px solid rgba(0,0,0,.06);align-items:start}
.pc-row>span{min-width:0;overflow-wrap:anywhere}
.pc-row.pt-head{padding-top:7px;padding-bottom:7px;align-items:center}
.pc-email{font-size:12px}
.pt-row.crm-pt>span:last-child{justify-self:start}
.pt-row.crm-pt{grid-template-columns:28px minmax(0,1.3fr) minmax(0,1.3fr) minmax(0,.9fr) minmax(0,1.1fr) 104px}
.pt-head .crm-cb-cell,.pc-row .crm-cb-cell{display:flex;align-items:center;justify-content:center;padding-top:2px}
div.partner-row[role=button]:focus-visible{outline:2px solid #7EB6D9;outline-offset:-2px}
@media (max-width:820px){.pc-row{grid-template-columns:28px minmax(0,1fr) minmax(0,1fr)}.pc-row.pt-head{display:none}.pt-row.crm-pt{grid-template-columns:28px minmax(0,1fr) minmax(0,1fr)}}
.bc-modal,.we-modal{width:min(640px,100%)}
.bc-sum{background:var(--wash);border:1px solid #7EB6D9;border-radius:8px;padding:9px 12px;font-size:13.5px;margin:0 0 10px;color:var(--ink)}
.bc-skip{margin-top:4px;font-size:12.5px;color:var(--alert)}
.bc-co{margin:0 0 8px}
.bc-note{font-size:12.5px;background:#FFF8E6;border:1px solid #F0D79A;color:#5B4410;border-radius:8px;padding:8px 10px;margin:6px 0 8px}
.bc-warn{font-size:12.5px;background:var(--alert-wash);color:var(--alert);border-radius:8px;padding:8px 10px;margin:0 0 8px}
.bc-warn[hidden]{display:none}
.bc-h{margin:10px 0 6px;font-size:14px}
.bc-batches{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}
.bc-batch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bc-batch .sub{display:inline}
.bc-batch{flex-wrap:nowrap}
.bc-batch>*{flex:0 0 auto}
.bc-batch .linkish{width:auto;display:inline;margin:0 0 0 auto;font-size:12.5px}
.ld-table td.prop-cell{min-width:120px;overflow-wrap:break-word;word-break:normal}
.ld-table td.rate-cell{white-space:nowrap}
a.btn.bc-open{text-decoration:none;min-height:36px}
a.btn.bc-open.bc-done{background:#7EB6D9;border-color:#7EB6D9;color:#08384F}
.we-modal textarea#weBody{min-height:240px;font-size:14px;line-height:1.45}
.we-modal textarea#weNotes{min-height:92px}
a.btn#weOpen{text-decoration:none}
.we-pn{margin:0 0 6px}
.we-btn{white-space:nowrap}
/* Write Email on every stage: drawer quick-action row + composer To field */
#drawer .acts.dr-quick{margin:2px 0 6px;padding:8px;gap:6px;background:#C0E1FC33;border:1px solid #C0E1FC;border-radius:10px;align-items:center;flex-wrap:wrap}
#drawer .acts.dr-quick .btn{min-height:36px;padding:6px 10px;font-size:13px;white-space:nowrap;flex:0 1 auto}
.btn.solid.we-top{background:#08384F;border-color:#08384F;color:#fff}
.btn.solid.we-top:hover{background:#0b4a68}
.dr-quick-note{margin:0 0 8px}
.we-to-row{margin:0 0 4px}
.we-to input{width:100%;box-sizing:border-box;font:inherit;font-size:14px;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:9px 10px}
.we-save-to[hidden],.we-noemail[hidden]{display:none}
.we-save-to{margin:0 0 8px}
.we-save-to b{white-space:nowrap}
.we-noemail{margin:0 0 10px}
.we-pn-prev{margin:-2px 0 8px 26px;font-size:12.5px;font-style:italic;overflow:hidden;text-overflow:ellipsis}
.pill.we-stage{margin-left:6px;vertical-align:1px}
.ld-table td.actions-cell .we-row{margin:2px 4px 2px 0;width:24px;height:24px}
.ld-table td.actions-cell .we-row .tx-ico{width:13px;height:13px}
.we-icon-btn{margin-left:4px}
.terms-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.terms-grid input,.terms-grid select{width:100%;box-sizing:border-box;font:inherit;font-size:14px;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:9px 10px}
/* Text Client */
.tx-phone-row{display:flex;gap:8px;align-items:flex-end}
#liveEditEmail,#liveEditPhone{width:100%;box-sizing:border-box;font:inherit;font-size:14px;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:9px 10px}
a.btn.solid#txOpen{text-decoration:none}
.tx-phone-row .fld{flex:1;min-width:0}
.tx-phone-row .tx-btn{margin-bottom:0;min-height:40px}
.tx-btn{gap:2px;border-color:#08384F;color:#08384F;background:#C0E1FC}
.tx-btn:hover{background:#7EB6D9}
.tx-btn.tx-sm{min-height:30px;padding:3px 10px;font-size:13px;vertical-align:middle;margin-left:6px}
.tx-ico{flex:none;vertical-align:-2px}
.tx-src{margin:-6px 0 6px}
.tx-src code{font-size:12px}
.tx-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;margin-left:6px;border-radius:50%;border:1px solid #7EB6D9;background:#C0E1FC;color:#08384F;cursor:pointer;vertical-align:middle;padding:0}
.tx-icon-btn:hover{background:#7EB6D9}
.tx-overlay{position:fixed;inset:0;z-index:70;background:rgba(4,32,45,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.tx-modal{width:min(520px,100%);max-height:calc(100vh - 32px);overflow-y:auto;background:var(--card);color:var(--ink);border:1px solid var(--rule);border-top:4px solid #08384F;border-radius:12px;box-shadow:0 18px 48px rgba(4,32,45,.35);padding:18px 20px 16px}
.tx-modal .dr-h{margin-bottom:12px}
.tx-to{border:1px solid var(--rule);border-radius:8px;padding:8px 12px 6px;margin:0 0 12px}
.tx-to legend{font-size:13px;font-weight:600;color:var(--muted);padding:0 4px}
.tx-to-opt{display:flex;gap:8px;align-items:baseline;padding:4px 0;cursor:pointer;font-size:14px}
.tx-to-opt .sub{display:inline}
.tx-to-opt input{accent-color:#08384F}
.tx-grp-note{margin:4px 0 2px;font-size:12px}
.tx-grp-note[hidden]{display:none}
.tx-to1{margin:0 0 10px;font-size:14px}
.tx-modal textarea{min-height:120px;width:100%}
.tx-acts{margin-top:8px;flex-wrap:wrap}
.tx-hint{margin-top:10px;font-size:12.5px}
.tx-fallback{margin-top:6px;font-size:12.5px}
.tx-fallback a,.linkish{color:#08384F;text-decoration:underline;background:none;border:0;padding:0;font:inherit;cursor:pointer}
.btn[hidden],.pc-ai-status[hidden]{display:none!important}
.pc-hint{margin:4px 0 0;font-size:12px;color:var(--muted,#6b7280)}
.pc-edit{outline:none;border-radius:6px;padding:4px 6px;margin:-4px -6px;min-height:120px}
.pc-edit:focus{box-shadow:0 0 0 2px rgba(8,56,79,.25);background:#fbfdfe}
.pc-edit.pc-loading{opacity:.45;pointer-events:none}
.pc-ver{float:right;font-size:11px;border-radius:999px;padding:1px 8px;background:#eef1f3;color:#5b6b75}
.pc-ver.pc-ver-ai{background:#efe9fb;color:#5b3fa0}
.pc-ai-btn{border-color:#7c5cc4;color:#5b3fa0}
.pc-ai-btn:disabled{opacity:.5;cursor:not-allowed}
.pc-ai-status{margin-top:8px;font-size:12.5px;border-radius:8px;padding:7px 10px;background:#f4f1fb;color:#4b3684;border:1px solid #ddd3f3}
.pc-ai-status.pc-ai-ok{background:#ecfdf3;color:#067647;border-color:#abefc6}
.pc-ai-status.pc-ai-err{background:#fef3f2;color:#b42318;border-color:#fecdca}
.pc-spin{display:inline-block;width:11px;height:11px;border:2px solid #b9a8e6;border-top-color:#5b3fa0;border-radius:50%;vertical-align:-1px;margin-right:4px;animation:pcspin .8s linear infinite}
@keyframes pcspin{to{transform:rotate(360deg)}}

.na-btn{border:1px solid var(--line,#ddd);background:#fff;border-radius:999px;padding:2px 9px;font-size:11.5px;white-space:nowrap;cursor:pointer;color:#08384F}
.na-btn.na-overdue{border-color:#b42318;color:#b42318;background:#fef3f2}
.na-btn:hover{text-decoration:underline}
.act-items{display:flex;flex-direction:column;gap:6px;margin:4px 0 12px}
.act-row{display:grid;grid-template-columns:1fr auto auto auto;gap:8px;align-items:center;padding:7px 10px;border:1px solid var(--line,#e3e3e3);border-radius:8px;background:#fff}
.act-row.act-overdue{border-left:3px solid #b42318}
.act-row.act-done .act-t{text-decoration:line-through;opacity:.6}
.act-chk{display:flex;gap:8px;align-items:center;cursor:pointer;font-size:13px}
.act-due{font-size:12px;color:var(--muted,#6b7280);white-space:nowrap}
.act-st-overdue{background:#fef3f2;color:#b42318}
.act-st-done{background:#ecfdf3;color:#067647}
.act-st-open{background:#eef4f8;color:#08384F}

.tcal-ad{position:relative;margin-left:50px;border-bottom:1px solid var(--line,#e3e3e3);margin-bottom:6px}
.tcal-ad-lbl{position:absolute;left:-50px;top:6px;width:46px;font-size:10px;line-height:1.1;color:var(--muted,#6b7280);text-align:right}
.tcal-ad-area{position:absolute;inset:0}
.tcal-adev{position:absolute;height:34px;box-sizing:border-box;padding:3px 8px;border-radius:6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12px;line-height:1.2;border:1px solid rgba(8,56,79,.25);border-left:4px solid #08384F;background:#e8f0f4;color:#08384F;margin:0 2px;width:calc(50% - 4px)}
.tcal-adev.ad-b{background:#eef1e6;border-left-color:#5b6b2f}
.tcal-adev.ad-j{background:#f3ece4;border-left-color:#8a5a2b}
.tcal-adev span{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.tcal-adev small{display:block;font-size:10.5px;opacity:.8}
.tcal-adev.cont-l{border-top-left-radius:0;border-bottom-left-radius:0}
.tcal-adev.cont-r{border-top-right-radius:0;border-bottom-right-radius:0}

/* Gate / auth */
#gate{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--head-bg)}
.gate-card{background:var(--card);border:1px solid var(--rule);border-radius:14px;padding:36px 32px;width:100%;max-width:420px;text-align:center;color:var(--ink)}
.gate-card .logo{font-size:13px;color:var(--blue);font-weight:600}
.gate-card h1{margin:8px 0 6px;font:600 22px/1.25 var(--serif);color:var(--heading)}
.gate-card p{color:var(--muted);margin:0 0 22px;font-size:14.5px;line-height:1.45}
.gate-card .btn{width:100%;justify-content:center}
.gate-card .btn.ms{background:#2f2f2f;border-color:#2f2f2f;color:#fff}
.gate-err{color:var(--alert);font-size:14px;margin-top:12px;min-height:1.2em}
#app{display:none}
.user-pill{font-size:12px;color:var(--head-muted);border:1px solid rgba(126,182,217,.45);border-radius:999px;padding:3px 10px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.top-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.sample-badge{font-size:12px;color:var(--head-muted);border:1px solid rgba(126,182,217,.45);border-radius:999px;padding:3px 10px;white-space:nowrap}
.sample-badge.live{color:#C0E1FC;border-color:rgba(192,225,252,.55)}
.view-sample-banner{display:inline-flex;align-items:center;gap:8px;margin-bottom:12px;padding:6px 12px;border-radius:8px;background:var(--wash);border:1px solid var(--rule);font-size:13px;font-weight:600;color:var(--heading)}

/* Pipeline board — wide layout (other views keep Claude 1180px wrap) */
#app.loan-dash .wrap,
#app.loan-dash .head{
  max-width:1800px;
  width:100%;
  box-sizing:border-box;
  padding-left:16px;
  padding-right:16px;
}
/* Nav bar (.top-in) stays 1180px on all views so tabs never shift */
#app.loan-dash .top-in{
  max-width:1180px;
  width:100%;
  box-sizing:border-box;
}
#app.loan-dash .ld-panel{
  overflow:visible;
}
.ld-cards{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:10px;margin-bottom:14px}
@media (max-width:1100px){.ld-cards{grid-template-columns:repeat(5,minmax(0,1fr))}}
@media (max-width:900px){.ld-cards{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:560px){.ld-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
.ld-card{display:flex;flex-direction:column;gap:6px;padding:0;border:1px solid var(--rule);border-radius:10px;overflow:hidden;background:var(--card);cursor:pointer;text-align:left;min-width:0}
.ld-card[aria-pressed="true"]{box-shadow:0 0 0 2px var(--blue)}
.ld-card-label{background:var(--heading);color:var(--solid-fg);font-size:11px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;padding:8px 10px;white-space:normal;overflow:visible;line-height:1.25;min-height:2.6em;display:flex;align-items:flex-end;hyphens:auto}
.ld-card-val{font:600 26px/1 var(--serif);color:var(--heading);padding:12px 12px 14px}
.ld-toolbar{display:flex;flex-direction:column;gap:10px;margin-bottom:14px}
.ld-chips{display:flex;flex-wrap:wrap;gap:6px;overflow:visible;padding:0;margin:0;width:100%}
.ld-chips .chip{flex:none;white-space:nowrap}
.ld-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.ld-search{min-width:200px;flex:1 1 220px;max-width:320px;font:inherit;font-size:14px;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:9px 10px;min-height:40px}
.ld-panel{overflow:visible}
.ld-panel .ld-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;width:100%;max-width:100%}
.ld-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;width:100%}
.ld-table{border-collapse:collapse;width:100%;min-width:960px;font-size:12.5px;table-layout:auto}
.ld-table th,.ld-table td{padding:7px 8px;text-align:left;border-top:1px solid var(--rule);vertical-align:top}
.ld-table th{background:var(--heading);color:var(--solid-fg);font-weight:600;border-top:0;white-space:nowrap}
.ld-table tbody tr{cursor:pointer}
.ld-table tbody tr:hover{background:var(--wash)}
.ld-table td.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ld-table td.prop-cell,.ld-table td.action-cell,.ld-table td.note-cell{white-space:normal;overflow-wrap:anywhere;word-break:break-word;max-width:180px;color:var(--ink);font-size:12.5px}
.ld-table td.note-cell,.ld-table td.action-cell{color:var(--muted)}
.ld-table td.actions-cell{white-space:nowrap;min-width:168px}
.ld-table td.actions-cell .ld-open,.ld-table td.actions-cell .ld-link{margin:2px 4px 2px 0;vertical-align:middle}
.ld-table td.date-cell{white-space:nowrap;font-variant-numeric:tabular-nums}
.ld-table td.lender-cell{white-space:normal;overflow-wrap:anywhere;max-width:130px}
.ld-table-cl td.prop-cell,.ld-table-cl td.note-cell,.ld-table-cl td.action-cell{max-width:130px}
.ld-table-cl td:nth-last-child(2),.ld-table-cl td:nth-last-child(3){white-space:nowrap}
.cl-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:10px}
@media (max-width:520px){.cl-grid{grid-template-columns:minmax(0,1fr)}}
.cl-src{font-size:10.5px;padding:1px 7px;margin-left:4px;vertical-align:1px;font-weight:500}
.ld-name-link{background:none;border:0;padding:0;font:inherit;color:var(--blue);font-weight:600;text-align:left;cursor:pointer;text-decoration:underline;text-decoration-color:rgba(0,0,0,.2);text-underline-offset:2px}
.ld-name-link:hover{text-decoration-color:currentColor}
.ld-name-link:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.ld-search-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;font-size:13px;color:var(--ink-2,#3b4a55);border-bottom:1px solid var(--line,#e5e7eb)}
.ld-table-search .contact-cell{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ld-table-search .prop-cell{max-width:220px}
.pa-form{display:grid;grid-template-columns:150px 110px 1fr;gap:8px;align-items:end}
.pa-form .fld{margin:0}
@media (max-width:520px){.pa-form{grid-template-columns:1fr 1fr}.pa-form .pa-note{grid-column:1/-1}}
.pa-list{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.pa-list li{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border:1px solid var(--line,#e3e3e3);border-radius:8px;padding:6px 10px}
.pa-list .pa-n{color:#1d2b33}
.pa-list .sub{margin-left:auto}
.pa-list .pa-del{padding:2px 8px;font-size:12px}
/* Today card headers: navy bar like the Pipeline table header (panel overflow:hidden rounds the top corners) */
#view .td-panel > .panel-h{background:#08384F;color:#fff;padding:11px 16px;align-items:center;border-bottom:1px solid #08384F;border-radius:9px 9px 0 0}
#view .td-panel > .panel-h h2{color:#fff;margin:0}
#view .td-panel > .panel-h span{color:rgba(255,255,255,.85)}
#view .td-panel > .panel-h a,#view .td-panel > .panel-h button{color:#fff;border-color:rgba(255,255,255,.6);background:transparent}
.sv-list{display:flex;flex-direction:column;border:1px solid var(--rule);border-radius:10px;overflow:hidden}
.sv-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--rule);background:var(--card)}
.sv-row:last-child{border-bottom:0}
.sv-main{display:flex;flex-direction:column;min-width:0}
.sv-meta{font-size:12.5px;color:var(--muted);overflow-wrap:anywhere}
.sv-chips{display:flex;flex-wrap:wrap;gap:6px}
.pill.sv-chip{cursor:pointer;background:#fff4e5;border-color:#f0c88a;color:#8a4b00}
.pill.sv-chip span{opacity:.7;margin-left:2px}
.sv-manage-btn{margin-left:8px;padding:3px 10px;font-size:12px}
.fp-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}
.fp-grid .fld{margin:0}
.fp-grid input{width:100%;box-sizing:border-box;font:inherit;font-size:14px;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:9px 10px}
.fp-auto{font-size:12px;color:#5b6b75;margin:4px 0 0}
.pill.fp-src{font-size:11px;padding:1px 8px;margin-right:4px;vertical-align:1px}
.pill.fp-src-manual{background:#fff4e5;border-color:#f0c88a;color:#8a4b00}
.pill.fp-src-arive{background:#e8f3fb;border-color:#9cc8e6;color:#08384F}
.pill.fp-src-computed{background:#f1f3f4;border-color:#d5d9dc;color:#4a5960}
.fp-warn{background:#fff4e5;border:1px solid #f0c88a;color:#8a4b00;border-radius:8px;padding:8px 10px;font-size:13px;margin:8px 0}
.fp-mail{border:1px solid var(--line,#e3e3e3);border-radius:10px;background:#fff;padding:12px 14px;margin-top:8px}
.fp-mail .fp-hdr{font-size:13px;color:#5b6b75;border-bottom:1px solid var(--line,#e3e3e3);padding-bottom:8px;margin-bottom:10px}
.fp-mail .fp-hdr b{color:#1d2b33}
.fp-body{white-space:pre-wrap;font:14px/1.5 var(--sans,system-ui);color:#1d2b33;margin:0}
.fp-body mark{background:#fff4e5;color:#8a4b00;padding:0 2px;border-radius:3px}
.pill.pc-btn{cursor:pointer;background:#fff;color:#08384F;border-color:#08384F}
.pill.fp-btn{cursor:pointer;background:#08384F;color:#fff;border-color:#08384F}
.cy-wrap{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:4px 16px 12px}
.cy-card{border:1px solid var(--line,#e3e3e3);border-radius:10px;padding:10px 14px;background:#fff;display:flex;flex-direction:column;gap:2px}
.cy-k{font-size:12px;color:#5b6b75;font-weight:600}
.cy-card b{font-size:24px;color:#08384F;line-height:1.2}
.cy-card b small{font-size:14px;color:#5b6b75;font-weight:600}
.cy-sub{font-size:12px;color:#5b6b75}
.cy-delta{font-weight:700;margin-left:4px}.cy-delta.up{color:#1f7a3f}.cy-delta.down{color:#b3261e}
.cy-wrap.cy-two{grid-template-columns:repeat(2,minmax(0,1fr))}
.td-ytd.cy-wrap{padding:0;margin:12px 0 14px}
@media (max-width:720px){.cy-wrap.cy-two{grid-template-columns:1fr}}
.cy-note{grid-column:1/-1;margin:0;font-size:12px;color:#5b6b75}
@media (max-width:720px){.cy-wrap{grid-template-columns:1fr}}
.pill.vl-pill{font-size:11px;padding:1px 7px;vertical-align:1px}
.pill.vl-ok{background:#e8f1f5;color:#08384F;border-color:#b9d0db}
.pill.vl-miss{background:#fff4e5;color:#8a4b00;border-color:#f0c88a}
.vl-cands{display:flex;flex-direction:column;gap:6px}
.vl-cand{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid var(--line,#e3e3e3);border-radius:8px;padding:8px 10px}
.vl-cand .sub{display:block}
.pill.pt-nofu{background:#eef1f3;color:#5b6b75;border-color:#d5dce0}
.pt-nofu-toggle{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;font-weight:600;color:#08384F;margin:4px 0}
.ld-tab-pill{white-space:nowrap;background:#08384F;color:#fff;border-color:#08384F}
.lt-dots{display:flex;align-items:center;gap:3px;margin-top:4px;white-space:nowrap}
.lt-dots i{width:7px;height:7px;border-radius:50%;border:1px solid var(--blue);display:inline-block;background:transparent}
.lt-dots i.on{background:var(--blue)}
.lt-dots b{font-size:11px;font-weight:600;color:var(--muted);margin-left:4px}
.lt-wrap{display:flex;flex-direction:column;gap:0}
.lt-head,.lt-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) 140px 56px;gap:8px;align-items:center}
.lt-head{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600;padding:4px 0}
.lt-row{padding:6px 0;border-top:1px solid var(--rule)}
.lt-name{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:500;min-width:0}
.lt-dot{width:9px;height:9px;border-radius:50%;border:1px solid var(--blue);flex:none}
.lt-dot.on{background:var(--blue)}
.lt-row select,.lt-row input[type=date]{width:100%;min-width:0;font:inherit;font-size:13px;padding:5px 6px;border:1px solid var(--rule);border-radius:7px;background:var(--field);color:var(--ink)}
.lt-src .cl-src{margin-left:0}
.lt-sum{margin-bottom:4px}
@media (max-width:520px){.lt-head{display:none}.lt-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.ld-link{display:inline-flex;align-items:center;padding:5px 10px;border-radius:8px;background:var(--wash);color:var(--heading);font-weight:600;font-size:12.5px;text-decoration:none;border:1px solid var(--rule)}
.ld-link:hover{background:var(--blue);color:var(--solid-fg);border-color:var(--blue)}
.ld-open{min-height:32px;padding:4px 10px;font-size:12.5px}
.ld-panel .panel-h h2{font-size:18px}
.live-hint{border-left:3px solid var(--blue);background:var(--wash)}
.live-hint .pill{border-color:var(--heading)}


/* Loan drawer — Add To-Do form */
.live-todo-form{margin-top:4px;padding:12px 0 4px;border-top:1px solid var(--rule)}
.live-todo-form .fld select{width:100%;font:inherit;font-size:14px;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:9px 10px;min-height:40px}
/* Clickable referral partner names (board, drawers, Past Clients) */
.ref-link{font:inherit;color:#08384F;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:left;text-decoration:underline;text-decoration-color:#7EB6D9;text-underline-offset:2px;font-weight:600}
.ref-link:hover,.ref-link:focus-visible{color:#0b4f6f;text-decoration-color:#08384F;background:#C0E1FC;border-radius:3px;outline:none}
.ref-open{margin:4px 0 0}
.dr-h-btns{display:inline-flex;gap:8px;align-items:flex-start;flex-shrink:0}
#drawer.dr-wide{width:min(760px,100%)}
/* Partner drawer — Loans By Status */
.pl-h3 .pl-total{display:inline-block;min-width:22px;padding:0 7px;margin-left:6px;border-radius:999px;background:#08384F;color:#fff;font:600 12px/20px var(--sans,inherit);text-align:center;vertical-align:2px}
.pl-sum{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px}
.pl-chip{font:inherit;font-size:12.5px;border:1px solid #7EB6D9;background:#fff;color:#08384F;border-radius:999px;padding:3px 10px;cursor:pointer;white-space:nowrap}
.pl-chip b{display:inline-block;margin-left:4px;padding:0 6px;border-radius:999px;background:#C0E1FC;color:#08384F;font-weight:700}
.pl-chip:hover{background:#eef6fd}
.pl-chip.pl-c-closed b{background:#08384F;color:#fff}
.pl-chip.pl-c-dead{border-color:#d5d9dc;color:#5b6b75}.pl-chip.pl-c-dead b{background:#eef1f3;color:#5b6b75}
.pl-aka,.pl-notlisted,.pl-foot{margin:0 0 8px;font-size:12.5px}
.pl-group{border:1px solid var(--rule);border-radius:10px;margin:0 0 8px;background:var(--card);overflow:hidden}
.pl-group>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;cursor:pointer;background:#f3f8fc;border-left:4px solid #7EB6D9;font-weight:600;color:#08384F;font-size:13.5px}
.pl-group>summary::-webkit-details-marker{display:none}
.pl-group>summary::before{content:'▸';display:inline-block;margin-right:6px;transition:transform .15s;color:#7EB6D9}
.pl-group[open]>summary::before{transform:rotate(90deg)}
.pl-gname{flex:1}
.pl-count{min-width:24px;padding:0 8px;border-radius:999px;background:#C0E1FC;color:#08384F;font-size:12px;line-height:20px;text-align:center}
.pl-g-closed>summary{border-left-color:#08384F}.pl-g-closed .pl-count{background:#08384F;color:#fff}
.pl-g-dead>summary{border-left-color:#b9c1c6;background:#f6f7f8;color:#5b6b75}.pl-g-dead .pl-count{background:#eef1f3;color:#5b6b75}
.pl-g-hold>summary,.pl-g-refi>summary{border-left-color:#c9a227}
.pl-table{display:flex;flex-direction:column}
.pl-row{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1.05fr) minmax(0,.8fr) minmax(0,1fr) 92px minmax(0,1.2fr);gap:10px;align-items:start;padding:8px 12px;border-top:1px solid var(--rule);font-size:13px;line-height:1.3}
.pl-row>span{min-width:0;overflow-wrap:anywhere}
.pl-row .sub{display:block;font-size:11.5px;margin-top:1px}
.pl-head{border-top:0;padding-top:6px;padding-bottom:5px;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600;background:#fbfdfe}
.pl-row-click{cursor:pointer}
.pl-row-click:hover,.pl-row-click:focus-visible{background:#eef6fd;outline:none;box-shadow:inset 3px 0 0 #08384F}
.pl-row-click .pl-b strong{color:#08384F}
.pl-row-v{color:var(--ink)}
.pl-row-v .pl-b strong{font-weight:600}
.pl-d{white-space:nowrap;font-variant-numeric:tabular-nums}
@media (max-width:720px){.pl-row{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) 88px}.pl-row>span:nth-child(3),.pl-row>span:nth-child(4),.pl-row>span:nth-child(6){display:none}}
/* Partner list rows */
.partner-row:hover{background:var(--wash)}
button.partner-row{font:inherit;color:inherit;background:transparent;border:0;margin:0}
/* Loan drawer — Recent Email */
.live-emails{display:flex;flex-direction:column;gap:0;margin:0 0 4px}
.live-email-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid var(--rule)}
.live-email-row:first-child{border-top:0;padding-top:2px}
.live-email-main{min-width:0;flex:1}
.live-email-subj{display:block;font-size:14px;font-weight:600;color:var(--ink);line-height:1.3;overflow-wrap:anywhere}
.live-email-main .sub{display:block;margin-top:2px;font-size:12.5px}

/* —— Today redesign —— */
.td-date{margin-top:6px!important;font-size:15px!important;color:var(--head-muted)!important;max-width:none!important}
.td-sum{font-size:14px;color:var(--muted);margin:0 0 14px;font-weight:500}
.td-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:18px}
@media (max-width:820px){.td-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.td-stat{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;padding:14px 16px;border-radius:12px;border:1px solid var(--rule);background:var(--card);cursor:pointer;font:inherit;color:var(--ink)}
.td-stat:hover{border-color:#7EB6D9;background:#F3F9FD}
.td-stat-val{font-size:26px;font-weight:700;color:#08384F;line-height:1}
.td-stat-label{font-size:12.5px;color:var(--muted);line-height:1.25}
.td-panel .panel-h{padding:12px 16px}
.td-toolbar{display:flex;align-items:center;gap:10px;padding:0 16px 10px;flex-wrap:wrap}
.td-meta{font-size:13px;color:var(--muted)}
.td-day{padding:0 0 8px}
.td-day-h{display:flex;align-items:center;justify-content:space-between;padding:10px 16px 6px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#08384F;border-top:1px solid var(--rule)}
.td-day-h span{font-weight:600;color:var(--muted);text-transform:none;letter-spacing:0}
.td-empty{padding:8px 16px 12px;font-size:13.5px;color:var(--muted)}
.td-allday{padding:4px 16px 8px;display:flex;flex-direction:column;gap:6px}
.td-allday-item{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px}
.td-allday-tag{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.03em;color:#08384F;background:#C0E1FC;border-radius:4px;padding:2px 6px}
.td-row{display:flex;align-items:flex-start;gap:14px;padding:10px 16px;border-top:1px solid rgba(8,56,79,.06);width:100%;box-sizing:border-box}
.td-time{flex:0 0 88px;width:88px;font-size:13px;font-weight:600;color:#08384F;padding-top:2px;white-space:nowrap}
.td-main{flex:1 1 auto;min-width:0}
.td-title{font-size:14.5px;font-weight:600;color:var(--ink);line-height:1.35;overflow-wrap:anywhere}
.td-sub{font-size:12.5px;color:var(--muted);margin-top:2px}
.td-right{flex:0 0 auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:42%}
.td-match{background:#E8F4FC!important;border-color:#7EB6D9!important}
.td-more{padding:10px 16px 14px}
.td-table-wrap{overflow-x:auto;width:100%}
.td-table{width:100%;border-collapse:collapse;font-size:13.5px}
.td-table th{text-align:left;padding:8px 12px;font-size:12px;text-transform:uppercase;letter-spacing:.03em;color:var(--muted);border-bottom:1px solid var(--rule);font-weight:600}
.td-table th.num,.td-table td.num{text-align:right;white-space:nowrap}
.td-table td{padding:10px 12px;border-top:1px solid rgba(8,56,79,.06);vertical-align:top;color:var(--ink)}
.td-table td .sub{display:block;font-size:12px;color:var(--muted);font-weight:400;margin-top:2px}
.td-table .td-subj{max-width:320px;overflow-wrap:anywhere}
.td-actions{white-space:nowrap}
.td-muted{color:var(--muted)}
#app .head{padding:18px 20px 14px}
#app .wrap{padding-top:12px}

.td-chips{gap:8px}
.td-chips .chip{border:1px solid var(--rule);background:var(--card);border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer;color:var(--ink)}
.td-chips .chip b{font-weight:700;color:#08384F;margin-left:4px}
.td-chips .chip.on,.td-chips .chip[aria-pressed="true"]{background:#C0E1FC;border-color:#7EB6D9;color:#08384F}
.td-group{padding:0 0 8px}
.td-group-h{display:flex;align-items:center;justify-content:space-between;padding:12px 16px 6px;font-size:13px;font-weight:700;color:#08384F;border-top:1px solid var(--rule)}
.td-group-h span{font-weight:600;color:var(--muted)}
.td-group:first-of-type .td-group-h{border-top:0}

.td-todo-add{display:flex;flex-wrap:nowrap;gap:8px;padding:12px 16px;align-items:center;border-bottom:1px solid var(--rule)}
.td-todo-add input[type=text]{flex:1 1 auto;min-width:0;font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--field);color:var(--ink)}
.td-todo-add select{flex:0 0 140px;width:140px;font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--field);color:var(--ink)}
.td-todo-add input[type=date]{flex:0 0 150px;width:150px;font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--field);color:var(--ink)}
.td-todo-add .btn{flex:0 0 auto;white-space:nowrap}
@media (max-width:700px){
  .td-todo-add{flex-wrap:wrap}
  .td-todo-add input[type=text]{flex:1 1 100%}
  .td-todo-add select,.td-todo-add input[type=date]{flex:1 1 auto;width:auto}
}
.td-todo-suggest{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 16px 12px}
.td-todo-edit{padding:10px 14px 12px 0}
.td-todo-edit input[type=text]{width:100%;font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px}
.who.k{background:#E8F0E8;color:#1a3d1a}
#td-todos .task{width:100%}
#td-todos .task-b{text-align:left;display:block;width:100%;cursor:pointer;background:transparent;border:0;padding:11px 14px 11px 0;font:inherit;color:inherit}
#td-todos .task-t{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;width:100%}
#td-todos .task-t strong{flex:1 1 auto;min-width:0}
#td-todos .td-todo-right{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;flex-wrap:wrap;justify-content:flex-end}
#td-todos .task-s{display:block;margin-top:2px}
#td-todos .task-b .pill{margin-top:0}

/* Pipeline Kanban — side-by-side vertical columns, cards stacked */
.pipe-board{display:flex;flex-direction:row;flex-wrap:nowrap;gap:12px;overflow-x:auto;overflow-y:hidden;padding:4px 2px 16px;align-items:stretch;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity}
.pipe-col{flex:0 0 280px;width:280px;min-height:420px;max-height:calc(100vh - 200px);display:flex;flex-direction:column;background:var(--card);border:1px solid var(--rule);border-radius:14px;overflow:hidden;scroll-snap-align:start}
.pipe-col-h{flex:0 0 auto;padding:12px 14px;border-bottom:1px solid var(--rule);background:#08384F;color:#fff}
.pipe-col-h h2{margin:0;font:600 14px/1.25 var(--serif);color:#fff;letter-spacing:.01em}
.pipe-col-h span{font-size:12px;font-weight:600;color:#C0E1FC}
.pipe-col .panel-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.pipe-col-body{flex:1 1 auto;overflow-y:auto;-webkit-overflow-scrolling:touch;min-height:0}
.pipe-empty{padding:20px 14px;font-size:13.5px;color:var(--muted);text-align:center}
.pipe-card{display:flex;flex-direction:column;align-items:flex-start;gap:6px;width:100%;text-align:left;padding:12px 14px;border:0;border-bottom:1px solid var(--rule);background:#fff;cursor:pointer;font:inherit;color:var(--ink)}
.pipe-card:last-child{border-bottom:0}
.pipe-card:hover{background:#F3F9FD}
.pipe-card-top{display:flex;flex-direction:column;gap:2px;width:100%}
.pipe-card strong{font-size:14.5px;font-weight:600;line-height:1.3;color:#08384F}
.pipe-amt{font-size:13px;font-weight:600;color:#08384F}
.pipe-meta{display:flex;flex-wrap:wrap;gap:4px}
.pipe-card .sub{font-size:12.5px;color:var(--muted)}
.pipe-card .pill{background:#E8F4FC;border-color:#7EB6D9;color:#08384F}
@media (max-width:700px){.pipe-col{flex:0 0 240px;width:240px;min-height:360px}}
.td-stats{grid-template-columns:repeat(5,minmax(0,1fr))}

/* —— Follow-up cards (Applications / Partners) —— */
.td-fu-list{display:flex;flex-direction:column}
.td-fu-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 16px;border-top:1px solid var(--rule);min-width:0}
.td-fu-row:first-child{border-top:1px solid var(--rule)}
.td-fu-click{cursor:pointer}
.td-fu-click:hover{background:#F3F9FD}
.td-fu-click:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
.td-fu-main{display:flex;flex-direction:column;min-width:0;flex:1 1 auto}
.td-fu-main strong{font-size:14px;font-weight:600;color:var(--ink);line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.td-fu-main span{font-size:12.5px;color:var(--muted);line-height:1.3}
.td-fu-meta{display:flex;align-items:center;gap:10px;flex:0 0 auto;font-size:12.5px;color:var(--muted);white-space:nowrap}
.td-fu-btn{padding:4px 10px!important;font-size:12.5px!important;min-height:0!important}
.td-fu-pill{margin:0!important;font-size:12px;background:#E8F4FC;border-color:#7EB6D9;color:#08384F}
/* —— To-Do add form with Client type-ahead —— */
.td-todo-add.td-todo-add2{display:flex;flex-direction:column;align-items:stretch;gap:8px;flex-wrap:nowrap}
.td-todo-add2 > input[type=text]{width:100%;box-sizing:border-box}
.td-todo-add-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.td-client-pick{position:relative;flex:1 1 200px;min-width:180px;display:flex;align-items:center}
.td-todo-add .td-client-pick input[type=text]{flex:1 1 auto;width:100%;min-width:0;font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--field);color:var(--ink);box-sizing:border-box}
.td-client-chosen{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:5px 6px 5px 10px;font-size:13px;overflow:hidden}
.td-client-x{border:0;background:transparent;font-size:16px;line-height:1;cursor:pointer;color:#08384F;padding:0 4px;border-radius:4px}
.td-client-x:hover{background:#C0E1FC}
.td-client-menu{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;background:var(--card);border:1px solid var(--rule);border-radius:10px;box-shadow:0 8px 24px rgba(8,56,79,.15);max-height:280px;overflow-y:auto;padding:4px}
.td-client-opt{display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:left;padding:7px 10px;border-radius:6px;cursor:pointer}
.td-client-opt strong{font-size:13.5px;font-weight:600;color:var(--ink)}
.td-client-opt span{font-size:12px;color:var(--muted)}
.td-client-opt:hover,.td-client-opt.on{background:var(--wash)}
.td-client-none{padding:8px 10px;font-size:13px;color:var(--muted)}
.td-todo-add2 .td-todo-add-row select{flex:0 0 120px;width:120px}
.td-todo-add2 .td-todo-add-row input[type=date]{flex:0 0 150px;width:150px}
.td-flash{animation:tdflash 2s ease-out}
@keyframes tdflash{0%{background:#C0E1FC}100%{background:transparent}}
/* —— Today calendar grid (earlier prototype design, live data) —— */
.td-cal .td-days{padding:2px 16px 12px}
.td-cal .day{cursor:pointer;background:var(--card)}
.td-cal .day:hover{border-color:var(--blue)}
.td-cal .day[aria-pressed="true"]{background:var(--wash);border-color:var(--blue)}
.td-cal .td-dl{padding:0 16px 12px}
.td-cal .td-dl div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.td-cal .td-link{cursor:pointer}
.tcal{position:relative;padding:0 12px 14px 0;box-sizing:content-box}
.tcal-lanes-h{position:relative;margin-left:50px;height:30px;display:grid;grid-template-columns:1fr 1fr;align-items:start}
.tcal-lanes-h .who{justify-self:start;margin-left:3px}
.tcal-grid{position:relative;margin-top:4px}
.tcal-hr{position:absolute;left:0;width:50px;box-sizing:border-box;font-size:11.5px;color:var(--muted);text-align:right;padding-right:8px;transform:translateY(-8px);white-space:nowrap}
.tcal-ln{position:absolute;left:50px;right:0;border-top:1px solid var(--rule)}
.tcal-area{position:absolute;left:50px;right:0;top:0;bottom:0}
.tcal-ev{position:absolute;margin:0;box-sizing:border-box;display:block;text-align:left;min-width:0}
.tcal-ev.tall span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal}
.tcal-ev.b{z-index:1}
.tcal-ev:focus-visible{outline:2px solid var(--focus);outline-offset:1px}
.tcal-now{left:50px;right:0}
.tcal-empty{border-top:0}
.td-cal-f{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12.5px}
.td-cal-ctl{display:inline-flex;align-items:center;gap:8px}
.td-cal-ctl .btn{padding:4px 10px;font-size:12.5px;min-height:0}
/* —— Partners: contact info, Add Partner —— */
.pt-h-right{display:inline-flex;align-items:center;gap:12px;flex-wrap:wrap}
.pt-h-right .btn{padding:6px 12px;font-size:13.5px;min-height:0}
.pt-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.3fr) minmax(0,.9fr) minmax(0,1.1fr) 104px;gap:10px;align-items:start;padding:12px 16px;border-top:1px solid rgba(0,0,0,.06);width:100%;text-align:left;cursor:pointer;background:transparent;font:inherit;color:inherit}
.pt-row>span{min-width:0;display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}
.pt-row .sub{display:block}
.pt-head{cursor:default;padding-top:6px;padding-bottom:6px;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600}
.pt-row.partner-row:hover{background:var(--wash)}
.pt-ct{color:var(--blue);font-weight:500}
@media (max-width:820px){.pt-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.pt-head{display:none}}
.pt-form{display:flex;flex-direction:column;gap:10px;margin-top:6px}
.pt-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:var(--heading)}
.pt-form label .sub{font-weight:400}
.pt-form input,.pt-form textarea{width:100%;min-width:0;font:inherit;font-weight:400;font-size:14.5px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--field);color:var(--ink)}
.pt-form input:focus,.pt-form textarea:focus{outline:2px solid var(--focus);outline-offset:1px}
.pt-form2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
@media (max-width:520px){.pt-form2{grid-template-columns:minmax(0,1fr)}}
.pt-form .req{color:#a33}
.pt-form .acts{margin-top:2px}
.pt-src{font-size:11.5px;padding:2px 8px;vertical-align:1px}
/* —— Today two-column layout (calendar side column, like the earlier prototype) —— */
.td-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start;width:100%}
.td-col-main,.td-col-side{min-width:0;display:flex;flex-direction:column;gap:16px}
.td-col-main > .panel,.td-col-side > .panel{width:100%;min-width:0;box-sizing:border-box;margin:0}
@media (min-width:1100px){
  .td-grid{grid-template-columns:minmax(0,1.7fr) minmax(340px,1fr);gap:18px}
  .td-col-side{position:sticky;top:12px;max-height:calc(100vh - 24px)}
  .td-col-side .td-cal{display:flex;flex-direction:column;max-height:calc(100vh - 24px);overflow:hidden}
  .td-col-side .td-cal-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}
}
.td-cal .td-toolbar{border-bottom:0}
.td-cal .td-day-h{font-size:12px}
.td-cal .td-row{gap:10px;padding:9px 14px}
.td-cal .td-time{flex:0 0 70px;width:70px;font-size:12.5px}
.td-cal .td-title{font-size:14px}
.td-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
.td-tags:empty{display:none}
.td-tags .pill{margin:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.td-allday-item{flex-direction:column;align-items:flex-start;gap:4px}
.td-allday-top{display:flex;align-items:baseline;gap:8px;min-width:0}
.td-allday-top .td-title{min-width:0}
.td-col-main #td-todos .task{grid-template-columns:44px minmax(0,1fr)}
.td-col-main .td-todo-add select{flex:0 0 120px;width:120px}
.td-col-main .td-todo-add input[type=date]{flex:0 0 140px;width:140px}
@media (max-width:900px){.td-stats{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:560px){.td-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

// --- Patch Claude proto JS ---
let js = protoJs;

// 1) Tabs: insert Pipeline (board) after Today
js = js.replace(
  "var TABS = [['today','Today'],['pipeline','Pipeline'],['clients','Past Clients'],['partners','Partners'],['score','Scoreboard']];",
  "var TABS = [['today','Today'],['weekly','Weekly'],['loans','Pipeline'],['clients','Past Clients'],['crm','CRM'],['partners','Partners'],['score','Scoreboard']];\n" +
  "var SAMPLE_TABS = {score:1};"
);

// 2) Default tab stays today; sample badge in header is dynamic
js = js.replace(
  "var S = {tab:'today', owner:'all', day:0, stage:'all', cf:'all', openTask:null, drawer:null};",
  "var S = {tab:'today', owner:'all', day:0, stage:'all', cf:'all', openTask:null, drawer:null};"
);

// 3) headHTML: Pipeline board header + sample badge note for sample tabs
js = js.replace(
  `function headHTML(){
  if (S.tab==='today'){`,
  `function headHTML(){
  if (S.tab==='crm'){
    return '<h1>CRM</h1><p>Every client (people, not loans) with all their loans and funding vouchers. Search, open a client, import past clients, and review possible duplicates.</p>';
  }
  if (S.tab==='weekly'){
    return '<h1>Weekly Tracker</h1><p>One shared team tracker for the week. Log Face To Face, Break Bread, calls, thank-you cards, and more. Applications and Pre-Approvals are counted from the pipeline. Prior weeks stay saved.</p>';
  }
  if (S.tab==='loans'){
    var s = LIVE.summary || {};
    var n = s.total != null ? s.total : '—';
    return '<h1>Pipeline</h1><p>Live Arive-synced board for the {{TEAM_NAME}}. '+n+' team loans. Tabs follow Applications Sent through Closed Loans, plus Hold, Refi, Dead, and Referral Partners.</p>';
  }
  if (S.tab==='today'){
    var todayLabel = (function(){
      try {
        var parts = new Intl.DateTimeFormat('en-US', { timeZone:'America/Chicago', weekday:'long', month:'2-digit', day:'2-digit', year:'numeric' }).formatToParts(new Date());
        var get = function(t){ for (var i=0;i<parts.length;i++) if (parts[i].type===t) return parts[i].value; return ''; };
        return get('weekday') + ', ' + get('month') + '-' + get('day') + '-' + get('year');
      } catch(e) { return ''; }
    })();
    return '<h1>Today</h1><p class="td-date">' + todayLabel + '</p>';
  }
  if (S.tab==='today_sample_unused'){`
);

js = js.replace(
  `var copy = {
    pipeline:['Pipeline', plural(act.length,'active loan','active loans')+' across the ten steps of the team workflow. '+plural(act.filter(isStuck).length,'loan is','loans are')+' stuck and '+act.filter(function(l){ return l.dates.close!=null&&l.dates.close<=7; }).length+' close within a week.'],
    clients:['Past Clients','Every funded loan starts a touch plan on its own, so no one goes quiet after closing.'],
    partners:['Referral Partners','Who is sending business, who has gone quiet, and who is owed a touch.'],
    score:['Scoreboard','Production against the goal, and the agenda for the weekly pipeline meeting.']
  }[S.tab];
  return '<h1>'+copy[0]+'</h1><p>'+copy[1]+'</p>';
}`,
  `var copy = {
    pipeline:['Pipeline', plural(act.length,'active loan','active loans')+' across the ten steps of the team workflow. '+plural(act.filter(isStuck).length,'loan is','loans are')+' stuck and '+act.filter(function(l){ return l.dates.close!=null&&l.dates.close<=7; }).length+' close within a week. Sample workflow preview — not live loans.'],
    clients:['Past Clients','{{LO_NAME}} closed loans from Funding Vouchers, with last Outlook email touch.'],
    partners:['Referral Partners','Voucher and manually added referral partners — contact info, closed volume and last touch (email, meeting or close).'],
    score:['Scoreboard','Production against the goal, and the agenda for the weekly pipeline meeting. Sample metrics — not live data.']
  }[S.tab];
  return '<h1>'+copy[0]+'</h1><p>'+copy[1]+'</p>';
}`
);

// 4) render(): route loans tab; wrap sample views with banner; update sample badge
js = js.replace(
  `function render(){
  var inDrawer = $('#drawer').contains(document.activeElement);
  keepFocus(inDrawer ? $('#view') : document.body, function(){
    $('#tabs').innerHTML = TABS.map(function(t){
      return '<button class="tab" data-act="tab" data-id="'+t[0]+'"'+(S.tab===t[0]?' aria-current="page"':'')+'>'+t[1]+'</button>'; }).join('');
    $('#head').innerHTML = headHTML();
    $('#view').innerHTML = S.tab==='today'?viewToday():S.tab==='pipeline'?viewPipeline():S.tab==='clients'?viewClients():S.tab==='partners'?viewPartners():viewScore();
  });
}`,
  `function sampleBanner(){
  return '<div class="view-sample-banner" role="status">Sample Data — Placeholder Names Only · Not Connected To Live Loans</div>';
}
function updateSampleBadge(){
  var b = document.getElementById('sampleBadge');
  var app = document.getElementById('app');
  if (app) app.classList.toggle('loan-dash', S.tab === 'loans' || S.tab === 'weekly');
  if (!b) return;
  if (S.tab === 'loans' || S.tab === 'today' || S.tab === 'clients' || S.tab === 'partners' || S.tab === 'crm' || S.tab === 'weekly'){
    b.textContent = 'Live Data';
    b.className = 'sample-badge live';
  } else {
    b.textContent = 'Sample Data';
    b.className = 'sample-badge';
  }
}
function render(){
  var inDrawer = $('#drawer').contains(document.activeElement);
  keepFocus(inDrawer ? $('#view') : document.body, function(){
    $('#tabs').innerHTML = TABS.map(function(t){
      return '<button class="tab" data-act="tab" data-id="'+t[0]+'"'+(S.tab===t[0]?' aria-current="page"':'')+'>'+t[1]+'</button>'; }).join('');
    $('#head').innerHTML = headHTML();
    updateSampleBadge();
    var html;
    if (S.tab==='loans') html = viewLoans();
    else if (S.tab==='weekly') html = viewWeeklyTracker();
    else if (S.tab==='today') html = '<div class="empty">Loading Today…</div>';
    else if (S.tab==='clients') html = '<div class="empty">Loading Past Clients…</div>';
    else if (S.tab==='partners') html = '<div class="empty">Loading Partners…</div>';
    else if (S.tab==='crm') html = crmTabView();
    else html = sampleBanner() + viewScore();
    $('#view').innerHTML = html;
    if (S.tab==='today' || S.tab==='clients' || S.tab==='partners') {
      liveLoadOutlookViews();
    }
    if (S.tab==='crm') crmTabEnsure();
    if (S.tab==='weekly') weeklyEnsure();
    if (S.tab==='loans') {
      liveEnsureLoaded().then(function(){
        // Re-fill table after shell paint
        if (S.tab!=='loans') return;
        // Update card counts from LIVE.summary by soft re-render of viewLoans shell if needed
        var bodyWas = document.getElementById('livePanelBody');
        if (bodyWas && LIVE.summary) {
          // Refresh card values
          var s = LIVE.summary;
          document.querySelectorAll('.ld-card').forEach(function(el){
            var k = el.getAttribute('data-id');
            var val = el.querySelector('.ld-card-val');
            if (val) val.textContent = s[k] || 0;
            el.setAttribute('aria-pressed', LIVE.boardTab === k ? 'true' : 'false');
          });
          document.querySelectorAll('.ld-chips .chip').forEach(function(el){
            var k = el.getAttribute('data-id');
            el.setAttribute('aria-pressed', LIVE.boardTab === k ? 'true' : 'false');
            el.textContent = (LIVE_TAB_LABELS[k] || k) + ' ' + (s[k] || 0);
          });
          var meta = document.getElementById('livePanelMeta');
          if (meta) {
            var parts = [];
            if (s.total != null) parts.push(s.total + ' Team Loans');
            if (s.lastWebhookAt) parts.push('Last Webhook ' + liveFormatDate(s.lastWebhookAt));
            meta.textContent = parts.join(' · ');
          }
        }
        liveLoadLoans();
      });
      bindLiveSearch();
    }
  });
}
function liveTodayHintsHtml(){
  if (!LIVE_TODAY_HINTS.length) return '';
  var items = LIVE_TODAY_HINTS.map(function(t){
    return '<div class="task live-hint">'+
      '<button class="chk" data-act="live-hint-open" data-id="'+t.loanId+'" aria-pressed="false" aria-label="Open loan"><i></i></button>'+
      '<button class="task-b" data-act="live-hint-open" data-id="'+t.loanId+'">'+
        '<span class="task-t"><strong>'+esc(t.title)+'</strong>'+chip('m')+'</span>'+
        '<span class="task-s">'+esc(t.ctx)+' · From Live Board</span>'+
        (t.flag?'<span class="pill alert">'+esc(t.flag)+'</span>':'')+
        '<span class="pill">Live</span>'+
      '</button></div>';
  }).join('');
  return '<section class="panel" style="margin-top:20px"><div class="panel-h"><h2>From Live Board</h2><span>'+LIVE_TODAY_HINTS.length+' Application Reminder'+(LIVE_TODAY_HINTS.length===1?'':'s')+'</span></div>'+
    '<p class="legend" style="padding:0 16px 8px">Real Applications Sent loans with no reminder logged in 3+ days. Opens the live loan drawer — not sample data.</p>'+
    items+'</section>';
}
function bindLiveSearch(){
  var el = document.getElementById('liveSearch');
  if (!el || el._bound) return;
  el._bound = true;
  var timer = null;
  el.addEventListener('input', function(ev){
    clearTimeout(timer);
    var v = ev.target.value;
    timer = setTimeout(function(){
      LIVE.q = (v || '').trim();
      liveLoadLoans();
    }, 250);
  });
}`
);

// 5) Click handler: add live actions; when tab=loans don't use sample drawer for live
js = js.replace(
  `document.addEventListener('click', function(e){
  var el = e.target.closest('[data-act]'); if (!el) return;
  var act = el.dataset.act, id = el.dataset.id, t = byId(TASKS, id);
  switch (act){
    case 'tab': S.tab = id; S.openTask = null; render(); window.scrollTo(0,0); break;`,
  `document.addEventListener('click', function(e){
  var el = e.target.closest('[data-act]'); if (!el) return;
  var act = el.dataset.act, id = el.dataset.id, t = byId(TASKS, id);
  if (typeof weeklyHandleAct === 'function' && weeklyHandleAct(act, el, e)) return;
  switch (act){
    case 'tab':
      S.tab = id; S.openTask = null;
      if (id !== 'loans') liveCloseDrawer();
      render(); window.scrollTo(0,0);
      break;
    case 'live-tab':
      LIVE.boardTab = id;
      LIVE.q = '';
      render();
      break;
    case 'live-search-clear':
      LIVE.q = '';
      var ls = document.getElementById('liveSearch'); if (ls) ls.value = '';
      liveLoadLoans();
      break;
    case 'live-refresh':
      liveRefresh().then(function(){ toast('Refreshed'); if (S.tab==='loans') render(); });
      break;
    case 'live-add': liveOpenAddModal(); break;
    case 'live-open': liveOpenDetail(Number(id)); break;
    case 'live-close': liveCloseDrawer(); break;
    case 'sv-manage': if (e && e.preventDefault) e.preventDefault(); liveOpenServicers(); break;
    case 'pc-email-open': liveOpenPostCloseEmail(el.getAttribute('data-kind'), Number(id), el.getAttribute('data-year')); break;
    case 'sa-cold-write':
      if (typeof liveWriteEmailPartner === 'function') {
        var pname = id || el.getAttribute('data-id') || '';
        // Look up email from today payload partners if available
        var email = '';
        try {
          var st = (LIVE_OUTLOOK.today && LIVE_OUTLOOK.today.stale_partners) || [];
          var hit = st.find(function (x) { return String(x.name || '') === String(pname); });
          email = (hit && (hit.email || hit.partner_email)) || '';
        } catch (_) {}
        if (!email) { toast('Open The Partner Drawer To Add An Email, Then Write Email'); break; }
        liveWriteEmailPartner(pname, email, '');
        setTimeout(function () {
          var ta = document.getElementById('weNotes');
          if (ta && !ta.value) ta.value = 'Quick hello — it has been a while. Checking in and letting them know we are here if they have anyone to send our way. Keep it warm and short.';
        }, 0);
      }
      break;
    case 'fp-email-open': liveOpenFirstPaymentEmail(Number(id)); break;
    case 'live-hint-open':
      S.tab = 'loans'; LIVE.boardTab = 'applications'; render();
      setTimeout(function(){ liveOpenDetail(Number(id)); }, 200);
      break;
    case 'td-toggle-14':
      LIVE_TODAY.showNext14 = !LIVE_TODAY.showNext14; render(); break;
    case 'lu-filter':
      LIVE_LU.filter = ['stage', 'notes', 'needs', 'emails'].indexOf(id) >= 0 ? id : 'all'; LIVE_LU.items = null; LIVE_LU.total = null; LIVE_LU.offset = 0;
      var luEl = document.getElementById('td-loan-updates'); if (luEl) { var luT = document.createElement('div'); luT.innerHTML = liveLoanUpdatesHtml(); luEl.replaceWith(luT.firstChild); }
      break;
    case 'lu-text': if (e && e.stopPropagation) e.stopPropagation(); liveLuToggleText(el); break;
    case 'lu-more': liveLoadLoanUpdates(false); var luM = document.querySelector('[data-act="lu-more"]'); if (luM) { luM.disabled = true; luM.textContent = 'Loading…'; } break;
    case 'td-cal-day':
      LIVE_TODAY.calDay = Number(id) || 0; render(); break;
    case 'td-toggle-work':
      LIVE_TODAY.showAllEvents = !LIVE_TODAY.showAllEvents; render(); break;
    case 'td-toggle-follow-group':
      if (id === 'apps') LIVE_TODAY.showAllApps = !LIVE_TODAY.showAllApps;
      else if (id === 'partners') LIVE_TODAY.showAllPartners = !LIVE_TODAY.showAllPartners;
      render(); break;
    case 'td-toggle-email-more':
      LIVE_TODAY.showMoreEmail = !LIVE_TODAY.showMoreEmail; render(); break;
    case 'td-follow-filter':
      LIVE_TODAY.followFilter = id || 'all';
      render();
      setTimeout(function(){
        var target = '#td-followups';
        if (LIVE_TODAY.followFilter === 'apps') target = '#td-followups-apps';
        else if (LIVE_TODAY.followFilter === 'partners') target = '#td-followups-partners';
        var tEl = document.querySelector(target) || document.querySelector('#td-followups');
        if (tEl) tEl.scrollIntoView({behavior:'smooth',block:'start'});
      }, 50);
      break;
    case 'td-scroll':
      var sel = id || el.getAttribute('data-id');
      if (sel) { var tEl = document.querySelector(sel); if (tEl) tEl.scrollIntoView({behavior:'smooth',block:'start'}); }
      break;
    case 'td-todo-add':
      (function(){
        var textEl = document.getElementById('tdTodoText');
        var ownerEl = document.getElementById('tdTodoOwner');
        var dueEl = document.getElementById('tdTodoDue');
        var text = (textEl && textEl.value || '').trim();
        if (!text) { toast('Enter A To-Do'); return; }
        var payload = { text: text, owner: (ownerEl && ownerEl.value) || 'team', due_date: (dueEl && dueEl.value) || null };
        var pc = LIVE_TODOS.addClient;
        if (pc && pc.type === 'loan') payload.loan_id = pc.id;
        else if (pc && pc.type === 'client') { payload.client_name = pc.name; payload.client_ref = pc.ref || null; }
        api('/api/todos', { method:'POST', body: JSON.stringify(payload) }).then(function(){
          if (textEl) textEl.value = '';
          if (dueEl) dueEl.value = '';
          LIVE_TODOS.addClient = null;
          toast(liveTodoInWeek(payload.due_date) ? 'To-Do Added' : 'To-Do Added — Due Later, Under Show More');
          return liveRefreshTodosAndRender();
        }).catch(function(e){ toast(e.message || 'Add Failed'); });
      })();
      break;
    case 'td-client-pick':
      liveTodoClientPick(Number(el.getAttribute('data-idx')) || 0); break;
    case 'td-client-clear':
      LIVE_TODOS.addClient = null; liveTodoClientRefresh(true); break;
    case 'td-client-open':
      liveOpenPastClient(el.getAttribute('data-name') || ''); break;
    case 'td-todo-suggest':
      (function(){
        var text = el.getAttribute('data-text') || '';
        var owner = el.getAttribute('data-owner') || 'team';
        var loanId = el.getAttribute('data-loan');
        if (!text) return;
        var payload = { text: text, owner: owner };
        if (loanId) payload.loan_id = Number(loanId);
        var today = liveTodayDayKey(new Date());
        payload.due_date = today;
        api('/api/todos', { method:'POST', body: JSON.stringify(payload) }).then(function(){
          toast('Suggestion Added');
          return liveRefreshTodosAndRender();
        }).catch(function(e){ toast(e.message || 'Add Failed'); });
      })();
      break;
    case 'td-todo-toggle':
      api('/api/todos/' + id + '/toggle', { method:'POST' }).then(function(){
        return liveRefreshTodosAndRender();
      }).catch(function(e){ toast(e.message || 'Update Failed'); });
      break;
    case 'td-todo-edit':
      LIVE_TODOS.editingId = Number(id); render(); break;
    case 'td-todo-cancel-edit':
      LIVE_TODOS.editingId = null; render(); break;
    case 'td-todo-save':
      (function(){
        var inp = document.getElementById('tdTodoEditText');
        var text = (inp && inp.value || '').trim();
        if (!text) { toast('Text Required'); return; }
        api('/api/todos/' + id, { method:'PATCH', body: JSON.stringify({ text: text }) }).then(function(){
          LIVE_TODOS.editingId = null;
          toast('Saved');
          return liveRefreshTodosAndRender();
        }).catch(function(e){ toast(e.message || 'Save Failed'); });
      })();
      break;
    case 'td-todo-delete':
      if (!confirm('Delete This To-Do?')) break;
      api('/api/todos/' + id, { method:'DELETE' }).then(function(){
        LIVE_TODOS.editingId = null;
        toast('Deleted');
        return liveRefreshTodosAndRender();
      }).catch(function(e){ toast(e.message || 'Delete Failed'); });
      break;
    case 'td-todo-show-more':
      LIVE_TODOS.showMore = !LIVE_TODOS.showMore; render(); break;
    case 'td-todo-show-done':
      LIVE_TODOS.showCompleted = !LIVE_TODOS.showCompleted; render(); break;
    case 'live-closed-more':
      LIVE.closedShowAll = !LIVE.closedShowAll;
      if (LIVE.lastPayload) liveRenderTable(LIVE.lastPayload);
      else render();
      break;
    case 'live-emails-more':
      if (LIVE.detailId && LIVE_LOAN_EMAILS) {
        LIVE_LOAN_EMAILS.showAll = true;
        liveLoadLoanEmails(LIVE.detailId, { limit: 50 });
      }
      break;
    case 'live-partner-open':
      if (id) liveOpenPartner(id);
      break;
    case 'live-partner-loan-open':
      if (id) { var _pn = LIVE_PARTNER_DETAIL && LIVE_PARTNER_DETAIL.name; liveOpenDetail(Number(id)); LIVE.backToPartner = _pn || null; }
      break;
    case 'live-partner-back':
      if (LIVE.backToPartner) { var _bp = LIVE.backToPartner; LIVE.detailId = null; LIVE.backToPartner = null; liveOpenPartner(_bp); }
      break;
    case 'live-loan-back':
      if (id) { LIVE.backToPartner = null; liveOpenDetail(Number(id)); }
      break;
    case 'td-partner-goto':
      if (id) liveGotoPartner(id);
      break;
    case 'live-partner-add':
      liveOpenAddPartner();
      break;
    case 'live-partner-emails-more':
      if (LIVE_PARTNER_DETAIL && LIVE_PARTNER_DETAIL.name) {
        LIVE_PARTNER_DETAIL.showAllEmails = true;
        api('/api/partners/emails?name=' + encodeURIComponent(LIVE_PARTNER_DETAIL.name) + '&limit=50').then(function(d){
          LIVE_PARTNER_DETAIL.emails = d.emails || [];
          LIVE_PARTNER_DETAIL.totalEmails = d.total || 0;
          LIVE_PARTNER_DETAIL.hasMore = !!d.has_more;
          var box = document.getElementById('livePartnerEmails');
          if (box) box.innerHTML = livePartnerEmailsHtml();
        }).catch(function(e){ toast(e.message || 'Could Not Load Emails'); });
      }
      break;`
);

// 6) Escape closes live drawer too
js = js.replace(
  `document.addEventListener('keydown', function(e){ if (e.key==='Escape' && S.drawer) closeDrawer(); });`,
  `document.addEventListener('keydown', function(e){
  if (e.key!=='Escape') return;
  if (LIVE.detailId || (LIVE_PARTNER_DETAIL && LIVE_PARTNER_DETAIL.name)) { liveCloseDrawer(); return; }
  if (S.drawer) closeDrawer();
});
document.addEventListener('dblclick', function(e){
  if (S.tab!=='loans') return;
  var tr = e.target.closest('tr[data-act="live-open"]');
  if (tr) liveOpenDetail(Number(tr.getAttribute('data-id')));
});
document.addEventListener('keydown', function(e){
  if (S.tab!=='loans' || e.key!=='Enter') return;
  var tr = e.target.closest('tr[data-act="live-open"]');
  // Enter on a button inside the row (e.g. Referral partner link) is handled by that button's click
  if (tr && e.target.closest('[data-act]') === tr) liveOpenDetail(Number(tr.getAttribute('data-id')));
});`
);

// 7) Don't auto-call render() at end — auth boot will call it. Replace final render();
js = js.replace(/\nrender\(\);\n\}\)\(\);?\s*$/, '\n/* render deferred to auth boot */\n');

// Strip IIFE wrapper from proto so we can nest inside our auth bootstrap.
// Proto starts with optional whitespace + (function(){ 'use strict';
// and ends with })();
js = js.trim();
if (!js.startsWith('(function')) {
  console.error('Unexpected proto JS wrapper:', JSON.stringify(js.slice(0, 40)));
  process.exit(1);
}
js = js.replace(/^\(function\(\)\{\s*'use strict';\s*/, '');
js = js.replace(/\s*\}\)\(\);?\s*$/, '');
if (js.includes('(function(){') && js.trimStart().startsWith('(function')) {
  console.warn('Warning: nested IIFE may remain at start');
}


const AUTH_AND_SHELL = `
(function () {
'use strict';

var SESSION_KEY = 'mp_session';
var AUTH = { user: null };

function getToken() {
  try { return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || ''; }
  catch (e) { return ''; }
}
function setToken(t) {
  try { sessionStorage.setItem(SESSION_KEY, t); } catch (e) {}
  try { localStorage.setItem(SESSION_KEY, t); } catch (e) {}
}
function clearToken() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
  try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
}

function api(path, opts) {
  opts = opts || {};
  var headers = Object.assign({ 'Accept': 'application/json' }, opts.headers || {});
  var tok = getToken();
  if (tok) headers['Authorization'] = 'Bearer ' + tok;
  if (opts.body && typeof opts.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  return fetch(path, Object.assign({}, opts, { credentials: 'same-origin', headers: headers }))
    .then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) {
          var err = new Error((j && j.error) || ('HTTP ' + r.status));
          err.status = r.status;
          throw err;
        }
        return j;
      }).catch(function (e) {
        if (e.status) throw e;
        if (!r.ok) throw new Error('HTTP ' + r.status);
        throw e;
      });
    });
}

function showApp() {
  document.getElementById('gate').style.display = 'none';
  document.getElementById('app').style.display = 'block';
}
function showGate(msg) {
  document.getElementById('gate').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
  if (msg) document.getElementById('gateErr').textContent = msg;
}

function claimTicket(ticket) {
  return fetch('/api/auth/claim', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket: ticket })
  }).then(function (r) {
    return r.json().then(function (j) {
      if (!r.ok) throw new Error((j && j.error) || 'Claim failed');
      if (j && j.token) setToken(j.token);
      return j;
    });
  });
}

function authErrFromUrl() {
  try { return new URLSearchParams(location.search).get('auth_error') || ''; }
  catch (e) { return ''; }
}

/* ===== Claude prototype (sample views) + live Pipeline board ===== */
${js}

${liveJs}

${CRM_JS}

${WEEKLY_JS}

function startSession() {
  return api('/api/me').then(function (me) {
    AUTH.user = me;
    var pill = document.getElementById('userPill');
    if (pill) pill.textContent = (me.name || me.email);
    showApp();
    livePrefetchTodayHints().finally(function () {
      render();
    });
  }).catch(function (e) {
    if (e.status === 401) {
      showGate(authErrFromUrl() || '');
      return api('/api/auth/config').then(function (cfg) {
        if (cfg && cfg.devBypass) {
          document.getElementById('devBypass').style.display = 'inline-flex';
        }
      }).catch(function () {});
    } else {
      showGate(e.message || 'Unable to load session');
    }
  });
}

function boot() {
  var params = new URLSearchParams(location.search);
  var authErr = params.get('auth_error');
  if (authErr) {
    showGate(authErr);
    history.replaceState({}, '', '/');
  }
  var ticket = params.get('login_ticket');
  if (ticket) {
    history.replaceState({}, '', '/');
    document.getElementById('gateErr').textContent = 'Signing you in…';
    return claimTicket(ticket).then(function () {
      return startSession();
    }).catch(function (e) {
      showGate(e.message || 'Sign-in failed');
    });
  }
  return startSession();
}

document.getElementById('logoutBtn').addEventListener('click', function () {
  clearToken();
  fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(function () {
    showGate('');
    location.href = '/';
  });
});

document.getElementById('devBypass').addEventListener('click', function () {
  fetch('/api/auth/dev-bypass', { method: 'POST', credentials: 'same-origin' })
    .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Bypass failed'); return j; }); })
    .then(function () { return startSession(); })
    .catch(function (e) { document.getElementById('gateErr').textContent = e.message; });
});

document.getElementById('scrim').addEventListener('click', function () {
  if (LIVE.detailId || (LIVE_PARTNER_DETAIL && LIVE_PARTNER_DETAIL.name)) liveCloseDrawer();
  else if (S.drawer) closeDrawer();
});

boot();
})();
`;


// --- Build-time guard (10-31-2026): the proto views, loan-dashboard.js, crm.js and the shell share ONE function scope,
// so a top-level var/function declared in two of them silently overwrites the other (CRM / crmFiltered / crmTitle hotfix).
// Names are read with V8's own declaration hoisting in a throwaway vm context (nothing is rendered), plus top-level let/const.
(function checkTopLevelNames() {
  const vm = require('vm');
  const names = (code, label) => {
    const ctx = vm.createContext(Object.create(null));
    try { vm.runInContext(code, ctx, { filename: label, timeout: 500 }); }
    catch (e) { if (e && e.name === 'SyntaxError') { console.error('Syntax error in ' + label + ': ' + e.message); process.exit(1); } }
    const out = new Set(Object.keys(ctx));
    // vm only reports vars whose assignment ran, so also read column-0 declarations (top level in these files)
    for (const m of code.matchAll(/^(?:var|let|const)\s+([^=;\n]+?)\s*(?:=|;|$)/gm)) for (const n of m[1].split(',')) { const t = n.trim(); if (/^[A-Za-z_$][\w$]*$/.test(t)) out.add(t); }
    for (const m of code.matchAll(/^(?:var|let|const)\s+([A-Za-z_$][\w$]*)/gm)) out.add(m[1]);
    for (const m of code.matchAll(/^(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)) out.add(m[1]);
    return out;
  };
  let shell = AUTH_AND_SHELL.split(js).join('').split(liveJs).join('').split(CRM_JS).join('').split(WEEKLY_JS).join('');
  shell = shell.replace(/^\s*\(function \(\) \{\s*'use strict';/, '').replace(/\}\)\(\);\s*$/, '');
  const pieces = [['_proto_js.txt (patched)', js], ['loan-dashboard.js', liveJs], ['crm.js', CRM_JS], ['weekly-tracker.js', WEEKLY_JS], ['build-ui shell', shell]];
  const seen = new Map(); const dupes = [];
  for (const [label, code] of pieces) for (const n of names(code, label)) {
    if (seen.has(n)) dupes.push(n + ' (' + seen.get(n) + ' and ' + label + ')'); else seen.set(n, label);
  }
  if (dupes.length) { console.error('FAIL duplicate top-level names across concatenated scripts:\n  ' + dupes.join('\n  ')); process.exit(1); }
  console.log('OK no duplicate top-level names (' + seen.size + ' names across ' + pieces.length + ' scripts)');
})();

// CRM tab CSS must stay in its own crmtab- namespace (the filter bars own .crm-*)
if (/\.crm-|\.crm[\s{,.:]/.test(CRM_CSS)) { console.error('FAIL crm.css uses the filter-bar .crm-* class namespace; use .crmtab-*'); process.exit(1); }
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{{TEAM_NAME}} Pipeline</title>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap" rel="stylesheet">
<style>
${css}
${EXTRA_CSS}
${CRM_CSS}
${WEEKLY_CSS}
</style>
</head>
<body>

<div id="gate">
  <div class="gate-card">
    <div class="logo">{{COMPANY}}</div>
    <h1>{{TEAM_NAME}} Pipeline</h1>
    <p>Sign in with your Microsoft work account. Access limited to {{LOA_FIRST}}, {{LO_FIRST}}, and {{PROC_FIRST}}.</p>
    <a class="btn solid ms" id="msLogin" href="/api/auth/microsoft/start">Sign In With Microsoft</a>
    <button class="btn quiet" id="devBypass" type="button" style="width:100%;margin-top:10px;display:none">Dev Bypass Login</button>
    <div class="gate-err" id="gateErr"></div>
  </div>
</div>

<div id="app">
<header class="top">
  <div class="top-in">
    <div class="brand"><span class="brand-firm">{{COMPANY}}</span><span class="brand-team">{{TEAM_NAME}}</span></div>
    <span class="sample-badge" id="sampleBadge">Sample Data</span>
    <nav class="tabs" id="tabs" aria-label="Sections"></nav>
    <div class="top-actions">
      <span class="user-pill" id="userPill">Signed In</span>
      <button type="button" class="btn quiet" id="logoutBtn" style="min-height:32px;padding:4px 10px;font-size:12.5px;border-color:rgba(126,182,217,.45);color:var(--head-muted)">Sign Out</button>
    </div>
  </div>
  <div class="head" id="head"></div>
</header>

<main class="wrap" id="view"></main>

<div id="scrim" hidden data-act="live-close"></div>
<aside id="drawer" role="dialog" aria-modal="true" aria-label="Details" tabindex="-1"></aside>
<div id="toast" role="status" aria-live="polite"></div>
</div>

<script>
${AUTH_AND_SHELL}
</script>
</body>
</html>`;

// Escape for template literal in ui.js export
function toModule(htmlStr) {
  // Use JSON.stringify for safe embedding, then wrap as return
  return `/** Merged UI: Claude prototype shell + live Pipeline board. Generated by scripts/build-ui.js — do not edit by hand. */\n\nexport function renderApp() {\n  return ${JSON.stringify(htmlStr)};\n}\n`;
}

const out = path.join(ROOT, 'src', 'ui.js');
fs.writeFileSync(out, toModule(html));
console.log('Wrote', out, '(' + fs.statSync(out).size + ' bytes)');

// Sanity checks
const body = fs.readFileSync(out, 'utf8');
const checks = [
  ['Pipeline tab', body.includes("['loans','Pipeline']")],
  ['Sample Data banner', body.includes('Sample Data — Placeholder Names Only')],
  ['Live Pipeline board', body.includes('LIVE PIPELINE BOARD')],
  ['Auth gate', body.includes('Sign In With Microsoft')],
  ['No seed into DB', !body.includes('INSERT INTO')],
  ['viewLoans present', body.includes('function viewLoans')],
  ['Weekly tab', body.includes("['weekly','Weekly']") && body.includes('viewWeeklyTracker')],
  ['api helper', body.includes('function api(path')],
];
let ok = true;
checks.forEach(([name, pass]) => {
  console.log((pass ? 'OK' : 'FAIL'), name);
  if (!pass) ok = false;
});
if (!ok) process.exit(1);
