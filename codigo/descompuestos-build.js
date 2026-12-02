// Descompuestos de la base BC3 (mano de obra, maquinaria, materiales, auxiliares y %), SIN PRECIOS.
// Devuelve { c: { código: [unidad, resumen, tipo] }, d: { código: "comp\factor\rend\…" } } solo para las partidas
// del catálogo y, de forma recursiva, para los auxiliares que tienen a su vez descompuesto.
const BC3 = require('./src/bc3.js');
module.exports = function descompuestos(buf, codigos) {
  const text = BC3.decode(buf);
  const C = {}, D = {};
  for (let r of text.split(/\r?\n(?=~[A-Z]\|)/)) {
    r = r.replace(/^﻿/, '');
    if (r[0] !== '~' || r[2] !== '|') continue;
    const f = r.slice(3).replace(/\r?\n/g, '').split('|');
    const code = (f[0] || '').split('\\')[0].trim(); if (!code) continue;
    if (r[1] === 'C') C[code] = [(f[1] || '').trim(), (f[2] || '').replace(/[|~]/g, '/').trim(), (f[5] || '').trim()];
    else if (r[1] === 'D' && !/#/.test(code)) D[code] = (f[1] || '').replace(/\s+/g, '');
  }
  const out = { c: {}, d: {} };
  const visitar = (code, prof) => {
    if (out.d[code] || !D[code] || prof > 6) return;
    out.d[code] = D[code];
    const p = D[code].split('\\');
    for (let i = 0; i + 2 < p.length + 1; i += 3) {
      const h = (p[i] || '').trim(); if (!h) continue;
      if (C[h] && !out.c[h]) out.c[h] = C[h];
      visitar(h, prof + 1);
    }
  };
  codigos.forEach((c) => visitar(c, 0));
  return out;
};
