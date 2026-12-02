// «No hay que levantar el pavimento, solo colocar un suelo laminado»: la IA añade una demolición que no se ha dicho
module.exports = [
  ['local de 8 por 5,72, altura 3, sin huecos', { zonas: [{ ambito: 'interior', nombre: 'Local', largo: 8, ancho: 5.72, altura: 3, huecos_modo: 'reemplazar', huecos: [] }] }],
  ['en el local vamos a colocar un suelo laminado', { trabajos: [{ id: 'dem_laminado', zonas: ['Local'] }, { buscar: 'Suelo laminado', unidad: 'm2', zonas: ['Local'] }] }],
  ['en el baño hay que quitar el alicatado y alicatar de nuevo', { zonas: [{ ambito: 'interior', nombre: 'Baño', largo: 2, ancho: 1.5, altura: 2.5, huecos_modo: 'reemplazar', huecos: [] }], trabajos: [{ id: 'dem_alic', zonas: ['Baño'] }, { id: 'rev_alic', zonas: ['Baño'] }] }],
  ['genera las mediciones', { accion: 'generar' }]
];
