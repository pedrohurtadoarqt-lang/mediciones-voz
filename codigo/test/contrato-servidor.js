// Contrato móvil ↔ servidor: cada dato que el móvil manda a la IA tiene que llegar (el servidor filtra los campos).
// node test/contrato-servidor.js  → falla si algún campo del contexto no lo deja pasar el servidor.
const fs = require('fs'), path = require('path');
global.self = global;
const E = require('../src/engine.js'); global.Engine = E;
const G = require('../src/guia.js'); global.Guia = G;
const Conv = require('../src/conversa.js');
const srv = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'ai-interpret', 'index.ts'), 'utf8');
const sanea = srv.slice(srv.indexOf('function saneaConversa'), srv.indexOf('async function conversaClaude'));
// Contexto real del móvil con una obra mínima
const ConvClass = Conv.Conversa || Object.values(Conv).find((x) => x && x.prototype && x.prototype.contexto);
const obra = { id: 't', titulo: 'x', partidas: [], toma: { zonas: [] }, guia: {} };
const c = new ConvClass({ obra, io: { aiReady: () => true }, cat: null });
const ctx = c.contexto('frase');
const ignorar = new Set(['obra_id']);
const faltan = Object.keys(ctx).filter((k) => !ignorar.has(k) && !new RegExp('\\b' + k + ':').test(sanea));
const vis = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'visita', 'index.ts'), 'utf8');
const visFaltan = ['partidas', 'trabajos', 'zonas'].filter((k) => !new RegExp('\\b' + k + ':').test(vis.slice(vis.indexOf("b?.modo === 'procesar'"))));
console.log('Campos del contexto:', Object.keys(ctx).join(', '));
if (faltan.length || visFaltan.length) { console.log('FALLO: el servidor descarta', faltan.concat(visFaltan.map((x) => 'visita.' + x)).join(', ')); process.exit(1); }
console.log('OK: el servidor deja pasar todos los campos');
