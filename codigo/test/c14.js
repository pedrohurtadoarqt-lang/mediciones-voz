// «Local Tomas»: quitar capítulos y partidas, mover de capítulo y saltar preguntas por voz
module.exports = [
  ['baño de 2 por 1,5, altura 2,50, una puerta de 0,70 por 2,00', { zonas: [{ ambito: 'interior', nombre: 'Baño', largo: 2, ancho: 1.5, altura: 2.5, huecos_modo: 'anadir', huecos: [{ tipo: 'puerta', uds: 1, ancho: 0.7, alto: 2 }] }, { ambito: 'fontaneria', nombre: 'Baño', fon_tipo: 'bano', inodoro: 'normal' }] }],
  ['alicatar el baño y en el patio pintar las paredes exteriores, 12 metros de largo por 3 de alto', { zonas: [{ ambito: 'interior', nombre: 'Patio' }], trabajos: [{ id: 'rev_alic', zonas: ['Baño'] }, { buscar: 'Pintura plástica exterior en paramentos verticales de patio', unidad: 'm2', zonas: ['Patio'], medidas: [{ zona: 'Patio', largo: 12, alto: 3 }] }] }],
  ['siguiente estancia', {}],
  ['genera las mediciones', { accion: 'generar' }],
  ['genera las mediciones', { accion: 'generar' }],
  ['quita el capítulo de saneamiento', {}],
  ['pasa la partida 1.01 al capítulo de pintura', {}],
  ['la pintura del patio quítala', { trabajos: [{ id: 'PROPIA.001', quitar: true }] }],
  ['genera las mediciones', { accion: 'generar' }]
];
