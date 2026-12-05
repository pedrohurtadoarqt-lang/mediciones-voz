// La IA no puede inventar trabajos mientras se pide una medida; respuestas cortas que no se entienden no van a la IA
const INVENTA = { trabajos: [{ id: 'pin_par', zonas: ['Salón'] }, { id: 'dem_gres', zonas: ['Salón'] }], mensaje: 'Apunto pintura y demolición.' };
module.exports = [
  ['salón', {}],
  ['rectangular', {}],
  ['eh espera', INVENTA],                              // no se entiende: se repite la pregunta, sin IA
  ['la pared uno mide cuatro metros con veinte', INVENTA], // medida dicha larga: se apunta y no se cuelan trabajos
  ['tres', {}],
  ['dos metros y medio', INVENTA],                      // altura dicha con «metros y medio»
  ['dos sesenta más o menos', INVENTA],                 // corrige la altura con coletilla                 // altura con coletilla
  ['quitar el gres y pintar las paredes', { trabajos: [{ id: 'dem_gres', zonas: ['Salón'] }, { id: 'pin_par', zonas: ['Salón'] }] }],
  ['ninguna', {}]
];
