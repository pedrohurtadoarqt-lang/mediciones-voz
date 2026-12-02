// Partidas nuevas que no están en la base: van al capítulo que les corresponde (no a «Otras partidas» al final)
module.exports = [
  ['salón de 4 por 3, altura 2,60, sin huecos', { zonas: [{ ambito: 'interior', nombre: 'Salón', largo: 4, ancho: 3, altura: 2.6, huecos_modo: 'reemplazar', huecos: [] }] }],
  ['picar el suelo, poner gres y pintar', { trabajos: [{ id: 'dem_gres', zonas: ['Salón'] }, { id: 'sol_gres', zonas: ['Salón'] }, { id: 'pin_par', zonas: ['Salón'] }] }],
  ['hay que desmontar la chimenea de obra del salón', { trabajos: [{ buscar: 'Desmontaje de chimenea de obra', unidad: 'ud', zonas: ['Salón'], medidas: [{ zona: 'Salón', uds: 1 }] }] }],
  ['y pintar con esmalte la barandilla, 4 metros', { trabajos: [{ buscar: 'Pintura de esmalte sintético sobre barandilla metálica', unidad: 'm', zonas: ['Salón'], medidas: [{ zona: 'Salón', largo: 4 }] }] }],
  ['genera las mediciones', { accion: 'generar' }]
];
