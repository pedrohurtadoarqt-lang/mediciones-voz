// Ordenar partidas y capítulos en el Resumen; el orden se mantiene al recalcular la medición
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
  await pg.click('[data-a="newobra"]'); await pg.fill('#ftit', 'Ordenar'); await pg.click('text=Crear y empezar'); await pg.waitForTimeout(400);
  const say = async (t) => { if (await pg.isHidden('#typebar')) await pg.click('#btnKeyboard'); await pg.fill('#typein', t); await pg.press('#typein', 'Enter'); await pg.waitForTimeout(400); };
  for (const [f] of C.slice(0, 11)) await say(f);
  await pg.click('#btnDock'); await pg.waitForTimeout(200);
  const resumen = async () => { await pg.click('#btnMenu'); await pg.click('.menu-list >> text=Resumen'); await pg.waitForTimeout(300); await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; })); };
  const lista = () => pg.evaluate(() => [...document.querySelectorAll('.capdesp')].map((d) => d.querySelector('summary .t').textContent + ': ' + [...d.querySelectorAll('.pitem')].map((x) => x.querySelector('.c').textContent + ' ' + x.querySelector('.r').firstChild.textContent.slice(0, 22)).join(' | ')));
  await resumen();
  console.log('ANTES\n  ' + (await lista()).join('\n  '));
  await pg.click('[data-a="ordenar"]'); await pg.waitForTimeout(200); await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; }));
  await pg.click('[data-a="pmov"][data-d="1"] >> nth=0'); await pg.waitForTimeout(200);              // baja la 1.ª partida
  await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; }));
  await pg.click('[data-a="pcap"] >> nth=-1'); await pg.waitForTimeout(200);                          // la última → otro capítulo (el primero)
  await pg.click('[data-a="pcapsel"] >> nth=0'); await pg.waitForTimeout(200);
  await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; }));
  await pg.click('[data-a="pcap"] >> nth=0'); await pg.waitForTimeout(200);                           // la primera → capítulo nuevo
  await pg.fill('#capnuevo', 'Trabajos previos'); await pg.click('#fcapnuevo button'); await pg.waitForTimeout(200);
  await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; }));
  await pg.click('[data-a="cmov"][data-d="-1"] >> nth=-1'); await pg.waitForTimeout(200);              // sube el último capítulo
  await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; }));
  await pg.click('[data-a="cren"] >> nth=0'); await pg.fill('#capren', 'Demoliciones y desmontajes'); await pg.click('#fcapren button[type=submit]'); await pg.waitForTimeout(200);
  await pg.evaluate(() => document.querySelectorAll('.capdesp').forEach((d) => { d.open = true; }));
  const despues = await lista(); console.log('DESPUÉS DE ORDENAR\n  ' + despues.join('\n  '));
  await pg.screenshot({ path: (process.argv[2] || 'test') + '/ordenar.png' });
  await pg.click('[data-a="ordenar"]');
  // Recalcular: se rehacen las partidas del asistente
  await pg.click('#btnBack'); await pg.waitForTimeout(200); await pg.click('#btnDock'); await pg.waitForTimeout(200);
  await say('genera las mediciones'); await pg.waitForTimeout(300); await pg.click('#btnDock'); await pg.waitForTimeout(200);
  await resumen(); const tras = await lista();
  console.log('TRAS RECALCULAR, igual:', JSON.stringify(tras) === JSON.stringify(despues)); if (JSON.stringify(tras) !== JSON.stringify(despues)) console.log('  ' + tras.join('\n  '));
  console.log('ERRORES', errs); await b.close();
})();
