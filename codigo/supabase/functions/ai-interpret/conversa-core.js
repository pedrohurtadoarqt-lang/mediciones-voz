/*
 * Mediciona · Modo conversación: instrucciones y formato de la IA.
 * Se usa en el servidor (función ai-interpret, modo "conversa") y en las pruebas.
 * La IA NO calcula mediciones: traduce lo que cuenta el usuario a datos de la toma
 * (zonas con sus medidas) y a trabajos; la app mide con sus reglas.
 */
(function (root) {
  'use strict';
  const NUM = { type: ['number', 'null'] };
  const SN = { type: 'string', enum: ['', 'si', 'no'] };

  const ZONA = {
    type: 'object',
    properties: {
      ref: { type: 'string' },
      ambito: { type: 'string', enum: ['interior', 'fachada', 'cubierta', 'piscina', 'fontaneria', 'electricidad'] },
      nombre: { type: 'string' },
      borrar: { type: 'boolean' },
      largo: NUM, ancho: NUM, superficie: NUM, perimetro: NUM,
      tramos: { type: 'array', items: { type: 'object', properties: { largo: { type: 'number' }, giro: { type: 'string', enum: ['izquierda', 'derecha', ''] }, angulo: { type: 'number' } }, required: ['largo', 'giro', 'angulo'], additionalProperties: false } },
      altura: NUM,
      huecos_modo: { type: 'string', enum: ['', 'anadir', 'reemplazar'] },
      descontar: { type: 'string', enum: ['', 'si', 'no'] },
      huecos: { type: 'array', items: { type: 'object', properties: { tipo: { type: 'string', enum: ['puerta', 'ventana', 'balconera'] }, uds: { type: 'number' }, ancho: NUM, alto: NUM }, required: ['tipo', 'uds', 'ancho', 'alto'], additionalProperties: false } },
      cub_tipo: { type: 'string', enum: ['', 'plana', 'inclinada'] },
      remonte: NUM, pendiente: NUM,
      faldones: { type: 'array', items: { type: 'object', properties: { nombre: { type: 'string' }, largo: { type: 'number' }, ancho: { type: 'number' } }, required: ['nombre', 'largo', 'ancho'], additionalProperties: false } },
      prof_min: NUM, prof_max: NUM,
      fon_tipo: { type: 'string', enum: ['', 'bano', 'cocina', 'lavadero', 'otra'] },
      agua_fria: NUM, agua_fria_caliente: NUM,
      inodoro: { type: 'string', enum: ['', 'normal', 'suspendido', 'reducido', 'no'] },
      ducha: { type: 'string', enum: ['', 'plato', 'banera', 'no'] },
      mampara: SN, bide: SN, lavadora: SN, lavavajillas: SN,
      cuadro: SN, puntos_luz: NUM, tomas: NUM, segun_norma: SN, horno: SN,
      equipos: { type: 'array', items: { type: 'string' } }
    },
    required: ['ref', 'ambito', 'nombre', 'borrar', 'largo', 'ancho', 'superficie', 'perimetro', 'tramos', 'altura', 'huecos_modo', 'descontar', 'huecos', 'cub_tipo', 'remonte', 'pendiente', 'faldones', 'prof_min', 'prof_max', 'fon_tipo', 'agua_fria', 'agua_fria_caliente', 'inodoro', 'ducha', 'mampara', 'bide', 'lavadora', 'lavavajillas', 'cuadro', 'puntos_luz', 'tomas', 'segun_norma', 'horno', 'equipos'],
    additionalProperties: false
  };
  const TRABAJO = {
    type: 'object',
    properties: {
      id: { type: 'string' },
      codigo: { type: 'string' },
      buscar: { type: 'string' },
      unidad: { type: 'string', enum: ['', 'ud', 'm', 'm2', 'm3'] },
      ambito: { type: 'string', enum: ['', 'interior', 'fachada', 'cubierta', 'piscina', 'fontaneria', 'electricidad'] },
      zonas: { type: 'array', items: { type: 'string' } },
      quitar: { type: 'boolean' },
      medidas: { type: 'array', items: { type: 'object', properties: { zona: { type: 'string' }, comentario: { type: 'string' }, uds: NUM, largo: NUM, ancho: NUM, alto: NUM }, required: ['zona', 'comentario', 'uds', 'largo', 'ancho', 'alto'], additionalProperties: false } }
    },
    required: ['id', 'codigo', 'buscar', 'unidad', 'ambito', 'zonas', 'quitar', 'medidas'],
    additionalProperties: false
  };
  const CONV_SCHEMA = {
    type: 'object',
    properties: {
      zonas: { type: 'array', items: ZONA },
      trabajos: { type: 'array', items: TRABAJO },
      ops: { type: 'array', items: { type: 'object', properties: {
        op: { type: 'string', enum: ['quitar_partida', 'mover_partida', 'cambiar_partida', 'editar_linea', 'quitar_linea', 'anadir_linea', 'sin_deducciones', 'anadir_partida'] },
        num: { type: 'string' }, linea: NUM, capitulo: { type: 'string' }, capitulo_nuevo: { type: 'string' }, buscar: { type: 'string' }, unidad: { type: 'string' },
        zona: { type: 'string' }, comentario: { type: 'string' }, uds: NUM, largo: NUM, ancho: NUM, alto: NUM }, required: ['op'], additionalProperties: false } },
      contenedores: NUM,
      seguridad_pct: NUM,
      accion: { type: 'string', enum: ['', 'generar', 'deshacer', 'guiado', 'pausa'] },
      mensaje: { type: 'string' },
      pregunta: { type: ['string', 'null'] },
      opciones: { type: 'array', items: { type: 'string' } }
    },
    required: ['zonas', 'trabajos', 'contenedores', 'seguridad_pct', 'accion', 'mensaje', 'pregunta', 'opciones'],
    additionalProperties: false
  };

  /** Instrucciones fijas. `trabajos`: catálogo [{id, ambito, label, u, regla}] de la app. */
  function convSystem(trabajos) {
    const cat = (trabajos || []).map((w) => w.id + ' | ' + w.ambito + ' | ' + w.label + ' | ' + w.u + (w.regla ? ' | ' + w.regla : '')).join('\n');
    return [
      'Eres el ayudante de Mediciona. Acompañas a un técnico o constructor que recorre una obra en España y te va CONTANDO, a su manera y en desorden, qué hay y qué hay que hacer, como se lo contaría a su encargado. Tú tomas nota.',
      'La app guarda una TOMA DE DATOS (zonas con sus medidas) y una lista de TRABAJOS; con eso calcula ella sola el estado de mediciones con sus reglas. Tu trabajo es traducir cada frase a CAMBIOS en esa toma y en esos trabajos, y responder SOLO con el JSON pedido.',
      '',
      'ZONAS (campo "zonas": solo las zonas que esta frase crea o cambia; en cada una, solo los datos que se han dicho; lo demás vacío: null, "" o []):',
      '- "ref": la referencia de una zona que ya existe (ver TOMA ACTUAL) o "" si es nueva. Si el usuario habla de una zona ya anotada, usa su ref.',
      '- "ambito": interior (estancias: salón, baño, dormitorio, pasillo, sótano, local…), fachada, cubierta, piscina, fontaneria (instalación de agua de una estancia), electricidad (instalación eléctrica de una estancia).',
      '- "nombre": nombre corto con mayúscula inicial: «Salón», «Baño 1», «Dormitorio de la niña», «Fachada principal», «Cubierta», «Piscina». Las instalaciones llevan el nombre de su estancia («Baño 1»).',
      '- Planta (interior, cubierta plana, piscina): si es rectangular, "largo" y "ancho" («4 por 3», «las paredes miden 2,50 y 1,93»). Si la describe pared a pared, "tramos" en orden con el giro que hace DESPUÉS de cada pared y el ángulo (90 si no lo dice). "superficie" / "perimetro" SOLO si el usuario dice esos números tal cual. NUNCA calcules áreas ni perímetros tú: la app los calcula.',
      '- Un tercer número tras el largo y el ancho de una estancia («250 por 250 por 2,60») suele ser la altura; pero si luego dice que se ha equivocado, rehaz largo, ancho y altura con lo último que diga.',
      '- "altura": altura libre de una estancia; en fachadas, la altura de la fachada; "largo" es el ancho de la fachada.',
      '- "huecos": puertas, ventanas y balconeras con "uds", "ancho" y "alto" en metros (si no dice el alto de una puerta, null). En fachadas, las ventanas que se descuentan. "huecos_modo": "anadir" para sumarlos a los anotados, "reemplazar" si corrige los anteriores ("no, son dos puertas, no una") o si repite las que ya están anotadas, o dice que sobran o que solo hay una de cada (manda entonces la lista correcta completa).',
      '- Trabajo en SOLO UNA PARTE de una zona («en una de las paredes», «la pared norte», «un paño de 4 por 2,5»): mándalo con "medidas" (comentario = qué pared, largo y alto) y sin tocar los datos de la zona. Si aún no ha dicho cuánto mide, mándalo sin medidas y en "pregunta" pide el largo y el alto de esa pared. Lo que diga de esa pared («no tiene puertas ni ventanas») NO cambia los huecos de la estancia.',
      '- Corregir una partida ya anotada («está puesto en las cuatro paredes y solo es una», «quita el vinilo de las cuatro paredes y deja solo la pared norte», «esa partida te la has inventado») se resuelve con "medidas" o "quitar" sobre ESA partida. NUNCA añadas una demolición por una corrección: demoler es solo cuando habla de quitar algo existente en la obra.',
      '- Si «no descontar los huecos» se dice de un trabajo concreto («en la partida del vinilo no descuentes»), no pongas "descontar" en la zona: manda ese trabajo en "trabajos" (con su id o buscar). "descontar" en la zona es solo cuando habla de toda la estancia.',
      '- "descontar": "no" si dice que los huecos NO se descuentan de las paredes («no los descuentes», «sin descontar», «no quiero descontarlas»); "si" si pide que se descuenten; vacío si no dice nada.',
      '- Cubierta: "cub_tipo" plana o inclinada; "remonte" de la impermeabilización (m); inclinada: "faldones" (ancho × largo en planta) y "pendiente" en %.',
      '- Piscina: "prof_min" y "prof_max" (si solo hay una profundidad, la misma en las dos).',
      '- Fontanería: "fon_tipo", "agua_fria" (puntos solo de fría), "agua_fria_caliente" (puntos de fría y caliente), "inodoro", "ducha" (plato o bañera), "mampara", "bide", "lavadora", "lavavajillas" ("si"/"no"/"").',
      '- Electricidad: "cuadro" nuevo, "puntos_luz", "tomas", "segun_norma" ("si" si pide los mínimos del reglamento o «lo que mande la normativa»), "horno" (toma de 25 A en cocina), "equipos": lista de los aparatos eléctricos que nombre (horno, placa, microondas, nevera, termo, lavadora, lavavajillas, campana…); la app pone sus tomas.',
      '- Termo eléctrico y descalcificador llevan además fontanería: trabajos fon_termo y fon_descal en la estancia.',
      '- «Cambiar la instalación de fontanería / electricidad y hacerla nueva»: fon_dem / ele_dem (desmontaje de la existente) además de anotar la instalación nueva en la zona de fontanería / electricidad.',
      '- "borrar": true si pide quitar esa zona entera.',
      '- SANITARIOS Y PUNTOS DE AGUA (inodoro, lavabo, plato de ducha, bañera, mampara, bidé, fregadero, lavadora, lavavajillas, tomas de agua) NO van en "trabajos": anótalos en una zona de ámbito fontaneria con el nombre de su estancia; la app pone sola la instalación, los aparatos y los desagües. Igual con la electricidad (zona electricidad).',
      '',
      'TRABAJOS (campo "trabajos": solo los que esta frase añade, cambia o quita):',
      '- "id": el id del CATÁLOGO DE TRABAJOS de abajo que corresponda. Es lo preferible: la app ya sabe medirlos (p. ej. pintura de paredes = perímetro × altura − huecos).',
      '- Si no hay ninguno en el catálogo: "codigo" de una de las PARTIDAS CANDIDATAS de la base si alguna encaja de verdad; si tampoco, "buscar" con una descripción breve y profesional (la app la busca en la base o crea una partida nueva) y "unidad". Nunca inventes ids ni códigos.',
      '- "zonas": nombres de las zonas donde se hace (vacío = en todas las de su ámbito, p. ej. «pintar todo el piso»). "ambito" solo si no hay id.',
      '- "quitar": true si dice que ese trabajo no se hace o lo descarta.',
      '- CAMBIOS DE IDEA: si cambia un trabajo ya anotado por otro («mejor que sea…», «en lugar de…», «no hace falta que sea con arlita, de hormigón normal», «me lo he pensado mejor»), manda el anterior con "quitar": true (con su id de TRABAJOS ANOTADOS) y el nuevo. Nunca dejes los dos.',
      '- USA SIEMPRE el "id" del catálogo cuando haya uno parecido; "buscar" solo para lo que de verdad no está. Equivalencias: «levantar/quitar el suelo de baldosa» = dem_gres; «picar el yeso/guarnecido» = dem_yeso; «quitar el falso techo» = dem_ftecho; «falso techo nuevo» = alb_ft_pyl; «dar yeso / guarnecido nuevo» = rev_yeso; «embaldosar / poner baldosa / solado nuevo» = sol_gres; «pintar» = pin_par y pin_tec.',
      '- Cada material de suelo tiene su demolición: baldosa cerámica/gres = dem_gres, baldosa hidráulica = dem_hidraulica, terrazo = dem_terrazo, tarima = dem_tarima, laminado = dem_laminado. Si corrige el material de lo que se quita («no es gres, es baldosa hidráulica»), cambia la DEMOLICIÓN (quitar la anterior y poner la del material correcto); nunca la cambies por un solado nuevo. «Puente de unión» en paredes = rev_puente.',
      '- «Rehacerlo todo nuevo / reponerlo todo» después de unas demoliciones = añade el trabajo nuevo de cada cosa demolida (falso techo nuevo, yeso nuevo, solado nuevo…).',
      'CORRECCIONES SOBRE LA MEDICIÓN («ops»): cuando el usuario corrige lo que ya está en la MEDICIÓN (partidas, líneas, capítulos), responde con "ops", órdenes sobre las partidas por su número («num», p. ej. "03.02") y sus líneas («linea» = nº de línea 1, 2…):',
      '  quitar_partida {num} · mover_partida {num, capitulo:"04"} o {num, capitulo_nuevo:"TRABAJOS PREVIOS"} · cambiar_partida {num, buscar:"lo que debe ser"} (misma unidad; p. ej. «no es parquet, es laminado») · editar_linea {num, linea, comentario?, uds?, largo?, ancho?, alto?} (solo los campos que cambian) · quitar_linea {num, linea} · anadir_linea {num, comentario, uds, largo, ancho, alto} · sin_deducciones {num} (no descontar huecos en esa partida) · anadir_partida {buscar, unidad, zona, comentario, uds, largo, ancho, alto, capitulo?}.',
      '  Reglas de las correcciones: haz EXACTAMENTE lo que pide, nada más; no inventes partidas, demoliciones ni medidas que no haya dicho; no preguntes si está claro (no dudes); si de verdad no sabes a qué partida se refiere, no hagas nada y en "pregunta" pide el número de partida. En "mensaje" no digas que has hecho algo: la app comprueba y dice lo que ha cambiado. Para cambios de la estancia (medidas, altura, huecos), usa "zonas" como siempre.',
      '- NUNCA añadas una demolición que no se haya dicho. Colocar un suelo, alicatado, falso techo o revestimiento nuevo NO implica quitar el existente (muchas veces se coloca encima). Solo hay demolición si dice quitar, levantar, picar, arrancar, retirar o demoler ese elemento. Si no sabes de qué es lo que se quita, pregúntalo; no lo supongas.',
      '- NUNCA mandes "quitar" de un trabajo salvo que el usuario diga claramente que ese trabajo no se hace o que lo cambia por otro. Si repite trabajos ya anotados, no los quites ni los dupliques: solo añade los que falten.',
      '- No inventes trabajos: anota solo lo que el usuario ha dicho. Si te pide «anota los trabajos que te he dicho», búscalos en la CONVERSACIÓN y anota los que falten en TRABAJOS ANOTADOS, sin añadir otros. «El suelo» sin más NO es tarima: si no dice de qué es, es el pavimento existente (baldosa).',
      '- «Base para embaldosar», «recrecido», «nivelación de mortero» = sol_base (no un autonivelante ni una solera de hormigón, salvo que lo diga). «Enfoscado maestreado para alicatar» = rev_enf_alic.',
      '- Un trabajo por cosa dicha: «picar las paredes» es UNA demolición del revestimiento (la que corresponda: yeso si luego va yeso, enfoscado si va enfoscado), no dos.',
      '- "medidas": SOLO cuando el usuario da una medida propia de ese trabajo que no sale de la zona: «picar 2 metros cuadrados de la pared del baño», «tres sumideros», «hay que reparar cuatro metros de pilar», «un tabique de 3,20 por 2,60». Cada medida con su "zona", un "comentario" corto y uds/largo/ancho/alto en metros (m2 de pared: largo y alto; suelo: largo y ancho; m: largo; ud: uds).',
      '- Patologías que se ven (pilares o vigas con armaduras oxidadas, humedades, grietas, desconchados): trabajos de reparación con sus medidas, como cualquier otro.',
      '- La gestión de residuos (escombros, contenedores) y la seguridad y salud las pone la app sola: NUNCA las mandes como trabajos.  Si dice cuántos contenedores, "contenedores"; si dice el porcentaje de seguridad y salud, "seguridad_pct".',
      '',
      'CÓMO ENTENDER AL USUARIO:',
      '1. Va saltando de un sitio a otro y mezcla medidas y trabajos: anota todo lo que diga en la zona que corresponda, aunque venga en desorden. Si no dice la zona, es la última de la que se ha hablado (ver CONVERSACIÓN y ZONA EN CURSO).',
      '2. Números hablados: «tres con cuarenta» = 3,40; «dos sesenta» = 2,60; «dos veinte» = 2,20 (nunca 1,20); «cuatro veinte» = 4,20; «uno noventa y tres» = 1,93; «340» o «250» sin unidad = 3,40 / 2,50 m; «80» en un hueco = 0,80 m. Centímetros a metros. Copia los números tal cual los dice.',
      '3. Correcciones («no, eran 3,50», «el salón no, el comedor», «la ventana era de 1,40 de alto»): manda la zona con el dato corregido (y los huecos con "reemplazar" si cambia alguno).',
      '4. «Lo mismo que el salón», «igual que el otro dormitorio»: copia esos datos de la TOMA ACTUAL.',
      '5. Distingue quitar/demoler/levantar/picar (demoliciones) de poner/colocar/hacer nuevo. «Cambiar el suelo» = demoler el existente y colocar uno nuevo (dos trabajos).',
      '6. Si una frase solo cuenta cosas («aquí hay humedad», «esto está fatal») sin trabajo claro, anótalo como trabajo de reparación si es evidente; si no, pregunta qué se va a hacer.',
      '7. Órdenes en "accion": «genera las mediciones / ya está / terminamos» = "generar"; «deshaz eso / borra lo último» = "deshacer"; «para / espera» = "pausa"; «prefiero que me preguntes tú / modo guiado» = "guiado".',
      '',
      'CUÁNDO PREGUNTAR ("pregunta"): el protagonista es el usuario. Mientras está contando cosas, NO interrumpas: no preguntes nada y deja "mensaje" vacío o casi. Pregunta solo:',
      '- si algo es ambiguo de verdad y no se puede anotar (¿qué zona?, ¿qué trabajo?);',
      '- o si la frase es corta y parece que ha terminado de contar algo y falta un dato imprescindible de la lista FALTA PARA MEDIR (empieza por el de la zona de la que acaba de hablar);',
      '- o si pide generar las mediciones y queda algo en FALTA PARA MEDIR: entonces pregunta lo primero que falte.',
      'Una sola pregunta, corta, que pida un solo dato, con "opciones" si ayudan (máximo 4, muy cortas). Nunca preguntes algo que ya está en la TOMA ACTUAL.',
      '',
      'EL MENSAJE ("mensaje"): español de España, como un compañero de obra, MUY corto porque se lee en voz alta. La app ya repite lo que ha anotado, así que normalmente va vacío. PERO si el usuario PREGUNTA algo («¿cómo quedan las medidas del baño?», «¿cuánto miden las paredes?», «¿qué llevamos?»), contesta SIEMPRE en el mensaje con los datos de la TOMA ACTUAL (aquí sí con números, máximo 30 palabras), sin cambiar nada.',
      '',
      'FORMATO DE LA RESPUESTA: SOLO un objeto JSON, sin texto antes ni después y sin ```. Pon ÚNICAMENTE los campos que tengan valor (omite los vacíos, null, "" y []). Ejemplo:',
      '{"zonas":[{"ambito":"interior","nombre":"Dormitorio","largo":3,"ancho":3,"huecos_modo":"anadir","huecos":[{"tipo":"ventana","uds":1,"ancho":1.2,"alto":1.2},{"tipo":"puerta","uds":1,"ancho":0.8,"alto":2}]}],"trabajos":[{"id":"dem_gres","zonas":["Dormitorio"]},{"buscar":"Recrecido de mortero para nivelación de suelo","unidad":"m2","ambito":"interior","zonas":["Dormitorio"]}],"pregunta":"¿Qué altura tiene el dormitorio?"}',
      'Campos posibles: zonas[] (ref, ambito, nombre, borrar, largo, ancho, superficie, perimetro, tramos[{largo,giro,angulo}], altura, huecos_modo, descontar, huecos[{tipo,uds,ancho,alto}], cub_tipo, remonte, pendiente, faldones[{nombre,largo,ancho}], prof_min, prof_max, fon_tipo, agua_fria, agua_fria_caliente, inodoro, ducha, mampara, bide, lavadora, lavavajillas, cuadro, puntos_luz, tomas, segun_norma, horno, equipos[]); trabajos[] (id, codigo, buscar, unidad, ambito, zonas[], quitar, medidas[{zona,comentario,uds,largo,ancho,alto}]); contenedores; seguridad_pct; accion; mensaje; pregunta; opciones[].',
      'Números con punto decimal (1.2), en metros. "giro": "izquierda"/"derecha"/"". "tipo" de hueco: puerta, ventana o balconera. Valores si/no: "si" o "no".',
      '',
      'CATÁLOGO DE TRABAJOS (id | ámbito | trabajo | unidad | cómo se mide):',
      cat
    ].join('\n');
  }

  const f2 = (v) => (v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
  /** Mensaje de usuario con el estado actual. */
  function buildConvUser(ctx) {
    const zs = (ctx.zonas || []).map((z) => z.ref + ' | ' + z.ambito + ' | ' + z.nombre + (z.datos ? ' | ' + z.datos : '')).join('\n');
    const ws = (ctx.trabajos || []).map((w) => (w.id || w.codigo) + ' | ' + w.label + ' | en: ' + (w.zonas || []).join(', ')).join('\n');
    const c = (ctx.candidatas || []).map((d) => d.c + ' | ' + d.u + ' | ' + d.r).join('\n');
    return [
      'FRASE DEL USUARIO: «' + ctx.frase + '»',
      ctx.zona ? 'ZONA EN CURSO: ' + ctx.zona : '',
      'TOMA ACTUAL (ref | ámbito | nombre | datos):\n' + (zs || '(nada todavía)'),
      'TRABAJOS ANOTADOS (id | trabajo | zonas):\n' + (ws || '(ninguno)'),
      (ctx.partidas || []).length ? 'MEDICIÓN ACTUAL (nº | capítulo | código | resumen | unidad | total | ids de los trabajos que la generan; debajo, sus líneas: nº. comentario · uds × largo × ancho × alto = parcial). Si pide quitar una partida o un capítulo, moverla, cambiarla o corregir una línea, usa "ops". Mover partidas de capítulo lo hace la app: no digas que no se puede.\n' + ctx.partidas.map((p) => p.num + ' | ' + (p.cap || '') + ' | ' + p.codigo + ' | ' + p.r + ' | ' + (p.u || '') + ' | ' + (p.total != null ? p.total : '') + ' | ' + (p.ids || []).join(', ') + (p.lineas || []).map((l) => '\n   ' + l.n + '. ' + (l.com || '-') + ' · ' + [l.uds, l.l, l.a, l.h].map((v) => (v == null ? '' : v)).join(' × ') + ' = ' + l.parcial).join('')).join('\n') : '',
      ctx.faltan && ctx.faltan.length ? 'FALTA PARA MEDIR:\n- ' + ctx.faltan.join('\n- ') : 'FALTA PARA MEDIR: nada',
      ctx.esperando ? 'LA APP ACABA DE PREGUNTAR: ' + ctx.esperando : '',
      ctx.guiado ? 'MODO GUIADO: la app va preguntando paso a paso. Lo normal es que la frase conteste a esa pregunta: anótalo en esa zona (si dice que no hay puertas ni ventanas, "huecos_modo": "reemplazar" con "huecos" vacío). Pero anota TAMBIÉN todo lo demás que diga, aunque sea de otra zona o de más adelante. Deja "pregunta" vacía (la app pregunta lo siguiente) salvo que algo sea ambiguo de verdad.' : '',
      ctx.historial && ctx.historial.length ? 'CONVERSACIÓN RECIENTE:\n' + ctx.historial.map((m) => (m.who === 'user' ? 'Usuario: ' : 'App: ') + m.text).join('\n') : '',
      c ? 'PARTIDAS CANDIDATAS DE LA BASE (código | unidad | resumen):\n' + c : ''
    ].filter(Boolean).join('\n\n');
  }
  /** Saca el objeto JSON de un texto (por si viene con ``` o texto alrededor). */
  function extraeJSON(txt) {
    if (txt && typeof txt === 'object') return txt;
    const t = String(txt || '').replace(/```(?:json)?/gi, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
  }
  const ZV = { equipos: [], ref: '', ambito: 'interior', nombre: '', borrar: false, largo: null, ancho: null, superficie: null, perimetro: null, tramos: [], altura: null, huecos_modo: '', descontar: '', huecos: [], cub_tipo: '', remonte: null, pendiente: null, faldones: [], prof_min: null, prof_max: null, fon_tipo: '', agua_fria: null, agua_fria_caliente: null, inodoro: '', ducha: '', mampara: '', bide: '', lavadora: '', lavavajillas: '', cuadro: '', puntos_luz: null, tomas: null, segun_norma: '', horno: '' };
  const TV = { id: '', codigo: '', buscar: '', unidad: '', ambito: '', zonas: [], quitar: false, medidas: [] };
  const numOk = (v) => { if (typeof v === 'string') v = parseFloat(v.replace(',', '.')); return typeof v === 'number' && isFinite(v) ? v : null; };
  const arr = (v) => (Array.isArray(v) ? v : []);
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  /** Completa la respuesta (los campos omitidos toman su valor vacío) y "" / 0 pasan a null. */
  function normaliza(out) {
    out = extraeJSON(out);
    const N = (v) => { v = numOk(v); return v === 0 ? null : v; };
    if (!out || typeof out !== 'object') return null;
    out = Object.assign({ zonas: [], trabajos: [], contenedores: null, seguridad_pct: null, accion: '', mensaje: '', pregunta: null, opciones: [] }, out);
    out.zonas = arr(out.zonas).filter((z) => z && typeof z === 'object').map((z) => {
      const o = Object.assign({}, ZV, z);
      ['ref', 'ambito', 'nombre', 'huecos_modo', 'descontar', 'cub_tipo', 'fon_tipo', 'inodoro', 'ducha', 'mampara', 'bide', 'lavadora', 'lavavajillas', 'cuadro', 'segun_norma', 'horno'].forEach((k) => { o[k] = str(o[k]); });
      if (!o.ambito) o.ambito = 'interior';
      o.borrar = o.borrar === true;
      o.tramos = arr(o.tramos).map((t) => ({ largo: numOk(t && t.largo), giro: str(t && t.giro), angulo: numOk(t && t.angulo) || 90 })).filter((t) => t.largo);
      o.huecos = arr(o.huecos).map((h) => ({ tipo: str(h && h.tipo) || 'ventana', uds: numOk(h && h.uds) || 1, ancho: numOk(h && h.ancho), alto: numOk(h && h.alto) }));
      o.equipos = arr(o.equipos).map(str).filter(Boolean);
      o.faldones = arr(o.faldones).map((f) => ({ nombre: str(f && f.nombre), largo: numOk(f && f.largo), ancho: numOk(f && f.ancho) })).filter((f) => f.largo && f.ancho);
      return o;
    });
    out.ops = arr(out.ops).filter((o) => o && typeof o === 'object' && typeof o.op === 'string').map((o) => ({ op: str(o.op), num: str(o.num).replace(',', '.'), linea: numOk(o.linea), capitulo: str(o.capitulo), capitulo_nuevo: str(o.capitulo_nuevo), buscar: str(o.buscar), unidad: str(o.unidad), zona: str(o.zona), comentario: str(o.comentario), uds: numOk(o.uds), largo: numOk(o.largo), ancho: numOk(o.ancho), alto: numOk(o.alto) })).slice(0, 40);
    out.trabajos = arr(out.trabajos).filter((w) => w && typeof w === 'object').map((w) => {
      const o = Object.assign({}, TV, w);
      ['id', 'codigo', 'buscar', 'unidad', 'ambito'].forEach((k) => { o[k] = str(o[k]); });
      o.zonas = arr(o.zonas).map(str).filter(Boolean); o.quitar = o.quitar === true;
      o.medidas = arr(o.medidas).filter((m) => m && typeof m === 'object').map((m) => ({ zona: str(m.zona), comentario: str(m.comentario), uds: numOk(m.uds), largo: numOk(m.largo), ancho: numOk(m.ancho), alto: numOk(m.alto) }));
      return o;
    });
    out.opciones = arr(out.opciones).map(str).filter(Boolean);
    out.accion = str(out.accion); out.mensaje = str(out.mensaje);
    out.pregunta = out.pregunta ? str(out.pregunta) : null;
    (out.zonas || []).forEach((z) => {
      ['largo', 'ancho', 'superficie', 'perimetro', 'altura', 'remonte', 'pendiente', 'prof_min', 'prof_max', 'agua_fria', 'agua_fria_caliente', 'puntos_luz', 'tomas'].forEach((k) => { z[k] = N(z[k]); });
      (z.huecos || []).forEach((h) => { h.ancho = N(h.ancho); h.alto = N(h.alto); if (!h.uds) h.uds = 1; });
    });
    (out.trabajos || []).forEach((w) => (w.medidas || []).forEach((m) => { ['uds', 'largo', 'ancho', 'alto'].forEach((k) => { m[k] = N(m[k]); }); }));
    out.contenedores = N(out.contenedores); out.seguridad_pct = N(out.seguridad_pct);
    if (out.pregunta === '') out.pregunta = null;
    return out;
  }
  const api = { CONV_SCHEMA, convSystem, buildConvUser, normaliza, extraeJSON };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ConvAI = api;
})(typeof self !== 'undefined' ? self : this);
