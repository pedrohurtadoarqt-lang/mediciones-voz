// Prueba real «Son cladera» (medición sobre planos): visita procesada y después las preguntas de lo que falta
const H1 = [{ tipo: 'puerta', uds: 1, ancho: 0.8, alto: 2.03 }];
module.exports = { visita: true, transcripcion: 'Medición sobre planos de la vivienda: estar comedor cocina, pasillo, dormitorios 1 a 3, baño en suite y baño general. En el dormitorio 3 una pared lleva alicatado. Tabiques de placa de yeso nuevos y demolición de tabiques; en toda la vivienda se quita el falso techo y se levanta el suelo…',
  respuesta: {
    zonas: [
      { ambito: 'interior', nombre: 'Estar Comedor Cocina', largo: 6, ancho: 4.2, huecos_modo: 'anadir', huecos: H1 },
      { ambito: 'interior', nombre: 'Pasillo', largo: 3.35, ancho: 1.03 },
      { ambito: 'interior', nombre: 'Dormitorio 1', largo: 3.26, ancho: 3 },
      { ambito: 'interior', nombre: 'Dormitorio 2', largo: 3.7, ancho: 3.1 },
      { ambito: 'interior', nombre: 'Dormitorio 3', largo: 4.95, ancho: 3.2 },
      { ambito: 'interior', nombre: 'Baño En Suite', largo: 2.33, ancho: 1.6, altura: 2.2 },
      { ambito: 'interior', nombre: 'Baño General', largo: 2.1, ancho: 1.7, altura: 2.2 }],
    trabajos: [
      { id: 'dem_ftecho', zonas: [] }, { id: 'dem_gres', zonas: [] }, { id: 'sol_gres', zonas: [] }, { id: 'pin_par', zonas: [] },
      { id: 'dem_pyl', zonas: [] }, { id: 'alb_tab_pyl', zonas: [] }] },
  turnos: [
    ['3', { zonas: [{ ambito: 'interior', nombre: 'Estar Comedor Cocina', altura: 3 }] }],
    ['Toma 26.', { zonas: [{ ambito: 'interior', nombre: 'Dormitorio 1', altura: 3 }] }],
    ['3,26 de ancho y 2,50 de alto.', { zonas: [{ ambito: 'interior', nombre: 'Dormitorio 1', altura: 2.5 }] }],
    ['En el dormitorio dos, el tabique mide 3,7 por 3 M de alto.', { zonas: [{ ambito: 'interior', nombre: 'Dormitorio 2', largo: 3.7, ancho: 2.42, altura: 3 }], trabajos: [{ id: 'alb_tab_pyl', zonas: ['Dormitorio 2'], medidas: [{ zona: 'Dormitorio 2', comentario: 'Tabique', largo: 3.7, alto: 3 }] }] }],
    ['No lo estás poniendo mal.', {}],
    ['Generar mediciones', { accion: 'generar' }]
  ] };
