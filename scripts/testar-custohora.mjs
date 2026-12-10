// Custo-hora: capacidade, rateio, ocupação real, margem por hora, preço mínimo e planilha de tempos
import * as CH from '../src/custohora.js';

let falhas = 0;
function ok(nome, cond, info) { if (!cond) { falhas++; console.error('FALHOU:', nome, info === undefined ? '' : JSON.stringify(info)); } }
const perto = (a, b, tol = 0.02) => a != null && Math.abs(a - b) <= tol;

const ins = [{ id: 'i1', n: 'Ativo', c: 40, cat: 'med' }];
const procs = [
  { id: 'p1', o: 1, n: 'Consulta', g: 'con', pr: 600, h: 0.5, x: 0, r: [], ts: 60 },
  { id: 'p2', o: 2, n: 'Soro', g: 'sor', pr: 300, h: 0.2, x: 0, r: [['i1', 1]], ts: 90, tm: 10 },
  { id: 'p3', o: 3, n: 'Sem tempo', g: 'est', pr: 1000, h: 0.3, x: 0, r: [] }
];
const cfgPrec = { t: 0.1, c: 0.05, modo: 'revisado' };

// estrutura padrão: com soro, consultório + poltronas do Simulador
const c0 = CH.config(null, { dias: 20, horas: 10, poltronas: 3, horasPoltrona: 8 }, procs);
ok('padrão com poltronas', c0.padrao && c0.recursos.length === 2 && c0.recursos[1].qtd === 3 && c0.recursos[1].horasDia === 8, c0);
ok('sem soro, só consultório', CH.config(null, {}, [procs[0]]).recursos.length === 1);
ok('recurso pela linha', CH.recursoDe(procs[1], c0) === 'r2' && CH.recursoDe(procs[0], c0) === 'r1');
ok('recurso escolhido no procedimento', CH.recursoDe(Object.assign({}, procs[1], { rc: 'r1' }), c0) === 'r1');
ok('tempo do médico vazio = sala', CH.tempos(procs[0]).tm === 60 && CH.tempos(procs[1]).tm === 10);

// capacidade: consultório 1 × 10 h × 20 d = 200 h; poltronas 3 × 8 h × 20 d = 480 h; fixos 13.600 → 20 R$/h-recurso
const c = CH.config({ dias: 20, horas: 10, ocupRef: 0.8, recursos: c0.recursos }, null, procs);
const prod = [{ itens: { Consulta: { q: 80, liq: 48000 }, Soro: { q: 120, liq: 36000 }, 'Sem tempo': { q: 5, liq: 5000 }, 'Fora da tabela': { q: 2, liq: 400 } } },
  { itens: { Consulta: { q: 120, liq: 72000 }, Soro: { q: 200, liq: 60000 } } }];
const A = CH.calcula({ F: 13600, prod, procs, insumos: ins, cfgPrec, depara: null, c });
const rc = A.R[0], rp = A.R[1];
ok('capacidade', rc.cap === 200 && rp.cap === 480 && A.capTot === 680, A.R);
ok('hora disponível', perto(rc.horaDisp, 20) && perto(rp.horaDisp, 20), A.R);
ok('hora vendida na ocupação de referência', perto(rc.horaRef, 25) && perto(rp.horaRef, 25), A.R);
ok('hora aberta = fixos ÷ horas de funcionamento', perto(A.horaAberta, 68), A.horaAberta);
// uso: consultas (80+120)/2 = 100/mês × 1 h = 100 h; soros 160/mês × 1,5 h = 240 h
ok('uso real', perto(rc.uso, 100) && perto(rp.uso, 240), [rc.uso, rp.uso]);
ok('ocupação', perto(rc.ocup, 0.5, 1e-6) && perto(rp.ocup, 0.5, 1e-6) && perto(A.ocup, 0.5, 1e-6));
ok('custo da ociosidade', perto(rc.ociosa, 2000) && perto(A.ociosa, 6800), [rc.ociosa, A.ociosa]);
const p1 = A.rows.find((r) => r.id === 'p1'), p2 = A.rows.find((r) => r.id === 'p2'), p3 = A.rows.find((r) => r.id === 'p3');
// consulta: 600 − 60 imposto − 300 honorário = 240 por atendimento; 240/h; custo da hora 25 → resultado 215
ok('margem por atendimento', perto(p1.mcU, 240), p1);
ok('margem por hora', perto(p1.mcHora, 240) && perto(p1.custoTempo, 25) && perto(p1.resultado, 215), p1);
// soro: 300 − 30 − 60 − 40 = 170; 90 min → 113,33/h; custo do tempo 37,50
ok('soro por hora', perto(p2.mcU, 170) && perto(p2.mcHora, 113.33) && perto(p2.custoTempo, 37.5), p2);
// preço mínimo do soro: (40 + 37,50) / (1 − 0,1 − 0,2) = 110,72
ok('preço mínimo', perto(p2.minimo, 110.72) && p2.falta === 0, p2);
ok('hora do médico pelo honorário', perto(p2.medicoHora, 360) && perto(p1.medicoHora, 300), [p1.medicoHora, p2.medicoHora]);
ok('sem tempo fica de fora da hora', p3.mcHora === null && p3.custoTempo === null && p3.qMes === 2.5);
ok('cobertura', A.cobertura.comTempo === 2 && perto(A.cobertura.part, 216000 / 221400, 1e-6) && A.cobertura.liqSemProc === 400, A.cobertura);
// equilíbrio: MC das horas vendidas = 100×240 + 160×170 = 51.200 em 340 h → 150,59/h; 13.600 / 150,59 = 90,31 h
ok('equilíbrio em horas', perto(A.eqHoras, 90.31, 0.05) && perto(A.mcHoraMedia, 150.59), [A.eqHoras, A.mcHoraMedia]);
ok('equilíbrio em atendimentos por dia', perto(A.eqAtendDia, 13600 / (51200 / 260) / 20, 0.02), A.eqAtendDia);
ok('quadrantes', p1.quad === 'estrela' || p1.quad === 'espaco', p1.quad);

// custo próprio do recurso sai do rateio geral
const c2 = CH.config({ dias: 20, horas: 10, ocupRef: 0.8, recursos: [Object.assign({}, c0.recursos[0], { custoMes: 3000 }), c0.recursos[1]] }, null, procs);
const B = CH.calcula({ F: 13600, prod, procs, insumos: ins, cfgPrec, c: c2 });
ok('custo próprio no recurso', perto(B.R[0].custo, 3000 + 200 * 10600 / 680) && perto(B.R[0].custo + B.R[1].custo, 13600), B.R);

// médico por hora de referência (médico-sócio que não recebe honorário na DRE)
const c3 = CH.config({ dias: 20, horas: 10, ocupRef: 0.8, recursos: c0.recursos, medico: { modo: 'hora', valorHora: 400 } }, null, procs);
const M = CH.calcula({ F: 13600, prod, procs, insumos: ins, cfgPrec, c: c3 });
const m2 = M.rows.find((r) => r.id === 'p2');
// soro: 300 − 30 − 40 − 400 × 10/60 = 163,33
ok('médico por hora', perto(m2.mcU, 163.33) && m2.medicoHora === 400, m2);
ok('preço mínimo com médico por hora', perto(m2.minimo, Math.ceil((40 + 66.67 + 37.5) / 0.9 * 100) / 100, 0.02), m2.minimo);

// planilha de tempos
const aoa = [['Tempos'], CH.CAB_TEMPOS, [1, 'Consulta', 'Consultas', 'Consultório', 45, '', 600], [2, 'SORO', 'Soroterapia', 'Poltronas de soro', '60', 15, 300], [9, 'Não existe', '', '', 30, '', 0], [3, 'Sem tempo', '', 'Poltronas de soro', '', '', 1000]];
const L = CH.leTempos(aoa, procs, c0.recursos);
ok('planilha lida', L.mud.length === 2 && L.mud[0].ts === 45 && L.mud[0].tm === null && L.mud[1].ts === 60 && L.mud[1].tm === 15 && L.mud[1].rc === 'r2', L);
ok('linha só com recurso não muda nada', !L.mud.some((m) => m.id === 'p3'), L.mud);
ok('nome fora da precificação avisado', L.nao.length === 1 && L.nao[0] === 'Não existe', L.nao);
let erro = null; try { CH.leTempos([['a', 'b']], procs, []); } catch (e) { erro = e; }
ok('planilha sem colunas', !!erro);

if (falhas) { console.error(falhas + ' teste(s) falharam'); process.exit(1); }
console.log('custo-hora: todos os testes passaram');
