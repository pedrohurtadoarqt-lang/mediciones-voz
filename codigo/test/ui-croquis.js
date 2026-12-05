// Guiada rápida en pantalla: estancia → dibujar con el dedo → paredes numeradas → pulsar pared y dictar → marcar puerta
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('file://' + process.cwd() + '/dist/mediciones-voz.html'); await pg.waitForTimeout(1200);
  await pg.evaluate(() => {
    const ZV = { ref: '', ambito: 'interior', nombre: '', borrar: false, largo: null, ancho: null, superficie: null, perimetro: null, tramos: [], altura: null, huecos_modo: '', descontar: '', huecos: [], cub_tipo: '', remonte: null, pendiente: null, faldones: [], prof_min: null, prof_max: null, fon_tipo: '', agua_fria: null, agua_fria_caliente: null, inodoro: '', ducha: '', mampara: '', bide: '', lavadora: '', lavavajillas: '', cuadro: '', puntos_luz: null, tomas: null, segun_norma: '', horno: '' };
    const mapa = { 'pintar las paredes': { trabajos: [{ id: 'pin_par', codigo: '', buscar: '', unidad: '', ambito: '', zonas: ['Salón'], quitar: false, medidas: [] }] } };
    const real = window.Cloud;
    window.Cloud = new Proxy(real, { get: (t, k) => k === 'user' ? { id: 'u1', email: 'prueba@local' } : k === 'available' ? () => true : k === 'conversa' ? async (ctx) => { window.__ia = (window.__ia || 0) + 1; const r = mapa[ctx.frase] || {}; return { result: Object.assign({ zonas: [], trabajos: [], contenedores: null, seguridad_pct: null, accion: '', mensaje: '', pregunta: null, opciones: [] }, r, { zonas: (r.zonas || []).map((z) => Object.assign({}, ZV, z)) }) }; } : t[k] });
  });
  await pg.click('[data-a="newobra"]'); await pg.fill('#ftit', 'Croquis'); await pg.click('text=Crear y empezar'); await pg.waitForTimeout(400);
  const say = async (t) => { if (await pg.isHidden('#typebar')) await pg.click('#btnKeyboard'); await pg.fill('#typein', t); await pg.press('#typein', 'Enter'); await pg.waitForTimeout(400); };
  const ultima = () => pg.evaluate(() => { const m = [...document.querySelectorAll('.msg, .bubble, .talk .app')]; return m.length ? m[m.length - 1].textContent : ''; });
  await say('salón');
  const pad = await pg.$('#cqpad'); console.log('Lienzo para dibujar:', !!pad);
  const r = await pad.boundingBox();
  // L dibujada a mano (con temblor)
  const P = [[20, 20], [300, 20], [300, 120], [180, 120], [180, 230], [20, 230], [20, 22]];
  await pg.mouse.move(r.x + P[0][0], r.y + P[0][1]); await pg.mouse.down();
  for (let i = 1; i < P.length; i++) for (let k = 1; k <= 12; k++) await pg.mouse.move(r.x + P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k / 12 + (k % 3), r.y + P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k / 12 - (k % 2));
  await pg.mouse.up(); await pg.waitForTimeout(400);
  console.log('Paredes numeradas:', await pg.$$eval('.croquis-svg .cq-n', (x) => x.map((t) => t.textContent).join(' ')));
  console.log('App:', await ultima());
  await say('pared 1 cinco'); await say('2 2,5');
  console.log('Tras dictar:', await pg.$$eval('.croquis-svg .cq-n', (x) => x.map((t) => t.textContent).join(' | ')));
  // pulsar la pared 6 (la izquierda) y dictar
  const izq = await pg.$$eval('.croquis-svg .cq-pared', (ls) => ls.map((l) => { const b = l.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  await pg.mouse.click(izq[5][0], izq[5][1]); await pg.waitForTimeout(300);
  console.log('Pared resaltada tras pulsar:', await pg.$$eval('.croquis-svg .cq-n.act', (x) => x.map((t) => t.textContent).join()));
  await say('4'); console.log('App:', await ultima()); await say('vale');
  console.log('Tras pulsar y dictar:', await pg.$$eval('.croquis-svg .cq-n', (x) => x.map((t) => t.textContent).join(' | ')));
  console.log('App:', await ultima());
  await say('2,60'); await say('pintar las paredes');
  await pg.click('[data-a="cqmodo"][data-v="puerta"]'); await pg.waitForTimeout(200);
  const pl = await pg.$$eval('.croquis-svg .cq-pared', (ls) => ls.map((l) => { const b = l.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  await pg.mouse.click(pl[0][0], pl[0][1]); await pg.waitForTimeout(300);
  console.log('Huecos dibujados:', await pg.$$eval('.croquis-svg .cq-hueco', (x) => x.length));
  console.log('App:', await ultima());
  await say('90'); console.log('App:', await ultima());
  await say('1,20'); console.log('App:', await ultima());
  console.log('Cotas:', await pg.$$eval('.croquis-svg .cq-cota', (x) => x.map((t) => t.textContent).join(' | ')));
  await pg.screenshot({ path: (process.argv[2] || 'test') + '/croquis.png' });
  // pulsar la puerta ya marcada → vuelve a pedir sus medidas
  const pu = await pg.$eval('[data-hueco] .cq-hueco', (l) => { const b = l.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await pg.mouse.click(pu[0], pu[1]); await pg.waitForTimeout(300); console.log('Pulsar la puerta:', await ultima());
  await say('ochenta y cinco'); await say('uno'); console.log('Cotas tras cambiarla:', await pg.$$eval('.croquis-svg .cq-cota', (x) => x.map((t) => t.textContent).join(' | ')));
  // pulsar el número de la pared 2 y corregirla
  await pg.click('[data-pared="2"]'); await pg.waitForTimeout(300); console.log('Pulsar «2»:', await ultima());
  await say('2,10'); console.log('App:', await ultima());
  // Escribir a mano: pulsar «4» y teclear; pulsar la puerta y teclear sus medidas
  await pg.click('[data-pared="4"]'); await pg.waitForTimeout(300);
  console.log('Casilla de la pared 4:', await pg.isVisible('#cqv'), '· con foco:', await pg.evaluate(() => document.activeElement && document.activeElement.id));
  await pg.fill('#cqv', '210'); await pg.press('#cqv', 'Enter'); await pg.waitForTimeout(400);
  console.log('Tras escribir 210:', await pg.$$eval('.croquis-svg .cq-n', (x) => x.map((t) => t.textContent).join(' | ')), '·', await ultima());
  const pu2 = await pg.$eval('[data-hueco] .cq-hueco', (l) => { const b = l.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await pg.mouse.click(pu2[0], pu2[1]); await pg.waitForTimeout(300);
  await pg.fill('#cqan', '0,90'); await pg.fill('#cqal', '2,10'); await pg.fill('#cqdi', '0,5'); await pg.screenshot({ path: (process.argv[2] || 'test') + '/croquis_mano.png' }); await pg.click('#cqform button[type=submit]'); await pg.waitForTimeout(400);
  console.log('Puerta escrita a mano:', await pg.$$eval('.croquis-svg .cq-cota', (x) => x.map((t) => t.textContent).join(' | ')), '·', await ultima());
  // marcar una ventana: sale la casilla para escribir sus medidas
  await pg.click('[data-a="cqmodo"][data-v="ventana"]'); await pg.waitForTimeout(200);
  const p3 = await pg.$$eval('.croquis-svg .cq-pared', (ls) => ls.map((l) => { const b = l.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  await pg.mouse.click(p3[5][0], p3[5][1]); await pg.waitForTimeout(300);
  console.log('Al marcar ventana, casilla:', await pg.isVisible('#cqan'), '·', await ultima());
  await pg.fill('#cqan', '120'); await pg.fill('#cqal', '110'); await pg.press('#cqal', 'Enter'); await pg.waitForTimeout(400);
  console.log('Ventana:', await ultima());
  await say('siguiente estancia'); console.log('App:', await ultima()); await say('baño'); console.log('Lienzo nuevo para el baño:', !!(await pg.$('#cqpad')));
  console.log('Llamadas a la IA:', await pg.evaluate(() => window.__ia || 0)); console.log('ERRORES', errs); await b.close();
})();
