// Revisar partidas: abrir una desde la lista y volver a la lista (flecha atrás, botón «Volver» y «Cerrar partida»)
const { chromium } = require('playwright');
const C = require('./c1.js');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('file://' + process.cwd() + '/dist/mediciones-voz.html'); await pg.waitForTimeout(1200);
  await pg.evaluate((guion) => {
    const ZV = { ref: '', ambito: 'interior', nombre: '', borrar: false, largo: null, ancho: null, superficie: null, perimetro: null, tramos: [], altura: null, huecos_modo: '', descontar: '', huecos: [], cub_tipo: '', remonte: null, pendiente: null, faldones: [], prof_min: null, prof_max: null, fon_tipo: '', agua_fria: null, agua_fria_caliente: null, inodoro: '', ducha: '', mampara: '', bide: '', lavadora: '', lavavajillas: '', cuadro: '', puntos_luz: null, tomas: null, segun_norma: '', horno: '' };
    const TV = { id: '', codigo: '', buscar: '', unidad: '', ambito: '', zonas: [], quitar: false, medidas: [] };
    const mapa = new Map(guion.map(([f, r]) => [f, r]));
    const real = window.Cloud;
    window.Cloud = new Proxy(real, { get: (t, k) => k === 'user' ? { id: 'u1', email: 'prueba@local' } : k === 'available' ? () => true : k === 'conversa' ? async (ctx) => { await new Promise((r) => setTimeout(r, 100)); const r = mapa.get(ctx.frase) || {}; return { result: Object.assign({ zonas: [], trabajos: [], contenedores: null, seguridad_pct: null, accion: '', mensaje: '', pregunta: null, opciones: [] }, r, { zonas: (r.zonas || []).map((z) => Object.assign({}, ZV, z)), trabajos: (r.trabajos || []).map((x) => Object.assign({}, TV, x)) }) }; } : t[k] });
  }, C);
  await pg.click('[data-a="newobra"]'); await pg.fill('#ftit', 'Revisión'); await pg.click('text=Crear y empezar'); await pg.waitForTimeout(400);
  const say = async (t) => { if (await pg.isHidden('#typebar')) await pg.click('#btnKeyboard'); await pg.fill('#typein', t); await pg.press('#typein', 'Enter'); await pg.waitForTimeout(400); };
  for (const [f] of C.slice(0, 11)) await say(f);
  await pg.click('#btnDock'); await pg.waitForTimeout(200);
  const estado = () => pg.evaluate(() => ({ partidaAbierta: !!document.querySelector('[data-a="volverlista"]'), enLaObra: !document.querySelector('.inicio'), resumen: !!document.querySelector('.prow') }));
  console.log('Partidas en la lista:', (await pg.$$('[data-a="goto"]')).length);
  await pg.evaluate(() => { document.querySelector('#view').scrollTop = 300; });
  const antes = await pg.evaluate(() => document.querySelector('#view').scrollTop);
  await pg.click('[data-a="goto"] >> nth=2'); await pg.waitForTimeout(300);
  console.log('Abierta:', JSON.stringify(await estado()));
  await pg.click('#btnBack'); await pg.waitForTimeout(300);
  console.log('Tras flecha atrás:', JSON.stringify(await estado()), '· posición', antes, '→', await pg.evaluate(() => document.querySelector('#view').scrollTop));
  await pg.click('[data-a="goto"] >> nth=3'); await pg.waitForTimeout(300); await pg.screenshot({ path: (process.argv[2] || 'test') + '/rev_abierta.png' });
  await pg.click('[data-a="volverlista"]'); await pg.waitForTimeout(300); console.log('Tras «Volver a la lista»:', JSON.stringify(await estado()));
  await pg.click('[data-a="goto"] >> nth=1'); await pg.waitForTimeout(300); await pg.click('[data-a="close"]'); await pg.waitForTimeout(300); console.log('Tras «Cerrar partida»:', JSON.stringify(await estado()));
  await pg.click('#btnMenu'); await pg.click('.menu-list >> text=Resumen'); await pg.waitForTimeout(300);
  await pg.click('.capdesp:not([open]) > summary >> nth=0').catch(() => {}); await pg.waitForTimeout(200);
  await pg.click('.capdesp[open] [data-a="goto"] >> nth=0'); await pg.waitForTimeout(300); console.log('Desde el resumen, abierta:', JSON.stringify(await estado()), '·', await pg.textContent('[data-a="volverlista"]'));
  await pg.click('#btnBack'); await pg.waitForTimeout(300); console.log('Vuelve al resumen:', JSON.stringify(await estado()));
  console.log('ERRORES', errs); await b.close();
})();
