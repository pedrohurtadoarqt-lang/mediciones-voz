/* ============================================================
 * CROQUIS — forma de la estancia dibujada con el dedo.
 * El trazo se simplifica y se endereza a ángulos rectos; las paredes se numeran
 * en sentido horario empezando por la de arriba a la izquierda. Con las
 * longitudes dictadas («pared 1 cuatro veinte…») salen los tramos con sus
 * giros para el cálculo de la planta. Las dos últimas paredes se pueden
 * calcular por cierre. Sin DOM: se prueba en Node.
 * ============================================================ */
(function (root) {
  'use strict';

  /** Douglas-Peucker: quita los puntos que sobran del trazo. */
  function simplificar(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const d = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1; return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / L; };
    let max = 0, idx = 0;
    for (let i = 1; i < pts.length - 1; i++) { const v = d(pts[i], pts[0], pts[pts.length - 1]); if (v > max) { max = v; idx = i; } }
    if (max <= eps) return [pts[0], pts[pts.length - 1]];
    return simplificar(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplificar(pts.slice(idx), eps));
  }
  const area2 = (v) => v.reduce((a, p, i) => { const q = v[(i + 1) % v.length]; return a + (p.x * q.y - q.x * p.y); }, 0);

  /**
   * Trazo libre → polígono de ángulos rectos.
   * Devuelve { vertices:[{x,y}], paredes:[{n, dir:'H'|'V', giro:'derecha'|'izquierda'}] } en sentido horario
   * (coordenadas de pantalla, y hacia abajo), o null si no sale una forma cerrada razonable.
   */
  function enderezar(trazo) {
    if (!trazo || trazo.length < 6) return null;
    const xs = trazo.map((p) => p.x), ys = trazo.map((p) => p.y);
    const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (diag < 20) return null;
    // 1) Trazo remuestreado a paso fijo y cerrado
    const paso = Math.max(1.5, diag / 160), pts = [trazo[0]];
    const cerrado = trazo.concat([trazo[0]]);
    for (let i = 1; i < cerrado.length; i++) {
      let a = pts[pts.length - 1]; const b = cerrado[i];
      let d = Math.hypot(b.x - a.x, b.y - a.y);
      while (d >= paso) { const t = paso / d; a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; pts.push(a); d = Math.hypot(b.x - a.x, b.y - a.y); }
    }
    const N = pts.length; if (N < 12) return null;
    // 2) Dirección de cada tramo corto (derecha, abajo, izquierda, arriba), mirando una cuerda de ~3 % de la diagonal
    const w = Math.max(2, Math.round(diag * 0.03 / paso));
    const dirs = pts.map((p, i) => { const q = pts[(i + w) % N], dx = q.x - p.x, dy = q.y - p.y; return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'R' : 'L') : (dy >= 0 ? 'D' : 'U'); });
    // 3) Tramos de dirección constante; los muy cortos (temblor o esquina redondeada) se absorben
    let runs = [];
    dirs.forEach((d, i) => { const r = runs[runs.length - 1]; if (r && r.d === d) r.idx.push(i); else runs.push({ d, idx: [i] }); });
    if (runs.length > 1 && runs[0].d === runs[runs.length - 1].d) { const u = runs.pop(); runs[0].idx = u.idx.concat(runs[0].idx); }
    const largo = (r) => r.idx.length * paso, minimo = Math.max(8, diag * 0.035);
    const juntar = () => { const o = []; runs.forEach((r) => { const p = o[o.length - 1]; if (p && p.d === r.d) p.idx = p.idx.concat(r.idx); else o.push(r); }); if (o.length > 1 && o[0].d === o[o.length - 1].d) { const u = o.pop(); o[0].idx = u.idx.concat(o[0].idx); } runs = o; };
    for (let guard = 0; guard < 200 && runs.length > 2; guard++) {
      let k = -1, m = Infinity;
      runs.forEach((r, i) => { if (largo(r) < minimo && largo(r) < m) { m = largo(r); k = i; } });
      if (k < 0) break;
      // el tramo corto se reparte con el vecino más largo
      const a = runs[(k - 1 + runs.length) % runs.length], b = runs[(k + 1) % runs.length];
      (largo(a) >= largo(b) ? a : b).idx.push(...runs[k].idx); runs.splice(k, 1); juntar();
    }
    // 4) Idas y vueltas (derecha y luego izquierda): se queda el tramo más largo
    const eje = (d) => (d === 'R' || d === 'L' ? 'H' : 'V');
    for (let guard = 0; guard < 50; guard++) {
      const k = runs.findIndex((r, i) => eje(r.d) === eje(runs[(i + 1) % runs.length].d));
      if (k < 0 || runs.length <= 4) break;
      const b = (k + 1) % runs.length; if (largo(runs[k]) >= largo(runs[b])) runs.splice(b, 1); else runs.splice(k, 1); juntar();
    }
    if (runs.length < 4 || runs.length % 2 || runs.some((r, i) => eje(r.d) === eje(runs[(i + 1) % runs.length].d))) return null;
    // 5) Cada horizontal a su y media, cada vertical a su x media (sin los extremos, que se curvan en las esquinas)
    const seg = runs.map((r) => {
      const n = r.idx.length, c = r.idx.slice(Math.floor(n * 0.2), Math.max(Math.floor(n * 0.2) + 1, Math.ceil(n * 0.8))).map((i) => pts[i]);
      return { dir: eje(r.d), c: eje(r.d) === 'H' ? c.reduce((s, p) => s + p.y, 0) / c.length : c.reduce((s, p) => s + p.x, 0) / c.length };
    });
    let v = seg.map((s, i) => { const t = seg[(i + 1) % seg.length]; return s.dir === 'H' ? { x: t.c, y: s.c } : { x: s.c, y: t.c }; });
    // Sentido horario en pantalla (área con y hacia abajo positiva)
    if (area2(v) < 0) v = v.slice().reverse();
    // Paredes = lados entre vértices consecutivos; la 1.ª, la de arriba a la izquierda
    const lados = v.map((p, i) => ({ a: p, b: v[(i + 1) % v.length] }));
    let ini = 0, mejor = Infinity;
    lados.forEach((l, i) => { if (Math.abs(l.a.y - l.b.y) > 1e-6) return; const k = Math.min(l.a.y, l.b.y) * 10 + Math.min(l.a.x, l.b.x) * 0.01; if (k < mejor) { mejor = k; ini = i; } });
    const orden = lados.slice(ini).concat(lados.slice(0, ini));
    const verts = orden.map((l) => l.a);
    const paredes = orden.map((l, i) => {
      const s = orden[(i + 1) % orden.length];
      const cr = (l.b.x - l.a.x) * (s.b.y - s.a.y) - (l.b.y - l.a.y) * (s.b.x - s.a.x);
      return { n: i + 1, dir: Math.abs(l.a.y - l.b.y) < 1e-6 ? 'H' : 'V', giro: cr > 0 ? 'derecha' : 'izquierda' };
    });
    return { vertices: verts, paredes };
  }

  /** Rectángulo de plantilla (paredes 1-4). */
  function rectangulo() {
    const vertices = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
    return { vertices, paredes: [1, 2, 3, 4].map((n) => ({ n, dir: n % 2 ? 'H' : 'V', giro: 'derecha' })) };
  }

  /**
   * Longitudes que faltan por cierre: en una forma de ángulos rectos, las horizontales «hacia la derecha»
   * suman lo mismo que «hacia la izquierda», y lo mismo las verticales. Con todas menos una de cada
   * dirección, la que falta sale sola. Devuelve { largos:[…], calculadas:[nº…], descuadre } o null.
   */
  function completar(forma, largos) {
    const n = forma.paredes.length, L = largos.slice(0, n);
    // sentido de cada pared (+1/-1) a partir de los vértices del croquis
    const sg = forma.paredes.map((p, i) => { const a = forma.vertices[i], b = forma.vertices[(i + 1) % n]; return p.dir === 'H' ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y); });
    const calculadas = [];
    ['H', 'V'].forEach((d) => {
      const idx = forma.paredes.map((p, i) => (p.dir === d ? i : -1)).filter((i) => i >= 0);
      const faltan = idx.filter((i) => !(L[i] > 0));
      if (faltan.length === 1) {
        const i = faltan[0], s = idx.filter((j) => j !== i).reduce((a, j) => a + sg[j] * L[j], 0), v = Math.round(Math.abs(s) * 100) / 100;
        if (v > 0 && Math.sign(-s) === sg[i]) { L[i] = v; calculadas.push(i + 1); }
      }
    });
    if (L.some((x) => !(x > 0))) return null;
    const cierre = (d) => Math.abs(forma.paredes.reduce((a, p, i) => a + (p.dir === d ? sg[i] * L[i] : 0), 0));
    return { largos: L, calculadas, descuadre: Math.round(Math.max(cierre('H'), cierre('V')) * 100) / 100 };
  }

  /** Tramos para el cálculo de la planta (formato de la toma: {largo, giro, angulo}). */
  const tramos = (forma, largos) => forma.paredes.map((p, i) => ({ largo: largos[i], giro: p.giro, angulo: 90 }));

  /** Pared y posición (0-1 a lo largo) más cercanas a un punto del dibujo, en coordenadas del croquis. */
  function paredEn(forma, p) {
    const v = forma.vertices; let mejor = null;
    forma.paredes.forEach((pa, i) => {
      const a = v[i], b = v[(i + 1) % v.length], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)), d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
      if (!mejor || d < mejor.d) mejor = { pared: i + 1, t, d };
    });
    return mejor;
  }
  /** Dibujo SVG con las paredes numeradas (la siguiente a medir, resaltada), las medidas dichas y los huecos con sus cotas. */
  /** Escala del dibujo (viewBox 300×220) para una forma. */
  function marco(forma) {
    const v = forma.vertices, xs = v.map((p) => p.x), ys = v.map((p) => p.y);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const W = 300, H = 220, m = 34, k = Math.min((W - 2 * m) / ((maxx - minx) || 1), (H - 2 * m) / ((maxy - miny) || 1));
    return { minx, maxx, miny, maxy, W, H, m, k };
  }
  /** Punto del dibujo (coordenadas del viewBox) → coordenadas del croquis. */
  function desdeSVG(forma, x, y) { const f = marco(forma); return { x: (x - f.m) / f.k + f.minx, y: (y - f.m) / f.k + f.miny, k: f.k }; }
  function svg(forma, largos, siguiente, huecos) {
    const v = forma.vertices, { minx, maxx, miny, maxy, W, H, m, k } = marco(forma);
    const P = (p) => ({ x: m + (p.x - minx) * k, y: m + (p.y - miny) * k });
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    let h = '<svg class="croquis-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Croquis con ' + v.length + ' paredes numeradas">';
    h += '<polygon points="' + v.map((p) => { const q = P(p); return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ') + '" class="cq-suelo"/>';
    const etq = [];
    forma.paredes.forEach((pa, i) => {
      const a = P(v[i]), b = P(v[(i + 1) % v.length]), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // etiqueta hacia fuera de la estancia: la normal exterior del lado (polígono en sentido horario)
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ox = (b.y - a.y) / L * -1, oy = (b.x - a.x) / L;
      const act = siguiente === i + 1, dicho = largos && largos[i] > 0;
      h += '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" class="cq-pared' + (act ? ' act' : dicho ? ' ok' : '') + '"/>';
      const txt = dicho ? (i + 1) + ': ' + String(Math.round(largos[i] * 100) / 100).replace('.', ',') : 'P' + (i + 1);
      etq.push({ x: mx - ox * 16, y: my - oy * 14, ox: -ox, oy: -oy, w: txt.length * 7.5 + 4, txt, act, n: i + 1 });
    });
    // Sin etiquetas montadas (paredes cortas, como las de un pilar): se apartan hacia fuera o a lo largo
    for (let it = 0; it < 12; it++) {
      let mov = false;
      etq.forEach((e, i) => etq.slice(0, i).forEach((f) => {
        if (Math.abs(e.x - f.x) < (e.w + f.w) / 2 && Math.abs(e.y - f.y) < 15) { e.x += e.ox * 12 + (e.oy ? (e.x >= f.x ? 8 : -8) : 0); e.y += e.oy * 12 + (e.ox ? (e.y >= f.y ? 7 : -7) : 0); mov = true; }
      }));
      if (!mov) break;
    }
    etq.forEach((e) => { const x = Math.max(e.w / 2 + 2, Math.min(W - e.w / 2 - 2, e.x)), y = Math.max(12, Math.min(H - 4, e.y + 4)); h += '<g class="cq-et" data-pared="' + e.n + '"><rect x="' + (x - e.w / 2 - 4).toFixed(1) + '" y="' + (y - 16).toFixed(1) + '" width="' + (e.w + 8).toFixed(1) + '" height="22" rx="6" class="cq-et-bg"/><text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" class="cq-n' + (e.act ? ' act' : '') + '" text-anchor="middle">' + e.txt + '</text></g>'; });
    // Puertas y ventanas: hueco sobre la pared y, con medidas, tres cotas (esquina · hueco · resto)
    (huecos || []).forEach((hu) => {
      const i = hu.pared - 1; if (i < 0 || i >= v.length) return;
      const a = P(v[i]), b = P(v[(i + 1) % v.length]), Lp = largos && largos[i] > 0 ? largos[i] : null;
      let t0, t1;
      if (Lp && hu.an) { const w = Math.min(1, hu.an / Lp); const ini = hu.dist >= 0 ? Math.min(1 - w, hu.dist / Lp) : (hu.t != null ? Math.max(0, Math.min(1 - w, hu.t - w / 2)) : (1 - w) / 2); t0 = ini; t1 = ini + w; }
      else { const c = hu.t != null ? hu.t : 0.5; t0 = Math.max(0, c - 0.08); t1 = Math.min(1, c + 0.08); }
      const q = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const p0 = q(t0), p1 = q(t1);
      const ln = (cls) => '<line x1="' + p0.x.toFixed(1) + '" y1="' + p0.y.toFixed(1) + '" x2="' + p1.x.toFixed(1) + '" y2="' + p1.y.toFixed(1) + '" class="' + cls + '"/>';
      h += '<g data-hueco="' + (hu.id || '') + '">' + ln('cq-hueco-toque') + ln('cq-hueco ' + (hu.tipo === 'ventana' ? 'ven' : 'pue') + (hu.an && hu.al ? '' : ' falta')) + '</g>';
      const pa = forma.paredes[i], ox = pa.dir === 'V' ? (v[i].x < cx ? 1 : -1) : 0, oy = pa.dir === 'H' ? (v[i].y < cy ? 1 : -1) : 0; // cotas hacia dentro
      const cota = (ta, tb, txt) => { const m1 = q((ta + tb) / 2); h += '<text x="' + (m1.x + ox * 14).toFixed(1) + '" y="' + (m1.y + oy * 12 + 3).toFixed(1) + '" class="cq-cota" text-anchor="middle">' + txt + '</text>'; };
      const f = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
      if (Lp && hu.an) {
        cota(t0, t1, f(hu.an));
        if (hu.dist >= 0) { if (hu.dist > 0.05) cota(0, t0, f(hu.dist)); const r = Lp - hu.dist - hu.an; if (r > 0.05) cota(t1, 1, f(r)); }
      } else cota(t0, t1, hu.tipo === 'ventana' ? 'V' : 'P');
    });
    // flecha del sentido de numeración en la pared 1 (si no hay huecos encima)
    const a0 = P(v[0]), b0 = P(v[1 % v.length]);
    if (!(huecos || []).some((x) => x.pared === 1)) h += '<text x="' + ((a0.x + b0.x) / 2).toFixed(1) + '" y="' + ((a0.y + b0.y) / 2 + 16).toFixed(1) + '" class="cq-flecha" text-anchor="middle">→</text>';
    return h + '</svg>';
  }

  const api = { enderezar, rectangulo, completar, tramos, svg, simplificar, paredEn, desdeSVG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Croquis = api;
})(typeof self !== 'undefined' ? self : this);
