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
    // Trazo cerrado: se parte por el punto más lejano del inicio y se simplifica cada mitad
    let far = 0, fd = 0; trazo.forEach((p, i) => { const d = Math.hypot(p.x - trazo[0].x, p.y - trazo[0].y); if (d > fd) { fd = d; far = i; } });
    const ida = simplificar(trazo.slice(0, far + 1), diag * 0.06), vuelta = simplificar(trazo.slice(far).concat([trazo[0]]), diag * 0.06);
    let pts = ida.slice(0, -1).concat(vuelta);
    if (pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < diag * 0.25) pts = pts.slice(0, -1);
    // Segmentos con su dirección dominante; los consecutivos con la misma dirección se juntan
    let seg = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y;
      if (Math.hypot(dx, dy) < diag * 0.05) continue;
      const dir = Math.abs(dx) >= Math.abs(dy) ? 'H' : 'V';
      const prev = seg[seg.length - 1];
      if (prev && prev.dir === dir) { prev.pts.push(b); continue; }
      seg.push({ dir, pts: [a, b] });
    }
    if (seg.length > 1 && seg[0].dir === seg[seg.length - 1].dir) { const u = seg.pop(); seg[0].pts = u.pts.concat(seg[0].pts); }
    if (seg.length < 4 || seg.length % 2) return null;
    // Cada horizontal a su y media, cada vertical a su x media; los vértices, en los cruces
    seg.forEach((s) => { s.c = s.dir === 'H' ? s.pts.reduce((a, p) => a + p.y, 0) / s.pts.length : s.pts.reduce((a, p) => a + p.x, 0) / s.pts.length; });
    let v = seg.map((s, i) => { const t = seg[(i + 1) % seg.length]; return s.dir === 'H' ? { x: t.c, y: s.c } : { x: s.c, y: t.c }; });
    // Sentido horario en pantalla (área con y hacia abajo positiva)
    let dirs = seg.map((s) => s.dir);
    if (area2(v) < 0) { v = v.slice().reverse(); dirs = dirs.slice(); }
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
    forma.paredes.forEach((pa, i) => {
      const a = P(v[i]), b = P(v[(i + 1) % v.length]), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // etiqueta hacia fuera de la estancia
      const ox = pa.dir === 'V' ? (v[i].x < cx ? -1 : 1) : 0, oy = pa.dir === 'H' ? (v[i].y < cy ? -1 : 1) : 0;
      const act = siguiente === i + 1, dicho = largos && largos[i] > 0;
      h += '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" class="cq-pared' + (act ? ' act' : dicho ? ' ok' : '') + '"/>';
      const tx = mx + ox * 18, ty = my + oy * 16 + 4;
      h += '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" class="cq-n' + (act ? ' act' : '') + '" text-anchor="middle">' + (dicho ? (i + 1) + ': ' + String(Math.round(largos[i] * 100) / 100).replace('.', ',') : 'P' + (i + 1)) + '</text>';
    });
    // Puertas y ventanas: hueco sobre la pared y, con medidas, tres cotas (esquina · hueco · resto)
    (huecos || []).forEach((hu) => {
      const i = hu.pared - 1; if (i < 0 || i >= v.length) return;
      const a = P(v[i]), b = P(v[(i + 1) % v.length]), Lp = largos && largos[i] > 0 ? largos[i] : null;
      let t0, t1;
      if (Lp && hu.an) { const w = Math.min(1, hu.an / Lp); const ini = hu.dist >= 0 ? Math.min(1 - w, hu.dist / Lp) : (hu.t != null ? Math.max(0, Math.min(1 - w, hu.t - w / 2)) : (1 - w) / 2); t0 = ini; t1 = ini + w; }
      else { const c = hu.t != null ? hu.t : 0.5; t0 = Math.max(0, c - 0.08); t1 = Math.min(1, c + 0.08); }
      const q = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const p0 = q(t0), p1 = q(t1);
      h += '<line x1="' + p0.x.toFixed(1) + '" y1="' + p0.y.toFixed(1) + '" x2="' + p1.x.toFixed(1) + '" y2="' + p1.y.toFixed(1) + '" class="cq-hueco ' + (hu.tipo === 'ventana' ? 'ven' : 'pue') + '"/>';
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
