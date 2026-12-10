/* Procedimentos realizados (produção do ERP) e margem de contribuição por procedimento.
   Documentos: producao/AAAA-MM = { ano, mes, itens: { [nome no sistema]: { q, bruto, desc, liq, cat } }, fonte, arquivo, importadoEm }
               producao/depara  = { map: { [chave do nome]: id do procedimento | '' } } */
import T from './engine.js';

const r2 = (v) => Math.round(v * 100) / 100;
const sa = (s) => T.semAcento(String(s == null ? '' : s)).replace(/\s+/g, ' ').trim();

/* ---------- Nomes ---------- */
// Sinônimos usados só na sugestão automática (a clínica renomeou mesoterapia para eletroporação na precificação v10)
export const SINONIMOS = [[/\bmesoterapia\b/g, 'eletroporacao']];
export function chave(n) { return sa(String(n == null ? '' : n).replace(/([a-zà-ÿ])([A-Z])/g, '$1 $2')).replace(/[*]/g, ' ').replace(/^novo\s+/, '').replace(/\s+/g, ' ').trim(); }
function tokens(n) {
  let s = chave(n);
  SINONIMOS.forEach(([re, v]) => { s = s.replace(re, v); });
  return s.match(/\d+(?:[.,]\d+)?|[a-z]+/g) || [];
}
const STOP = { de: 1, da: 1, do: 1, e: 1, com: 1, para: 1, a: 1, o: 1, dr: 1 };
function score(ta, tb) {
  const A = ta.filter((x) => !STOP[x]), B = tb.filter((x) => !STOP[x]);
  if (!A.length || !B.length) return 0;
  const sb = {}; B.forEach((x) => { sb[x] = (sb[x] || 0) + 1; });
  let inter = 0; A.forEach((x) => { if (sb[x]) { inter++; sb[x]--; } });
  let s = 2 * inter / (A.length + B.length);
  const na = A.find((x) => /^\d/.test(x)), nb = B.find((x) => /^\d/.test(x));
  if (na && nb && na.replace(',', '.') !== nb.replace(',', '.')) s *= 0.5; // dose diferente
  if (A[0] !== B[0]) s *= 0.85; // nome principal diferente
  return s;
}
/* Procedimento da precificação que corresponde a um nome do sistema da clínica. */
export function sugere(nome, procs) {
  const k = chave(nome), ta = tokens(nome);
  let best = null, bs = 0, empate = false;
  for (const p of procs || []) {
    if (chave(p.n) === k) return { id: p.id, s: 1 };
    const s = score(ta, tokens(p.n));
    if (s > bs + 1e-9) { bs = s; best = p; empate = false; } else if (Math.abs(s - bs) <= 1e-9 && s > 0) empate = true;
  }
  // nome genérico que serve igualmente para vários procedimentos (ex.: "ULTRAFORMER MPT") fica para a TBW escolher
  return bs >= 0.6 && !empate ? { id: best.id, s: r2(bs) } : { id: '', s: r2(bs), empate };
}
/* Mapa nome do sistema -> id, juntando o de-para gravado e as sugestões automáticas. */
export function resolve(nomes, depara, procs) {
  const map = (depara && depara.map) || {}, ids = {}, out = {};
  (procs || []).forEach((p) => { ids[p.id] = 1; });
  nomes.forEach((n) => {
    const k = chave(n);
    if (Object.prototype.hasOwnProperty.call(map, k) && (map[k] === '' || ids[map[k]])) out[n] = { id: map[k], como: map[k] ? 'manual' : 'sem' };
    else { const s = sugere(n, procs); out[n] = { id: s.id, como: s.id ? (s.s === 1 ? 'igual' : 'auto') : 'sem', s: s.s }; }
  });
  return out;
}

/* ---------- Relatório de produção (planilha) ---------- */
export const CAMPOS_PROD = [
  ['data', 'Data do atendimento', /^data|^dt\b|^dia$|atendimento$/],
  ['proc', 'Procedimento', /procedimento|servico|^item$|^descri|^produto/],
  ['qtd', 'Quantidade', /^qtd|^quant|^qt\b|^qde/],
  ['bruto', 'Valor total (bruto)', /valor total|^total$|^bruto|valor bruto|^valor$|valor unit/],
  ['desc', 'Desconto', /desconto|^desc\b/],
  ['liq', 'Valor líquido', /liquido|valor pago|recebido/],
  ['cat', 'Categoria', /categoria|grupo|especialidade|tipo/]
];
export const cabecalhoProd = (t) => t.some((x) => /procedimento|servico|^item$/.test(x)) && t.some((x) => /qtd|quant|valor|liquido|total/.test(x));
function ymDe(v) {
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0');
  const s = String(v == null ? '' : v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})/))) return m[1] + '-' + m[2];
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + String(+m[2]).padStart(2, '0'); }
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
  return null;
}
/* Agrupa o relatório por mês e procedimento. Sem coluna de data, tudo vai para mesPadrao ('AAAA-MM'). */
export function producaoDaPlanilha(aoa, hr, cols, mesPadrao) {
  const meses = {}; let n = 0, ign = 0;
  for (let r = hr + 1; r < aoa.length; r++) {
    const row = aoa[r]; if (!row || !row.some((x) => x != null && x !== '')) continue;
    const nome = cols.proc != null ? String(row[cols.proc] == null ? '' : row[cols.proc]).replace(/ /g, ' ').trim() : '';
    if (!nome || /^total\b|^subtotal|^soma\b/i.test(sa(nome))) { ign++; continue; }
    const k = cols.data != null ? ymDe(row[cols.data]) : mesPadrao;
    if (!k) { ign++; continue; }
    const num = (c) => (cols[c] != null ? T.parseValor(row[cols[c]]) : NaN);
    let q = num('qtd'); if (!isFinite(q) || q === 0) q = cols.qtd != null ? NaN : 1;
    let bruto = num('bruto'), desc = num('desc'), liq = num('liq');
    if (!isFinite(desc)) desc = 0;
    if (!isFinite(liq) && isFinite(bruto)) liq = bruto - Math.abs(desc);
    if (!isFinite(bruto) && isFinite(liq)) bruto = liq + Math.abs(desc);
    if (!isFinite(q) || !isFinite(liq)) { ign++; continue; }
    const M = meses[k] || (meses[k] = { itens: {}, n: 0, q: 0, bruto: 0, desc: 0, liq: 0 });
    const it = M.itens[nome] || (M.itens[nome] = { q: 0, bruto: 0, desc: 0, liq: 0, cat: '' });
    it.q += q; it.bruto += bruto; it.desc += Math.abs(desc); it.liq += liq;
    if (cols.cat != null && row[cols.cat] != null && !it.cat) it.cat = String(row[cols.cat]).trim();
    M.n++; M.q += q; M.bruto += bruto; M.desc += Math.abs(desc); M.liq += liq; n++;
  }
  Object.keys(meses).forEach((k) => {
    const M = meses[k];
    ['bruto', 'desc', 'liq'].forEach((f) => { M[f] = r2(M[f]); Object.values(M.itens).forEach((it) => { it[f] = r2(it[f]); }); });
  });
  return { meses, n, ign };
}

/* ---------- Margem de contribuição ---------- */
/* Soma os itens de vários meses por nome. */
export function somaItens(docs) {
  const out = {};
  (docs || []).forEach((d) => {
    Object.keys((d && d.itens) || {}).forEach((n) => {
      const it = d.itens[n], o = out[n] || (out[n] = { n, q: 0, bruto: 0, desc: 0, liq: 0, cat: it.cat || '' });
      o.q += +it.q || 0; o.bruto += +it.bruto || 0; o.desc += +it.desc || 0; o.liq += +it.liq || 0;
    });
  });
  return Object.values(out);
}
/* Percentuais sobre a receita e custo direto por unidade de um procedimento, com a fatia de cartão mix (0–1). */
export function taxasProc(p, cfg, im, mix) {
  const u = T.unit(p, cfg, im), m = Math.min(1, Math.max(0, +mix || 0));
  let rImp, rHon;
  if (u.E > 0 && u.I > 0) {
    rImp = (1 - m) * (u.pix.imp + u.pix.tx) / u.E + m * (u.car.imp + u.car.tx) / u.I;
    rHon = (1 - m) * u.pix.hon / u.E + m * u.car.hon / u.I;
  } else { rImp = (+cfg.t || 0) + m * (+cfg.c || 0); rHon = +p.h || 0; }
  return { rImp, rHon, cmv: u.cmv, dir: u.csvIns + u.P, u };
}
/* Linhas do ranking: receita realizada menos impostos e taxas, honorário (opcional) e custos diretos da ficha técnica. */
export function margens(itens, mapa, procs, insumos, cfg, opts) {
  const o = opts || {}, pm = T.procMapOf(procs), im = T.insMapOf(insumos), rows = [], sem = [];
  itens.forEach((it) => {
    const id = mapa[it.n] && mapa[it.n].id, p = id ? pm[id] : null;
    if (!p) { sem.push(it); return; }
    const tx = taxasProc(p, cfg, im, o.mix), rec = it.liq;
    const imp = rec * tx.rImp, hon = o.semHonorario ? 0 : rec * tx.rHon, cmv = it.q * tx.cmv, dir = it.q * tx.dir;
    const mc = rec - imp - hon - cmv - dir;
    rows.push({ n: it.n, id: p.id, proc: p.n, g: p.g, q: it.q, bruto: it.bruto, desc: it.desc, rec, imp, hon, cmv, dir, mc,
      mcu: it.q ? mc / it.q : 0, mcp: rec ? mc / rec : 0, ticket: it.q ? rec / it.q : 0, tabela: tx.u.E });
  });
  rows.sort((a, b) => b.mc - a.mc);
  const tot = { rec: 0, imp: 0, hon: 0, cmv: 0, dir: 0, mc: 0, q: 0, bruto: 0, desc: 0 };
  rows.forEach((r) => { Object.keys(tot).forEach((k) => { tot[k] += r[k]; }); });
  let ac = 0, pos = rows.reduce((s, r) => s + Math.max(0, r.mc), 0);
  rows.forEach((r, i) => { r.rank = i + 1; r.part = tot.mc ? r.mc / tot.mc : 0; ac += Math.max(0, r.mc); r.acum = pos ? ac / pos : 0; });
  const semRec = sem.reduce((s, x) => s + x.liq, 0);
  return { rows, sem: sem.sort((a, b) => b.liq - a.liq), semRec, tot };
}
/* Quantos procedimentos fazem a fração f da margem positiva. */
export function pareto(rows, f) { const i = rows.findIndex((r) => r.acum >= f - 1e-9); return i < 0 ? rows.length : i + 1; }
/* Margem por linha de serviço. */
export function porLinha(rows) {
  const g = {};
  rows.forEach((r) => { const x = g[r.g] || (g[r.g] = { g: r.g, rec: 0, mc: 0, q: 0, k: 0 }); x.rec += r.rec; x.mc += r.mc; x.q += r.q; x.k++; });
  return Object.values(g).sort((a, b) => b.mc - a.mc);
}
/* Custos fixos de um mês do realizado, pelas linhas que o simulador trata como fixas. */
export function fixosMes(dre, ids, ehFixo) {
  let F = 0; const linhas = {};
  (ids || []).forEach((id) => {
    if (!ehFixo(id)) return;
    const v = +((dre || {})[id]) || 0; if (v) { linhas[id] = v; F += v; }
  });
  return { F, linhas };
}

/* ---------- CMV pelo consumo ----------
   Insumos usados no mês = quantidade realizada de cada procedimento × ficha técnica.
   Vai para a DRE no lugar da compra (a compra fica no fluxo de caixa). */
export const LINHAS_CMV = ['cmv_med', 'cmv_imp', 'cmv_mat'];
export function consumoMes(doc, depara, procs, insumos) {
  const its = somaItens([doc]), mapa = resolve(its.map((x) => x.n), depara, procs);
  const pm = T.procMapOf(procs), im = T.insMapOf(insumos);
  const dre = { cmv_med: 0, cmv_imp: 0, cmv_mat: 0 }, det = { cmv_med: {}, cmv_imp: {}, cmv_mat: {} };
  let semFicha = 0, semRec = 0, tot = 0;
  its.forEach((it) => {
    const id = mapa[it.n] && mapa[it.n].id, p = id ? pm[id] : null;
    tot += +it.liq || 0;
    if (!p) { semFicha++; semRec += +it.liq || 0; return; }
    const nm = String(it.n).replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    (p.r || []).forEach((r) => {
      const i = im[r[0]], cat = i && T.CATS[i.cat], dest = cat && cat.dre;
      if (!dest || !Object.prototype.hasOwnProperty.call(dre, dest)) return;
      const v = (+r[1] || 0) * (+i.c || 0) * (+it.q || 0);
      if (!v) return;
      dre[dest] += v; det[dest][nm] = (det[dest][nm] || 0) + v;
    });
  });
  LINHAS_CMV.forEach((k) => { dre[k] = r2(dre[k]); Object.keys(det[k]).forEach((n) => { det[k][n] = r2(det[k][n]); }); });
  // cob: parte do valor do mês que está ligada a um procedimento da precificação
  return { dre, det, semFicha, semRec: r2(semRec), cob: tot > 0 ? r2(1 - semRec / tot) : 0 };
}

/* O CMV pelo consumo só substitui o da compra quando dá para confiar nele: a precificação tem ficha técnica com
   insumos de CMV e pelo menos COB_MIN do valor do mês está ligado a procedimentos dela. Senão o mês fica pela compra. */
export const COB_MIN = 0.6;
export function temFichaCMV(procs, insumos) {
  const im = T.insMapOf(insumos);
  return (procs || []).some((p) => (p.r || []).some((r) => { const i = im[r[0]], c = i && T.CATS[i.cat]; return c && LINHAS_CMV.indexOf(c.dre) >= 0 && +r[1] > 0 && +i.c > 0; }));
}
export function usaConsumo(C) { return !!C && C.cob >= COB_MIN; }

/* ---------- Margem por procedimento amarrada à DRE ----------
   meses: [{ k, prod: documento producao/AAAA-MM ou null, dre: folhas da DRE do mês (CMV pelo consumo) }]
   Por procedimento: receita da DRE pelo peso dele no valor líquido do sistema da clínica no mês; deduções e CSV na mesma
   proporção (honorários médicos da DRE, se houver, pelo peso receita × % de honorário da precificação); CMV pelo consumo
   da ficha técnica. Meses sem produção e diferenças de CMV ficam em "sem procedimento".
   Soma dos procedimentos + sem procedimento = margem de contribuição da DRE. */
export function margensDRE(meses, procs, insumos, depara) {
  const pm = T.procMapOf(procs), im = T.insMapOf(insumos), por = {}, Dl = {};
  const nao = { rec: 0, ded: 0, cmv: 0, csv: 0, mc: 0, meses: [] };
  (meses || []).forEach((M) => {
    const dre = M.dre || {}, F = T.fechaDRE(dre);
    Object.keys(dre).forEach((id) => { Dl[id] = (Dl[id] || 0) + (+dre[id] || 0); });
    const its = M.prod ? somaItens([M.prod]) : [], tl = its.reduce((s, x) => s + Math.max(0, +x.liq || 0), 0);
    if (!its.length || tl <= 0) { nao.rec += F.rb; nao.ded += F.ded; nao.cmv += F.cmv; nao.csv += F.csv; nao.mc += F.mc; nao.meses.push(M.k); return; }
    const mapa = resolve(its.map((x) => x.n), depara, procs), hon = +dre.csv_hon || 0, csvRest = F.csv - hon;
    const pr = its.map((x) => (mapa[x.n].id ? pm[mapa[x.n].id] : null));
    const wh = its.map((x, i) => Math.max(0, +x.liq || 0) * (pr[i] ? +pr[i].h || 0 : 0)), th = wh.reduce((a, b) => a + b, 0);
    let cmvSoma = 0;
    its.forEach((x, i) => {
      const p = pr[i], sh = Math.max(0, +x.liq || 0) / tl;
      let cmv = 0;
      if (p) (p.r || []).forEach((r) => { const ins = im[r[0]], cat = ins && T.CATS[ins.cat]; if (cat && /^cmv_/.test(cat.dre)) cmv += (+r[1] || 0) * (+ins.c || 0) * (+x.q || 0); });
      cmvSoma += cmv;
      const o = por[x.n] || (por[x.n] = { n: x.n, id: p ? p.id : '', proc: p ? p.n : '', g: p ? p.g : 'out', tabela: p ? +p.pr || 0 : 0, sem: !p, q: 0, liq: 0, bruto: 0, desc: 0, rec: 0, ded: 0, cmv: 0, csv: 0 });
      o.q += +x.q || 0; o.liq += +x.liq || 0; o.bruto += +x.bruto || 0; o.desc += +x.desc || 0;
      o.rec += F.rb * sh; o.ded += F.ded * sh; o.cmv += cmv; o.csv += csvRest * sh + (th > 0 ? hon * wh[i] / th : hon * sh);
    });
    const dif = F.cmv - cmvSoma; // CMV da DRE que não veio do consumo da ficha (ex.: mês pela compra)
    if (Math.abs(dif) > 0.005) { nao.cmv += dif; nao.mc -= dif; }
  });
  const rows = Object.values(por).map((o) => { o.mc = o.rec - o.ded - o.cmv - o.csv; o.mcu = o.q ? o.mc / o.q : 0; o.mcp = o.rec ? o.mc / o.rec : 0; o.ticket = o.q ? o.liq / o.q : 0; return o; }).sort((a, b) => b.mc - a.mc);
  const tot = { q: 0, liq: 0, bruto: 0, desc: 0, rec: 0, ded: 0, cmv: 0, csv: 0, mc: 0 };
  rows.forEach((r) => { Object.keys(tot).forEach((f) => { tot[f] += r[f]; }); });
  let ac = 0; const pos = rows.reduce((s, r) => s + Math.max(0, r.mc), 0);
  rows.forEach((r, i) => { r.rank = i + 1; r.part = tot.mc ? r.mc / tot.mc : 0; ac += Math.max(0, r.mc); r.acum = pos ? ac / pos : 0; });
  return { rows, tot, nao, D: T.fechaDRE(Dl), sem: rows.filter((r) => r.sem) };
}

/* ---------- Procedimentos realizados a partir das receitas do ERP ----------
   Para clientes em que cada receita traz o nome do procedimento (ex.: planilha de fluxo com uma linha por venda).
   Vale só se pelo menos metade da receita casar com procedimentos da precificação.
   Atendimentos: por mês, procedimento e cliente, quantidade = valor ÷ preço de tabela (arredondado, mínimo 1);
   assim pagamento dividido em várias linhas conta uma vez e sessões repetidas no mês contam pelo valor. */
export function producaoDasReceitas(rows, dest, procs, depara) {
  const rec = (rows || []).filter((r) => r.comp && r.v > 0 && /^rb_/.test((dest || {})[r.cat] || ''));
  const total = rec.reduce((s, r) => s + r.v, 0), nomes = [...new Set(rec.map((r) => r.cat))];
  const mapa = resolve(nomes, depara, procs), pm = T.procMapOf(procs);
  const casou = total ? rec.filter((r) => mapa[r.cat].id).reduce((s, r) => s + r.v, 0) / total : 0;
  const ok = rec.length >= 5 && casou >= 0.5;
  const meses = {};
  if (!ok) return { ok, casou, meses };
  const g = {};
  rec.forEach((r) => {
    const quem = sa(r.cli) + '|' + (/\s-\s/.test(String(r.desc || '')) ? sa(String(r.desc).split(/\s-\s/)[0]) : sa(r.desc));
    const k = r.comp + '\u0001' + r.cat + '\u0001' + quem;
    (g[k] = g[k] || { comp: r.comp, cat: r.cat, v: 0 }).v += r.v;
  });
  Object.values(g).forEach((x) => {
    const p = mapa[x.cat].id ? pm[mapa[x.cat].id] : null, pr = p && +p.pr > 0 ? +p.pr : 0;
    const q = pr ? Math.max(1, Math.round(x.v / pr)) : 1;
    const M = meses[x.comp] || (meses[x.comp] = { itens: {}, n: 0, q: 0, bruto: 0, desc: 0, liq: 0 });
    const it = M.itens[x.cat] || (M.itens[x.cat] = { q: 0, bruto: 0, desc: 0, liq: 0, cat: '' });
    it.q += q; it.bruto += x.v; it.liq += x.v; M.n++; M.q += q; M.bruto += x.v; M.liq += x.v;
  });
  Object.values(meses).forEach((M) => { M.bruto = r2(M.bruto); M.liq = r2(M.liq); Object.values(M.itens).forEach((it) => { it.bruto = r2(it.bruto); it.liq = r2(it.liq); }); });
  return { ok, casou, meses };
}
