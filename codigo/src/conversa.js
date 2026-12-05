/* ============================================================
 * MODO CONVERSACIÓN
 * El usuario cuenta la obra a su manera (en desorden: medidas, huecos,
 * trabajos, patologías…). La IA traduce cada frase a cambios en la toma
 * de datos (zonas) y en los trabajos; la app los aplica, recalcula el
 * estado de mediciones con las mismas reglas del asistente guiado y
 * repite en voz alta lo anotado. Solo pregunta cuando le falta un dato.
 * Sin DOM: se prueba en Node con una IA simulada.
 * ============================================================ */
(function (root) {
  'use strict';
  const E = root.Engine || (typeof require !== 'undefined' ? require('./engine.js') : null);
  const G = root.Guia || (typeof require !== 'undefined' ? require('./guia.js') : null);
  const { norm, fmt, round2, calcPlanta, plantaSVG, estanciaName } = E;
  const Q = root.Croquis || (typeof require !== 'undefined' ? require('./croquis.js') : null);
  const cap = (s) => { s = (s || '').trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
  const plural = (n, s, p) => (Math.abs(n) === 1 ? s : (p || s + 's'));
  const rectTramos = (a, b) => [a, b, a, b].map((l) => ({ l, giro: 'derecha', ang: 90 }));
  const ok = (v) => typeof v === 'number' && isFinite(v) && v > 0;
  // Medidas fuera de rango: probablemente centímetros o un error de dictado
  const metros = (v, max) => { if (!ok(v)) return null; if (v > (max || 60) && v < 10000) v = v / 100; return v > 0 && v <= (max || 60) ? round2(v) : null; };
  const SN = (v) => (v === 'si' ? true : v === 'no' ? false : undefined);
  /** «2 puertas de 0,80 por 2,00 y 1 ventana de 1,30 por 1,10»: siempre con medidas, para detectar al momento un número mal oído. */
  const huecosTexto = (hs) => { const l = (hs || []).map((x) => { const u = x.uds || 1, t = x.bal ? 'balconera' : x.tipo; return u + ' ' + plural(u, t) + (x.an && x.al ? ' de ' + fmt(x.an) + ' por ' + fmt(x.al) : x.an ? ' de ' + fmt(x.an) + ' de ancho' : ' (sin medidas)'); }); return l.length > 1 ? l.slice(0, -1).join('; ') + ' y ' + l[l.length - 1] : l.join(''); };
  /** Números dichos con palabras («ochenta», «cuatro veinte», «dos y medio», «cero treinta»): se quitan para ver si queda algo que no sea una medida. */
  const NUM_PAL = /\b(cero|uno|una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veinte|veinti\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|coma|con|y|medio|metros?|m|cm|centimetros?)\b/g;
  const restoNoNumerico = (t, extra) => (extra ? t.replace(extra, ' ') : t).replace(NUM_PAL, ' ').replace(/[\d.,\s-]/g, '');
  /** Pasos en los que se pide una medida (no trabajos) y verbos que indican que se está hablando de trabajos. */
  const MEDIDA_PASO = /^(planta|altura|huecos|huecosMed|huecoPos|prof|fachada|faldones|ventanas)$/;
  const VERBO_TRABAJO = /\b(quit|pon|poner|pint|alicat|cambi|hac|coloc|levant|demol|instal|sol(ar|ado)|revest|enluc|guarnec|tabiq|picar|pica|arranc|sustitu|renov|reform|impermeab|aisl|enfosc|lijar|barniz|trasdos|falso techo|escayol|embaldos|tarima|parquet|laminado|gres|azulej)\w*/;
  const AMB_TXT = { interior: 'estancia', fachada: 'fachada', cubierta: 'cubierta', piscina: 'piscina', fontaneria: 'fontanería', electricidad: 'electricidad' };

  class Conversa {
    constructor(dialog) { this.dlg = dialog; this.undo = []; this.tok = 0; }
    get io() { return this.dlg.io; }
    get obra() { return this.dlg.obra; }
    get activo() { return !!(this.obra && this.obra.modo === 'conversa'); }
    get g() { const o = this.obra; return o.guia || (o.guia = {}); }
    get toma() { const o = this.obra; return o.toma || (o.toma = { zonas: [] }); }
    aiOk() { return !!(this.io.conversa && this.io.aiReady && this.io.aiReady()); }
    save() { this.obra.updated = Date.now(); this.io.save(); this.io.render(); }
    ask(text, chips, opts) {
      const c = (chips || []).slice();
      if (this.undo.length && !c.some((x) => /atras/.test(norm(x.value || '')))) c.push({ label: '↩ Atrás', value: 'atrás' });
      this.ultima = { text, chips: c }; this.dlg.ask(text, c, opts);
    }
    chips(extra) {
      const c = (extra || []).slice(0, 4).map((o) => ({ label: o, value: o }));
      if (this.toma.zonas.length) c.push({ label: 'Generar mediciones', value: 'genera las mediciones' });
      return c;
    }

    /* ---- inicio ---- */
    get guiado() { return !this.g.cLibre; }
    start(pre) {
      this.obra.modo = 'conversa';
      if (!this.obra.ambito) this.obra.ambito = 'conversa';
      this.g.fin = true; // el asistente guiado clásico queda parado
      this.save();
      if (this.guiado) return this.siguiente(pre);
      this.ask((pre ? pre + ' ' : '') + 'Cuéntame la obra a tu manera: por dónde empezamos, las medidas y qué hay que hacer. Yo voy tomando nota y te pregunto lo que falte.',
        [{ label: 'Prefiero que me preguntes tú', value: 'preguntame tu' }]);
    }
    resume() {
      // Volver a entrar en la obra no es «no haber entendido»: se pregunta de nuevo sin contarlo como fallo
      this.g.cPaso = null; this.g.cFails = 0; this.g.cMismo = 0;
      if (this.guiado) return this.siguiente(this.toma.zonas.length ? 'Seguimos.' : '');
      const n = this.toma.zonas.length;
      this.ask(n ? 'Seguimos. Llevo ' + n + ' ' + plural(n, 'zona anotada', 'zonas anotadas') + '. Cuéntame.' : 'Cuéntame la obra: por dónde empezamos y qué hay que hacer.', this.chips());
    }

    /* ---- entrada ---- */
    handle(text, n, input) {
      if (!text) return;
      // Órdenes locales (rápidas, sin IA)
      if (/^(para|parar|stop|basta|calla|callate|silencio|espera|pausa|para de escuchar|deja de escuchar)$/.test(n)) { this.tok++; this.io.pause && this.io.pause(); return; }
      if (/^(repite|repitelo|que has dicho|como dices)$/.test(n) && this.ultima) return this.ask(this.ultima.text, this.ultima.chips);
      if (/^(deshaz|deshacer|anula|atras|vuelve atras|volver atras|vamos atras|borra lo ultimo|quita lo ultimo|me he equivocado)\b/.test(n) && n.split(' ').length <= 6 && !/planta|paredes|medidas|croquis/.test(n)) return this.deshacer();
      if (this.rehacerPlanta(n)) return;
      if (/^(preguntame tu|prefiero que me preguntes tu|pregunta tu|hazme las preguntas)\b/.test(n)) { this.g.cLibre = false; this.save(); return this.siguiente('Vale, te pregunto yo.'); }
      if (/^(te lo cuento yo|te cuento yo|dejame contartelo|modo libre|conversacion libre)\b/.test(n)) { this.g.cLibre = true; this.save(); return this.ask('Vale, cuéntamelo a tu manera; te pregunto solo lo que falte.', this.chips()); }
      if (/^(modo guiado clasico|asistente clasico|sin ia)\b/.test(n)) return this.aGuiado();
      if (this.guiado && this.atajo(text, n) !== false) return;
      if (/^(elegir trabajos|elige trabajos|ver trabajos|pantalla de trabajos|ver los trabajos)\b/.test(n) && this.toma.zonas.length) { this.io.trabajos && this.io.trabajos(true); return this.ask('Aquí tienes los trabajos anotados. Puedes marcar o desmarcar los que quieras y seguir hablando.', this.chips()); }
      const oc = this.ordenesCapitulo(text); if (oc) return this.siguiente(oc, { avanza: true });
      const qn = this.quitarNombradas(text); if (qn) return this.siguiente(qn, { avanza: true });
      if (this.esConsulta(n)) return this.responderConsulta(text, n);
      // Exportar, compartir, correo: los atiende el motor
      if (/\b(exporta|exportar|pdf|excel|bc3|comparte|compartir|correo|envia|enviame)\b/.test(n) && !/\b(hay|tiene|pared|suelo|techo)\b/.test(n)) return false;
      // Respuesta corta a una pregunta de medida que no se ha podido leer: no se manda a la IA (inventaría); se pide otra vez
      const Pq = this.guiado && this.g.cPaso;
      if (Pq && MEDIDA_PASO.test(Pq.campo) && n.split(' ').length <= 6 && !VERBO_TRABAJO.test(n) && (/^(altura|huecosMed|huecoPos|prof)$/.test(Pq.campo) || !(G.numeros(text) || []).length) && !/\b(mal|corrig|cambia|no es|borra)\b/.test(n)) {
        this.g.cFails = (this.g.cFails || 0) + 1;
        return this.ask('No te he entendido «' + text + '». Dime solo el número' + (Pq.campo === 'planta' ? ', o pulsa la pared y escríbelo.' : Pq.campo === 'huecosMed' || Pq.campo === 'huecoPos' ? ', o pulsa la puerta o ventana y escríbelo.' : ', por ejemplo «2,60».'), this.chipsPaso({ campo: Pq.campo, z: this.toma.zonas.find((x) => x.id === Pq.zid) }).concat([{ label: 'Saltar', value: 'saltar' }]));
      }
      if (!this.aiOk()) {
        return this.ask('Para la conversación libre necesito la IA: entra en tu cuenta y comprueba la conexión. Mientras tanto puedo preguntarte yo paso a paso.', [{ label: 'Medición guiada', value: 'modo guiado' }]);
      }
      return this.consultar(text);
    }

    /** «La planta está mal», «volver a empezar la planta», «las medidas están mal»: se borra la planta y se vuelve a pedir. */
    rehacerPlanta(n) {
      if (!(/(planta|paredes|croquis|medidas|recorrido|dibujo)\b.*\b(mal|equivocad|incorrect|corregir|modificar|rehacer|cambiar|repetir|de nuevo)|\b(rehacer|repetir|corregir|modificar|empezar de nuevo|volver a empezar|empezar otra vez|borra)\b.*\b(planta|paredes|croquis|medidas|recorrido)|^(esta mal|estan mal|eso esta mal|no es asi|mal)\b/.test(n))) return false;
      if (/\b(altura|alto|puerta|ventana)\b/.test(n) && !/planta|paredes|croquis/.test(n)) return false;
      const P = this.g.cPaso, zs = this.toma.zonas;
      // «está mal» a secas solo vale justo después de dictar la planta
      if (/^(esta mal|estan mal|eso esta mal|no es asi|mal)\b/.test(n) && !/planta|paredes|croquis|medidas/.test(n) && !(P && P.campo === 'altura')) return false;
      let z = G.buscarZona(this.obra, n) || zs.find((x) => x.id === ((P && P.zid) || this.g.cFoco || this.g.cZona));
      if (!z || !/^(interior|cubierta|piscina)$/.test(z.ambito)) return false;
      if (z.area == null && !(z.tramos || []).length) return false;
      this.snapshot();
      z.area = null; z.perimetro = null; z.tramos = []; delete z.rect; delete z.planta; delete z.croquis; delete z.croquisL; delete z.cqCalc;
      if (z.huecos) z.huecos = z.huecos.filter((h) => !h.cq);
      if (this.obra.plantas) delete this.obra.plantas[norm(z.nombre)];
      this.g.cFoco = z.id; this.g.cPaso = null;
      this.regenerar();
      this.siguiente('Vale, borro la planta ' + (art(z.nombre).startsWith('el ') ? 'del ' + art(z.nombre).slice(3) : 'de ' + art(z.nombre)) + ' y la hacemos de nuevo.');
      return true;
    }
    /* ============ MODO GUIADO CON IA ============
     * La app pregunta paso a paso (como el asistente guiado), pero cada respuesta
     * la interpreta la IA: lo que el usuario diga de más o en desorden se anota
     * igualmente, y la siguiente pregunta se salta lo que ya se sabe.
     */
    /** Siguiente dato que hace falta, por orden: la zona en curso primero. */
    agenda() {
      const zs = this.toma.zonas, g = this.g;
      if (g.cFin) return { campo: 'fin' };
      if (!zs.length) return { campo: 'inicio' };
      const cur = zs.find((z) => z.id === (g.cFoco || g.cZona));
      const orden = (cur ? [cur] : []).concat(zs.filter((z) => z !== cur));
      const sk = (z, c) => z.skip && z.skip[c];
      for (const z of orden) {
        const a = z.ambito;
        const p = (campo) => ({ campo, z });
        if (a === 'interior') {
          // Guiada rápida: estancia → forma y paredes → altura → trabajos; huecos solo si hay que descontarlos
          // Puerta o ventana recién marcada en el croquis: sus medidas se preguntan al momento
          if (z.croquis) { const hq = this.huecoCq(z); if (hq) return p(!hq.an || !hq.al ? 'huecosMed' : 'huecoPos'); }
          // Con croquis, la planta sigue abierta hasta tener todas las paredes (dichas o calculadas y aceptadas)
          if ((z.area == null || (z.croquis && this.paredSiguiente(z) <= z.croquis.paredes.length)) && !sk(z, 'planta')) return p('planta');
          if (!z.altura && !sk(z, 'altura')) return p('altura');
          if (!z.trabajosOk && !sk(z, 'trabajos')) return p('trabajos');
          if (!z.huecosOk && !sk(z, 'huecos') && this.necesitaHuecos(z)) return p('huecos');
          if ((z.huecos || []).some((h) => !h.cq && (!h.an || !h.al)) && this.necesitaHuecos(z) && !sk(z, 'huecosMed')) return p('huecosMed');
        } else if (a === 'fachada') {
          if ((!z.ancho || !z.alto) && !sk(z, 'fachada')) return p('fachada');
          if (!z.huecosOk && !sk(z, 'ventanas')) return p('ventanas');
          if (!z.trabajosOk && !sk(z, 'trabajos')) return p('trabajos');
        } else if (a === 'cubierta') {
          if (!z.tipo && !sk(z, 'cubTipo')) return p('cubTipo');
          if (z.tipo === 'inclinada' ? !(z.faldones || []).length && !sk(z, 'faldones') : z.area == null && !sk(z, 'planta')) return p(z.tipo === 'inclinada' ? 'faldones' : 'planta');
          if (!z.trabajosOk && !sk(z, 'trabajos')) return p('trabajos');
        } else if (a === 'piscina') {
          if (z.area == null && !sk(z, 'planta')) return p('planta');
          if (!z.prof && !sk(z, 'prof')) return p('prof');
          if (!z.trabajosOk && !sk(z, 'trabajos')) return p('trabajos');
        } else if (a === 'fontaneria') {
          if (!z.fOk && !sk(z, 'fon')) return p('fon');
        } else if (a === 'electricidad') {
          if (!z.eOk && !sk(z, 'ele')) return p('ele');
        }
        // Medidas propias de los trabajos anotados en la zona («¿cuántos sumideros?»)
        this.faltan();
        const f = (this._faltan || []).find((x) => x.z === z && x.preg && !sk(z, 'med:' + x.preg));
        if (f) return { campo: 'med', z, preg: f.preg };
      }
      return { campo: 'mas' };
    }
    textoPaso(a) {
      const z = a.z, A = z ? art(z.nombre) : '', breve = this.io.breve && this.io.breve();
      const de = z ? (A.startsWith('el ') ? 'del ' + A.slice(3) : 'de ' + A) : '';
      switch (a.campo) {
        case 'inicio': return '¿En qué estancia estás?';
        case 'planta': if (z.ambito === 'interior') {
          if (!z.croquis) return 'Dibuja la forma con el dedo, o dime «4 por 3».';
          const k = z.cqSel || this.paredSiguiente(z), pr = this.propuesta(z);
          if (pr && pr.calculadas.includes(k)) return 'Pared ' + k + ': me sale ' + fmt(pr.largos[k - 1]) + '. Dímela o di «vale».';
          return k === 1 ? 'Dime las paredes en orden: pared 1…' : 'Pared ' + k + '.';
        }
          return z.ambito === 'piscina' ? '¿Qué medidas interiores tiene ' + A + '? Largo por ancho.' : breve ? '¿Medidas ' + de + '?' : '¿Qué medidas tiene ' + A + '? Largo por ancho, o pared a pared con los giros.';
        case 'altura': return '¿Altura?';
        case 'huecos': return z.croquis ? '¿Puertas y ventanas? Márcalas en el croquis, dímelas con medidas, o «ninguna».' : '¿Puertas y ventanas para descontar? Con medidas, o «ninguna».';
        case 'huecoPos': { const h = this.huecoCq(z), np = z.croquis ? z.croquis.paredes.length : 4; return '¿A qué distancia está la ' + h.tipo + ' de la esquina con la pared ' + (h.pared === 1 ? np : h.pared - 1) + '?'; }
        case 'huecosMed': { const h = (z.croquis && this.huecoCq(z)) || (z.huecos || []).find((x) => !x.an || !x.al); if (h.cq) return '¿Medidas de la ' + h.tipo + ' de la pared ' + h.pared + '? ' + (h.tipo === 'puerta' ? 'Ancho, y alto si no es la normal.' : 'Ancho por alto.'); return '¿Qué medidas tiene la ' + (h.bal ? 'balconera' : h.tipo) + ' ' + de + '?'; }
        case 'trabajos': return '¿Qué trabajos hay que hacer?';
        case 'fachada': return '¿Qué ancho y qué alto tiene ' + A + '?';
        case 'ventanas': return '¿Qué ventanas tiene ' + A + '? Dime cuántas de cada tipo y sus medidas, o «ninguna».';
        case 'cubTipo': return '¿' + cap(A) + ' es plana o inclinada?';
        case 'faldones': return 'Dime los faldones ' + de + ': ancho por largo de cada uno, medidos en planta.';
        case 'prof': return '¿Qué profundidad tiene ' + A + '? Si varía, la menor y la mayor.';
        case 'fon': return '¿Qué aparatos lleva ' + A + '? Inodoro, lavabo, ducha o bañera, fregadero, lavadora…';
        case 'ele': return '¿Cuántos puntos de luz y enchufes lleva ' + A + '? O dime «según normativa».';
        case 'med': return a.preg;
        case 'mas': return '¿Siguiente estancia? Dime cuál, o «genera las mediciones».';
        default: return '';
      }
    }
    chipsPaso(a) {
      const C = (xs) => xs.map((x) => (typeof x === 'string' ? { label: x, value: x } : x));
      switch (a.campo) {
        case 'inicio': case 'nueva': return C(['Salón', 'Cocina', 'Baño', 'Dormitorio', 'Pasillo', 'Terraza', 'Fachada', 'Cubierta']);
        case 'planta': { const z = a.z; if (!z || z.ambito !== 'interior') return []; if (!z.croquis) return C([{ label: 'Rectangular', value: 'rectangular' }]); const pr = this.propuesta(z), k = z.cqSel || this.paredSiguiente(z); return pr && pr.calculadas.includes(k) ? C([{ label: 'Vale, ' + fmt(pr.largos[k - 1]), value: 'vale' }]) : []; }
        case 'huecos': return a.z && a.z.croquis && (a.z.croquis.huecos || []).length ? C([{ label: 'Ya están marcadas', value: 'ya estan' }]) : C(['Ninguna']);
        case 'huecoPos': return C([{ label: 'Centrada', value: 'centrada' }, { label: 'No sé', value: 'no se' }]);
        case 'ventanas': return C([{ label: 'Ninguna', value: 'ninguna' }]);
        case 'trabajos': return C([{ label: 'Nada', value: 'nada' }, { label: 'Lo elijo en pantalla', value: 'lo elijo en pantalla' }]);
        case 'cubTipo': return C(['Plana', 'Inclinada']);
        case 'ele': return C([{ label: 'Según normativa', value: 'según normativa' }]);
        case 'mas': return C(['Salón', 'Cocina', 'Baño', 'Dormitorio', { label: 'Generar mediciones', value: 'genera las mediciones' }]);
        default: return [];
      }
    }
    /** Visita grabada: aplica de una vez todo lo que la IA ha sacado de la transcripción. */
    aplicarVisita(out, transcripcion) {
      out = out || {};
      const g = this.g;
      this.snapshot();
      this.obra.modo = 'conversa'; if (!this.obra.ambito) this.obra.ambito = 'conversa';
      g.cLibre = false; g.cFin = false; g.cPaso = null; g.fin = true;
      // Sin las comprobaciones pensadas para una sola frase (recorridos, alturas…): la IA ya ha leído todo el texto
      this.textoN = norm(transcripcion || ''); this.textoOrig = ''; this.nums = [];
      this.textoLargo = true; // la visita entera, no una respuesta corta
      let nz = 0, nt = 0;
      (out.zonas || []).slice(0, 60).forEach((zr) => { try { this.aplicarZona(zr); nz++; } catch (e) { /* zona mal formada */ } });
      (out.trabajos || []).slice(0, 120).forEach((tr) => {
        try {
          if (this.trabajoFontaneria(tr)) return;
          const r = this.aplicarTrabajo(tr);
          if (r && !r.quitado) { nt++; (r.zonas || []).forEach((z) => { z.trabajosOk = true; }); }
        } catch (e) { /* trabajo mal formado */ }
      });
      if (ok(out.contenedores)) { g.contenedores = Math.round(out.contenedores); g.contenedoresOk = true; }
      if (ok(out.seguridad_pct) && out.seguridad_pct < 20) g.sysPct = out.seguridad_pct;
      this.textoN = ''; this.textoLargo = false;
      g.cFoco = (this.toma.zonas[0] || {}).id;
      this.regenerar();
      const zs = this.toma.zonas.filter((z) => z.ambito === 'interior').length;
      return { zonas: nz, estancias: zs, trabajos: nt, partidas: this.obra.partidas.length, mensaje: (out.mensaje || '').trim() };
    }
    /** Nota de corrección grabada tras revisar las mediciones: se aplican solo los cambios. */
    aplicarCorreccion(out, texto) {
      this.textoLargo = true;
      try {
        this.obra.modo = 'conversa'; this.g.cLibre = false; this.g.cFin = false; this.g.cPaso = null;
        // Las partidas que se nombran por su número se quitan aquí mismo (la IA no siempre sabe qué número es cada una)
        (String(texto || '').split(/(?<=[.;!?])\s+|\n+/)).forEach((fr) => { const q = this.ordenesCapitulo(fr) || this.quitarNombradas(fr); if (q) this._quitadasNota = (this._quitadasNota ? this._quitadasNota + ' ' : '') + q; });
        const nota = this._quitadasNota || ''; this._quitadasNota = '';
        const r = this.aplicar(out, texto);
        if (nota && this.io && this.io.note) this.io.note(nota);
        return r;
      }
      finally { this.textoLargo = false; }
    }
    /** Pregunta lo siguiente que falta (o genera, si se ha pedido terminar). */
    siguiente(pre, opt) {
      const g = this.g;
      const avanza = !!(opt && opt.avanza); // la respuesta aportó datos (no cuenta como fallo aunque se repita la pregunta)
      let a = this.agenda();
      if (a.campo === 'fin') {
        this.faltan();
        const f = (this._faltan || []).find((x) => (x.z ? !(x.z.skip && x.z.skip['med:' + preguntaDe(x)]) : !(g.skipMed || {})[x.preg]));
        if (f) a = { campo: 'med', z: f.z, preg: preguntaDe(f), mt: !!(f.w && f.w.regla === 'preguntar') };
        else return this.terminar(pre);
      }
      const k = a.campo + '|' + (a.z ? a.z.id : '');
      const repe = g.cPaso && g.cPaso.k === k && !avanza;
      g.cFails = repe ? (g.cFails || 0) + 1 : 0;
      // Nunca atascarse: la misma pregunta tres veces seguidas (aunque se hayan anotado otras cosas) se deja pendiente
      const qk = k + '|' + (a.preg || '');
      g.cMismo = g.cPaso && g.cPaso.qk === qk && a.z !== undefined && (a.campo === 'med' || !avanza) ? (g.cMismo || 0) + 1 : 0;
      if (g.cMismo >= 3) {
        if (a.z) a.z.skip = Object.assign({}, a.z.skip, { [a.campo === 'med' ? 'med:' + a.preg : a.campo]: true });
        else if (a.preg) g.skipMed = Object.assign({}, g.skipMed, { [a.preg]: true });
        g.cPaso = null; g.cMismo = 0; this.save();
        return this.siguiente((pre ? pre + ' ' : '') + 'Esto lo dejo pendiente para que lo completes a mano y seguimos.');
      }
      let q = this.textoPaso(a);
      const chips = this.chipsPaso(a);
      if (repe && g.cFails >= 1 && a.z) {
        q = (g.cFails === 1 ? 'No me ha quedado claro. ' : 'Sigo sin tenerlo. ') + q;
        chips.push({ label: 'Saltar', value: 'saltar' });
        if (g.cFails >= 3) { // nunca atascarse: se salta y se sigue
          a.z.skip = Object.assign({}, a.z.skip, { [a.campo === 'med' ? 'med:' + a.preg : a.campo]: true });
          g.cPaso = null; this.save();
          return this.siguiente((pre ? pre + ' ' : '') + 'Lo dejo pendiente y seguimos.');
        }
      }
      g.cPaso = { k, qk, campo: a.campo, zid: a.z ? a.z.id : '', texto: q, preg: a.preg || '', mt: !!a.mt };
      if (a.z) { g.cZona = a.z.id; g.cFoco = a.z.id; }
      this.save();
      const t = (pre ? pre + ' ' : '') + q;
      const vp = opt && opt.vozPre != null ? opt.vozPre : pre;
      return this.ask(t, chips.concat(this.toma.zonas.length && a.campo !== 'mas' ? [{ label: 'Generar mediciones', value: 'genera las mediciones' }] : []), { voz: (vp ? vp + ' ' : '') + q });
    }
    terminar(pre) {
      const g = this.g;
      g.cFin = false; g.cPaso = null;
      this.regenerar();
      const n = this.obra.partidas.length;
      return this.ask((pre ? pre + ' ' : '') + 'Mediciones generadas: ' + n + ' ' + plural(n, 'partida') + '. Revísalas en pantalla, exporta el PDF o dime qué más medimos.',
        [{ label: 'Exportar PDF', value: 'exporta el pdf' }, { label: 'Compartir archivos', value: 'compartir los archivos' }, { label: 'Ver trabajos', value: 'ver trabajos' }, { label: 'Medir algo más', value: 'medir algo mas' }]);
    }
    /* ---- Guiada rápida con croquis ---- */
    /** ¿Hace falta preguntar puertas y ventanas? Solo si hay un trabajo de paredes/rodapié en la estancia que las descuente. */
    necesitaHuecos(z) {
      const sel = G.seleccion(this.obra);
      return G.trabajosPara(this.obra).some((w) => /^(paredes|rodapie)$/.test(w.regla) && sel[w.id] && sel[w.id].on && (sel[w.id].zonas || []).includes(z.id) && (!G.descuenta || G.descuenta(z, this.obra, Object.assign({}, w, sel[w.id]))));
    }
    /** Nº de la siguiente pared sin medida (1…). */
    paredSiguiente(z) {
      const n = z.croquis ? z.croquis.paredes.length : 0, L = z.croquisL || [];
      for (let i = 0; i < n; i++) if (!(L[i] > 0)) return i + 1;
      return n + 1;
    }
    /** Palabras con significado en la frase (sin números, medidas, muletillas ni nombres de estancia). */
    palabrasConSentido(text) {
      const zn = new Set(this.toma.zonas.flatMap((z) => norm(z.nombre).split(' ')));
      const VAC = /^(pues|vale|bueno|entonces|vamos|tiene|tienen|mide|miden|metros?|altura|alto|ancho|largo|pared|paredes|esta|este|estos|estas|eso|esto|aqui|ahi|alli|creo|unos|unas|mas|menos|aproximadamente|espera|digo|perdon|mejor|tambien|todo|toda|hasta|ahora|donde|cuanto|cuantos)$/;
      return norm(text || '').replace(NUM_PAL, ' ').split(/\W+/).filter((w) => w.length >= 4 && !VAC.test(w) && !zn.has(w) && !/\d/.test(w)).length;
    }
    /** Puerta o ventana del croquis que falta por medir (la recién marcada o pulsada, primero). */
    huecoCq(z) {
      const hs = (z.huecos || []).filter((h) => h.cq && !h.omitir), falta = (h) => !h.an || !h.al || h.dist == null;
      return hs.find((h) => h.cq === z.cqHueco && falta(h)) || hs.find((h) => !h.an || !h.al) || hs.find((h) => h.an && h.dist == null) || null;
    }
    /** Paredes que se pueden calcular por cierre con las dichas: { largos, calculadas, descuadre } o null. */
    propuesta(z) {
      if (!z.croquis || !Q) return null;
      const L = z.croquisL || [], n = z.croquis.paredes.length;
      if (L.filter((x) => x > 0).length < n - 2) return null;
      const c = Q.completar(z.croquis, L);
      return c && c.calculadas.length ? c : null;
    }
    /** Forma dibujada (o plantilla): se guarda y se piden las paredes. */
    ponerCroquis(zid, forma) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z || !forma) return false;
      this.snapshot();
      z.croquis = { vertices: forma.vertices, paredes: forma.paredes, huecos: [] }; z.croquisL = [];
      z.huecos = (z.huecos || []).filter((h) => !h.cq);
      z.area = null; z.perimetro = null; z.tramos = []; delete z.rect; delete z.planta;
      delete (z.skip || {}).planta;
      this.g.cPaso = null; this.save();
      const n = forma.paredes.length;
      return this.siguiente(n + ' paredes.');
    }
    /** «Volver a dibujar»: se borra la forma y las medidas de las paredes. */
    quitarCroquis(zid) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z) return;
      this.snapshot();
      z.area = null; z.perimetro = null; z.tramos = []; delete z.rect; delete z.planta; delete z.croquis; delete z.croquisL; delete z.cqCalc; delete z.cqSel;
      z.huecos = (z.huecos || []).filter((h) => !h.cq);
      if (this.obra.plantas) delete this.obra.plantas[norm(z.nombre)];
      if (z.skip) delete z.skip.planta;
      this.g.cFoco = z.id; this.g.cPaso = null; this.regenerar();
      return this.siguiente('Vale, dibújala de nuevo.');
    }
    /** Puerta o ventana garabateada sobre una pared del croquis (pulsar otra vez la quita). */
    croquisHueco(zid, h) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z || !z.croquis) return;
      const hs = z.croquis.huecos = z.croquis.huecos || [];
      const ya = hs.findIndex((x) => x.pared === h.pared && Math.abs(x.t - h.t) < 0.12);
      if (ya >= 0) { const id = hs[ya].id; hs.splice(ya, 1); z.huecos = (z.huecos || []).filter((x) => x.cq !== id); }
      else {
        const id = 'h' + Date.now().toString(36) + hs.length;
        hs.push({ id, pared: h.pared, t: Math.round(h.t * 100) / 100, tipo: h.tipo });
        (z.huecos = z.huecos || []).push({ tipo: h.tipo, uds: 1, an: null, al: null, cq: id, pared: h.pared });
        z.huecosOk = true; z.cqHueco = id;
      }
      this.g.cFoco = z.id; this.g.cPaso = null; this.save();
      return this.siguiente(ya >= 0 ? 'Quitada.' : '');
    }
    /** Medida escrita a mano en la casilla de una pared. */
    paredManual(zid, k, v) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z || !z.croquis || !(v > 0)) return;
      this.io.user && this.io.user('Pared ' + k + ': ' + fmt(v));
      return this.medirParedes(z, [[k - 1, v]]);
    }
    /** Medidas escritas a mano de una puerta o ventana del croquis (la distancia a la esquina es opcional). */
    huecoManual(zid, id, d) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z) return;
      const h = (z.huecos || []).find((x) => x.cq === id); if (!h || !(d.an > 0)) return;
      this.snapshot();
      h.an = d.an; h.al = d.al > 0 ? d.al : h.al || (h.tipo === 'puerta' ? 2.03 : null);
      if (!h.al) return this.ask('Falta el alto de la ventana.', []);
      h.dist = typeof d.dist === 'number' && d.dist >= 0 ? d.dist : (typeof h.dist === 'number' ? h.dist : -2); delete h.omitir; delete z.cqHueco;
      this.io.user && this.io.user(cap(h.tipo) + ': ' + fmt(h.an) + ' × ' + fmt(h.al) + (h.dist >= 0 ? ', a ' + fmt(h.dist) + ' de la esquina' : ''));
      this.regenerar(); this.g.cPaso = null;
      return this.siguiente(cap(h.tipo) + ' de ' + fmt(h.an) + ' por ' + fmt(h.al) + (h.dist >= 0 ? ', a ' + fmt(h.dist) + ' de la esquina' : '') + '.', { avanza: true });
    }
    /** Pulsar una puerta o ventana ya marcada: se vuelven a pedir sus medidas. */
    elegirHueco(zid, id) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z) return;
      const h = (z.huecos || []).find((x) => x.cq === id); if (!h) return;
      this.snapshot(); h.an = null; h.al = null; delete h.dist; delete h.omitir; z.cqHueco = id;
      this.g.cFoco = z.id; this.g.cPaso = null; this.save();
      return this.siguiente('');
    }
    /** «Cocina», «estoy en el baño», «dormitorio 2», «la fachada»: crea la estancia y pregunta su forma. */
    estanciaDicha(n) {
      const s = n.replace(/^(estoy en|estamos en|ahora|vamos (a|con)|empezamos (por|con)|seguimos (por|con)|pues|en)\s+/, '').replace(/^(el|la|los|las|un|una)\s+/, '').trim();
      if (s.split(' ').length > 4) return null;
      const EXT = /^(fachada|cubierta|tejado|piscina)\b/;
      const INT = /^(salon|cocina|bano|aseo|dormitorio|habitacion|cuarto|pasillo|distribuidor|recibidor|entrada|hall|terraza|balcon|comedor|salon comedor|despacho|estudio|lavadero|lavanderia|trastero|garaje|vestidor|galeria|sala|salita|porche|buhardilla|sotano|atico|almacen|local|oficina|tienda|escalera|zona de dia|zona de noche|dormitorio principal|suite)\b/;
      if (!INT.test(s) && !EXT.test(s)) return null;
      const amb = /^piscina/.test(s) ? 'piscina' : /^(cubierta|tejado)/.test(s) ? 'cubierta' : /^fachada/.test(s) ? 'fachada' : 'interior';
      let nom = amb === 'interior' ? estanciaName(s) : cap(s);
      const zs = this.toma.zonas, igual = (x) => x.ambito === amb && norm(x.nombre) === norm(nom);
      const ya = zs.find(igual);
      if (ya && (ya.area != null || ya.altura || ya.trabajosOk || ya.croquis)) { // ya medida: es otra («dormitorio» → «Dormitorio 2»)
        if (/\d$/.test(nom)) { this.g.cFoco = ya.id; this.g.cPaso = null; this.save(); this.siguiente('Volvemos a ' + art(ya.nombre) + '.'); return true; }
        let k = 2; while (zs.some((x) => x.ambito === amb && norm(x.nombre) === norm(nom + ' ' + k))) k++;
        nom = nom + ' ' + k;
      }
      this.snapshot();
      const r = this.aplicarZona({ ref: '', ambito: amb, nombre: nom, tramos: [], huecos: [], faldones: [], equipos: [] });
      const z = r && r.z; if (!z) return null;
      this.g.cFin = false; this.g.cFoco = z.id; this.g.cZona = z.id; this.g.cPaso = null; this.save();
      this.siguiente(z.nombre + '.', { avanza: true }); return true;
    }
    /** Pulsar el número de una pared: la siguiente medida dictada es para ella. */
    elegirPared(zid, k) {
      const z = this.toma.zonas.find((x) => x.id === zid); if (!z || !z.croquis) return;
      z.cqSel = k; this.g.cFoco = z.id;
      this.g.cPaso = { k: 'planta|' + z.id, qk: 'planta|' + z.id + '|p' + k, campo: 'planta', zid: z.id, texto: 'Pared ' + k + '.', preg: '' };
      this.save();
      return this.ask('Pared ' + k + '.', [], { voz: 'Pared ' + k + '.' });
    }
    /** Medidas de paredes dichas: se apuntan y, si ya cierra la forma, se calcula la planta. */
    medirParedes(z, pares) {
      this.snapshot();
      const L = z.croquisL = (z.croquisL || []).slice(), n = z.croquis.paredes.length;
      const dichas = [];
      pares.forEach(([i, v]) => { if (i >= 0 && i < n && v >= 0.2 && v <= 60) { L[i] = v; dichas.push(i + 1); } });
      delete z.cqSel;
      if (!dichas.length) return null;
      // si se corrige una pared, las que se aceptaron calculadas se vuelven a calcular
      (z.cqCalc || []).forEach((k) => { if (!dichas.includes(k)) L[k - 1] = null; });
      z.cqCalc = [];
      const eco = cap(dichas.map((k) => 'pared ' + k + ', ' + fmt(L[k - 1])).join('; ')) + '.';
      if (L.filter((x) => x > 0).length === n && dichas.length) return this.cerrarPlanta(z, eco);
      // Rectángulo: con dos paredes ya está (las opuestas son iguales); con más paredes se pregunta, por si hay pilares
      if (n === 4 && this.propuesta(z)) { const pr = this.propuesta(z); z.croquisL = pr.largos; z.cqCalc = pr.calculadas; return this.cerrarPlanta(z, eco); }
      this.save(); return this.siguiente(eco, { avanza: true });
    }
    /** Todas las paredes (dichas o calculadas aceptadas): se calcula la planta. */
    cerrarPlanta(z, eco) {
      const L = z.croquisL, comp = Q.completar(z.croquis, L) || { largos: L, calculadas: [], descuadre: 0 };
      const c = [], to = this.textoOrig; this.textoOrig = '';
      this.planta(z, { tramos: Q.tramos(z.croquis, L) }, c);
      this.textoOrig = to;
      this.regenerar();
      let msg = (eco ? eco + ' ' : '') + fmt(z.area) + ' metros cuadrados.';
      if (comp.descuadre > 0.05) msg += ' Ojo: las paredes no cierran por ' + fmt(comp.descuadre) + ' metros; revisa alguna.';
      return this.siguiente(msg, { avanza: true });
    }
    /** «Vale» a las paredes calculadas. */
    aceptarPropuesta(z) {
      const pr = this.propuesta(z); if (!pr) return null;
      this.snapshot(); z.croquisL = pr.largos; z.cqCalc = pr.calculadas; delete z.cqSel;
      return this.cerrarPlanta(z, 'Vale: ' + pr.calculadas.map((k) => 'pared ' + k + ', ' + fmt(pr.largos[k - 1])).join('; ') + '.');
    }
    /** «pared 1 cuatro veinte, pared 2 tres», o solo los números en orden. Devuelve [[índice, metros]…] o null. */
    paredesDichas(text, z) {
      const t = norm(text).replace(/\bparedes\b/g, 'pared').replace(/\s+metros?\s+(?=(con|y)\s)/g, ' '); // «cuatro metros con veinte» = 4,20
      const nv = (x) => (x >= 20 ? round2(x / 100) : x);
      if (restoNoNumerico(t, /\b(pared|la|el|de|mide|son|es|luego|despues|otra|numero|la siguiente|siguiente)\b/g).length > 2) return null;
      const out = [], trozos = t.split(/\bpared\b/);
      let k = (z.cqSel > 0 ? z.cqSel : this.paredSiguiente(z)) - 1;
      trozos.forEach((tr, i) => {
        let s = tr.replace(/^[\s,.:]+/, '');
        if (i > 0) {
          const m = s.match(/^(\d{1,2}|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b/);
          if (!m) return;
          const W2 = { uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
          k = (W2[m[1]] || +m[1]) - 1; s = s.slice(m[0].length);
        }
        (G.numeros(s) || []).filter((x) => x > 0).forEach((v) => { out.push([k, nv(v)]); k++; });
      });
      return out.length ? out : null;
    }
    /** Respuestas simples a la pregunta en curso: sin esperar a la IA. */
    atajo(text, n) {
      const g = this.g, P = g.cPaso, z = P && P.zid ? this.toma.zonas.find((x) => x.id === P.zid) : null;
      const corta = n.split(' ').length <= 6;
      // Negativa completa («no», «no hay», «ninguna»): «no lo estás poniendo bien» NO es una negativa
      const NEG = /^(no|ninguna|ninguno|nada|no hay|no tiene|no lleva|sin huecos|ni puertas ni ventanas|nada mas|ninguna mas|no hay ninguna|no hay ninguno|no hay nada|no tiene ninguna|no tiene ninguno)$/;
      // «Siguiente estancia»: lo que falte de esta queda pendiente y se pasa a otra
      if (/^(siguiente (estancia|habitacion|zona)|otra (estancia|habitacion)|pasamos a otra|vamos a otra( estancia| habitacion)?|nueva estancia|medir otra|medir algo mas|seguimos midiendo)$/.test(n)) {
        const zc = this.toma.zonas.find((x) => x.id === (g.cFoco || g.cZona));
        if (zc) zc.skip = Object.assign({}, zc.skip, { planta: true, altura: true, trabajos: true, huecos: true, huecosMed: true });
        g.cFin = false; g.cPaso = { k: 'nueva', campo: 'nueva', texto: '¿En qué estancia estás?' }; this.save();
        return this.ask('¿En qué estancia estás?', this.chipsPaso({ campo: 'inicio' }));
      }
      // «Pared 5, dos diez» vale en cualquier momento mientras hay croquis (corregir o completar las caras de un pilar)
      const zq = z || this.toma.zonas.find((x) => x.id === (g.cFoco || g.cZona));
      if (zq && zq.croquis && /^(y |la |en la )?pared(es)? (\d|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)/.test(n)) { const pr = this.paredesDichas(text, zq); if (pr) { const r = this.medirParedes(zq, pr); if (r !== null) return true; } }
      if (z && P.campo === 'planta' && z.croquis && /^(vale|si|ok|correcto|bien|esa|eso|perfecto|de acuerdo|calculala|calculalas|calcula)( es)?$/.test(n) && this.propuesta(z)) { this.aceptarPropuesta(z); return true; }
      // Nombre de estancia como respuesta a «¿En qué estancia estás?»: se crea al momento, sin IA
      if (P && /^(inicio|nueva|mas)$/.test(P.campo) && this.estanciaDicha(n)) return true;
      if (z && P.campo === 'planta' && z.ambito === 'interior') {
        if (/^(es )?(rectangular|rectangulo|cuadrad[ao]|normal|un rectangulo|forma normal)$/.test(n)) return this.ponerCroquis(z.id, Q.rectangulo());
        if (z.croquis && !/\bpor\b|\bx\b/.test(n)) { const pr = this.paredesDichas(text, z); if (pr) { const r = this.medirParedes(z, pr); if (r !== null) return r; } }
      }
      if (z && P.campo === 'huecos' && z.croquis && (z.croquis.huecos || []).length && /^(ya esta|ya estan|ya|listo|hecho|vale|ok|esas|esos|eso es todo|ya las he marcado|ya los he marcado|marcadas|siguiente)$/.test(n)) { z.huecosOk = true; this.save(); this.siguiente(''); return true; }
      if (z && P.campo === 'huecoPos') {
        const h = this.huecoCq(z), v = medidasDichas(text);
        if (h && (NEG.test(n) || /^(no se|en medio|centrad[ao]|saltar|luego)$/.test(n))) { h.dist = /medio|centrad/.test(n) ? -1 : -2; delete z.cqHueco; this.save(); this.siguiente(''); return true; }
        if (h && v && v.length === 1) { this.snapshot(); h.dist = v[0]; delete z.cqHueco; this.save(); this.siguiente('A ' + fmt(v[0]) + ' de la esquina.', { avanza: true }); return true; }
      }
      if (z && P.campo === 'huecosMed') {
        const v = medidasDichas(text.replace(/(\d{1,2})-(\d{2})\b/g, '$1,$2').replace(/\b(la|el|las|los|ventanas?|puertas?|balconeras?|del? (salon|cocina|bano|dormitorio)\w*)\b/gi, ' ')), h = (z.croquis && this.huecoCq(z)) || (z.huecos || []).find((x) => !x.an || !x.al);
        if (h && v) {
          this.snapshot();
          if (v.length >= 2) { if (h.tipo === 'puerta') { h.an = Math.min(v[0], v[1]); h.al = Math.max(v[0], v[1]); } else { h.an = v[0]; h.al = v[1]; } } else if (h.tipo === 'puerta') h.an = v[0]; else return this.ask('Dime ancho por alto, por ejemplo «1,20 por 1,10».', [{ label: 'Saltar', value: 'saltar' }]);
          if (!h.al && h.tipo === 'puerta') h.al = 2.03;
          this.regenerar(); this.siguiente(cap(h.tipo) + ' de ' + fmt(h.an) + ' por ' + fmt(h.al) + '.', { avanza: true }); return true;
        }
      }
      if (/^(saltar|salta|siguiente|pasa|no lo se|no se|luego te lo digo|despues|siguiente (partida|pregunta|paso)|pasa a la siguiente|vamos a la siguiente|otra pregunta)$/.test(n) && P) {
        const hq = z && z.croquis && /^(huecosMed|huecoPos)$/.test(P.campo) ? this.huecoCq(z) : null;
        if (hq) { hq.omitir = true; delete z.cqHueco; g.cPaso = null; this.save(); return this.siguiente('Vale, lo dejo pendiente.'); }
        if (z) z.skip = Object.assign({}, z.skip, { [P.campo === 'med' ? 'med:' + P.preg : P.campo]: true });
        else if (P.preg) g.skipMed = Object.assign({}, g.skipMed, { [P.preg]: true });
        g.cPaso = null; this.save(); return this.siguiente('Vale, lo dejo pendiente.');
      }
      if (/^(genera|generar|general|terminar|termina|terminamos|ya esta|eso es todo|saca las mediciones|vamos a sacar|acabamos|finaliza)\b|genera(r)? (las )?mediciones/.test(n) && n.split(' ').length <= 8) {
        // Si ya se estaba terminando y lo vuelve a pedir, se genera con lo que haya
        if (g.cFin || (P && P.campo === 'med')) { if (z && P) z.skip = Object.assign({}, z.skip, { ['med:' + P.preg]: true }); return this.terminar('Genero con lo que tengo; lo que falte lo puedes completar después.'); }
        this.snapshot(); g.cFin = true; return this.siguiente();
      }
      if (P && P.campo === 'inicio' && /^(una |la |un |el )?(vivienda|piso|casa|reforma( integral)?|chalet|apartamento|toda la casa|todo el piso)$/.test(n)) {
        this.g.cTipo = 'vivienda'; g.cPaso = { k: 'nueva', campo: 'nueva', texto: '¿Por qué estancia empezamos?' }; this.save();
        return this.ask('Perfecto, una vivienda. ¿Por qué estancia empezamos?', this.chipsPaso({ campo: 'inicio' }));
      }
      if (!P || (!corta && !(P.campo === 'med' && medidasDichas(text)))) return false;
      let nums = (G.numeros ? G.numeros(text) : []);
      const md1 = (P.campo === 'altura' || P.campo === 'prof') ? medidasDichas(text.replace(/\b(mas o menos|más o menos|aproximadamente|unos|unas|o asi|o así)\b/gi, ' ')) : null;
      if (md1 && md1.length === 1) nums = md1;
      if (z && (P.campo === 'altura' || P.campo === 'prof') && nums.length === 1 && !/[a-z]{4,}/.test(n.replace(/\b(metros?|de|alto|altura|son|es|tiene|pues|unos|unas|y|medio|con|centimetros|profundidad)\b/g, '').replace(/\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien)\b/g, ''))) {
        this.snapshot();
        let v = nums[0]; if (v >= 5) v = round2(v / 100);
        if (P.campo === 'altura') { if (!(v > 1.5 && v < 15)) return false; z.altura = v; this.regenerar(); return this.siguiente(z.nombre + ': altura ' + fmt(v) + '.', { avanza: true }); }
        z.pmin = z.pmax = z.prof = v; this.regenerar(); return this.siguiente('Profundidad ' + fmt(v) + '.', { avanza: true });
      }
      if (z && P.campo === 'planta') {
        const w = G.parseWalk(text);
        if (w && w.rect && !/[a-z]{4,}/.test(n.replace(/\b(por|x|metros?|de|con|mide|son|es|y|medio|rectangular|cuadrad[oa])\b/g, '').replace(/\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)\b/g, ''))) {
          this.snapshot(); const c = []; this.planta(z, { largo: w.rect[0], ancho: w.rect[1], tramos: [] }, c);
          if (z.ambito === 'interior' && z.rect && Q && (!z.croquis || z.croquis.paredes.length === 4)) { z.croquis = Object.assign(Q.rectangulo(), { huecos: (z.croquis && z.croquis.huecos) || [] }); z.croquisL = [z.rect[0], z.rect[1], z.rect[0], z.rect[1]]; }
          this.regenerar(); this.io.croquis && this.io.croquis(z);
          if (this.sketch && this.sketch.planta && this.io.sketch) this.io.sketch(plantaSVG(this.sketch.planta), 'Planta ' + this.sketch.nombre);
          return this.siguiente(z.nombre + ': ' + c.join(', ') + '.', { avanza: true });
        }
      }
      if (z && /^(huecos|ventanas)$/.test(P.campo) && NEG.test(n)) { this.snapshot(); z.huecosOk = true; if (z.ambito === 'interior') z.huecos = []; else z.ventanas = []; this.save(); return this.siguiente('Sin huecos.'); }
      if (z && P.campo === 'trabajos' && (NEG.test(n) || /pantalla|luego lo elijo|despues lo elijo/.test(n))) {
        this.snapshot(); z.trabajosOk = true; this.save();
        if (/pantalla/.test(n)) { this.io.trabajos && this.io.trabajos(true); return this.siguiente('Te los dejo en pantalla para que los marques.'); }
        return this.siguiente('');
      }
      if (!z && P.campo === 'med' && P.preg && NEG.test(n)) { // «¿Dónde va el tabique…?» — «no hay»
        this.snapshot(); this.faltan(); const f = (this._faltan || []).find((x) => x.donde && x.preg === P.preg);
        if (f) { const s = G.seleccion(this.obra)[f.w.id]; if (s) { s.on = false; delete s.donde; } }
        g.skipMed = Object.assign({}, g.skipMed, { [P.preg]: true }); this.regenerar(); return this.siguiente('Vale, no hay.', { avanza: true });
      }
      if (z && P.campo === 'med' && !NEG.test(n)) {
        this.faltan();
        const f = (this._faltan || []).find((x) => x.z === z && x.w && x.w.regla === 'preguntar' && (x.preg === P.preg || preguntaDe(x) === P.preg));
        const v = f ? medidasDichas(text) : null;
        if (f && v) {
          const u = f.w.u, L = { com: '', uds: 1, l: null, a: null, h: null };
          if (u === 'm2') { if (v.length < 2) return this.ask('Me falta una medida. Dime el largo y el alto, por ejemplo «3,20 por 2,50».', [{ label: 'Saltar', value: 'saltar' }]); L.l = v[0]; L.h = v[1]; }
          else if (u === 'm3') { if (v.length < 3) return this.ask('Dime largo, alto y espesor, por ejemplo «3 por 2,50 por 0,15».', [{ label: 'Saltar', value: 'saltar' }]); L.l = v[0]; L.h = v[1]; L.a = v[2]; }
          else if (u === 'ud') L.uds = v[0]; else L.l = v[0];
          this.snapshot(); g.resp = g.resp || {}; g.resp[f.w.id + '|' + z.id] = [L]; this.regenerar();
          return this.siguiente('Anotado en ' + art(z.nombre) + ': ' + [L.l, L.h, L.a].filter((x) => x != null).map((x) => fmt(x)).join(' por ') + (u === 'ud' ? fmt(L.uds) + ' ' + plural(L.uds, 'unidad', 'unidades') : '') + '.', { avanza: true });
        }
      }
      if (z && P.campo === 'med' && NEG.test(n)) {
        this.snapshot(); this.faltan();
        const f = (this._faltan || []).find((x) => x.z === z && (x.preg === P.preg || preguntaDe(x) === P.preg));
        if (f && f.w) { g.resp = g.resp || {}; g.resp[f.w.id + '|' + z.id] = []; } // contestado: no hay
        z.skip = Object.assign({}, z.skip, { ['med:' + P.preg]: true });
        this.regenerar(); return this.siguiente('Vale, no hay.', { avanza: true });
      }
      if (P.campo === 'mas' && NEG.test(n)) { this.snapshot(); g.cFin = true; return this.siguiente(); }
      if (z && P.campo === 'ele' && /(normativa|reglamento|minimo|lo normal)/.test(n)) return false; // lo resuelve la IA con segun_norma
      return false;
    }
    /** Tras aplicar la respuesta: lo preguntado queda contestado si la respuesta lo cubre. */
    marcarPaso(out, text) {
      const g = this.g, P = g.cPaso; if (!P || !P.zid) return;
      const z = this.toma.zonas.find((x) => x.id === P.zid); if (!z) return;
      const n = norm(text || ''), toca = (out.zonas || []).some((x) => x.ref === z.id || norm(x.nombre) === norm(z.nombre));
      const NEG = /^(no|ninguna|ninguno|nada|no hay|no tiene|no lleva|no hay ninguna|no hay ninguno|no hay nada)$/.test(n);
      if (P.campo === 'huecos' || P.campo === 'ventanas') { if ((out.zonas || []).some((x) => (x.ref === z.id || norm(x.nombre) === norm(z.nombre)) && ((x.huecos || []).length || x.huecos_modo === 'reemplazar')) || NEG) z.huecosOk = true; }
      if (P.campo === 'trabajos') { if ((out.trabajos || []).length || NEG) z.trabajosOk = true; }
      if (P.campo === 'fon' && (toca || (out.trabajos || []).length || NEG)) z.fOk = true;
      if (P.campo === 'ele' && (toca || NEG)) z.eOk = true;
      if (P.campo === 'med' && NEG) z.skip = Object.assign({}, z.skip, { ['med:' + P.preg]: true });
    }

    /* ---- preguntas sobre lo anotado (sin IA) ---- */
    esConsulta(n) {
      // «vamos a repasar las medidas, dime las de las puertas», «recuérdame los trabajos»: pregunta sobre lo anotado (se contesta con los datos, no de memoria)
      n = n.replace(/^(vale |bueno |pues |a ver )?(vamos a |quiero )?(repasar|revisar)( lo que (tenemos|llevamos)| las medidas| los trabajos)?( hasta ahora)?\s*/, (m) => (m.trim() ? 'repasa ' : ''));
      if (/^(repasa )?(dime|lee|leeme|recuerdame|repiteme|cuales son) (las |los )?(medidas|trabajos|huecos|puertas|ventanas|lo (que|anotado))\b/.test(n) && !/\d/.test(n)) return true;
      if (/\b(hay que|vamos a|pon|poner|quita|cambia|anota|apunta|son|es de|mide \d)\b/.test(n) && !/^(como|cuanto|cuantos|que|cuales|dime|lee|repasa|resumen)/.test(n)) return false;
      return /^(y )?(como (quedan|queda|van|va)|cuanto (mide|miden|tiene|tienen|sale|salen|da|dan)|cuantos metros|que medidas|cuales son las medidas|que (llevo|llevamos|tenemos|hay) (anotad|medid|apuntad)|que llevamos|dime (las )?medidas|lee (las )?medidas|repasa|resumen|que trabajos)/.test(n);
    }
    responderConsulta(text, n) {
      const zs = this.toma.zonas;
      if (!zs.length) return this.ask('Todavía no tengo nada anotado. Cuéntame por dónde empezamos.', this.chips());
      let z = G.buscarZona(this.obra, text);
      const sel = G.seleccion(this.obra);
      if (/trabajos/.test(n)) {
        const ws = G.trabajosPara(this.obra).filter((w) => sel[w.id] && sel[w.id].on && w.ambito !== 'obra' && (!z || sel[w.id].zonas.includes(z.id)));
        return this.ask(ws.length ? (z ? 'En ' + art(z.nombre) + ': ' : 'Trabajos anotados: ') + lista(ws.map((w) => w.label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase())) + '.' : 'No hay trabajos anotados' + (z ? ' en ' + art(z.nombre) : '') + '.', this.chips());
      }
      if (!z) z = /\b(todo|toda|obra|llevamos|resumen)\b/.test(n) ? null : zs.find((x) => x.id === this.g.cZona);
      const lst = z ? [z] : zs;
      return this.ask(lst.map((x) => this.resumenZona(x)).join(' '), this.chips());
    }
    /** Resumen hablado de una zona, con las paredes ya calculadas. */
    resumenZona(z) {
      const f = fmt, p = [];
      if (z.rect) p.push(f(z.rect[0]) + ' por ' + f(z.rect[1]));
      if (z.area != null) p.push(f(z.area) + ' metros cuadrados de suelo');
      if (z.perimetro != null && z.ambito !== 'fachada') p.push(f(z.perimetro) + ' de perímetro');
      if (z.altura) p.push('altura ' + f(z.altura));
      if (z.ambito === 'interior' && z.perimetro && z.altura) {
        const ded = (z.huecos || []).reduce((a, x) => a + (x.uds || 1) * (x.an || 0) * (x.al || 0), 0);
        p.push('paredes ' + f(round2(z.perimetro * z.altura - ded)) + ' metros cuadrados' + (ded ? ' descontando huecos' : ''));
      }
      if ((z.huecos || []).length) p.push(huecosTexto(z.huecos));
      if (z.ambito === 'fachada' && z.ancho) p.push(f(z.ancho) + ' por ' + f(z.alto));
      if (z.prof) p.push('profundidad ' + f(z.prof));
      const d = p.length ? p.join(', ') : (this.datosZona(z) || 'sin medidas todavía');
      return cap(art(z.nombre)) + (z.ambito === 'fontaneria' ? ' (fontanería)' : z.ambito === 'electricidad' ? ' (electricidad)' : '') + ': ' + d + '.';
    }

    /* ---- contexto para la IA ---- */
    datosZona(z) {
      const f = fmt, d = [];
      if (z.rect) d.push(f(z.rect[0]) + ' × ' + f(z.rect[1]));
      else if (z.tramos && z.tramos.length) d.push('paredes ' + z.tramos.map((t) => f(t.l) + (t.giro ? ' ' + t.giro : '')).join(', '));
      if (z.area != null) d.push('superficie ' + f(z.area) + ' m²');
      if (z.perimetro != null) d.push('perímetro ' + f(z.perimetro) + ' m');
      if (z.altura) d.push('altura ' + f(z.altura));
      if (z.ambito === 'fachada') { if (z.ancho) d.push('ancho ' + f(z.ancho)); if (z.alto) d.push('alto ' + f(z.alto)); }
      (z.huecos || []).forEach((h) => d.push(h.uds + ' ' + (h.bal ? 'balconera' : h.tipo) + ' ' + (h.an ? f(h.an) : '?') + ' × ' + (h.al ? f(h.al) : '?')));
      if (((z.huecos || []).length || (z.ventanas || []).length) && G.descuenta && !G.descuenta(z, this.obra)) d.push('sin descontar huecos');
      (z.ventanas || []).forEach((v) => d.push(v.uds + ' ventana ' + f(v.an) + ' × ' + f(v.al)));
      if (z.tipo) d.push(z.tipo);
      if (z.remonte) d.push('remonte ' + f(z.remonte));
      (z.faldones || []).forEach((x) => d.push(x.nombre + ' ' + f(x.l) + ' × ' + f(x.a)));
      if (z.prof) d.push('profundidad ' + (z.pmin !== z.pmax ? f(z.pmin) + ' a ' + f(z.pmax) : f(z.prof)));
      if (z.f) d.push(Object.entries(z.f).filter(([, v]) => v != null && v !== false).map(([k, v]) => k + (v === true ? '' : ' ' + v)).join(', '));
      if (z.e) d.push(Object.entries(z.e).filter(([k, v]) => v != null && k !== 'c4').map(([k, v]) => k + ' ' + v).join(', '));
      if (z.cuadro) d.push('cuadro nuevo');
      return d.filter(Boolean).join(' · ');
    }
    /** Datos imprescindibles que faltan para medir los trabajos anotados. */
    faltan() {
      const out = [], sel = G.seleccion(this.obra), zs = this.toma.zonas, g = this.g;
      this._faltan = [];
      const lista = G.trabajosPara(this.obra);
      const nec = {
        paredes: (z) => (!z.perimetro ? 'las medidas de la planta' : !z.altura ? 'la altura' : null),
        suelo: (z) => (z.area == null ? 'las medidas de la planta' : null), techo: (z) => (z.area == null ? 'las medidas de la planta' : null),
        rodapie: (z) => (!z.perimetro ? 'las medidas de la planta' : null), perimetro: (z) => (!z.perimetro ? 'las medidas' : null),
        sup_total: (z) => (z.area == null ? 'las medidas de la planta' : null),
        fachada: (z) => (!z.ancho || !z.alto ? 'el ancho y el alto' : null), fachada_bruta: (z) => (!z.ancho || !z.alto ? 'el ancho y el alto' : null),
        cub_sup: (z) => (z.tipo === 'inclinada' ? (!(z.faldones || []).length ? 'los faldones' : null) : z.area == null ? 'las medidas' : null),
        cub_imper: (z) => (z.area == null && !(z.faldones || []).length ? 'las medidas' : null),
        pis_vaso: (z) => (z.area == null ? 'el largo y el ancho' : !z.prof ? 'la profundidad' : null), pis_exc: (z) => (z.area == null ? 'el largo y el ancho' : !z.prof ? 'la profundidad' : null),
        pis_perim: (z) => (!z.perimetro ? 'el largo y el ancho' : null), pis_anillo: (z) => (!z.perimetro ? 'el largo y el ancho' : null)
      };
      const vistos = new Set();
      lista.forEach((w) => {
        const s = sel[w.id]; if (!s || !s.on || w.ambito === 'obra') return;
        if (s.donde && !s.zonas.length) {
          const preg = '¿Dónde va ' + w.label.toLowerCase().replace(/\s*\(.*?\)\s*$/, '') + ' y cuánto mide? Por ejemplo «en el dormitorio 2, 3,70 por 3», o «no hay».';
          out.push(w.label + ': dónde va y cuánto mide'); this._faltan.push({ z: null, w, falta: 'dónde va', preg, donde: true });
          return;
        }
        s.zonas.forEach((id) => {
          const z = zs.find((x) => x.id === id); if (!z) return;
          let falta = null;
          if (w.regla === 'preguntar') { const r = (g.resp || {})[w.id + '|' + z.id]; if (!r) falta = (w.pide ? w.pide.replace('{zona}', art(z.nombre)).replace(/^¿|\?$/g, '') : 'la medición de ' + w.label.toLowerCase()); }
          else if (nec[w.regla]) falta = nec[w.regla](z);
          // huecos de fachada sin medidas, ventanas sin alto…
          if (!falta && (z.huecos || []).some((h) => !h.an || !h.al) && /paredes|rodapie/.test(w.regla)) falta = 'las medidas de algún hueco';
          const k = z.nombre + '|' + falta;
          if (falta && !vistos.has(k)) { vistos.add(k); out.push(z.nombre + ': ' + falta + ' (para ' + w.label.toLowerCase() + ')'); this._faltan.push({ z, w, falta, preg: w.regla === 'preguntar' && w.pide ? w.pide.replace('{zona}', art(z.nombre)) : null }); }
        });
      });
      return out.slice(0, 8);
    }
    contexto(text) {
      const g = this.g, sel = G.seleccion(this.obra);
      const trabajos = G.trabajosPara(this.obra).filter((w) => sel[w.id] && sel[w.id].on && w.ambito !== 'obra').map((w) => ({
        id: w.id, codigo: w.c || '', label: w.label,
        zonas: (sel[w.id].zonas || []).map((id) => (this.toma.zonas.find((z) => z.id === id) || {}).nombre).filter(Boolean)
      }));
      const log = (this.io.historial ? this.io.historial() : []).slice(-10);
      let candidatas = [];
      try {
        const cat = this.dlg.cat;
        if (cat && cat.index) candidatas = cat.index.search(text).slice(0, 25).map((r) => ({ c: r.doc.c, u: E.unitLabel(r.doc.u), r: r.doc.r }));
      } catch (e) { candidatas = []; }
      return {
        obra_id: this.obra.id, frase: text.slice(0, 600),
        zona: g.cZona ? ((this.toma.zonas.find((z) => z.id === g.cZona) || {}).nombre || '') : '',
        zonas: this.toma.zonas.map((z) => ({ ref: z.id, ambito: z.ambito, nombre: z.nombre, datos: this.datosZona(z) })),
        trabajos, partidas: this.partidasCtx(), faltan: this.faltan(), esperando: this.guiado && g.cPaso ? g.cPaso.texto + (g.cPaso.zid ? ' [zona: ' + ((this.toma.zonas.find((z) => z.id === g.cPaso.zid) || {}).nombre || '') + ']' : '') : (g.cPregunta || ''), guiado: this.guiado, historial: log, candidatas
      };
    }

    /* ---- consulta ---- */
    consultar(text) {
      const tk = ++this.tok, obraId = this.obra.id;
      this.io.note && this.io.note('Tomando nota…');
      const ctx = this.contexto(text);
      const t0 = Date.now();
      let tLim = null;
      const lim = new Promise((r) => { tLim = setTimeout(() => r({ timeout: true }), 45000); });
      // Si tarda, que se note que sigue trabajando
      const aviso = setTimeout(() => { if (tk === this.tok) this.io.note && this.io.note('Sigo con ello…'); }, 7000);
      return Promise.race([Promise.resolve().then(() => this.io.conversa(ctx)), lim]).then((res) => {
        clearTimeout(aviso); clearTimeout(tLim);
        if (tk !== this.tok || !this.obra || this.obra.id !== obraId) return;
        if (res && res.timeout) throw new Error('la IA no ha contestado a tiempo');
        if (!res || !res.result) throw new Error((res && res.error) || 'sin respuesta');
        if (res.aviso_claude) try { console.info('IA', res.modelo, Date.now() - t0, res.aviso_claude); } catch (e) { /* solo diagnóstico */ }
        return this.aplicar(res.result, text);
      }).catch((e) => {
        clearTimeout(aviso); clearTimeout(tLim);
        if (tk !== this.tok) return;
        this.ask('No he podido consultarlo ahora mismo (' + (e && e.message ? e.message : 'error') + '). Repítemelo, o si prefieres te pregunto yo paso a paso.', [{ label: 'Repetir', value: text }, { label: 'Medición guiada', value: 'modo guiado' }]);
      });
    }

    /* ---- aplicar la respuesta ---- */
    snapshot() {
      const g = this.g;
      this.undo.push(JSON.stringify({ toma: this.toma, sel: g.sel || {}, resp: g.resp || {}, extra: g.extra || [], plantas: this.obra.plantas || {}, cont: g.contenedores, contOk: g.contenedoresOk, sys: g.sysPct, est: this.obra.estancias || [], estAct: this.obra.estActiva || '', paso: g.cPaso || null, fin: !!g.cFin }));
      if (this.undo.length > 30) this.undo.shift();
    }
    deshacer(msg) {
      const s = this.undo.pop();
      if (!s) return this.ask('No hay nada que deshacer.', this.chips());
      const o = JSON.parse(s), g = this.g;
      this.obra.toma = o.toma; g.sel = o.sel; g.resp = o.resp; g.extra = o.extra; this.obra.plantas = o.plantas; g.contenedores = o.cont; g.contenedoresOk = o.contOk; g.sysPct = o.sys; this.obra.estancias = o.est; this.obra.estActiva = o.estAct;
      if (o.paso !== undefined) { g.cPaso = o.paso; g.cFin = o.fin; }
      this.regenerar();
      if (this.guiado) { g.cPaso = null; return this.siguiente(msg || 'Vale, lo quito.'); }
      this.ask(msg || 'Deshecho: he quitado lo último que anoté.', this.chips());
    }
    zonaPara(zr) {
      const zs = this.toma.zonas;
      let z = zr.ref ? zs.find((x) => x.id === zr.ref) : null;
      const nom = cap((zr.nombre || '').trim()) || (AMB_TXT[zr.ambito] ? cap(AMB_TXT[zr.ambito]) : 'Zona');
      if (!z) z = zs.find((x) => x.ambito === zr.ambito && norm(x.nombre) === norm(nom));
      if (!z) {
        this.toma.seq = (this.toma.seq || 0) + 1;
        z = { id: 'z' + this.toma.seq, ambito: zr.ambito, nombre: zr.ambito === 'interior' ? estanciaName(nom) || nom : nom };
        zs.push(z); z._nueva = true;
      } else if (zr.nombre && norm(zr.nombre) !== norm(z.nombre) && zr.ref === z.id) z.nombre = zr.ambito === 'interior' ? estanciaName(zr.nombre) || cap(zr.nombre) : cap(zr.nombre);
      return z;
    }
    planta(z, zr, cambios) {
      let tr = (zr.tramos || []).map((t) => ({ l: metros(t.largo), giro: t.giro || '', ang: ok(t.angulo) ? t.angulo : 90 })).filter((t) => t.l);
      if (tr.length >= 2 && this.textoOrig && !this.textoLargo) { try { const w = G.parseWalk(this.textoOrig); if (w && w.tramos && w.tramos.length >= 3) tr = w.tramos.map((t) => ({ l: t.l, giro: t.giro || '', ang: t.ang || 90 })); } catch (e) { /* se queda la de la IA */ } }
      let L = metros(zr.largo, 200), A = metros(zr.ancho, 200);
      // La IA no debe calcular: si da superficie y perímetro de un rectángulo dicho con dos números, se usan esos números
      const nums = this.nums || [];
      if (!L && !A && !tr.length && ok(zr.superficie)) {
        for (let i = 0; i < nums.length && !L; i++) for (let j = i + 1; j < nums.length; j++) if (Math.abs(nums[i] * nums[j] - zr.superficie) < 0.06) { L = nums[i]; A = nums[j]; break; }
      }
      // Si la frase trae justo dos medidas y la IA ha puesto otras, mandan las dichas
      const pl = nums.filter((v) => v >= 0.5 && v <= 60);
      if (L && A && pl.length === 2 && !this.textoRef && !(near(L, pl[0]) && near(A, pl[1])) && !(near(L, pl[1]) && near(A, pl[0])) && !/(altura|alto)/.test(this.textoN || '')) { L = pl[0]; A = pl[1]; }
      if (tr.length >= 2) { z.tramos = tr; delete z.rect; }
      else if (L && A) { z.rect = [Math.max(L, A), Math.min(L, A)]; z.tramos = rectTramos(z.rect[0], z.rect[1]); }
      else if (ok(zr.superficie) || ok(zr.perimetro)) {
        if (ok(zr.superficie)) z.area = round2(zr.superficie);
        if (ok(zr.perimetro)) z.perimetro = round2(zr.perimetro);
        delete z.rect; z.tramos = [];
        cambios.push(z.area != null ? fmt(z.area) + ' metros cuadrados' : 'perímetro ' + fmt(z.perimetro));
        return;
      } else return;
      const res = calcPlanta(z.tramos);
      z.area = res.area; z.perimetro = res.perimetro;
      z.planta = { tramos: z.tramos, pts: res.pts.map((q) => [round2(q[0]), round2(q[1])]), area: res.area, perimetro: res.perimetro, cierre: res.cierre, supuestas: res.supuestas, aviso: res.aviso, est: z.nombre };
      if (z.ambito === 'interior') { this.obra.plantas = this.obra.plantas || {}; this.obra.plantas[norm(z.nombre)] = Object.assign({ abierta: false, fecha: Date.now() }, z.planta); }
      if (z.rect) cambios.push(fmt(z.rect[0]) + ' por ' + fmt(z.rect[1]));
      else { cambios.push(fmt(res.area) + ' metros cuadrados'); if (res.aviso) cambios.push('ojo: ' + res.aviso); }
      this.sketch = z;
    }
    aplicarZona(zr) {
      const z = this.zonaPara(zr), c = [];
      if (zr.borrar) { G.borrarZona(this.obra, z.id); return { z, txt: 'Quito ' + z.nombre.toLowerCase() + '.' }; }
      const amb = z.ambito;
      // Las medidas de un tabique, un muro o un mueble no son la planta de la estancia
      const P0 = this.g.cPaso, deTrabajo = !this.textoLargo && ((P0 && P0.mt) || /\b(el|ese|este|un) (tabique|muro|trasdosado)\b[^.]{0,20}\bmide\b/.test(this.textoN || ''));
      if (deTrabajo) { zr = Object.assign({}, zr, { largo: null, ancho: null, superficie: null, perimetro: null, tramos: [] }); }
      if (amb === 'interior' || amb === 'piscina' || (amb === 'cubierta' && zr.cub_tipo !== 'inclinada' && z.tipo !== 'inclinada')) this.planta(z, zr, c);
      if (amb === 'interior') {
        let h = metros(zr.altura, 15);
        // «la altura son dos veinte»: si la frase habla de altura y trae un solo número, manda ese número
        const nh = (this.nums || []).filter((v) => v > 0.5 && v < 15);
        if (h && !this.textoLargo && /(altura|alto|techo)/.test(this.textoN || '') && nh.length === 1 && !near(h, nh[0])) h = nh[0];
        // Una altura que no se ha dicho no se inventa («Toma 26» no es una altura de 3 m)
        if (h && !this.textoLargo && !this.textoRef) {
          const ns = (this.nums || []).concat(medidasDichas(this.textoOrig || '') || []), cand = ns.concat(ns.map((v) => v / 100));
          for (let i = 0; i + 1 < ns.length; i++) if (ns[i] < 10 && ns[i + 1] >= 10 && ns[i + 1] < 100) cand.push(ns[i] + ns[i + 1] / 100); // «dos sesenta»
          if (!cand.some((v) => near(v, h))) h = null;
        }
        // Respondiendo a la medida de un trabajo (tabique, muro…), los números son del trabajo, no de la estancia
        if (h && !this.textoLargo && this.g.cPaso && this.g.cPaso.mt && !/\b(altura|techo|suelo al techo)\b/.test(this.textoN || '')) h = null;
        if (h) { z.altura = h; c.push('altura ' + fmt(h)); }
        // ¿Se descuentan los huecos? Lo dicho en la frase manda sobre lo que entienda la IA
        let desc = zr.descontar === 'no' ? false : zr.descontar === 'si' ? true : null;
        const dl = G.dichoDescontar ? G.dichoDescontar(this.textoOrig || '').valor : null; if (dl !== null) desc = dl;
        if (this.descTrabajo || this.paredSola) desc = null; // es de un trabajo o de una pared, no de toda la estancia
        if (desc !== null && desc !== (z.descontar === undefined ? null : z.descontar)) { z.descontar = desc; c.push(desc ? 'los huecos se descuentan' : 'sin descontar los huecos'); }
        const hs = (zr.huecos || []).map((x) => ({ tipo: x.tipo === 'ventana' ? 'ventana' : 'puerta', bal: x.tipo === 'balconera', uds: Math.max(1, Math.round(x.uds || 1)), an: (metros(x.ancho, 10) || 0) >= 0.3 ? metros(x.ancho, 10) : null, al: metros(x.alto, 10) || (x.tipo === 'puerta' ? 2.03 : null) }));
        const niega = /\b(no hay|no tiene|ninguna|ninguno|sin (puertas|ventanas|huecos)|ni puertas|ni ventanas)\b/.test(this.textoN || '');
        // Si repite los mismos huecos que ya están anotados (sin decir «otra» o «además»), no se duplican
        const igual = (a, b) => a.tipo === b.tipo && !!a.bal === !!b.bal && near(a.an || 0, b.an || 0) && near(a.al || 0, b.al || 0);
        if (zr.huecos_modo !== 'reemplazar' && hs.length && (z.huecos || []).length && hs.every((x) => (z.huecos || []).some((y) => igual(x, y))) && !/\b(otra|otro|otras|otros|ademas|tambien|mas)\b/.test(this.textoN || '')) zr.huecos_modo = 'reemplazar';
        if (!hs.length && (this.paredSola || this.descTrabajo || dl !== null)) zr.huecos_modo = ''; // «esa pared no tiene puertas ni ventanas» no quita los huecos de la estancia
        if (hs.length || (zr.huecos_modo === 'reemplazar' && niega)) {
          // Corregir un tipo de hueco («la ventana es de 1,20 por 1,20») no borra los de otro tipo; «la ventana…» sin «otra» corrige la que hay
          const tn = this.textoN || '', tipoDe = (h) => (h.bal ? 'balconera' : h.tipo);
          const tiposDichos = new Set(hs.map(tipoDe)), otra = /\b(otra|otro|otras|otros|ademas|tambien|una mas|nueva)\b/.test(tn);
          const defin = /\b(la|las|el|los|esa|esas|esta|estas)\s+(ventana|puerta|balconera)s?\b/.test(tn) && !otra;
          const todos = /\b(todas|todos|en total|solo hay|solo tiene|unicamente)\b/.test(tn) || (hs.length && ['puerta', 'ventana', 'balconera'].every((t) => !(z.huecos || []).some((h) => tipoDe(h) === t) || tiposDichos.has(t)));
          if (zr.huecos_modo === 'reemplazar' && hs.length && !todos) z.huecos = (z.huecos || []).filter((h) => !tiposDichos.has(tipoDe(h))).concat(hs);
          else if (zr.huecos_modo !== 'reemplazar' && defin && hs.length && (z.huecos || []).some((h) => tiposDichos.has(tipoDe(h)))) z.huecos = (z.huecos || []).filter((h) => !tiposDichos.has(tipoDe(h))).concat(hs);
          else z.huecos = zr.huecos_modo === 'reemplazar' ? hs : (z.huecos || []).concat(hs);
          z.huecosOk = true;
          const np = hs.filter((x) => x.tipo === 'puerta' && !x.bal).reduce((a, x) => a + x.uds, 0), nv = hs.filter((x) => x.tipo === 'ventana').reduce((a, x) => a + x.uds, 0), nb = hs.filter((x) => x.bal).reduce((a, x) => a + x.uds, 0);
          const t = [np && np + ' ' + plural(np, 'puerta'), nv && nv + ' ' + plural(nv, 'ventana'), nb && nb + ' ' + plural(nb, 'balconera')].filter(Boolean).join(' y ');
          if (t) c.push(hs.some((x) => x.an) ? huecosTexto(hs) : t + ' (me falta alguna medida)');
          else if (zr.huecos_modo === 'reemplazar') c.push('sin huecos');
        }
        if (!this.obra.estancias) this.obra.estancias = [];
        if (!this.obra.estancias.includes(z.nombre)) this.obra.estancias.push(z.nombre);
        this.obra.estActiva = z.nombre;
      }
      if (amb === 'fachada') {
        const an = metros(zr.largo, 200) || metros(zr.ancho, 200), al = metros(zr.altura, 100);
        if (an) z.ancho = an; if (al) z.alto = al;
        if (an || al) c.push((z.ancho ? fmt(z.ancho) : '?') + ' por ' + (z.alto ? fmt(z.alto) : '?'));
        const vs = (zr.huecos || []).filter((x) => x.tipo !== 'puerta').map((x) => ({ uds: Math.max(1, Math.round(x.uds || 1)), an: metros(x.ancho, 10), al: metros(x.alto, 10) })).filter((v) => v.an && v.al);
        if (vs.length || zr.huecos_modo === 'reemplazar') { z.ventanas = zr.huecos_modo === 'reemplazar' ? vs : (z.ventanas || []).concat(vs); z.huecosOk = true; const nv = vs.reduce((a, v) => a + v.uds, 0); if (nv) c.push(nv + ' ' + plural(nv, 'ventana')); }
      }
      if (amb === 'cubierta') {
        if (zr.cub_tipo) z.tipo = zr.cub_tipo;
        if (z.tipo === 'inclinada') {
          if (ok(zr.pendiente)) { z.factor = round2(Math.sqrt(1 + Math.pow(zr.pendiente / 100, 2))); c.push('pendiente ' + fmt(zr.pendiente, 0) + ' %'); }
          const fs = (zr.faldones || []).map((x, i) => ({ nombre: cap(x.nombre) || 'Faldón ' + ((z.faldones || []).length + i + 1), l: metros(x.largo, 200), a: metros(x.ancho, 200) })).filter((x) => x.l && x.a);
          if (fs.length) { z.faldones = (z.faldones || []).concat(fs); z.factor = z.factor || 1.05; c.push(fs.length + ' ' + plural(fs.length, 'faldón', 'faldones')); }
          if (!(z.faldones || []).length && metros(zr.largo, 200) && metros(zr.ancho, 200)) { z.faldones = [{ nombre: 'Faldón 1', l: metros(zr.largo, 200), a: metros(zr.ancho, 200) }]; z.factor = z.factor || 1.05; }
        } else {
          if (!z.tipo) z.tipo = 'plana';
          const r = metros(zr.remonte, 3); if (r) { z.remonte = Math.max(0.2, r); c.push('remonte ' + fmt(z.remonte)); }
          else if (z.remonte == null) z.remonte = 0.2;
        }
      }
      if (amb === 'piscina') {
        const a = metros(zr.prof_min, 6), b = metros(zr.prof_max, 6) || a;
        if (a || b) { z.pmin = Math.min(a || b, b); z.pmax = Math.max(a || b, b); z.prof = round2((z.pmin + z.pmax) / 2); c.push(z.pmin === z.pmax ? 'profundidad ' + fmt(z.prof) : 'profundidad de ' + fmt(z.pmin) + ' a ' + fmt(z.pmax)); }
      }
      if (amb === 'fontaneria') {
        const f = z.f || (z.f = {});
        if (zr.fon_tipo) f.tipo = zr.fon_tipo === 'otra' ? 'otra' : zr.fon_tipo;
        else if (!f.tipo) f.tipo = /bano|aseo/.test(norm(z.nombre)) ? 'bano' : /cocina/.test(norm(z.nombre)) ? 'cocina' : /lavadero|galeria|coladuria|colada|lavanderia/.test(norm(z.nombre)) ? 'lavadero' : 'otra';
        if (ok(zr.agua_fria)) f.af = Math.round(zr.agua_fria); if (ok(zr.agua_fria_caliente)) f.afc = Math.round(zr.agua_fria_caliente);
        if (zr.inodoro) f.inodoro = zr.inodoro === 'no' ? null : zr.inodoro;
        if (zr.ducha) f.ducha = zr.ducha === 'no' ? null : zr.ducha;
        ['mampara', 'bide', 'lavadora', 'lavavajillas'].forEach((k) => { const v = SN(zr[k]); if (v !== undefined) f[k] = v; });
        const ap = [f.tipo === 'bano' && 'lavabo', f.inodoro && 'inodoro' + (f.inodoro === 'suspendido' ? ' suspendido' : ''), f.ducha && (f.ducha === 'banera' ? 'bañera' : 'plato de ducha'), f.mampara && 'mampara', f.bide && 'bidé', f.tipo === 'cocina' && 'fregadero', f.lavadora && 'lavadora', f.lavavajillas && 'lavavajillas'].filter(Boolean);
        c.push('fontanería' + (ap.length ? ': ' + ap.join(', ') : ''));
        if (ap.length || f.af || f.afc) z.fOk = true;
      }
      if (amb === 'electricidad') {
        const e = z.e || (z.e = {});
        const cu = SN(zr.cuadro); if (cu !== undefined) z.cuadro = cu;
        if (SN(zr.segun_norma)) {
          const area = (this.toma.zonas.find((x) => x.ambito === 'interior' && norm(x.nombre) === norm(z.nombre)) || {}).area;
          const r = G.rebt(z.nombre, area || 10);
          if (r) { e.luz = r.luz; e.tomas = r.tomas; if (r.c3) e.c3 = r.c3; e.norma = true; }
        }
        if (e.norma && e.tomasBase == null) e.tomasBase = e.tomas;
        if (SN(zr.segun_norma)) e.tomasBase = e.tomas;
        if (ok(zr.puntos_luz)) e.luz = Math.round(zr.puntos_luz); if (ok(zr.tomas)) { e.tomas = Math.round(zr.tomas); e.tomasBase = e.tomas; }
        if (SN(zr.horno)) e.c3 = 1;
        // Equipos: horno/placa → toma de 25 A; termo, lavadora, lavavajillas → circuito propio; microondas, nevera… → una toma más cada uno
        const eq = (zr.equipos || []).map((x) => norm(x)).filter(Boolean);
        if (eq.length) {
          e.equipos = [...new Set((e.equipos || []).concat(eq))];
          const c4 = new Set(e.c4 || []); let mas = 0;
          e.equipos.forEach((x) => {
            if (/horno|placa|vitro|induccion|cocina|fogon/.test(x)) e.c3 = 1;
            else if (/termo|calentador|acumulador/.test(x)) c4.add('termo');
            else if (/lavadora|lavavajillas|secadora/.test(x)) c4.add(x.match(/lavadora|lavavajillas|secadora/)[0]);
            else mas++;
          });
          e.c4 = [...c4];
          if (e.tomasBase == null) e.tomasBase = e.tomas || 0;
          e.tomas = e.tomasBase + mas;
          c.push('equipos: ' + e.equipos.join(', '));
        }
        if (e.luz != null || e.tomas != null) z.eOk = true;
        c.push('electricidad' + (e.luz != null ? ': ' + e.luz + ' ' + plural(e.luz, 'punto') + ' de luz' : '') + (e.tomas != null ? ', ' + e.tomas + ' ' + plural(e.tomas, 'toma') : ''));
      }
      this.g.cZona = z.id;
      const nueva = z._nueva; delete z._nueva;
      return { z, txt: c.length ? z.nombre + ': ' + c.join(', ') + '.' : nueva ? 'Anoto ' + z.nombre.toLowerCase() + '.' : '' };
    }
    /** Busca la definición del trabajo: catálogo de la app, código de la base o búsqueda. */
    trabajoPara(tr, zonas) {
      const cat = this.dlg.cat;
      let w = tr.id ? G.TRABAJOS.find((t) => t.id === tr.id) : null;
      if (!w && tr.id) w = (this.g.extra || []).find((x) => x.id === tr.id);
      const amb = (w && w.ambito) || tr.ambito || (zonas[0] && zonas[0].ambito) || ((this.toma.zonas.find((z) => z.id === this.g.cZona) || {}).ambito) || 'interior';
      if (w) return w;
      if (tr.codigo) { const wc = G.TRABAJOS.find((t) => t.c === tr.codigo && (!tr.ambito || t.ambito === tr.ambito)); if (wc) return wc; }
      if (/(residu|escombr|contenedor)/.test(norm(tr.buscar || '') + ' ' + norm(tr.id || ''))) return G.TRABAJOS.find((t) => t.id === 'gen_residuos');
      // Lo que se pide poner nuevo no puede acabar en una demolición («rodapié de madera» ≠ «levantado de rodapié de madera»)
      const DEM = /^(demolicion|levantado|desmontaje|desmontado|arranque|picado|eliminacion|retirada|derribo)\b/;
      const pideDem = DEM.test(norm(tr.buscar || '')) || /\b(demol|levant|desmont|arranc|picad|elimin|retir|derrib)\w*/.test(norm(tr.buscar || ''));
      if (tr.buscar) {
        // Se comparan raíces completas («laminado» ≠ «lámina», «pinturas» = «pintura»)
        const pal = (t) => norm(t.replace(/\(.*?\)/g, '')).split(' ').filter((x) => x.length > 3).map((x) => E.stem(x));
        const b = pal(tr.buscar);
        let mejor = null, nota = 0;
        G.TRABAJOS.filter((t) => t.ambito !== 'obra' && (!tr.ambito || t.ambito === tr.ambito) && (!tr.unidad || t.u === tr.unidad)).forEach((t) => {
          const l = pal(t.label); if (!l.length || !b.length) return;
          if (!pideDem && DEM.test(norm(t.label))) return;
          const comun = l.filter((x) => b.includes(x)).length;
          const n = comun / Math.max(l.length, b.length);
          if (n > nota) { nota = n; mejor = t; }
        });
        if (mejor && nota >= 0.6) return mejor;
      }
      let d = tr.codigo && cat ? cat.byCode.get(tr.codigo) : null;
      // Un código elegido por la IA tiene que tener que ver con lo dicho: «suelo laminado» no es «suelo radiante… con lámina»
      if (d && !this.textoLargo && this.textoN) {
        const GEN = /^(suelo|pared|techo|nuevo|nueva|nuevos|poner|quitar|hacer|parte|estancia|local|salon|cocina|dormitorio|pasillo|partida|capitulo|trabajo|metros|quiero|tiene|vamos|existente|todo|toda|resto|mismo|misma|trata|seguimos|puesto|tambien|ademas|porque|donde|entonces)$/;
        const zn = new Set(this.toma.zonas.flatMap((z) => norm(z.nombre).split(' ')));
        const us = norm(this.textoOrig || this.textoN).split(/\W+/).filter((x) => x.length >= 5 && !GEN.test(x) && !zn.has(x)).map((x) => E.stem(x));
        const dr = norm(d.r || '').split(/\W+/).map((x) => E.stem(x));
        if (us.length && !us.some((x) => dr.includes(x))) d = null;
      }
      if (!d && tr.buscar && cat && cat.index) {
        const ajeno = amb === 'interior' ? /CUBIERT|FACHAD|PISCIN|URBANIZ|JARDIN|CIMENTAC|ESTRUCTUR/i : amb === 'fachada' ? /CUBIERT|PISCIN|SOLADO|URBANIZ/i : amb === 'cubierta' ? /PISCIN|FACHAD|URBANIZ/i : /^$/;
        // Tiene que coincidir alguna palabra con significado («chimenea», «barandilla»), no solo «obra» o «vivienda»
        const VAC = /^(obra|obras|vivienda|interior|exterior|general|segun|incluso|mediante|sobre|tipo|para|desde|hasta|nuevo|nueva|existente|elementos|trabajos)$/;
        const sig = norm(tr.buscar).split(' ').filter((x) => x.length >= 5 && !VAC.test(x)).map((x) => E.stem(x));
        const raices = (t) => norm(t || '').split(/\W+/).map((x) => E.stem(x));
        const res = cat.index.search(tr.buscar).filter((r) => (!tr.unidad || r.doc.u === tr.unidad) && !ajeno.test(r.doc.chapTitle || '') && (pideDem || !DEM.test(norm(r.doc.r || ''))) && (!sig.length || sig.some((x) => raices(r.doc.r).includes(x))));
        if (res.length && res[0].s >= 0.6) d = res[0].doc;
      }
      const nuevo = (fn) => { const antes = new Set(Object.keys(this.g.sel || {})); const w2 = fn(); if (w2 && !antes.has(w2.id)) this.g.sel[w2.id] = { on: false, zonas: [] }; return w2; };
      if (d) return nuevo(() => G.anadirExtra(this.obra, d, amb));
      if (tr.buscar) {
        // Partida nueva: solo si tiene que ver con lo dicho y con el sitio (nada de «azotea» en un dormitorio)
        const b = norm(tr.buscar), dicho = this.textoN || '';
        const ajenaZona = amb === 'interior' && /(azotea|cubierta|tejado|fachada|piscina|faldon)/.test(b) && !/(azotea|cubierta|tejado|fachada|piscina|faldon)/.test(dicho);
        const algoDicho = b.split(' ').filter((x) => x.length > 4).some((x) => dicho.includes(x.slice(0, 5)));
        if (ajenaZona || (dicho && !algoDicho)) return null;
        const wp = nuevo(() => G.anadirPropia(this.obra, tr.buscar, tr.unidad || 'ud', amb, zonas.map((z) => z.id)));
        // Si es de suelo, paredes o techo se mide sola con la planta
        if (wp && amb === 'interior' && !(tr.medidas || []).length) {
          const r = wp.u === 'm2' ? (/(suelo|pavimento|solado|solera|embaldos|baldosa|tarima|parquet|recrecido|nivelac)/.test(b) ? 'suelo' : /(techo)/.test(b) ? 'techo' : /(pared|paramento|alicat|enfosc|yeso|guarnec|pintura|revest)/.test(b) ? 'paredes' : null) : wp.u === 'm' && /(rodapi|zocalo)/.test(b) ? 'rodapie' : null;
          if (r) wp.regla = r;
        }
        return wp;
      }
      return null;
    }
    /** Sanitarios o instalación pedidos como trabajos: se anotan en la fontanería de la estancia. */
    trabajoFontaneria(tr) {
      const MAP = { fon_ino: { inodoro: 'normal' }, fon_ino_sus: { inodoro: 'suspendido' }, fon_lavabo: { tipo: 'bano' }, fon_plato: { ducha: 'plato' }, fon_banera: { ducha: 'banera' }, fon_mampara: { mampara: true }, fon_bide: { bide: true }, fon_inst: {}, san_32: {}, san_40: {}, san_110: {} };
      const esInst = /^IFI0/.test(tr.codigo || '') || /^x_IFI0/.test(tr.id || '');
      if (!(tr.id in MAP) && !esInst) return null;
      const cur = this.toma.zonas.find((x) => x.id === this.g.cZona);
      const nom = (tr.zonas && tr.zonas[0]) || (cur && cur.nombre) || 'Baño';
      if (tr.quitar) {
        const z = this.toma.zonas.find((x) => x.ambito === 'fontaneria' && norm(x.nombre) === norm(nom));
        if (z && z.f) { const m = MAP[tr.id] || {}; Object.keys(m).forEach((k) => { if (k !== 'tipo') z.f[k] = k === 'inodoro' || k === 'ducha' ? null : false; }); }
        return { txt: '' };
      }
      const m = Object.assign({}, MAP[tr.id] || {});
      const r = this.aplicarZona({ ref: '', ambito: 'fontaneria', nombre: nom, tramos: [], huecos: [], faldones: [], fon_tipo: m.tipo || '' });
      const f = r.z.f || (r.z.f = {});
      if (m.inodoro) f.inodoro = m.inodoro; if (m.ducha) f.ducha = m.ducha;
      if (m.mampara) { f.mampara = true; if (!f.ducha) f.ducha = 'plato'; }
      if (m.bide) f.bide = true;
      return { txt: r.z.nombre };
    }
    aplicarTrabajo(tr) {
      const zs = this.toma.zonas;
      let zonas = (tr.zonas || []).map((nm) => zs.find((z) => norm(z.nombre) === norm(nm)) || zs.find((z) => norm(z.nombre).includes(norm(nm)) || norm(nm).includes(norm(z.nombre)))).filter(Boolean);
      let w = this.trabajoPara(tr, zonas);
      // Una demolición nueva solo si se ha dicho quitar/levantar/picar… ese elemento («poner laminado» no es levantar el suelo)
      if (w && !tr.quitar && esDemolicion(w) && !(G.seleccion(this.obra)[w.id] || {}).on && !demolicionDicha(w, this.textoN)) return null;
      if (!w && tr.quitar) {
        // La IA puede nombrar la partida (código, número o nombre) en vez del trabajo: se quita la partida
        const k = norm(String(tr.id || tr.codigo || tr.buscar || ''));
        const p = k && this.obra.partidas.find((x) => norm(x.ref || '') === k || norm(x.codigo || '') === k || (tr.buscar && norm(x.r || '') === norm(tr.buscar)));
        if (p) { this.quitarPartida(p); return { w: { id: p.ref || p.uid, label: p.r }, quitado: true }; }
      }
      if (!w) return null;
      const g = this.g; g.sel = g.sel || {};
      // Trabajo de instalaciones dicho sobre una estancia: va a la fontanería/electricidad de esa estancia
      if (/^(fontaneria|electricidad)$/.test(w.ambito) && zonas.some((z) => z.ambito !== w.ambito)) {
        zonas = zonas.map((z) => (z.ambito === w.ambito ? z : zs.find((x) => x.ambito === w.ambito && norm(x.nombre) === norm(z.nombre)) || this.aplicarZona({ ref: '', ambito: w.ambito, nombre: z.nombre, tramos: [], huecos: [], faldones: [], equipos: [] }).z));
      }
      const delAmbito = (zz) => zz.filter((z) => z.ambito === w.ambito);
      const sel = G.seleccion(this.obra);
      if (tr.quitar) {
        const s = sel[w.id]; if (!s) return null;
        if (zonas.length) { s.zonas = s.zonas.filter((id) => !zonas.some((z) => z.id === id)); s.todas = false; if (!s.zonas.length) s.on = false; }
        else s.on = false;
        s.manual = true; if (!s.on) s.quitado = true; // lo quitado a mano no lo vuelve a poner la app
        return { w, quitado: true };
      }
      // Medidas propias del trabajo (no salen de la zona): se guardan como respuesta
      const meds = (tr.medidas || []).filter((m) => ok(m.uds) || ok(m.largo) || ok(m.ancho) || ok(m.alto));
      // Solo en una parte («en una de las paredes»): no se mide con toda la estancia; se piden sus medidas
      const parcial = !meds.length && !this.textoLargo && w.regla === 'paredes' && PARED_SOLA.test(this.textoN || '') && !(sel[w.id] && sel[w.id].on);
      const base = w;
      if ((meds.length || parcial) && w.regla !== 'preguntar') {
        const id = w.id + '_med';
        g.extra = g.extra || [];
        let wm = g.extra.find((x) => x.id === id);
        if (!wm) { wm = Object.assign({}, w, { id, regla: 'preguntar', capitulo: w.capitulo || 'Otras partidas', q: w.q || w.label }); delete wm.auto; g.extra.push(wm); }
        const corto = w.label.toLowerCase().replace(/\s*\(.*?\)\s*$/, '').replace(/^(revestimiento( ligero)?|suministro y colocaci[oó]n|aplicaci[oó]n|colocaci[oó]n)\s+(con|de)\s+/, '');
        if (!wm.pide) wm.pide = w.u === 'm' ? '¿Cuántos metros de ' + corto + ' van en {zona}?' : '¿Cuánto mide la pared donde va ' + corto + ' en {zona}? Dime el largo y el alto.';
        w = wm;
      }
      // La parte medida sustituye a la medición de toda la estancia
      const apagarBase = (zids) => { const sb = sel[base.id]; if (base === w || !sb || !sb.on) return; sb.zonas = sb.zonas.filter((id) => !zids.includes(id)); sb.todas = false; if (!sb.zonas.length) sb.on = false; };
      if (parcial) apagarBase(delAmbito(zonas.length ? zonas : zs.filter((z) => z.id === g.cZona)).map((z) => z.id));
      let ids = delAmbito(zonas).map((z) => z.id);
      if (meds.length) {
        g.resp = g.resp || {};
        const porZona = new Map();
        meds.forEach((m) => {
          let z = (m.zona && (zs.find((x) => norm(x.nombre) === norm(m.zona)) || zs.find((x) => norm(x.nombre).includes(norm(m.zona))))) || zonas[0] || zs.find((x) => x.id === g.cZona);
          if (!z || z.ambito !== w.ambito) {
            // trabajo en una zona de otro ámbito o sin zona: se crea una zona del ámbito del trabajo con ese nombre
            const nom = cap(m.zona || (z && z.nombre) || 'General');
            z = zs.find((x) => x.ambito === w.ambito && norm(x.nombre) === norm(nom)) || this.aplicarZona({ ref: '', ambito: w.ambito, nombre: nom, tramos: [], huecos: [], faldones: [] }).z;
          }
          const L = { com: cap(m.comentario || ''), uds: ok(m.uds) ? m.uds : 1, l: metros(m.largo, 500), a: metros(m.ancho, 500), h: metros(m.alto, 100) };
          if (w.u === 'ud') { L.l = null; L.a = null; L.h = null; }
          if (w.u === 'm') { L.a = null; L.h = null; }
          if (w.u === 'm2' && L.l != null && L.a != null && L.h != null) L.h = null;
          porZona.set(z.id, (porZona.get(z.id) || []).concat([L]));
        });
        porZona.forEach((ls, zid) => { g.resp[w.id + '|' + zid] = ls; if (!ids.includes(zid)) ids.push(zid); });
        apagarBase([...porZona.keys()]);
        var medsTxt = 'En ' + w.label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase() + ': ' + [...porZona.values()].flat().map((L) => (L.com ? L.com.toLowerCase() + ' ' : '') + [L.l, L.a, L.h].filter((v) => v != null).map((v) => fmt(v)).join(' por ')).join(', ') + '.';
      }
      const s = sel[w.id] || (g.sel[w.id] = { on: true, zonas: [] });
      delete s.quitado;
      if (!s.on) { s.zonas = []; s.todas = false; } // recién marcado: no hereda las zonas por defecto
      s.on = true;
      if (parcial && !ids.length && g.cZona) ids.push(g.cZona);
      if (!ids.length && !meds.length && w.regla === 'preguntar' && !w.zonas) {
        if (!this.textoLargo && g.cZona && zs.some((z) => z.id === g.cZona && z.ambito === w.ambito)) ids.push(g.cZona);
        else { if (!s.on || s.todas) s.zonas = []; s.on = true; s.todas = false; s.zonas = (s.zonas || []).filter((id) => zs.some((z) => z.id === id)); if (!s.zonas.length) s.donde = true; return { w, zonas: [] }; }
      }
      if (!ids.length && !meds.length) { s.todas = true; s.zonas = G.zonasDe(this.obra, w).map((z) => z.id); }
      else s.zonas = [...new Set((s.todas ? [] : s.zonas).concat(ids))].filter((id) => zs.some((z) => z.id === id)), s.todas = false;
      if (w.zonas) s.zonas = s.zonas.filter((id) => { const z = zs.find((x) => x.id === id); return !s.todas || w.zonas.test(norm(z.nombre)); });
      if (s.zonas.length) delete s.donde;
      return { w, medsTxt: typeof medsTxt === 'string' ? medsTxt : '', zonas: s.zonas.map((id) => zs.find((z) => z.id === id)).filter(Boolean) };
    }
    /** Los trabajos marcados «en todas» se extienden a las zonas nuevas. */
    extender() {
      const sel = G.seleccion(this.obra);
      G.trabajosPara(this.obra).forEach((w) => {
        const s = sel[w.id]; if (!s) return;
        if (s.on && s.todas) s.zonas = G.zonasDe(this.obra, w).filter((z) => !w.zonas || w.zonas.test(norm(z.nombre))).map((z) => z.id);
        // Instalaciones (se marcan solas): se añaden las zonas nuevas que tienen algo que medir
        else if (w.auto && w.ambito !== 'obra' && G.REGLAS[w.regla] && !s.manual) {
          const zs = G.zonasDe(this.obra, w).filter((z) => (w.regla === 'fon_inst' || G.REGLAS[w.regla](z).length));
          s.zonas = zs.map((z) => z.id); s.on = zs.length > 0;
        }
      });
    }
    /** Quita una partida de la medición: desmarca los trabajos que la generan (para que no vuelva a salir) y recuerda que se quitó a mano. */
    quitarPartida(p) { return this.quitarPartidas([p]); }
    /** Varias a la vez: al recalcular se rehacen las partidas, así que primero se recogen todos sus trabajos y luego se recalcula una sola vez. */
    quitarPartidas(lista) {
      const o = this.obra, sel = G.seleccion(o), g = this.g, wz = new Map();
      lista.forEach((p) => (p.lineas || []).forEach((l) => { if (!l.guia) return; const [wid, zid] = String(l.guia).split('|'); if (!wz.has(wid)) wz.set(wid, new Set()); wz.get(wid).add(zid); }));
      wz.forEach((zids, wid) => {
        const s = sel[wid]; if (!s) return;
        const resto = (s.zonas || []).filter((z) => !zids.has(z));
        if (zids.has('obra') || !resto.length) { s.on = false; s.zonas = []; s.todas = false; } else { s.zonas = resto; s.todas = false; }
        s.manual = true; s.quitado = true;
        if (g.resp) Object.keys(g.resp).forEach((k) => { const [w0, z0] = k.split('|'); if (w0 === wid && zids.has(z0)) delete g.resp[k]; });
      });
      o.partidas = o.partidas.filter((x) => !lista.includes(x));
      if (lista.some((p) => o.activa === p.uid)) o.activa = null;
      if (wz.size) this.regenerar(); else this.save();
      return true;
    }
    /** Partidas de la medición con su número y los trabajos que las generan (para que la IA sepa qué es «la 1.02»). */
    partidasCtx() {
      E.obraChapters(this.obra);
      return (this.obra.partidas || []).filter((p) => p.lineas.length).slice(0, 120).map((p) => ({ num: p.codigo, cap: (p.codigo || '').slice(0, 2) + ' ' + (p.chapTitle || ''), codigo: p.ref || '', r: (p.r || '').slice(0, 90), u: p.u, total: E.totalOf(p),
        lineas: p.lineas.slice(0, 12).map((l, i) => ({ n: i + 1, com: [l.est, l.com].filter(Boolean).join(' - ').slice(0, 60), uds: l.uds ?? null, l: l.l ?? null, a: l.a ?? null, h: l.h ?? null, parcial: E.parcial(l) })), ids: [...new Set(p.lineas.map((l) => String(l.guia || '').split('|')[0]).filter(Boolean))] }));
    }
    /** Partidas nombradas por su número en la frase («quita la partida 1.02», «la 03.04 sobra»). */
    partidasNombradas(text) {
      const W = { cero: 0, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
      const t = norm(text || '').replace(/\b(cero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b/g, (w) => String(W[w])).replace(/\b0 (\d)\b/g, '0$1'); // «cero dos» → 02
      const out = [], pad = (x) => String(+x).padStart(2, '0');
      const re = /\b(?:partidas?|la|las|y)\s+(?:numero\s+|n\s+)?(\d{1,2})\s*(?:[.,]|punto|coma)?\s*(\d{1,2})\b/g; let m;
      while ((m = re.exec(t))) { const cod = pad(m[1]) + '.' + pad(m[2]); const p = this.obra.partidas.find((x) => x.codigo === cod); if (p && !out.includes(p)) out.push(p); }
      return out;
    }
    /** Foto de la medición para comparar antes/después: nº, código, total, capítulo y nº de líneas de cada partida. */
    fotoMedicion() {
      try { E.obraChapters(this.obra); } catch (e) { /* sin partidas */ }
      const m = new Map();
      (this.obra.partidas || []).filter((p) => p.lineas.length).forEach((p) => m.set(p.uid, { num: p.codigo, ref: p.ref, r: p.r, u: p.u, total: E.totalOf(p), chap: p.chapTitle, n: p.lineas.length }));
      return m;
    }
    /** Lo que ha cambiado entre dos fotos, dicho en corto («quito 02.03 (pintura…)», «03.01: 12,00 → 9,60 m²»). */
    diferencias(a, b) {
      const out = [], u = (x) => (x === 'm2' ? 'm²' : x === 'm3' ? 'm³' : x);
      const nombre = (x) => { const t = x.r.replace(/\s*\(.*?\)\s*$/, '').toLowerCase(); return t.length <= 70 ? t : t.slice(0, 70).replace(/[\s,]+\S*$/, '') + '…'; };
      const A = [...a.values()], B = [...b.values()];
      const porRefB = new Map(B.map((y) => [y.ref, y])), refsA = new Set(A.map((x) => x.ref));
      const quitadas = [], nuevas = B.filter((y) => !refsA.has(y.ref));
      A.forEach((x) => {
        const y = porRefB.get(x.ref);
        if (!y) { quitadas.push(x); return; }
        if (y.chap !== x.chap) out.push(nombre(y) + ' pasa al capítulo ' + String(y.chap || '').toLowerCase());
        if (Math.abs(y.total - x.total) > 0.005) out.push(y.num + ' (' + nombre(y) + '): ' + fmt(x.total) + ' → ' + fmt(y.total) + ' ' + u(y.u));
      });
      quitadas.forEach((x) => {
        const k = nuevas.findIndex((y) => y.u === x.u && (y.num === x.num || Math.abs(y.total - x.total) < 0.01));
        if (k >= 0) { const y = nuevas.splice(k, 1)[0]; out.push(x.num + ' «' + nombre(x) + '» cambia a «' + nombre(y) + '»'); }
        else out.push('quito ' + x.num + ' (' + nombre(x) + ')');
      });
      nuevas.forEach((y) => out.push('añado ' + y.num + ' (' + nombre(y) + ', ' + fmt(y.total) + ' ' + u(y.u) + ')'));
      return out.slice(0, 12);
    }
    /** Órdenes concretas sobre la medición (las da la IA al corregir): se aplican tal cual y quedan guardadas para los recálculos. */
    aplicarOps(ops) {
      const o = this.obra, fallos = [], aj = o.ajustes || (o.ajustes = { lineas: {}, sustituir: {} });
      aj.lineas = aj.lineas || {}; aj.sustituir = aj.sustituir || {};
      E.obraChapters(o);
      const P = (num) => { const k = String(num || '').trim().replace(/^(\d)\./, '0$1.').replace(/\.(\d)$/, '.0$1'); return o.partidas.find((p) => p.codigo === k && p.lineas.length); };
      const quitar = [];
      let regen = false;
      ops.forEach((op) => {
        const p = op.num ? P(op.num) : null;
        if (op.op !== 'anadir_partida' && !p) { fallos.push('no encuentro la partida ' + (op.num || '(sin número)')); return; }
        const L = p && op.linea ? p.lineas[op.linea - 1] : null;
        switch (op.op) {
          case 'quitar_partida': quitar.push(p); break;
          case 'mover_partida': {
            if (op.capitulo_nuevo) { this.moverPartida(p, null, op.capitulo_nuevo); break; }
            const c = E.obraChapters(o).find((x) => x.codigo === String(op.capitulo).padStart(2, '0')) || this.capituloNombrado('capitulo ' + op.capitulo);
            if (!c) { fallos.push('no encuentro el capítulo ' + op.capitulo); break; }
            this.moverPartida(p, c); break;
          }
          case 'cambiar_partida': {
            const cat = this.dlg.cat; const sig = norm(op.buscar).split(' ').filter((x) => x.length >= 5).map((x) => E.stem(x));
            const res = cat && cat.index ? cat.index.search(op.buscar).filter((r) => r.doc.u === p.u && r.doc.c !== p.ref && sig.some((x) => norm(r.doc.r).split(/\W+/).map((y) => E.stem(y)).includes(x))) : [];
            if (!res.length) { fallos.push('no encuentro en la base «' + op.buscar + '» en ' + p.u); break; }
            aj.sustituir[p.ref] = res[0].doc.c; regen = true; break;
          }
          case 'editar_linea': case 'quitar_linea': {
            if (!L) { fallos.push('la partida ' + p.codigo + ' no tiene línea ' + op.linea); break; }
            if (op.op === 'quitar_linea') { if (L.guia) aj.lineas[L.guia] = { quitada: true }; else p.lineas.splice(op.linea - 1, 1); regen = true; break; }
            const c = {}; if (op.comentario) c.com = op.comentario; ['uds', 'largo', 'ancho', 'alto'].forEach((k, i) => { if (op[k] != null) c[['uds', 'l', 'a', 'h'][i]] = op[k]; });
            if (!Object.keys(c).length) { fallos.push('no me has dicho qué cambiar en la línea ' + op.linea + ' de ' + p.codigo); break; }
            if (L.guia) aj.lineas[L.guia] = Object.assign({}, aj.lineas[L.guia], c); else Object.assign(L, c);
            regen = true; break;
          }
          case 'sin_deducciones': p.lineas.forEach((l) => { if ((l.uds || 0) < 0) { if (l.guia) aj.lineas[l.guia] = { quitada: true }; } }); p.lineas = p.lineas.filter((l) => !((l.uds || 0) < 0 && !l.guia)); regen = true; break;
          case 'anadir_linea': {
            if (op.uds == null && op.largo == null && op.ancho == null && op.alto == null) { fallos.push('faltan las medidas de la línea nueva de ' + p.codigo); break; }
            p.lineas.push({ id: p.lineas.reduce((m, l) => Math.max(m, l.id || 0), 0) + 1, est: '', com: op.comentario || 'Añadida', uds: op.uds ?? 1, l: op.largo ?? null, a: op.ancho ?? null, h: op.alto ?? null, guia: 'manual|' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) });
            regen = true; break;
          }
          case 'anadir_partida': {
            if (!op.buscar) { fallos.push('no sé qué partida añadir'); break; }
            const r = this.aplicarTrabajo({ id: '', codigo: '', buscar: op.buscar, unidad: op.unidad || '', ambito: '', zonas: op.zona ? [op.zona] : [], quitar: false, medidas: (op.uds != null || op.largo != null || op.ancho != null || op.alto != null) ? [{ zona: op.zona || '', comentario: op.comentario || '', uds: op.uds, largo: op.largo, ancho: op.ancho, alto: op.alto }] : [] });
            if (!r) { fallos.push('no encuentro «' + op.buscar + '» en la base ni en lo que has dicho'); break; }
            regen = true;
            if (op.capitulo) this._moverTras = { ref: r.w.c || '', label: r.w.label, capitulo: op.capitulo };
            break;
          }
          default: fallos.push('orden desconocida ' + op.op);
        }
      });
      if (quitar.length) this.quitarPartidas(quitar);
      if (regen) this.regenerar();
      if (this._moverTras) { const t = this._moverTras; this._moverTras = null; const p = o.partidas.find((x) => (t.ref && x.ref === t.ref) || x.r === t.label); const c = p && E.obraChapters(o).find((x) => x.codigo === String(t.capitulo).padStart(2, '0')); if (p && c) this.moverPartida(p, c); }
      this.save();
      return { fallos };
    }
    /** Capítulo nombrado por su número («capítulo 5», «capítulo cinco») o por su nombre («el de pinturas»). */
    capituloNombrado(frase) {
      const caps = E.obraChapters(this.obra), W = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15 };
      const t = norm(frase || '');
      const m = t.match(/\bcapitulo\s+(?:numero\s+)?(\d{1,2}|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince)\b/);
      if (m) { const nn = String(W[m[1]] || +m[1]).padStart(2, '0'); const c = caps.find((x) => x.codigo === nn); if (c) return c; }
      const tras = (t.split(/\bcapitulo\b/)[1] || '').replace(/^\s*(de|del|de la|de los|de las)\s+/, '');
      const pal = tras.split(' ').filter((x) => x.length >= 5).map((x) => x.slice(0, 5));
      if (!pal.length) return null;
      let best = null, nota = 0;
      caps.forEach((c) => { const ws = norm(c.titulo).split(/\W+/).filter((x) => x.length >= 5).map((x) => x.slice(0, 5)); const n = pal.filter((x) => ws.includes(x)).length; if (n > nota) { nota = n; best = c; } });
      return best;
    }
    /** Partida nombrada por número o, si no, por las palabras de su nombre («la pintura del patio»). */
    partidaNombrada(frase) {
      const ps = this.partidasNombradas(frase); if (ps.length) return ps[0];
      const pal = norm(frase || '').split(' ').filter((x) => x.length >= 5 && !/^(partida|capitulo|mueve|muevela|pasala|ponla|llevala|cambia|cambiala|quiero|tiene|tienes|donde|deberia|estar)$/.test(x)).map((x) => x.slice(0, 5));
      let best = null, nota = 0;
      (this.obra.partidas || []).filter((p) => p.lineas.length).forEach((p) => { const ws = norm(p.r || '').split(/\W+/).map((x) => x.slice(0, 5)); const n = pal.filter((x) => ws.includes(x)).length; if (n > nota) { nota = n; best = p; } });
      return nota >= 2 ? best : null;
    }
    /** Mueve una partida a otro capítulo (o a uno nuevo). Se guarda en la obra y se mantiene al recalcular. */
    moverPartida(p, c, nuevoTitulo) {
      const o = this.obra; o.orden = o.orden || {};
      const k = p.ref || p.uid, cambio = c ? { chap: c.chap, chapTitle: c.titulo, chapOrder: c.order, pos: 1e6 } : { chap: 'U-' + Date.now().toString(36), chapTitle: String(nuevoTitulo).toUpperCase(), chapOrder: Math.max(0, ...E.obraChapters(o).map((x) => +x.order || 0)) + 1, pos: 0 };
      o.orden[k] = Object.assign({}, o.orden[k], cambio); Object.assign(p, cambio);
      E.obraChapters(o); this.save();
    }
    /** Órdenes sobre capítulos y movimientos, sin IA: «quita el capítulo de saneamiento», «pasa la 5.13 al capítulo de pinturas». */
    ordenesCapitulo(text) {
      const n = norm(text || '');
      if (/\b(quita|quitar|elimina|eliminar|borra|borrar|fuera|sobra)\w*\b.*\bcapitulo\b/.test(n) && !/\bpartida\b/.test(n)) {
        const c = this.capituloNombrado(text); if (!c) return null;
        this.snapshot();
        const ps = c.partidas.slice(); this.quitarPartidas(ps);
        return 'Quito el capítulo ' + c.codigo + ' (' + c.titulo.toLowerCase() + ') con sus ' + ps.length + ' ' + plural(ps.length, 'partida') + '.';
      }
      if (/\b(mueve\w*|muevela|pasa\w*|pon\w*|lleva\w*|cambia\w*|mete\w*|traslada\w*)\b.*\b(al|a un|en el|a otro|en otro|dentro del)\s+(nuevo\s+)?capitulo\b/.test(n)) {
        const [antes] = n.split(/\b(al|a un|en el|a otro|en otro|dentro del)\s+(nuevo\s+)?capitulo\b/);
        const p = this.partidaNombrada(antes); if (!p) return null;
        const nuevo = n.match(/\b(?:a un|en un|a otro|en otro)?\s*(?:capitulo nuevo|nuevo capitulo)\s+(?:de |del |llamado |que se llame )?(.+)$/);
        this.snapshot();
        if (nuevo && nuevo[1]) { this.moverPartida(p, null, nuevo[1].trim()); return 'Paso la partida «' + p.r.toLowerCase() + '» a un capítulo nuevo: ' + nuevo[1].trim().toUpperCase() + '.'; }
        const c = this.capituloNombrado(n.slice(antes.length)); if (!c) return null;
        if (c.chap === p.chap) return 'La partida «' + p.r.toLowerCase() + '» ya está en el capítulo ' + c.titulo.toLowerCase() + '.';
        this.moverPartida(p, c); return 'Paso la partida «' + p.r.toLowerCase() + '» al capítulo ' + c.titulo.toLowerCase() + '.';
      }
      return null;
    }
    /** «Quita la partida 1.02», «la 3.04 está duplicada», «la 1.02 te la has inventado»: se quita sin esperar a la IA. */
    quitarNombradas(text) {
      const n = norm(text || '');
      if (!/\b(quita\w*|elimina\w*|borra\w*|sobra\w*|fuera|inventad\w*|duplicad\w*|no va|no hace falta|no se hace)\b/.test(n)) return null;
      const ps = this.partidasNombradas(text); if (!ps.length) return null;
      this.snapshot();
      const txt = ps.map((p) => p.codigo + ' (' + p.r.replace(/\s*\(.*?\)\s*$/, '').toLowerCase() + ')');
      this.quitarPartidas(ps);
      return 'Quito ' + (ps.length === 1 ? 'la partida ' : 'las partidas ') + lista(txt) + '.';
    }
    /** Reparación de obras afectadas por un fallo anterior: trabajos de suelo o techo convertidos en «¿cuánto mide la pared…?»
     *  sin respuesta vuelven a medirse con la estancia. */
    repararMed() {
      const g = this.g; if (g.repMed === 1 || !(g.extra || []).length) { g.repMed = 1; return; }
      const sel = G.seleccion(this.obra), resp = g.resp || {};
      g.extra = g.extra.filter((wm) => {
        if (!/_med$/.test(wm.id) || !/^¿Cuánto mide la pared donde va/.test(wm.pide || '')) return true;
        if (Object.keys(resp).some((k) => k.startsWith(wm.id + '|') && (resp[k] || []).length)) return true;
        const baseId = wm.id.replace(/_med$/, ''), sm = sel[wm.id], sb = sel[baseId];
        if (sb && sm && sm.on) { sb.on = true; sb.zonas = [...new Set((sb.zonas || []).concat(sm.zonas || []))]; }
        delete sel[wm.id];
        Object.keys(resp).forEach((k) => { if (k.startsWith(wm.id + '|')) delete resp[k]; });
        return false;
      });
      g.repMed = 1;
    }
    regenerar() {
      this.repararMed();
      this.extender();
      const sel = G.seleccion(this.obra);
      // Si hay demoliciones, siempre hay residuos
      if (sel.gen_residuos && !sel.gen_residuos.on && !sel.gen_residuos.quitado && G.trabajosPara(this.obra).some((w) => sel[w.id] && sel[w.id].on && /^(dem_|fon_dem|ele_dem)|demolic|levantad|desmont|picad/.test(w.id + ' ' + norm(w.label)))) sel.gen_residuos.on = true;
      (this.g.extra || []).forEach((x) => {
        const s = sel[x.id]; if (!s || !s.on || !x.c) return;
        G.TRABAJOS.filter((t) => t.c === x.c && sel[t.id] && sel[t.id].on).forEach((t) => { s.zonas = s.zonas.filter((z) => !sel[t.id].zonas.includes(z)); if (!s.zonas.length) s.on = false; });
      });
      let r = { partidas: 0, preguntas: [] };
      try { r = G.generar(this.obra, this.dlg.cat); } catch (e) { r = { partidas: 0, preguntas: [] }; }
      this.save();
      return r;
    }
    demMaterial(sel2, nuevos, puestos, quitados) {
      const t = this.textoN || '';
      if (!/(demol|quit|levant|pica|arranc|retir)/.test(t) || !/(suelo|solado|soldado|pavimento|baldosa|terrazo|tarima|parquet|laminad)/.test(t)) return;
      const MAT = [['dem_hidraulica', /hidraul/], ['dem_terrazo', /terrazo/], ['dem_tarima', /tarima|parquet/], ['dem_laminado', /laminad/], ['dem_gres', /\bgres\b|ceramic/]];
      // Lo que se pone nuevo no cuenta: «quitar el gres y poner hidráulica»
      const limpio = t.replace(/(poner|pondremos|ponemos|colocar|colocamos|nuevo|nueva|embaldosar|solar|solaremos|acabado)[^,.]*/g, '').replace(/rodapie[^,.]*/g, '');
      const hay = MAT.map(([id, re]) => { const m = limpio.match(re); return m ? { id, i: limpio.lastIndexOf(m[0]), es: new RegExp('\\b(es|son|era|eran|realmente|en realidad)\\b[^,.]{0,40}' + re.source).test(limpio) } : null; }).filter(Boolean);
      if (!hay.length) return;
      const elegido = (hay.find((h) => h.es) || hay.sort((a, b) => b.i - a.i)[0]).id;
      if (!sel2[elegido]) return;
      const otros = MAT.map(([id]) => id).filter((id) => id !== elegido && sel2[id] && sel2[id].on);
      // Zonas: las de la demolición de suelo anterior; si no hay, la estancia en curso
      let zonas = [];
      otros.forEach((id) => { zonas = zonas.concat(sel2[id].zonas || []); });
      const foco = this.g.cFoco || this.g.cZona;
      if (foco && zonas.includes(foco) && !this.textoLargo) zonas = [foco];
      if (!zonas.length && !sel2[elegido].on) { if (!foco) return; zonas = [foco]; }
      const lab = (id) => ((G.TRABAJOS.find((w) => w.id === id) || {}).label || id).toLowerCase();
      // Un solado nuevo del mismo material recién puesto era en realidad la demolición
      const reMat = MAT.find(([id]) => id === elegido)[1];
      G.trabajosPara(this.obra).forEach((w) => {
        if (!nuevos.includes(w.id) || /^dem/.test(w.id) || /demol/.test(norm(w.label)) || !reMat.test(norm(w.label))) return;
        if (!/(es|son|era|eran|corrig|cambi|modific|partida)/.test(t)) return;
        sel2[w.id].on = false; nuevos.splice(nuevos.indexOf(w.id), 1); this._demOk = lab(elegido);
        const i = puestos.indexOf(w.label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase()); if (i >= 0) puestos.splice(i, 1);
      });
      const s = sel2[elegido], nuevo = !s.on;
      if (!nuevo && !otros.length && /\b(corrig\w*|cambi\w*|modific\w*|partida|es|son)\b/.test(t)) this._demOk = lab(elegido);
      if (!zonas.length) return;
      s.zonas = nuevo ? zonas.slice() : Array.from(new Set((s.zonas || []).concat(zonas))); s.on = true; s.todas = false;
      if (nuevo) { nuevos.push(elegido); puestos.push(lab(elegido)); }
      otros.forEach((id) => {
        const o = sel2[id]; const antes = o.zonas.length;
        o.zonas = o.zonas.filter((z) => !zonas.includes(z)); o.todas = false;
        if (!o.zonas.length) o.on = false;
        if (o.zonas.length === antes) return;
        const i = puestos.indexOf(lab(id));
        if (i >= 0) { puestos.splice(i, 1); if (!o.on && nuevos.includes(id)) nuevos.splice(nuevos.indexOf(id), 1); } // recién puesta: se cambia sin decir nada
        else quitados.push(lab(id));
      });
    }
    aplicar(out, text) {
      out = out || {};
      const g = this.g;
      // Mientras se pide una medida, la IA no puede añadir trabajos que no se hayan dicho
      const Pm = g.cPaso;
      const nTr = (out.trabajos || []).length;
      if (Pm && MEDIDA_PASO.test(Pm.campo) && nTr && !VERBO_TRABAJO.test(norm(text || '')) && this.palabrasConSentido(text) < 2) out.trabajos = [];
      // Una frase que solo son números nunca añade trabajos
      if ((out.trabajos || []).length && text && !this.textoLargo && restoNoNumerico(norm(text), /\b(por|de|mas o menos|aproximadamente|unos|unas|la|el|es|son|mide|altura|alto|ancho|largo|pared)\b/g).length <= 2) out.trabajos = [];
      if (nTr && !out.trabajos.length) out.mensaje = ''; // lo que la IA diga de esos trabajos ya no es verdad
      if (out.accion === 'deshacer') {
        if (/\b(deshac|deshaz|atras|anula|borra|quita|elimina|equivocad|no era|no es)/.test(norm(text || ''))) return this.deshacer();
        out.accion = ''; // ruido o frase sin sentido: no se deshace nada
      }
      if (out.accion === 'guiado') { g.cLibre = false; return this.siguiente('Vale, te pregunto yo.'); }
      if (out.accion === 'pausa') { this.io.pause && this.io.pause(); return; }
      const hay = (out.zonas || []).length || (out.trabajos || []).length || (out.ops || []).length || out.contenedores || out.seguridad_pct;
      if (hay) this.snapshot();
      const fotoAntes = this.fotoMedicion();
      const resOps = (out.ops || []).length ? this.aplicarOps(out.ops) : null;
      this.textoN = norm(text || ''); this.textoOrig = text || ''; this.textoRef = /(igual|mismo|misma|como el|como la|que el|que la)\b/.test(this.textoN);
      try { this.nums = this.textoLargo ? [] : G.numeros ? G.numeros(text || '') : []; } catch (e) { this.nums = []; }
      const antes = new Set(Object.entries(G.seleccion(this.obra)).filter(([, v]) => v.on).map(([k]) => k));
      const frases = [];
      this.sketch = null;
      const hechas = [];
      // ¿Lo de descontar es de un trabajo concreto («en la partida del vinilo no descuentes»)? ¿Habla de una sola pared?
      this.paredSola = PARED_SOLA.test(this.textoN);
      this.descTrabajo = null;
      const dd = G.dichoDescontar ? G.dichoDescontar(this.textoOrig || '').valor : null;
      if (dd !== null) {
        const GEN = /^(paredes|techos|suelos|interior|plastica|revestimiento|demolicion|colocacion|suministro|metros|ligero|partida)$/;
        const todos = G.trabajosPara(this.obra), sel0 = G.seleccion(this.obra);
        const dianas = todos.filter((w) => sel0[w.id] && sel0[w.id].on && norm(w.label).split(' ').filter((x) => x.length >= 5 && !GEN.test(x)).some((x) => this.textoN.includes(x.slice(0, 5))));
        if (dianas.length || (/\b(partida|trabajo|tarea)\b/.test(this.textoN) && (out.trabajos || []).length)) this.descTrabajo = { valor: dd, dianas };
      }
      (out.zonas || []).slice(0, 12).forEach((zr) => { try { const r = this.aplicarZona(zr); if (r.txt) hechas.push(r); } catch (e) { /* zona mal formada: se ignora */ } });
      // «Anoto baño.» sobra si en la misma respuesta se dicen datos del baño
      hechas.forEach((r) => { if (/^Anoto /.test(r.txt) && hechas.some((o) => o !== r && norm(o.z.nombre) === norm(r.z.nombre) && !/^Anoto /.test(o.txt))) return; frases.push(r.txt); });
      const puestos = [], quitados = [], fon = new Set(), aplicados = [];
      const pideQuitar = this.textoLargo || /\b(quita|quitar|quitalo|quitala|elimina|eliminar|borra|borrar|no se hace|no hace falta|no hay que|sin|descarta|fuera|cambia|cambiar|en lugar|en vez|mejor|sustituye|no es|no son|no lleva|tampoco)\b/.test(this.textoN);
      (out.trabajos || []).slice(0, 20).forEach((tr) => {
        try {
          if (tr.quitar && !pideQuitar) return; // la IA no puede quitar lo que el usuario no ha pedido quitar
          // Corregir una partida anotada («quita el vinilo de las cuatro paredes») no es demoler nada en la obra
          if (!tr.quitar && /^dem_/.test(tr.id || '') && CORRIGE.test(this.textoN) && !DEMOLER.test(this.textoN)) return;
          const rf = this.trabajoFontaneria(tr); if (rf) { if (rf.txt) fon.add(rf.txt); return; }
          const r = this.aplicarTrabajo(tr); if (!r) return;
          if (!r.quitado) aplicados.push(r.w);
          if (r.medsTxt && antes.has(r.w.id)) frases.push(r.medsTxt);
          if (r.quitado || !antes.has(r.w.id)) (r.quitado ? quitados : puestos).push(r.w.label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase());
          if (!r.quitado) (r.zonas || []).forEach((z) => { z.trabajosOk = true; });
        } catch (e) { /* trabajo mal formado */ }
      });
      if (ok(out.contenedores)) { g.contenedores = Math.round(out.contenedores); g.contenedoresOk = true; frases.push(g.contenedores + ' ' + plural(g.contenedores, 'contenedor', 'contenedores') + ' de residuos.'); }
      if (ok(out.seguridad_pct) && out.seguridad_pct < 20) { g.sysPct = out.seguridad_pct; frases.push('Seguridad y salud al ' + fmt(out.seguridad_pct, 1).replace(/,0$/, '') + ' por ciento.'); }
      fon.forEach((nom) => { const z = this.toma.zonas.find((x) => x.ambito === 'fontaneria' && x.nombre === nom); if (z && !frases.some((f) => f.startsWith(nom + ': fontanería'))) frases.push(this.aplicarZona({ ref: z.id, ambito: 'fontaneria', nombre: nom, tramos: [], huecos: [], faldones: [] }).txt); });
      // Cambio de idea («mejor que sea…», «en lugar de…»): si la IA no quitó el anterior, se quita el parecido anotado hace poco
      const cambio = /(en lugar de|en vez de|mejor que sea|mejor una|mejor un|no hace falta que sea|me lo he pensado|cambialo por|cambiala por|sustituye|basta (con|que sea))/.test(this.textoN);
      const sel2 = G.seleccion(this.obra), recientes = (g.cRecientes || []).flat();
      const nuevos = Object.entries(sel2).filter(([k, v]) => v.on && !antes.has(k)).map(([k]) => k);
      if (cambio && !quitados.length && nuevos.length) {
        const todos = G.trabajosPara(this.obra);
        nuevos.forEach((idN) => {
          const wn = todos.find((w) => w.id === idN); if (!wn) return;
          // Familia del trabajo: soleras, bases y recrecidos son intercambiables; si no, la primera palabra
          const tipo = (w) => { const l = norm(w.label); return /^(solera|base|recrecido|nivelac|autonivel|mortero de nivel)/.test(l) ? 'base' : /^(enfoscado|guarnecido|revoco|enlucido)/.test(l) ? 'revest' : l.split(' ')[0].slice(0, 5); };
          todos.filter((w) => w.id !== idN && antes.has(w.id) && recientes.includes(w.id) && w.ambito === wn.ambito && w.u === wn.u && w.regla === wn.regla && tipo(w) === tipo(wn) && sel2[w.id].zonas.some((z) => sel2[idN].zonas.includes(z))).forEach((w) => {
            sel2[w.id].zonas = sel2[w.id].zonas.filter((z) => !sel2[idN].zonas.includes(z)); sel2[w.id].todas = false;
            if (!sel2[w.id].zonas.length) sel2[w.id].on = false;
            quitados.push(w.label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase());
          });
        });
      }
      // «Picar las paredes»: una sola demolición de revestimiento, la que corresponde al nuevo
      const dosDem = nuevos.includes('dem_enfosc') && nuevos.includes('dem_yeso') && !(/enfoscad/.test(this.textoN) && /yeso|guarnec/.test(this.textoN.replace(/(poner|pondremos|volver a hacer|nuevo|nueva)[^,.]*(yeso|guarnec)\w*/g, '')));
      if (dosDem) {
        const quita = sel2.rev_enfosc && sel2.rev_enfosc.on && !(sel2.rev_yeso && sel2.rev_yeso.on) ? 'dem_yeso' : 'dem_enfosc';
        sel2[quita].on = false; nuevos.splice(nuevos.indexOf(quita), 1);
        const i = puestos.indexOf((G.TRABAJOS.find((w) => w.id === quita) || {}).label.toLowerCase()); if (i >= 0) puestos.splice(i, 1);
      }
      // Demolición de un suelo de otro material («no es gres, es baldosa hidráulica»): se cambia la DEMOLICIÓN, nunca se añade un solado nuevo
      this._demOk = '';
      this.demMaterial(sel2, nuevos, puestos, quitados);
      if (this._demOk && !puestos.length && !quitados.length) frases.push('Queda ' + this._demOk + '.');
      g.cRecientes = (g.cRecientes || []).concat([nuevos]).slice(-4);
      if (this.descTrabajo) {
        const ws = this.descTrabajo.dianas.length ? this.descTrabajo.dianas : aplicados, s3 = G.seleccion(this.obra), v = this.descTrabajo.valor;
        ws.forEach((w) => [w.id.replace(/_med$/, ''), w.id.replace(/_med$/, '') + '_med'].forEach((id) => { if (s3[id]) s3[id].descontar = v; }));
        const nombres = [...new Set(ws.map((w) => w.label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase()))];
        if (nombres.length) frases.push((v ? 'Descuento los huecos en ' : 'Sin descontar huecos en ') + lista(nombres) + '.');
      }
      let voz = null;
      if (puestos.length) { frases.push('Apunto ' + lista(puestos) + '.'); if (puestos.length > 2) voz = 'Apunto ' + puestos.length + ' trabajos.'; }
      if (quitados.length) { frases.push('Quito ' + lista(quitados) + '.'); if (voz) voz += ' Quito ' + lista(quitados) + '.'; }
      const vozDe = (t) => (voz ? t.replace('Apunto ' + lista(puestos) + '.', voz.replace(/ Quito .*$/, '')) : t);
      g.contenedoresOk = g.contenedoresOk || false;
      const r = hay || out.accion === 'generar' ? this.regenerar() : null;
      if (this.sketch && this.sketch.planta && this.io.sketch) this.io.sketch(plantaSVG(this.sketch.planta), 'Planta ' + this.sketch.nombre);
      // Lo que ha cambiado de verdad en la medición (no lo que dice la IA que ha hecho)
      const cambios = this.diferencias(fotoAntes, this.fotoMedicion());
      if (resOps) {
        if (cambios.length) frases.push('Hecho: ' + cambios.join('; ') + '.');
        if (resOps.fallos.length) frases.push('No he podido: ' + resOps.fallos.join('; ') + '.');
        if (!cambios.length && !resOps.fallos.length) frases.push('No ha cambiado nada en la medición.');
      }
      // Lo que dice: lo anotado (fiable, sale de los datos) + el mensaje de la IA + su pregunta
      let txt = frases.join(' ');
      let msg = (out.mensaje || '').trim();
      if (resOps) msg = ''; // con órdenes sobre la medición, manda lo comprobado
      // La IA dice que ha hecho algo y la medición no ha cambiado: se dice la verdad
      if (msg && !cambios.length && /\b(he (quitado|cambiado|movido|corregido|eliminado|sustituido|puesto|a[nñ]adido)|ya est[aá]|hecho|listo|quito|cambio|muevo|corrijo)\b/i.test(msg) && !frases.length) msg = 'No ha cambiado nada en la medición. Dime el número de la partida y qué hay que cambiar.';
      if (msg && (!txt || !/\d/.test(msg))) txt = (txt ? txt + ' ' : '') + msg;
      // Si preguntaba algo y la IA no ha contestado, contesta la app con lo anotado
      if (!hay && !msg && !(out.pregunta || '').trim() && /^(y )?(como|cuanto|cuantos|cuantas|que|cuales|donde|dime)\b/.test(this.textoN)) return this.responderConsulta(text, this.textoN);
      let preg = (out.pregunta || '').trim();
      if (out.accion === 'generar' && this.guiado) { g.cFin = true; return this.siguiente(txt); }
      if (out.accion === 'generar') {
        const f = this.faltan();
        if (!preg && f.length) preg = preguntaDe(this._faltan[0]);
        if (!f.length) {
          const n = this.obra.partidas.length;
          txt = (txt ? txt + ' ' : '') + 'Mediciones generadas: ' + n + ' ' + plural(n, 'partida') + '. Puedes revisarlas en pantalla, exportar el PDF o seguir contándome.';
          g.cPregunta = '';
          return this.ask(txt, [{ label: 'Exportar PDF', value: 'exporta el pdf' }, { label: 'Compartir archivos', value: 'compartir los archivos' }, { label: 'Ver trabajos', value: 'ver trabajos' }]);
        }
      }
      g.cPregunta = preg || '';
      if (this.guiado && out.accion !== 'generar') {
        this.marcarPaso(out, text);
        // El foco sigue en la zona que se estaba midiendo, salvo que el usuario cambie de sitio
        const P = g.cPaso, cambiaSitio = /^(vamos|pasamos|ahora|seguimos|empezamos|nos vamos|vamonos)\b/.test(this.textoN) || (P && /^(inicio|nueva|mas)$/.test(P.campo));
        if (cambiaSitio && g.cZona) g.cFoco = g.cZona;
        // La IA solo pregunta si algo es ambiguo; si no, pregunta la app lo siguiente
        if (preg && !hay) return this.ask((txt && txt !== 'Vale.' ? txt + ' ' : '') + preg, this.chips(out.opciones));
        const pre = txt && !/^(vale|anotado)\.?$/i.test(txt) ? txt : '';
        return this.siguiente(pre, { avanza: !!hay, vozPre: pre ? vozDe(pre) : '' });
      }
      this.save();
      if (preg) return this.ask((txt ? txt + ' ' : '') + preg, this.chips(out.opciones), { voz: vozDe((txt ? txt + ' ' : '') + preg) });
      if (!txt) txt = hay ? 'Anotado.' : 'Vale.';
      return this.ask(txt, this.chips(out.opciones), { voz: vozDe(txt) });
    }
    aGuiado() {
      this.obra.modo = 'guiado';
      this.save();
      const gu = this.dlg.guia; if (!gu) return;
      if (this.toma.zonas.length) { gu.g.fin = false; return gu.say('mas_zona', {}, 'Vale, te pregunto yo. Lo anotado se queda.'); }
      this.obra.ambito = null; return gu.start('Vale, te pregunto yo.');
    }
  }
  const near = (a, b) => Math.abs(a - b) < 0.011;
  /** El trabajo va solo en una parte de la estancia («en una de las paredes», «la pared norte», «un paño»). */
  const PARED_SOLA = /\b(una|esa|sola|unica|otra) (sola )?pared\b|\buna de las paredes\b|\bla pared (norte|sur|este|oeste|del fondo|de enfrente|principal|izquierda|derecha|de la (ventana|puerta|tele|television|cama|entrada))\b|\b(un|ese|el) pano\b|\bsolo (en )?(una|la) pared\b/;
  /** Medidas dichas como respuesta corta («dos 33 por 2,20», «cuatro, 95 por 3 m», «335», «95 por 3»), en metros.
   *  null si la frase dice algo más que medidas (entonces la interpreta la IA). */
  function medidasDichas(text) {
    const W = { uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
    let t = norm(text).replace(/\s+metros?\s+(?=(con|y)\s)/g, ' ').replace(/\b(\d+) (\d+)(?=\b)/g, (m, a, b) => (b.length === 2 && +a < 20 ? a + ',' + b : m));
    t = t.replace(/\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)(?:\s*,)?\s+(\d{2})\b/g, (m, a, b) => W[a] + ',' + b); // «dos 33», «cuatro, 95»
    t = t.replace(/\b(\d{1,2})\s*,\s+(\d{2})\b/g, '$1,$2'); // «4, 95»
    t = t.replace(/(?<!\b(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y )\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/g, (w) => String(W[w])); // «ochenta y cinco» se queda en palabras (85)
    t = t.replace(/\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|\d+)\s+y\s+medio\b/g, (m, a) => (W[a] || a) + ',5'); // «dos y medio» → 2,5
    if (restoNoNumerico(t, /\b(por|x|de|ancho|alto|altura|largo|el|la|mide|son|es|tiene|hay|unos|unas|aproximadamente|mas o menos|espesor|grueso|uds?|unidades?|a|desde|la esquina)\b/g).length > 2) return null;
    const ns = (G.numeros ? G.numeros(t) : []).filter((x) => x > 0);
    if (!ns.length || ns.length > 3) return null;
    return ns.map((x) => (x >= 20 ? round2(x / 100) : x)); // 335 → 3,35 · 95 → 0,95
  }
  const esDemolicion = (w) => /^dem_|^(fon|ele)_dem$/.test(w.id || '') || /^(demolicion|levantado|desmontaje|picado|arranque|eliminacion|retirada)\b/.test(norm(w.label || ''));
  /** ¿Se ha dicho quitar ese elemento? Verbo de demoler cerca de una palabra del elemento (en la frase o en la visita). */
  function demolicionDicha(w, texto) {
    const t = ' ' + norm(texto || '') + ' ';
    if (!t.trim()) return true; // sin texto (p. ej. al abrir una obra) no se juzga
    const VERBO = /\b(quit|levant|demol|retir|arranc|pica|picar|picad|sac|elimin|desmont|derrib|tira|tirar|cambi|sustitu|renov|reemplaz)\w*/g;
    const R = w.regla || '';
    const ELEM = R === 'suelo' ? /(suelo|pavimento|solado|baldosa|terrazo|tarima|parquet|lamina|gres|hidraulic|moqueta|terrazo)/ : R === 'paredes' ? /(pared|alicat|azulej|revest|enfosc|yeso|guarnec|papel|zocalo|ceramica)/
      : R === 'techo' ? /(techo|escayol|placa|plafon)/ : R === 'rodapie' ? /(rodapie|zocalo)/ : new RegExp('(' + norm(w.label).split(' ').filter((x) => x.length >= 5 && !/^(demolicion|levantado|desmontaje|picado|arranque|eliminacion|retirada)$/.test(x)).map((x) => x.slice(0, 5)).join('|') + ')');
    let m;
    while ((m = VERBO.exec(t))) { const zona = t.slice(Math.max(0, m.index - 50), m.index + 70); if (ELEM.test(zona)) return true; }
    return false;
  }
  /** La frase corrige algo ya anotado (no es un trabajo nuevo de obra). */
  const CORRIGE = /\b(has puesto|has anotado|esta puesto|esta anotad\w*|estan puest\w*|en las mediciones|en la medicion|duplicad\w*|solo hay que dejar|dejar solo|deja solo|dejar uno|solo (se )?aplica|te (la|lo) has inventado|no es asi|me refiero|de las cuatro paredes)\b/;
  const DEMOLER = /\b(demol\w*|derrib\w*|picar|pica|picado|arrancar|arranca|levantar|levanta|desmontar|desmonta)\b/;
  function art(nom) { const n = norm(nom), w0 = n.split(' ')[0]; return ((/(a|ion|ad)$/.test(w0) && !/^(dia|sofa|clima|sistema|tema|programa)$/.test(w0)) || /^(cocina|terraza|galeria|entrada|habitacion|escalera|cubierta|fachada|piscina|zona|planta|sala|despensa|bodega|nave|oficina)/.test(n) ? 'la ' : 'el ') + nom.toLowerCase(); }
  /** Pregunta natural para un dato que falta. */
  function preguntaDe(f) {
    if (!f) return '';
    if (f.preg) return f.preg;
    const a = art(f.z.nombre);
    if (/altura/.test(f.falta)) return '¿Qué altura tiene ' + a + '?';
    if (/planta|largo y el ancho|^las medidas$/.test(f.falta)) return '¿Qué medidas tiene ' + a + '? Largo por ancho, o pared a pared.';
    if (/ancho y el alto/.test(f.falta)) return '¿Qué ancho y qué alto tiene ' + a + '?';
    if (/profundidad/.test(f.falta)) return '¿Qué profundidad tiene ' + a + '?';
    if (/faldones/.test(f.falta)) return '¿Cuánto miden los faldones de ' + a + '? Ancho por largo de cada uno.';
    if (/hueco/.test(f.falta)) return '¿Qué medidas tienen las puertas y ventanas ' + (a.startsWith('el ') ? 'del ' + a.slice(3) : 'de ' + a) + '?';
    return '¿' + cap(f.falta) + ' de ' + a + '?';
  }
  function lista(xs) { xs = [...new Set(xs)]; if (xs.length <= 1) return xs[0] || ''; if (xs.length > 4) return xs.slice(0, 3).join(', ') + ' y ' + (xs.length - 3) + ' trabajos más'; return xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]; }

  const api = { Conversa };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Conversa = api;
})(typeof self !== 'undefined' ? self : this);
