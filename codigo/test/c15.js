// «Local Tomas»: suelo laminado nuevo; la app no debe poner suelo radiante ni parquet
module.exports = [
  ['local de 8 por 5,72, altura 3', { zonas: [{ ambito: 'interior', nombre: 'Local', largo: 8, ancho: 5.72, altura: 3, huecos_modo: 'reemplazar', huecos: [] }] }],
  ['quitar el suelo existente y poner suelo laminado', { trabajos: [{ id: 'dem_laminado', zonas: ['Local'] }, { buscar: 'Suelo laminado', unidad: 'm2', zonas: ['Local'] }] }],
  ['el suelo nuevo es laminado', { trabajos: [{ codigo: 'ICM054', zonas: ['Local'] }] }],
  ['en el capítulo de pavimento de madera que has puesto no se trata de un parquet de lamas, se trata de un suelo laminado', { trabajos: [{ codigo: 'RSM021b', quitar: true, zonas: ['Local'] }, { buscar: 'Pavimento laminado flotante', unidad: 'm2', zonas: ['Local'] }] }],
  ['genera las mediciones', { accion: 'generar' }]
];
