// Guiada rápida: estancia → croquis dibujado y paredes en orden → altura → trabajos → huecos solo si se descuentan → siguiente estancia
const L = (pts) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; for (let k = 0; k < 10; k++) o.push({ x: a[0] + (b[0] - a[0]) * k / 10 + (k % 3), y: a[1] + (b[1] - a[1]) * k / 10 - (k % 2) }); } return o; };
const forma = JSON.stringify(L([[0, 0], [200, 0], [200, 80], [120, 80], [120, 150], [0, 150]]));
module.exports = [
  ['cocina', {}],
  ['@croquis ' + forma, {}],
  ['pared 1 cuatro', {}],
  ['1,5 2 1,5', {}],
  ['2,60', {}],
  ['pintar las paredes y poner suelo laminado', { trabajos: [{ id: 'pin_par', zonas: ['Cocina'] }, { id: 'sol_laminado', zonas: ['Cocina'] }] }],
  ['@hueco puerta 6 0.5', {}],
  ['@hueco ventana 1 0.5', {}],
  ['ya está', {}],
  ['90', {}],
  ['1,20', {}],
  ['1,20 por 1', {}],
  ['1,5', {}],
  ['siguiente estancia', {}],
  ['estoy en el baño', {}],
  ['rectangular', {}],
  ['@pared 2', {}],
  ['dos', {}],
  ['3', {}],
  ['2,5', {}],
  ['alicatar las paredes', { trabajos: [{ id: 'pin_par', zonas: ['Baño'] }] }],
  ['ninguna', {}],
  ['dormitorio', {}],
  ['4 por 3', {}],
  ['siguiente estancia', {}],
  ['genera las mediciones', { accion: 'generar' }]
];
