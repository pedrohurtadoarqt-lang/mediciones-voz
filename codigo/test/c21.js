// Pilar en esquina dibujado: se dictan todas las caras sin que la app salte a la altura; puerta marcada a mitad → sus medidas al momento
const L = (pts) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; for (let k = 0; k < 12; k++) o.push({ x: a[0] + (b[0] - a[0]) * k / 12, y: a[1] + (b[1] - a[1]) * k / 12 }); } return o; };
const forma = JSON.stringify(L([[20, 20], [300, 20], [300, 45], [330, 45], [330, 240], [20, 240]]));
module.exports = [
  ['salón', {}],
  ['@croquis ' + forma, {}],
  ['pared 1 cuatro veinte', {}],
  ['@hueco puerta 6 0.5', {}],          // marca una puerta a mitad del dictado
  ['ochenta', {}],                        // ancho de la puerta
  ['uno veinte', {}],                     // distancia a la esquina
  ['0,30', {}],                           // pared 2 (cara del pilar)
  ['cuarenta', {}],                       // pared 3 (cara del pilar)
  ['2,70', {}],                           // pared 4: ya se pueden calcular 5 y 6
  ['4,60', {}],                           // pared 5 dicha (no salta a la altura)
  ['vale', {}],                           // acepta la 6 calculada
  ['pared 2 0,35', {}],                   // corrige una cara del pilar más tarde
  ['vale', {}],
  ['2,60', {}],
  ['@hueco ventana 1 0.5', {}],
  ['1,20 por 1,10', {}],
  ['no sé', {}],
  ['siguiente estancia', {}]
];
