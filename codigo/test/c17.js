// Correcciones como órdenes sobre la medición: se aplican tal cual, se mantienen al recalcular y se dice solo lo que cambia
const base = [
  ['salón de 4 por 3, altura 2,60, una puerta de 0,80 por 2,00 y una ventana de 1,20 por 1,20', { zonas: [{ ambito: 'interior', nombre: 'Salón', largo: 4, ancho: 3, altura: 2.6, huecos_modo: 'anadir', huecos: [{ tipo: 'puerta', uds: 1, ancho: 0.8, alto: 2 }, { tipo: 'ventana', uds: 1, ancho: 1.2, alto: 1.2 }] }] }],
  ['quitar el gres, poner tarima flotante de haya y pintar paredes y techo', { trabajos: [{ id: 'dem_gres', zonas: ['Salón'] }, { codigo: 'RSM021b', zonas: ['Salón'] }, { id: 'pin_par', zonas: ['Salón'] }, { id: 'pin_tec', zonas: ['Salón'] }] }],
  ['genera las mediciones', { accion: 'generar' }]
];
module.exports = base.concat(process.env.SOLO_BASE ? [] : [
  ['la 3.01 no es tarima, es suelo laminado', { ops: [{ op: 'cambiar_partida', num: '03.01', buscar: 'Pavimento laminado flotante' }] }],
  ['en la pintura no descuentes los huecos y la primera línea son 14,50 metros de perímetro', { ops: [{ op: 'sin_deducciones', num: '02.01' }, { op: 'editar_linea', num: '02.01', linea: 1, largo: 14.5 }] }],
  ['añade a la pintura una línea del pasillo de 6 por 2,60', { ops: [{ op: 'anadir_linea', num: '02.01', comentario: 'Pasillo', uds: 1, largo: 6, alto: 2.6 }] }],
  ['pasa la pintura a un capítulo nuevo de acabados', { ops: [{ op: 'mover_partida', num: '02.01', capitulo_nuevo: 'ACABADOS' }] }],
  ['quita la partida 9.09', { ops: [{ op: 'quitar_partida', num: '09.09' }] }],
  ['quita la partida de seguridad', { mensaje: 'He quitado la partida de seguridad y salud.' }],
  ['genera las mediciones', { accion: 'generar' }]
]);
