// Respuestas numéricas a la medida de un tabique, tal como llegan del dictado: sin IA y sin tocar la estancia
module.exports = { visita: true, transcripcion: 'Dormitorio 3 de 4,95 por 3,20, altura 3. Tabique de placa de yeso nuevo en el dormitorio 3 y en el baño en suite, baño de 2,33 por 1,60 y 2,20 de alto.',
  respuesta: {
    zonas: [{ ambito: 'interior', nombre: 'Dormitorio 3', largo: 4.95, ancho: 3.2, altura: 3, huecos_modo: 'reemplazar', huecos: [] }, { ambito: 'interior', nombre: 'Baño En Suite', largo: 2.33, ancho: 1.6, altura: 2.2, huecos_modo: 'reemplazar', huecos: [] }],
    trabajos: [{ id: 'alb_tab_pyl', zonas: ['Dormitorio 3', 'Baño En Suite'] }] },
  turnos: [
    // guiada rápida: ya no se preguntan puertas y ventanas si no hay nada que descontar
    ['Por dos y medio.', {}],
    ['Cuatro, 95 por 3 m de altura.', {}],
    ['Dos 33 por 2,20.', {}],
    ['Generar mediciones', { accion: 'generar' }]
  ] };
