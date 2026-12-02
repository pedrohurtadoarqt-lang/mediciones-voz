// Quitar partidas por su número (en conversación) y comprobar que no vuelven al regenerar
module.exports = [
  ['cocina de 3 por 3, altura 2,50, sin puertas ni ventanas', { zonas: [{ ambito: 'interior', nombre: 'Cocina', largo: 3, ancho: 3, altura: 2.5, huecos_modo: 'reemplazar', huecos: [] }] }],
  ['picar el alicatado, alicatar y pintar el techo', { trabajos: [{ id: 'dem_alic', zonas: ['Cocina'] }, { id: 'rev_alic', zonas: ['Cocina'] }, { id: 'pin_tec', zonas: ['Cocina'] }] }],
  ['genera las mediciones', { accion: 'generar' }],
  ['la partida uno punto cero dos sobra, quítala', {}],
  ['elimina la partida 3.01', {}],
  ['genera las mediciones', { accion: 'generar' }]
];
