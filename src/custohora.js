/* Custo-hora da clínica
   Custos fixos do mês (média do realizado, os mesmos do Simulador) divididos pela capacidade em horas de cada recurso
   (consultório, poltrona, sala, aparelho). Cada procedimento ocupa um recurso pelo seu tempo de sala e o médico pelo tempo
   do médico. A ocupação real sai dos procedimentos realizados × tempo. Pura (sem DOM), testada em scripts/testar-custohora.mjs. */
import T from './engine.js';
import * as PR from './producao.js';

export const TIPOS = [['consultorio', 'Consultório'], ['poltrona', 'Poltrona'], ['sala', 'Sala de procedimento'], ['aparelho', 'Aparelho']];
export const OCUP_REF = 0.75;
const r2 = (x) => Math.round((+x || 0) * 100) / 100;
const soma = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);

/* Estrutura inicial: um consultório para tudo e, se a clínica tem soroterapia, as poltronas do Simulador. */
export function recursosPadrao(sim, procs) {
  const s = sim || {}, h = +s.horas || 10, temSoro = (procs || []).some((p) => p.g === 'sor');
  const out = [{ id: 'r1', n: 'Consultório', tipo: 'consultorio', qtd: 1, horasDia: null, linhas: temSoro ? ['con', 'imp', 'ita', 'est', 'tec', 'exa', 'out'] : [], peso: 1, custoMes: 0 }];
  if (temSoro) out.push({ id: 'r2', n: 'Poltronas de soro', tipo: 'poltrona', qtd: +s.poltronas || 3, horasDia: +s.horasPoltrona || h, linhas: ['sor'], peso: 1, custoMes: 0 });
  return out;
}

function normRecurso(r, i) {
  return {
    id: String(r.id || 'r' + (i + 1)), n: String(r.n || 'Recurso').trim() || 'Recurso', tipo: TIPOS.some((t) => t[0] === r.tipo) ? r.tipo : 'consultorio',
    qtd: Math.max(0, +r.qtd || 0), horasDia: +r.horasDia > 0 ? +r.horasDia : null, linhas: Array.isArray(r.linhas) ? r.linhas.slice() : [],
    peso: +r.peso > 0 ? +r.peso : 1, custoMes: Math.max(0, +r.custoMes || 0)
  };
}

/* doc: estrutura/config da clínica; sim: simulador/config (dias, horas e poltronas viram o ponto de partida). */
export function config(doc, sim, procs) {
  const d = doc || {}, s = sim || {}, tem = Array.isArray(d.recursos) && d.recursos.length > 0;
  return {
    dias: +d.dias > 0 ? +d.dias : (+s.dias > 0 ? +s.dias : 22),
    horas: +d.horas > 0 ? +d.horas : (+s.horas > 0 ? +s.horas : 10),
    ocupRef: +d.ocupRef > 0 && +d.ocupRef <= 1 ? +d.ocupRef : OCUP_REF,
    medico: { modo: d.medico && d.medico.modo === 'hora' ? 'hora' : 'honorario', valorHora: Math.max(0, +(d.medico && d.medico.valorHora) || 0) },
    recursos: (tem ? d.recursos : recursosPadrao(s, procs)).map(normRecurso),
    padrao: !tem
  };
}

export function capacidade(r, c) { return r2(r.qtd * (r.horasDia || c.horas) * c.dias); }

/* Recurso do procedimento: o escolhido nele; senão o primeiro que atende a linha de receita; senão o primeiro. */
export function recursoDe(p, c) {
  const rs = c.recursos;
  if (p.rc && rs.some((r) => r.id === p.rc)) return p.rc;
  const r = rs.filter((x) => x.linhas.indexOf(p.g) >= 0)[0] || rs[0];
  return r ? r.id : null;
}

/* Tempo do médico vazio = mesmo da sala. */
export function tempos(p) {
  const ts = +p.ts > 0 ? +p.ts : null, tm = +p.tm > 0 ? +p.tm : null;
  return { ts, tm: tm || ts, tmProprio: !!tm };
}

/* a = { F: fixos do mês, prod: [documentos producao/AAAA-MM da base], procs, insumos, cfgPrec, depara, c: config(), forma: 'pix' | 'car' } */
export function calcula(a) {
  const c = a.c, F = Math.max(0, +a.F || 0), procs = a.procs || [], im = T.insMapOf(a.insumos || []), pm = T.procMapOf(procs);
  const forma = a.forma === 'car' ? 'car' : 'pix', medHora = c.medico.modo === 'hora';

  // capacidade e rateio dos fixos
  const R = c.recursos.map((r) => Object.assign({}, r, { cap: capacidade(r, c), uso: 0, nProc: 0 }));
  const rm = {}; R.forEach((r) => { rm[r.id] = r; });
  const proprio = soma(R, (r) => r.custoMes), geral = Math.max(0, F - proprio), hp = soma(R, (r) => r.cap * r.peso);
  const taxa = hp > 0 ? geral / hp : 0;
  R.forEach((r) => {
    r.custo = r2(r.cap * r.peso * taxa + r.custoMes);
    r.horaDisp = r.cap > 0 ? r2(r.custo / r.cap) : null;
    r.horaRef = r.cap > 0 ? r2(r.custo / (r.cap * c.ocupRef)) : null;
  });

  // procedimentos realizados (média por mês com produção)
  const docs = (a.prod || []).filter((d) => d && d.itens), nP = docs.length, vol = {};
  let liqTot = 0, liqSemProc = 0;
  docs.forEach((d) => {
    const its = PR.somaItens([d]), mapa = PR.resolve(its.map((x) => x.n), a.depara, procs);
    its.forEach((it) => {
      liqTot += +it.liq || 0;
      const id = mapa[it.n] && mapa[it.n].id;
      if (!id || !pm[id]) { liqSemProc += +it.liq || 0; return; }
      const v = vol[id] || (vol[id] = { q: 0, liq: 0 }); v.q += +it.q || 0; v.liq += +it.liq || 0;
    });
  });

  let liqComTempo = 0;
  const rows = procs.map((p) => {
    const u = T.unit(p, a.cfgPrec || {}, im), x = u[forma], preco = forma === 'car' ? u.I : u.E;
    const t = tempos(p), rid = recursoDe(p, c), r = rm[rid];
    const med = medHora ? (t.tm ? c.medico.valorHora * t.tm / 60 : 0) : x.hon;
    const mcU = r2(x.mg + x.hon - med); // depois de impostos, taxa, CMV, CSV e médico; antes da hora de estrutura
    const v = vol[p.id] || { q: 0, liq: 0 }, qMes = nP ? v.q / nP : 0, liqMes = nP ? v.liq / nP : 0;
    if (t.ts) liqComTempo += v.liq;
    const horasMes = t.ts ? qMes * t.ts / 60 : 0;
    if (r && t.ts) { r.uso += horasMes; if (qMes > 0) r.nProc++; }
    const custoTempo = t.ts && r && r.horaRef != null ? r2(r.horaRef * t.ts / 60) : null;
    const pctVar = preco > 0 ? (x.imp + x.tx + (medHora ? 0 : x.hon)) / preco : 0;
    const diretos = x.custo - x.imp - x.tx - x.hon + (medHora ? med : 0);
    const minimo = custoTempo != null && pctVar < 1 ? Math.ceil((diretos + custoTempo) / (1 - pctVar) * 100) / 100 : null;
    return {
      id: p.id, o: p.o, n: p.n, g: p.g, rc: rid, rcN: r ? r.n : '', preco: r2(preco), ts: t.ts, tm: t.tm, tmProprio: t.tmProprio,
      mcU, mcp: preco > 0 ? mcU / preco : 0, mcHora: t.ts ? r2(mcU / (t.ts / 60)) : null,
      horaRef: r ? r.horaRef : null, custoTempo, resultado: custoTempo != null ? r2(mcU - custoTempo) : null,
      paga: custoTempo != null && custoTempo > 0 ? mcU / custoTempo : null,
      minimo, falta: minimo != null && preco > 0 ? r2(Math.max(0, minimo - preco)) : null,
      medico: r2(med), medicoHora: t.tm ? r2(medHora ? c.medico.valorHora : med / (t.tm / 60)) : null,
      qMes: r2(qMes), liqMes: r2(liqMes), horasMes: r2(horasMes), mcMes: r2(qMes * mcU)
    };
  });

  // recursos: ocupação real e capacidade ociosa
  R.forEach((r) => {
    r.uso = r2(r.uso); r.ocup = r.cap > 0 ? r.uso / r.cap : 0;
    r.ociosa = r2(r.custo * Math.max(0, 1 - Math.min(1, r.ocup)));
    r.horaReal = r.uso > 0 ? r2(r.custo / r.uso) : null;
  });

  // clínica
  const horasFunc = c.dias * c.horas, capTot = soma(R, (r) => r.cap), usoTot = soma(R, (r) => r.uso);
  const vend = rows.filter((x) => x.ts && x.qMes > 0), hV = soma(vend, (x) => x.horasMes), mcV = soma(vend, (x) => x.mcMes), qV = soma(vend, (x) => x.qMes);
  const mcHoraMedia = hV > 0 ? mcV / hV : null, mcAtend = qV > 0 ? mcV / qV : null;
  const comTempo = procs.filter((p) => +p.ts > 0).length;
  // quadrantes: paga a hora (margem/hora ≥ custo da hora do recurso) × volume (horas/mês ≥ mediana)
  const hs = vend.map((x) => x.horasMes).sort((x, y) => x - y), med = hs.length ? hs[Math.floor((hs.length - 1) / 2)] : 0;
  vend.forEach((x) => { const paga = x.horaRef != null && x.mcHora >= x.horaRef, alto = x.horasMes >= med; x.quad = paga ? (alto ? 'estrela' : 'espaco') : (alto ? 'ocupa' : 'rever'); });
  return {
    c, F: r2(F), geral: r2(geral), proprio: r2(proprio), taxa: r2(taxa), R, rows, nP,
    horasFunc, horaAberta: horasFunc > 0 ? r2(F / horasFunc) : null,
    capTot: r2(capTot), usoTot: r2(usoTot), ocup: capTot > 0 ? usoTot / capTot : 0, ociosa: r2(soma(R, (r) => r.ociosa)),
    mcHoraMedia: mcHoraMedia != null ? r2(mcHoraMedia) : null, mcMes: r2(mcV), horasVendidas: r2(hV), atendMes: r2(qV),
    eqHoras: mcHoraMedia > 0 ? r2(F / mcHoraMedia) : null, eqAtendDia: mcAtend > 0 && c.dias > 0 ? r2(F / mcAtend / c.dias) : null,
    medianaHoras: r2(med),
    cobertura: { procs: procs.length, comTempo, liqTot: r2(liqTot), liqComTempo: r2(liqComTempo), liqSemProc: r2(liqSemProc), part: liqTot > 0 ? liqComTempo / liqTot : 0 }
  };
}

/* Planilha de tempos: cabeçalho e leitura de volta (por número do procedimento; se faltar, pelo nome). */
export const CAB_TEMPOS = ['#', 'Procedimento', 'Linha de receita', 'Recurso', 'Tempo de sala (min)', 'Tempo do médico (min)', 'Preço PIX'];
export function leTempos(aoa, procs, recursos) {
  const norm = (s) => T.semAcento(String(s == null ? '' : s)).replace(/\s+/g, ' ').trim();
  let hr = -1, col = {};
  for (let i = 0; i < Math.min(aoa.length, 15) && hr < 0; i++) {
    const row = (aoa[i] || []).map(norm);
    const ip = row.findIndex((x) => /^procedimento/.test(x)), is = row.findIndex((x) => /tempo de sala|tempo sala|sala \(min|duracao/.test(x));
    if (ip >= 0 && is >= 0) { hr = i; col = { o: row.findIndex((x) => x === '#' || x === 'n' || /^ordem/.test(x)), n: ip, ts: is, tm: row.findIndex((x) => /medico/.test(x)), rc: row.findIndex((x) => /^recurso/.test(x)) }; }
  }
  if (hr < 0) throw new Error('não achei as colunas "Procedimento" e "Tempo de sala (min)"');
  const porO = {}, porN = {}, porR = {};
  procs.forEach((p) => { porO[String(p.o)] = p; porN[norm(p.n)] = p; });
  (recursos || []).forEach((r) => { porR[norm(r.n)] = r.id; });
  const num = (v) => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) && n >= 0 ? Math.round(n) : null; };
  const mud = [], nao = [];
  for (let i = hr + 1; i < aoa.length; i++) {
    const row = aoa[i] || [], nome = row[col.n];
    if (nome == null || String(nome).trim() === '') continue;
    const p = (col.o >= 0 && porO[String(row[col.o]).trim()] && norm(porO[String(row[col.o]).trim()].n) === norm(nome)) ? porO[String(row[col.o]).trim()] : porN[norm(nome)];
    if (!p) { nao.push(String(nome)); continue; }
    const ts = num(row[col.ts]), tm = col.tm >= 0 ? num(row[col.tm]) : null, rc = col.rc >= 0 ? porR[norm(row[col.rc])] || null : null;
    if (ts == null && tm == null) continue; // linha sem tempo não mexe em nada (o recurso vem pré-preenchido na planilha)
    mud.push({ id: p.id, ts, tm, rc });
  }
  return { mud, nao };
}
