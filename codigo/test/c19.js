// Prueba 23 (registro real): ventana dictada «de unos 20 * 1,20» → se vuelve a preguntar; «1-20 por 120» = 1,20 por 1,20
module.exports = [
  ['Salón', {}],
  ['cuatro por cuatro', {}],
  ['tres metros', {}],
  ['pintar paredes y techo', { trabajos: [{ id: 'pin_par', zonas: ['Salón'] }, { id: 'pin_tec', zonas: ['Salón'] }] }],
  ['dos puertas de ochenta por dos metros de alto y una ventana de unos 20 * 1,20', { zonas: [{ ref: 'z1', ambito: 'interior', nombre: 'Salón', huecos_modo: 'anadir', huecos: [{ tipo: 'puerta', uds: 2, ancho: 80, alto: 2 }, { tipo: 'ventana', uds: 1, ancho: 20, alto: 1.2 }] }] }],
  ['la ventana 1-20 por 120', {}],
  ['genera las mediciones', { accion: 'generar' }]
];
