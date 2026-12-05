// Prueba 23 (registro real), medidas de huecos: corregir la ventana no borra las puertas; «vamos a repasar las medidas, dime…» se contesta con lo anotado
const V = (an, al) => ({ tipo: 'ventana', uds: 1, ancho: an, alto: al });
module.exports = [
  ['Salón', {}],
  ['cuatro por cuatro', {}],
  ['tres metros', {}],
  ['quitar el solado de baldosa hidráulica y los rodapiés, pintar paredes y techo', { trabajos: [{ id: 'dem_hidraulica', zonas: ['Salón'] }, { id: 'dem_rodapie', zonas: ['Salón'] }, { id: 'pin_par', zonas: ['Salón'] }, { id: 'pin_tec', zonas: ['Salón'] }] }],
  ['dos puertas de ochenta por dos metros de alto y una ventana de unos 20 * 1,20', { zonas: [{ ref: 'z1', ambito: 'interior', nombre: 'Salón', huecos_modo: 'anadir', huecos: [{ tipo: 'puerta', uds: 2, ancho: 80, alto: 2 }, V(20, 1.2)] }] }],
  ['la ventana 1-20 por 120', {}],
  // corrección más tarde: la IA manda «reemplazar» solo con la ventana
  ['la ventana del salón es de 1,20 por 1,10', { zonas: [{ ref: 'z1', ambito: 'interior', nombre: 'Salón', huecos_modo: 'reemplazar', huecos: [V(1.2, 1.1)] }] }],
  // y otra en modo «añadir» con «la ventana» (no es otra ventana)
  ['la ventana es de 1,30 por 1,10', { zonas: [{ ref: 'z1', ambito: 'interior', nombre: 'Salón', huecos_modo: 'anadir', huecos: [V(1.3, 1.1)] }] }],
  ['vamos a repasar las medidas dime las medidas de las puertas y la ventana', { mensaje: 'Puertas: dos de 0,80 por 2,00. Ventana: 1,20 por 1,20.' }],
  ['dime los trabajos que tenemos anotados hasta ahora', { mensaje: 'Llevamos demolición de solado de gres…' }],
  ['genera las mediciones', { accion: 'generar' }]
];
