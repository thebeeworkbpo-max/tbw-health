// Testes do cálculo de margem por procedimento (src/producao.js)
import * as PR from '../src/producao.js';

let falhas = 0;
function ok(nome, cond, info) { if (!cond) { falhas++; console.error('FALHOU:', nome, info === undefined ? '' : JSON.stringify(info)); } }
const perto = (a, b, tol) => Math.abs(a - b) <= (tol || 0.01);

// ---------- nomes e correspondência ----------
const procs = [
  { id: 'p101', o: 101, n: 'NOVO Tirzepatida 5mg (0,2 ml)', g: 'sor', pr: 400, h: 0.2, x: 0, r: [['i1', 0.2]] },
  { id: 'p104', o: 104, n: 'NOVO Tirzepatida 10mg (0,4 ml)', g: 'sor', pr: 616, h: 0.2, x: 0, r: [['i1', 0.4]] },
  { id: 'p106', o: 106, n: 'NOVO Tirzepatida 2,5 mg (0,1 ml)', g: 'sor', pr: 336, h: 0.2, x: 0, r: [['i1', 0.1]] },
  { id: 'p011', o: 11, n: 'Gripe', g: 'sor', pr: 200, h: 0.2, x: 0, r: [] },
  { id: 'p062', o: 62, n: 'EletroporaçãoPDRN fine+Rdiofrequência', g: 'est', pr: 1600, h: 0.2, x: 0, r: [] },
  { id: 'p064', o: 64, n: 'Eletroporação Triple + Radiofrequência', g: 'est', pr: 1600, h: 0.2, x: 0, r: [] },
  { id: 'p190', o: 190, n: 'Microagulhamento Triple', g: 'est', pr: 2000, h: 0.2, x: 0, r: [] }
];
ok('chave tira asteriscos e NOVO', PR.chave('  *Gripe* ') === 'gripe' && PR.chave('NOVO  Ferro') === 'ferro');
ok('nome igual', PR.sugere('*Gripe*', procs).id === 'p011');
ok('tirzepatida 2,5', PR.sugere('NOVO Tirzepatida 2,5 mg ( 10 UI )', procs).id === 'p106', PR.sugere('NOVO Tirzepatida 2,5 mg ( 10 UI )', procs));
ok('tirzepatida 5', PR.sugere('NOVO Tirzepatida  5mg  (20 UI)', procs).id === 'p101');
ok('tirzepatida 10', PR.sugere('NOVO Tirzepatida 10mg ( 40UI)', procs).id === 'p104');
ok('mesoterapia vira eletroporação', PR.sugere('Mesoterapia Triple + Radiofrequência', procs).id === 'p064');
ok('palavras coladas', PR.sugere('Mesoterapia PDRN fine + Radiofrequência', procs).id === 'p062');
ok('sem correspondência', PR.sugere('Compressão mão', procs).id === '');
const R = PR.resolve(['*Gripe*', 'Compressão mão', 'Dipirona 500mg'], { map: { [PR.chave('Compressão mão')]: 'p011', [PR.chave('Dipirona 500mg')]: '' } }, procs);
ok('de-para manual', R['Compressão mão'].id === 'p011' && R['Compressão mão'].como === 'manual');
ok('de-para manual vazio', R['Dipirona 500mg'].id === '' && R['Dipirona 500mg'].como === 'sem');
ok('automático igual', R['*Gripe*'].como === 'igual');
const R2 = PR.resolve(['Compressão mão'], { map: { [PR.chave('Compressão mão')]: 'p999' } }, procs);
ok('de-para para procedimento que saiu da base volta à sugestão', R2['Compressão mão'].como === 'sem');

// ---------- leitura do relatório ----------
const aoa = [
  ['Relatório de procedimentos'],
  ['Data', 'Procedimento', 'Qtd', 'Valor Total', 'Desconto', 'Líquido'],
  ['05/01/2026', 'Gripe', 1, 200, 0, 200],
  ['20/01/2026', 'Gripe', 2, 400, 40, 360],
  ['02/02/2026', 'NOVO Tirzepatida 2,5 mg ( 10 UI )', 1, 'R$ 420,00', '20,00', ''],
  ['', 'Total', 4, 1020, 60, 960]
];
const hr = 1, cols = { data: 0, proc: 1, qtd: 2, bruto: 3, desc: 4, liq: 5 };
ok('cabeçalho', PR.cabecalhoProd(aoa[1].map((x) => String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''))));
const P = PR.producaoDaPlanilha(aoa, hr, cols);
ok('meses', Object.keys(P.meses).sort().join() === '2026-01,2026-02', Object.keys(P.meses));
ok('soma do mês', P.meses['2026-01'].itens.Gripe.q === 3 && P.meses['2026-01'].itens.Gripe.liq === 560, P.meses['2026-01']);
ok('líquido calculado pelo bruto − desconto', P.meses['2026-02'].itens['NOVO Tirzepatida 2,5 mg ( 10 UI )'].liq === 400, P.meses['2026-02']);
ok('linha de total ignorada', P.ign === 1 && P.n === 3, P);
const P2 = PR.producaoDaPlanilha([['Procedimento', 'Valor'], ['Gripe', 200], ['Gripe', 180]], 0, { proc: 0, liq: 1 }, '2026-08');
ok('sem data e sem quantidade: uma linha = um atendimento no mês escolhido', P2.meses['2026-08'].itens.Gripe.q === 2 && P2.meses['2026-08'].itens.Gripe.liq === 380, P2);

// ---------- margem ----------
const insumos = [{ id: 'i1', n: 'Tirzepatida', u: 'ml', c: 300, cat: 'med' }];
const cfg = { t: 0.14, c: 0.06, modo: 'revisado' };
// revisado, PIX puro: impostos 14%, honorário 20%, insumo 0,1 ml × 300 = 30 por dose
const it = [{ n: 'NOVO Tirzepatida 2,5 mg ( 10 UI )', q: 10, bruto: 3360, desc: 0, liq: 3360 }, { n: 'Compressão mão', q: 1, bruto: 40, desc: 0, liq: 40 }];
const mapa = PR.resolve(it.map((x) => x.n), null, procs);
const M = PR.margens(it, mapa, procs, insumos, cfg, { mix: 0 });
const r = M.rows[0];
ok('impostos 14%', perto(r.imp, 470.4), r);
ok('honorário 20%', perto(r.hon, 672), r);
ok('insumos pela ficha', perto(r.cmv, 300), r);
ok('margem', perto(r.mc, 3360 - 470.4 - 672 - 300), r);
ok('sem correspondência fica fora', M.sem.length === 1 && M.semRec === 40, M.sem);
const Ms = PR.margens(it, mapa, procs, insumos, cfg, { mix: 0, semHonorario: true });
ok('sem honorário', perto(Ms.rows[0].mc, 3360 - 470.4 - 300), Ms.rows[0]);
// cartão: revisado, I = E / (1 − t − c) → impostos t, taxa c, honorário h sobre o cartão
const Mc = PR.margens(it, mapa, procs, insumos, cfg, { mix: 1 });
ok('cartão: impostos + taxa', perto(Mc.rows[0].imp, 3360 * 0.2), Mc.rows[0]);

const rows = [{ mc: 60, g: 'sor', rec: 100, q: 1 }, { mc: 30, g: 'sor', rec: 60, q: 1 }, { mc: 10, g: 'est', rec: 50, q: 2 }, { mc: -5, g: 'tec', rec: 10, q: 1 }];
let ac = 0; rows.forEach((x) => { ac += Math.max(0, x.mc); x.acum = ac / 100; });
ok('pareto 80%', PR.pareto(rows, 0.8) === 2);
const L = PR.porLinha(rows);
ok('por linha', L[0].g === 'sor' && L[0].mc === 90 && L[L.length - 1].g === 'tec', L);
const F = PR.fixosMes({ do_pes: 1000, do_ocu: 500, cmv_med: 300, csv_cad: 200, fin_desp: 50 }, ['cmv_med', 'csv_cad', 'do_pes', 'do_ocu', 'fin_desp'], (id) => /^do_|^csv_cad|^fin_desp/.test(id));
ok('custos fixos do mês', F.F === 1750 && !F.linhas.cmv_med, F);

// ---------- CMV pelo consumo ----------
const ins2 = [{ id: 'i1', n: 'Tirzepatida', c: 300, cat: 'med' }, { id: 'i2', n: 'Seringa', c: 0.5, cat: 'mat' }, { id: 'i3', n: 'Kit', c: 40, cat: 'imp' }, { id: 'i4', n: 'Tempo de cadeira', c: 50, cat: 'cad' }];
const procs2 = [{ id: 'p1', o: 1, n: 'Tirzepatida 2,5 mg', g: 'sor', pr: 336, h: 0.2, r: [['i1', 0.1], ['i2', 2], ['i4', 1]] }, { id: 'p2', o: 2, n: 'Implante', g: 'imp', pr: 0, h: 0.6, r: [['i3', 1]] }];
const C = PR.consumoMes({ itens: { 'Tirzepatida 2,5 mg': { q: 10, liq: 3360 }, '*Implante*': { q: 3, liq: 0 }, 'Sem ficha X': { q: 1, liq: 90 } } }, null, procs2, ins2);
ok('consumo medicamentos', perto(C.dre.cmv_med, 300), C);
ok('consumo materiais', perto(C.dre.cmv_mat, 10), C);
ok('consumo implantes', perto(C.dre.cmv_imp, 120), C);
ok('tempo de cadeira não é CMV', !C.det.cmv_med['Tempo de cadeira'] && perto(C.dre.cmv_med + C.dre.cmv_mat + C.dre.cmv_imp, 430), C);
ok('detalhe por procedimento', perto(C.det.cmv_imp.Implante, 120) && perto(C.det.cmv_med['Tirzepatida 2,5 mg'], 300), C.det);
ok('sem ficha contado à parte', C.semFicha === 1 && C.semRec === 90, C);
ok('cobertura = valor ligado à precificação', perto(C.cob, 3360 / 3450) && PR.usaConsumo(C), C);
const Cbaixa = PR.consumoMes({ itens: { 'Tirzepatida 2,5 mg': { q: 1, liq: 336 }, 'Sem ficha X': { q: 5, liq: 900 } } }, null, procs2, ins2);
ok('pouca cobertura: mês fica pela compra', !PR.usaConsumo(Cbaixa) && Cbaixa.cob < PR.COB_MIN, Cbaixa);
ok('precificação com ficha de CMV', PR.temFichaCMV(procs2, ins2));
ok('ficha só com tempo de cadeira não conta', !PR.temFichaCMV([{ id: 'p1', r: [['i4', 1]] }], ins2));
ok('precificação sem ficha não troca o CMV', !PR.temFichaCMV(procs2.map((p) => Object.assign({}, p, { r: [] })), ins2));

// ---------- margem amarrada à DRE ----------
const prodA = { itens: { 'Tirzepatida 2,5 mg': { q: 10, liq: 3000 }, '*Implante*': { q: 2, liq: 0 }, 'Sem ficha X': { q: 1, liq: 1000 } } };
const dreA = { rb_sor: 5000, ded_imp: 500, cmv_med: 300, cmv_mat: 10, cmv_imp: 80, csv_cad: 400, do_ocu: 1000 }; // CMV = consumo (300 + 10 + 80)
const dreB = { rb_sor: 2000, ded_imp: 200, cmv_med: 150, csv_cad: 100, do_ocu: 1000 }; // mês sem produção
const MD = PR.margensDRE([{ k: '2026-01', prod: prodA, dre: dreA }, { k: '2026-02', prod: null, dre: dreB }], procs2, ins2, null);
const somaMC = MD.rows.reduce((s, r) => s + r.mc, 0) + MD.nao.mc;
ok('fecha com a margem de contribuição da DRE', perto(somaMC, MD.D.mc), { somaMC, mc: MD.D.mc });
ok('receita distribuída pelo peso no sistema', perto(MD.rows.find((r) => r.n === 'Tirzepatida 2,5 mg').rec, 3750), MD.rows);
ok('deduções na mesma proporção', perto(MD.rows.find((r) => r.n === 'Tirzepatida 2,5 mg').ded, 375));
ok('CMV pelo consumo do procedimento', perto(MD.rows.find((r) => r.n === 'Tirzepatida 2,5 mg').cmv, 310) && perto(MD.rows.find((r) => r.n === '*Implante*').cmv, 80));
ok('mês sem produção fica sem procedimento', MD.nao.meses.join() === '2026-02' && perto(MD.nao.mc, 2000 - 200 - 150 - 100), MD.nao);
ok('sem ficha recebe receita e não tem CMV', MD.sem.length === 1 && perto(MD.sem[0].rec, 1250) && MD.sem[0].cmv === 0, MD.sem);
const MD2 = PR.margensDRE([{ k: '2026-01', prod: prodA, dre: Object.assign({}, dreA, { cmv_med: 1300 }) }], procs2, ins2, null);
ok('CMV da DRE acima do consumo vai para sem procedimento', perto(MD2.nao.cmv, 1000) && perto(MD2.rows.reduce((s, r) => s + r.mc, 0) + MD2.nao.mc, MD2.D.mc), MD2.nao);
const MD3 = PR.margensDRE([{ k: '2026-01', prod: prodA, dre: Object.assign({}, dreA, { csv_hon: 600 }) }], procs2, ins2, null);
ok('honorário da DRE pelo % de honorário da precificação', perto(MD3.rows.find((r) => r.n === 'Tirzepatida 2,5 mg').csv, 400 * 0.75 + 600) && perto(MD3.rows.reduce((s, r) => s + r.mc, 0) + MD3.nao.mc, MD3.D.mc), MD3.rows);

// ---------- procedimentos a partir das receitas do ERP ----------
const procs3 = [{ id: 'p1', o: 1, n: 'TOXINA BOTULÍNICA 1/3 SUPERIOR', g: 'est', pr: 1500, h: 0.3, r: [] }, { id: 'p2', o: 2, n: 'PROTOCOLO CAPILAR MANUTENÇÃO', g: 'est', pr: 500, h: 0.3, r: [] }];
const dest3 = { 'TOXINA BOTULÍNICA 1/3 SUPERIOR': 'rb_est', 'PROTOCOLO CAPILAR MANUTENÇÃO': 'rb_est', 'ALUGUEL': 'do_ocu', 'BUMBUM GLAM': 'rb_est' };
const rows3 = [
  { comp: '2024-07', cat: 'TOXINA BOTULÍNICA 1/3 SUPERIOR', v: 750, cli: 'PROCEDIMENTOS ESTÉTICOS', desc: 'MARIA SILVA - PIX' },
  { comp: '2024-07', cat: 'TOXINA BOTULÍNICA 1/3 SUPERIOR', v: 750, cli: 'PROCEDIMENTOS ESTÉTICOS', desc: 'MARIA SILVA - CARTÃO' },
  { comp: '2024-07', cat: 'TOXINA BOTULÍNICA 1/3 SUPERIOR', v: 1500, cli: 'PROCEDIMENTOS ESTÉTICOS', desc: 'ANA - PIX' },
  { comp: '2024-07', cat: 'PROTOCOLO CAPILAR MANUTENÇÃO', v: 500, cli: 'PROTOCOLO CAPILAR', desc: 'JOÃO - PIX' },
  { comp: '2024-07', cat: 'PROTOCOLO CAPILAR MANUTENÇÃO', v: 500, cli: 'PROTOCOLO CAPILAR', desc: 'JOÃO - PIX 2' },
  { comp: '2024-07', cat: 'BUMBUM GLAM', v: 300, cli: '', desc: 'CARLA - PIX' },
  { comp: '2024-07', cat: 'ALUGUEL', v: -3000, cli: '', desc: '' }
];
const P3 = PR.producaoDasReceitas(rows3, dest3, procs3, null);
ok('receitas com nome de procedimento viram produção', P3.ok && perto(P3.casou, 4000 / 4300, 0.001), P3);
ok('pagamento dividido conta um atendimento', P3.meses['2024-07'].itens['TOXINA BOTULÍNICA 1/3 SUPERIOR'].q === 2, P3.meses['2024-07']);
ok('sessões repetidas contam pelo valor', P3.meses['2024-07'].itens['PROTOCOLO CAPILAR MANUTENÇÃO'].q === 2);
ok('sem ficha conta um por cliente', P3.meses['2024-07'].itens['BUMBUM GLAM'].q === 1 && !P3.meses['2024-07'].itens.ALUGUEL);
const P4 = PR.producaoDasReceitas([{ comp: '2026-01', cat: 'Receita de procedimentos', v: 50000, cli: 'Paciente', desc: '' }], { 'Receita de procedimentos': 'rb_sor' }, procs3, null);
ok('receita genérica não vira produção', !P4.ok, P4);

if (falhas) { console.error(falhas + ' teste(s) falharam'); process.exit(1); }
console.log('produção: todos os testes passaram');
