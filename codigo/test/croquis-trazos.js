// Reconocimiento del croquis a mano: formas con temblor, giradas, dibujadas al revés; pilares en esquina y en mitad de pared
// node test/croquis-trazos.js
const Q = require('../src/croquis.js');
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// trazo a mano: muestreo cada ~4 px, temblor de ±J px y deriva lenta, esquinas algo redondeadas
function trazo(P0, J, opt) {
  opt = opt || {}; let P = P0.slice(); if (opt.inv) P = P.reverse(); if (opt.ini) P = P.slice(opt.ini).concat(P.slice(0, opt.ini));
  if (opt.giro) { const g = opt.giro * Math.PI / 180; P = P.map(([x, y]) => [x * Math.cos(g) - y * Math.sin(g) * 0.3, y + x * Math.sin(g)]); }
  const o = []; let dx = 0, dy = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(L / 4));
    for (let k = 0; k < n; k++) { dx = dx * 0.8 + (rnd() - 0.5) * J; dy = dy * 0.8 + (rnd() - 0.5) * J; o.push({ x: a[0] + (b[0] - a[0]) * k / n + dx, y: a[1] + (b[1] - a[1]) * k / n + dy }); } }
  o.push({ x: P[0][0] + 3, y: P[0][1] + 2 }); return o;
}
const casos = {
  rect: [[20, 20], [330, 20], [330, 240], [20, 240]],
  L: [[20, 20], [330, 20], [330, 120], [180, 120], [180, 240], [20, 240]],
  pilarEsquina: [[20, 20], [300, 20], [300, 45], [330, 45], [330, 240], [20, 240]],
  pilarCentro: [[20, 20], [160, 20], [160, 45], [190, 45], [190, 20], [330, 20], [330, 240], [20, 240]],
  dosPilares: [[20, 20], [300, 20], [300, 45], [330, 45], [330, 240], [50, 240], [50, 215], [20, 215]],
  U: [[20, 20], [120, 20], [120, 150], [230, 150], [230, 20], [330, 20], [330, 240], [20, 240]],
  pilarPequeno: [[20, 20], [310, 20], [310, 38], [330, 38], [330, 240], [20, 240]],
};
for (const [k, P] of Object.entries(casos)) {
  const res = {};
  for (const J of [3, 6, 10]) for (let r = 0; r < 30; r++) { const f = Q.enderezar(trazo(P, J, { inv: r % 2, ini: r % 3, giro: (r % 5) - 2 })); const n = f ? f.paredes.length : 0; res[J + 'px:' + n] = (res[J + 'px:' + n] || 0) + 1; }
  console.log(k.padEnd(13), 'paredes esperadas', P.length, '→', JSON.stringify(res));
}
