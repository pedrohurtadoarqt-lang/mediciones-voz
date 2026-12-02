// ============================================================
// Mediciona · Nota de audio de la visita
// POST { modo: 'transcribir', audio (base64), mime }       → { texto }
// POST { modo: 'procesar', transcripcion, zonas, trabajos } → { result } (mismo formato que el modo conversación)
// POST { modo: 'certificar', transcripcion, partida, ejecutado } → { result: { lineas, pct, cantidad, reemplazar, mensaje } }
// POST { modo: 'presupuesto', pdf (base64) }               → { result: { titulo, capitulos } } (certificaciones)
// Solo usuarios con sesión. Secretos: GEMINI_API_KEY, ANTHROPIC_API_KEY.
// Opcionales: VISITA_MODELO (Claude), TRANSCRIBE_MODELOS (Gemini, separados por comas).
// ============================================================
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import Anthropic from 'npm:@anthropic-ai/sdk@1.4.0';
import { cors } from '../_shared/cors.ts';
import '../ai-interpret/conversa-core.js';
import '../ai-interpret/trabajos.js';

const CONV = (globalThis as any).ConvAI;
const GKEY = Deno.env.get('GEMINI_API_KEY') || '';
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const TRANSCRIBE = (Deno.env.get('TRANSCRIBE_MODELOS') || 'gemini-flash-latest,gemini-3.8-flash,gemini-flash-lite-latest').split(',').map((x) => x.trim()).filter(Boolean);
const CKEY = Deno.env.get('ANTHROPIC_API_KEY') || Deno.env.get('anthroic-api-key') || Deno.env.get('anthropic-api-key') || '';
const anthropic = CKEY ? new Anthropic({ apiKey: CKEY, timeout: 120000, maxRetries: 1 }) : null;
const MODELOS_CLAUDE = [Deno.env.get('VISITA_MODELO') || 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const SISTEMA = CONV.convSystem((globalThis as any).MEDICIONA_TRABAJOS || []);
let ultimoError = '';

const PROMPT_TRANSCRIBIR = 'Transcribe literalmente este audio en español de España. Es un técnico o constructor recorriendo una obra y dictando medidas y trabajos. ' +
  'Escribe los números con cifras y coma decimal tal como se dicen («dos sesenta» → 2,60; «ochenta» en una puerta → 80; «cuatro por tres» → 4 por 3). ' +
  'Mantén las correcciones tal como se dicen («no, perdón, eran 3,20»). Separa en párrafos cuando cambie de estancia o de tema. ' +
  'Si habla más de una persona, distingue quién habla al principio de cada intervención: «Técnico:» para quien dicta las medidas y los trabajos, y «Otra persona:» para los demás (cliente, operarios…); si hay varias, «Otra persona 1:», «Otra persona 2:». Si solo habla una persona, no pongas etiquetas. ' +
  'No resumas, no añadas nada, no expliques. Si no se oye nada útil, responde con una cadena vacía.';

async function transcribir(audio: string, mime: string) {
  for (const m of TRANSCRIBE) {
    const r = await fetch(BASE + '/models/' + m + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GKEY },
      body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: mime, data: audio } }, { text: PROMPT_TRANSCRIBIR }] }], generationConfig: { temperature: 0 } })
    });
    if (!r.ok) { ultimoError = m + ': ' + r.status + ' ' + (await r.text()).slice(0, 200); continue; }
    const j = await r.json().catch(() => null);
    const texto = (j?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('').trim();
    return { texto, modelo: m, tin: j?.usageMetadata?.promptTokenCount || 0, tout: j?.usageMetadata?.candidatesTokenCount || 0 };
  }
  return null;
}

function usuarioVisita(ctx: any) {
  const zs = (ctx.zonas || []).map((z: any) => z.ref + ' | ' + z.ambito + ' | ' + z.nombre + (z.datos ? ' | ' + z.datos : '')).join('\n');
  if (ctx.correccion) {
    const ws = (ctx.trabajos || []).map((w: any) => w.id + ' | ' + w.label + ' | en: ' + (w.zonas || []).join(', ')).join('\n');
    return [
      'NOTA DE CORRECCIÓN dictada por el técnico tras revisar las mediciones (puede tener errores de reconocimiento):',
      '«' + ctx.transcripcion + '»',
      'TOMA ACTUAL (ref | ámbito | nombre | datos):\n' + (zs || '(nada)'),
      'TRABAJOS ANOTADOS (id | trabajo | zonas):\n' + (ws || '(ninguno)'),
      'PARTIDAS DE LA MEDICIÓN (nº | capítulo | código | resumen | ids de los trabajos que la generan). Para quitar un capítulo entero, quita los ids de todas sus partidas. Mover partidas de capítulo lo hace la app sola: no digas que no se puede.\n' + ((ctx.partidas || []).map((p: any) => p.num + ' | ' + (p.cap || '') + ' | ' + p.codigo + ' | ' + p.r + ' | ' + (p.u || '') + ' | ' + (p.total ?? '') + ' | ' + (p.ids || []).join(', ') + (p.lineas || []).map((l: any) => '\n   ' + l.n + '. ' + (l.com || '-') + ' · ' + [l.uds, l.l, l.a, l.h].map((v: any) => (v == null ? '' : v)).join(' × ') + ' = ' + l.parcial).join('')).join('\n') || '(ninguna)'),
      'INSTRUCCIONES PARA LA CORRECCIÓN: devuelve SOLO los cambios que pide. Lo que se refiera a partidas, líneas o capítulos de la medición, con "ops" (quitar_partida, mover_partida, cambiar_partida, editar_linea, quitar_linea, anadir_linea, sin_deducciones, anadir_partida) usando el nº de partida y de línea de la lista. Haz exactamente lo pedido, sin inventar ni añadir nada más. Para cambiar medidas o datos de una zona, mándala con su ref y los datos nuevos (si cambian las puertas o ventanas, todas con "huecos_modo": "reemplazar"). ' +
      'Para quitar un trabajo, mándalo con su id y "quitar": true (con "zonas" si solo se quita en algunas). Si nombra una PARTIDA por su número («la 1.02») o por su nombre, o dice que sobra, está duplicada o es inventada, quita TODOS los ids de esa partida. Para añadir, como siempre. Si pide borrar una zona entera, "borrar": true. No repitas lo que no cambia. ' +
      'Deja "pregunta" vacía. En "mensaje", una frase con lo que NO has podido entender, si hay algo.'
    ].join('\n\n');
  }
  return [
    'TRANSCRIPCIÓN COMPLETA DE LA VISITA (dictada por voz recorriendo la obra; puede tener errores de reconocimiento y correcciones sobre la marcha):',
    '«' + ctx.transcripcion + '»',
    'TOMA ACTUAL (ref | ámbito | nombre | datos):\n' + (zs || '(nada todavía)'),
    'INSTRUCCIONES PARA ESTA VISITA: devuelve en "zonas" TODAS las estancias y zonas que se mencionan, cada una con todos sus datos (planta, altura, huecos, fontanería, electricidad…), y en "trabajos" TODOS los trabajos con sus zonas. ' +
    'Si algo se corrige más adelante en la grabación («no, perdón…», «me he equivocado, eran…»), quédate solo con la versión final. Si la toma actual ya tiene una zona, usa su ref. ' +
    'Si la transcripción viene por apartados «### Estancia: NOMBRE», todo lo dicho en cada apartado es de esa estancia (usa ese nombre) salvo que en el audio se diga claramente otra; un mismo trabajo dicho en varios apartados va en cada una de esas estancias. ' +
    'Si hay varias personas («Técnico:», «Otra persona:»), quien manda es el técnico: anota lo que él dice; lo que pida o comente otra persona, solo si el técnico lo acepta o lo repite («vale, eso también», «sí, lo ponemos»). Las medidas que dé otra persona, solo si el técnico no las contradice. ' +
    'Si un trabajo se dice para «toda la casa» o «todo», pon "zonas" vacío. Deja "pregunta" vacía: la app preguntará después lo que falte. En "mensaje", una frase con lo que NO has podido entender, si hay algo.'
  ].join('\n\n');
}

async function procesar(ctx: any) {
  if (!anthropic) { ultimoError = 'sin clave de Anthropic'; return null; }
  for (const modelo of MODELOS_CLAUDE) {
    try {
      const params: any = {
        model: modelo,
        max_tokens: 16000,
        system: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: usuarioVisita(ctx) }],
        output_config: { effort: 'low' }
      };
      if (/haiku/.test(modelo)) params.thinking = { type: 'disabled' };
      const r = await anthropic.messages.create(params);
      if (r.stop_reason === 'refusal') { ultimoError = modelo + ': refusal'; continue; }
      const txt = r.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      const out = CONV.normaliza(txt);
      if (!out) { ultimoError = modelo + ': respuesta no JSON ' + txt.slice(0, 120); continue; }
      return { out, modelo, tin: r.usage?.input_tokens || 0, tout: r.usage?.output_tokens || 0 };
    } catch (e) {
      ultimoError = modelo + ': ' + (e instanceof Anthropic.APIError ? e.status + ' ' + e.message : String(e));
    }
  }
  return null;
}

const PROMPT_PRESUPUESTO = 'Este PDF es el presupuesto (o la medición) de una obra de construcción en España. Extrae su estructura completa y devuélvela SOLO como JSON, sin texto alrededor, con este formato:\n' +
  '{"titulo":"nombre de la obra","capitulos":[{"codigo":"01","titulo":"DEMOLICIONES","partidas":[{"codigo":"DRS020","u":"m2","r":"resumen corto de la partida","t":"descripción larga si la hay","precio":9.85,"cantidad":21,"lineas":[{"com":"Cocina","uds":1,"l":3,"a":3,"h":null}]}]}]}\n' +
  'Reglas: todas las partidas de todos los capítulos, en el orden del documento; si hay subcapítulos, ponlos como capítulos con código «01.02» y título «CAPÍTULO › SUBCAPÍTULO». ' +
  '"codigo" el de la partida tal cual (si no tiene, «01.01», «01.02»…). "u" la unidad (m2, m3, m, ud, kg, pa…). "precio" el precio unitario y "cantidad" la medición total, como números con punto decimal (en el PDF van con coma: 1.234,56 → 1234.56). ' +
  '"lineas" las líneas de medición si aparecen (comentario, unidades, longitud, anchura, altura; null si la casilla está vacía); si no hay, []. "t" vacío si no hay descripción larga distinta del resumen. ' +
  'No inventes nada: si un dato no está, null. No incluyas el resumen de capítulos, totales, gastos generales, beneficio industrial ni IVA como partidas.';

async function leerPresupuesto(pdf: string) {
  if (!anthropic) { ultimoError = 'sin clave de Anthropic'; return null; }
  for (const modelo of MODELOS_CLAUDE) {
    try {
      const params: any = {
        model: modelo,
        max_tokens: 64000,
        messages: [{ role: 'user', content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } },
          { type: 'text', text: PROMPT_PRESUPUESTO }
        ] }],
        output_config: { effort: 'low' }
      };
      const r = await anthropic.messages.stream(params).finalMessage();
      if (r.stop_reason === 'refusal') { ultimoError = modelo + ': refusal'; continue; }
      const txt = r.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      const i = txt.indexOf('{'), j = txt.lastIndexOf('}');
      let out: any = null;
      try { out = JSON.parse(txt.slice(i, j + 1)); } catch (_) { out = null; }
      if (!out || !Array.isArray(out.capitulos)) { ultimoError = modelo + ': respuesta no válida (' + r.stop_reason + ') ' + txt.slice(0, 120); continue; }
      return { out, modelo, cortado: r.stop_reason === 'max_tokens', tin: r.usage?.input_tokens || 0, tout: r.usage?.output_tokens || 0 };
    } catch (e) {
      ultimoError = modelo + ': ' + (e instanceof Anthropic.APIError ? e.status + ' ' + e.message : String(e));
    }
  }
  return null;
}

const PROMPT_CERT = 'Eres el ayudante de un técnico que certifica una obra en España. El técnico ha grabado, recorriendo la obra (con pausas al desplazarse), lo que está EJECUTADO de UNA partida del presupuesto. Te paso la partida, su medición presupuestada y la transcripción (puede tener errores de reconocimiento y correcciones sobre la marcha: quédate con la versión final).\n' +
  'Devuelve SOLO JSON: {"lineas":[{"com":"dónde","uds":1,"l":4.2,"a":null,"h":2.5}],"pct":null,"cantidad":null,"reemplazar":false,"mensaje":""}\n' +
  'Reglas: cada medida dictada es una línea (com = estancia o lugar, uds = unidades si las dice, l/a/h = largo, ancho y alto en metros; null si no se dicen). Usa las mismas dimensiones que la unidad de la partida: m2 dos medidas, m una, m3 tres, ud unidades. ' +
  'Si dice que una línea del presupuesto está hecha («lo del salón está terminado», «la línea 3 completa»), cópiala con sus medidas. Si dice que está todo hecho, "pct":100 y sin líneas; «la mitad» 50; «un 30 por ciento» 30. Si da solo una cantidad total («llevamos 12 metros»), "cantidad". ' +
  '"reemplazar": true solo si pide borrar lo anterior o empezar de nuevo. Lo que no sea medición (saludos, comentarios, ruido) se ignora. "mensaje": una frase corta con lo que no hayas entendido, o vacío. Números con punto decimal.';

async function certificar(ctx: any) {
  if (!anthropic) { ultimoError = 'sin clave de Anthropic'; return null; }
  const p = ctx.partida;
  const lin = (p.lineas || []).map((l: any, i: number) => (i + 1) + '. ' + [l.com || '-', 'uds ' + (l.uds ?? ''), 'largo ' + (l.l ?? ''), 'ancho ' + (l.a ?? ''), 'alto ' + (l.h ?? '')].join(' | ')).join('\n');
  const user = 'PARTIDA ' + p.codigo + ' (' + p.u + '): ' + p.r + '\nPresupuestado: ' + p.cantidad + ' ' + p.u + '\nMEDICIÓN DEL PRESUPUESTO:\n' + (lin || '(sin líneas)') +
    (ctx.ejecutado ? '\nYA ANOTADO COMO EJECUTADO: ' + ctx.ejecutado : '') + '\n\nTRANSCRIPCIÓN:\n«' + ctx.transcripcion + '»';
  for (const modelo of MODELOS_CLAUDE) {
    try {
      const params: any = { model: modelo, max_tokens: 8000, system: PROMPT_CERT, messages: [{ role: 'user', content: user }], output_config: { effort: 'low' } };
      const r = await anthropic.messages.create(params);
      if (r.stop_reason === 'refusal') { ultimoError = modelo + ': refusal'; continue; }
      const txt = r.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      let out: any = null;
      try { out = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)); } catch (_) { out = null; }
      if (!out) { ultimoError = modelo + ': respuesta no JSON ' + txt.slice(0, 120); continue; }
      return { out, modelo, tin: r.usage?.input_tokens || 0, tout: r.usage?.output_tokens || 0 };
    } catch (e) {
      ultimoError = modelo + ': ' + (e instanceof Anthropic.APIError ? e.status + ' ' + e.message : String(e));
    }
  }
  return null;
}

Deno.serve(async (req) => {
  const h = { ...cors(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Método no permitido' }), { status: 405, headers: h });
  const url = Deno.env.get('SUPABASE_URL')!;
  const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
  const { data: { user } } = await usuario.auth.getUser();
  if (!user) return new Response(JSON.stringify({ error: 'Inicia sesión para procesar la visita' }), { status: 401, headers: h });
  const b = await req.json().catch(() => ({}));
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const anota = (modelo: string, tin: number, tout: number, ms: number, intent: string) => {
    const p = (async () => { await admin.from('ia_uso').insert({ user_id: user.id, obra_id: typeof b?.obra_id === 'string' ? b.obra_id.slice(0, 60) : null, modelo, tokens_entrada: tin, tokens_salida: tout, ms, intent }); })();
    const ER = (globalThis as any).EdgeRuntime; if (ER && ER.waitUntil) ER.waitUntil(p);
  };
  const t0 = Date.now();
  if (b?.modo === 'transcribir') {
    const audio = typeof b.audio === 'string' ? b.audio : '';
    const mime = typeof b.mime === 'string' && /^audio\//.test(b.mime) ? b.mime.split(';')[0] : 'audio/webm';
    if (!audio || audio.length > 18_000_000) return new Response(JSON.stringify({ error: 'Audio vacío o demasiado largo' }), { status: 400, headers: h });
    const r = await transcribir(audio, mime);
    if (!r) return new Response(JSON.stringify({ error: 'No he podido transcribir el audio', detalle: ultimoError }), { status: 502, headers: h });
    anota(r.modelo, r.tin, r.tout, Date.now() - t0, 'transcribir');
    return new Response(JSON.stringify({ texto: r.texto, modelo: r.modelo }), { headers: h });
  }
  if (b?.modo === 'procesar') {
    const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    const ctx = {
      transcripcion: s(b.transcripcion, 80000),
      zonas: (Array.isArray(b.zonas) ? b.zonas.slice(0, 80) : []).map((z: any) => ({ ref: s(z?.ref, 20), ambito: s(z?.ambito, 20), nombre: s(z?.nombre, 60), datos: s(z?.datos, 400) })),
      trabajos: (Array.isArray(b.trabajos) ? b.trabajos.slice(0, 150) : []).map((w: any) => ({ id: s(w?.id, 60), label: s(w?.label, 200), zonas: (Array.isArray(w?.zonas) ? w.zonas.slice(0, 40) : []).map((x: unknown) => s(x, 60)) })),
      partidas: (Array.isArray(b.partidas) ? b.partidas.slice(0, 150) : []).map((p: any) => ({ num: s(p?.num, 10), cap: s(p?.cap, 80), u: s(p?.u, 6), total: typeof p?.total === 'number' ? p.total : null,
        lineas: (Array.isArray(p?.lineas) ? p.lineas.slice(0, 12) : []).map((l: any) => ({ n: +l?.n || 0, com: s(l?.com, 60), uds: typeof l?.uds === 'number' ? l.uds : null, l: typeof l?.l === 'number' ? l.l : null, a: typeof l?.a === 'number' ? l.a : null, h: typeof l?.h === 'number' ? l.h : null, parcial: typeof l?.parcial === 'number' ? l.parcial : null })), codigo: s(p?.codigo, 30), r: s(p?.r, 120), ids: (Array.isArray(p?.ids) ? p.ids.slice(0, 10) : []).map((x: unknown) => s(x, 60)) })),
      correccion: b.correccion === true
    };
    if (!ctx.transcripcion.trim()) return new Response(JSON.stringify({ error: 'La transcripción está vacía' }), { status: 400, headers: h });
    const r = await procesar(ctx);
    if (!r) return new Response(JSON.stringify({ error: 'No he podido procesar la visita', detalle: ultimoError }), { status: 502, headers: h });
    anota(r.modelo, r.tin, r.tout, Date.now() - t0, ctx.correccion ? 'correccion' : 'visita');
    return new Response(JSON.stringify({ result: r.out, modelo: r.modelo, ms: Date.now() - t0 }), { headers: h });
  }
  if (b?.modo === 'certificar') {
    const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    const p = b.partida || {};
    const ctx = { transcripcion: s(b.transcripcion, 30000), ejecutado: s(b.ejecutado, 2000),
      partida: { codigo: s(p.codigo, 40), r: s(p.r, 300), u: s(p.u, 10), cantidad: +p.cantidad || 0, lineas: (Array.isArray(p.lineas) ? p.lineas.slice(0, 200) : []).map((l: any) => ({ com: s(l?.com, 80), uds: l?.uds ?? null, l: l?.l ?? null, a: l?.a ?? null, h: l?.h ?? null })) } };
    if (!ctx.transcripcion.trim()) return new Response(JSON.stringify({ error: 'La transcripción está vacía' }), { status: 400, headers: h });
    const r = await certificar(ctx);
    if (!r) return new Response(JSON.stringify({ error: 'No he podido interpretar la medición', detalle: ultimoError }), { status: 502, headers: h });
    anota(r.modelo, r.tin, r.tout, Date.now() - t0, 'certificar');
    return new Response(JSON.stringify({ result: r.out, modelo: r.modelo }), { headers: h });
  }
  if (b?.modo === 'presupuesto') {
    const pdf = typeof b.pdf === 'string' ? b.pdf : '';
    if (!pdf || pdf.length > 30_000_000) return new Response(JSON.stringify({ error: 'PDF vacío o demasiado grande (máx. unos 20 MB)' }), { status: 400, headers: h });
    const r = await leerPresupuesto(pdf);
    if (!r) return new Response(JSON.stringify({ error: 'No he podido leer el presupuesto', detalle: ultimoError }), { status: 502, headers: h });
    anota(r.modelo, r.tin, r.tout, Date.now() - t0, 'presupuesto');
    return new Response(JSON.stringify({ result: r.out, cortado: r.cortado, modelo: r.modelo, ms: Date.now() - t0 }), { headers: h });
  }
  return new Response(JSON.stringify({ error: 'Modo no válido' }), { status: 400, headers: h });
});
