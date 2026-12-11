import TBW from './engine.js';
import { lerPlanilha, classificaProcedimento } from './planilha.js';
import * as CX from './conexoes.js';
import * as SIM from './simulador.js';
import * as PR from './producao.js';
import * as CH from './custohora.js';

export function iniciarApp(rootEl, ctx) {
  'use strict';
  var T = TBW;

  /* ================= Utilidades ================= */
  function $(s, el) { return (el || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  var nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function ok(v) { return v != null && isFinite(v); }
  function f0(v) { if (!ok(v)) return '—'; var r = Math.round(v); if (r === 0) return '0'; return (r < 0 ? '−' : '') + nf0.format(Math.abs(r)); }
  function f2(v) { if (!ok(v)) return '—'; var r = Math.round(v * 100) / 100; return (r < 0 ? '−' : '') + nf2.format(Math.abs(r)); }
  function R0(v) { if (!ok(v)) return '—'; return (v < -0.5 ? '−' : '') + 'R$ ' + nf0.format(Math.abs(Math.round(v))); }
  function R2(v) { if (!ok(v)) return '—'; return (v < -0.005 ? '−' : '') + 'R$ ' + nf2.format(Math.abs(v)); }
  function pct(v) { if (!ok(v)) return '—'; return (v < -0.0005 ? '−' : '') + nf1.format(Math.abs(v * 100)) + '%'; }
  function compact(v) {
    if (!ok(v)) return '—'; var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return s + 'R$ ' + nf1.format(a / 1e6) + ' mi';
    if (a >= 1e3) return s + 'R$ ' + nf0.format(a / 1e3) + ' mil';
    return s + 'R$ ' + nf0.format(a);
  }
  function inNum(v, dec) { if (!ok(v) || v === 0) return ''; return dec ? nf2.format(v) : nf0.format(v); }
  function parseBR(s) { var v = T.parseValor(s); return isNaN(v) ? 0 : v; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sum(a) { return a.reduce(function (x, y) { return x + (+y || 0); }, 0); }
  function range(a, b) { var o = []; for (var i = a; i <= b; i++) o.push(i); return o; }
  function iso() { return new Date().toISOString(); }
  function ym(ano, m) { return ano + '-' + String(m + 1).padStart(2, '0'); }
  function mesNome(m) { return T.MESES[m]; }
  var MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  /* ================= Estado ================= */
  var S = {
    db: null, user: null, dl: null, uid: null, canWrite: true, ready: false, noDb: false, slow: false,
    cfg: null, insumos: null, procs: null, orcs: {}, real: {}, depara: {}, erpcfg: {}, banco: {}, cartao: {}, prod: {}, ofin: null, simDoc: null, estDoc: null,
    got: {}, ver: 0, saving: 0, lastSave: null,
    ui: {
      view: 'visao', ano: null, mes: null, per: 'ytd',
      prec: { q: '', g: '', st: '', forma: 'pix', sort: 'o', dir: 1 },
      ins: { q: '', cat: '' }, sel: null, meta: null,
      dreView: 'cmp', dreBase: 'real', dreFmt: 'ambos', dfcView: 'cmp', dfcBase: 'real', open: {},
      imp: null, impB: null, impC: null, conc: { mes: null, q: '', conta: '' }, of: { cfg: null, busy: false }, sim: { local: {}, proc: null, dur: 60 }, mp: { rk: 'maiores', top: '15', q: '', sort: 'mc', dir: -1, dp: false }, pr: { q: '', g: '', f: '', novo: null }, rs: null, ch: { aba: 'geral', rk: 'melhores', top: '15', q: '', g: '', rc: '', so: '', sort: 'mcHora', dir: -1, forma: 'pix', base: null, tq: '', tso: '' }, impP: null, orcCresc: 5, modal: null, toast: null, pend: false
    }
  };
  var REQ = ['config/geral', 'base/insumos', 'base/procedimentos', 'orcamento', 'realizado', 'erp/depara', 'erp/config', 'banco', 'cartao', 'conexoes/openfinance', 'simulador/config', 'producao', 'estrutura/config'];
  var COLS = { orcamento: 'orcs', realizado: 'real', banco: 'banco', cartao: 'cartao', producao: 'prod' };

  function cfg() { var c = S.cfg || {}; return { t: c.t != null ? +c.t : 0.14, c: c.c != null ? +c.c : 0.06, modo: c.modo || 'planilha', fc: c.fc > 0 ? +c.fc : null, meta: c.meta != null ? +c.meta : 0.35, clinica: c.clinica || (ctx.clinica ? ctx.clinica.nome : 'TBW Health'), ano: c.ano, origem: c.origem }; }
  var memo = {};
  function insMap() { if (memo.imV !== S.ver) { memo.im = T.insMapOf(S.insumos || []); memo.imV = S.ver; } return memo.im; }
  function procMap() { if (memo.pmV !== S.ver) { memo.pm = T.procMapOf(S.procs || []); memo.pmV = S.ver; } return memo.pm; }
  function orcDoc(ano) { return S.orcs[String(ano)] || null; }
  function O(ano) {
    var k = ano + ':' + S.ver; if (memo.oK === k) return memo.o;
    memo.o = T.orcado(orcDoc(ano), S.procs || [], S.insumos || [], cfg()); memo.oK = k; return memo.o;
  }
  /* Realizado para a DRE: CMV pelo consumo (procedimentos realizados × ficha técnica) quando há produção do mês.
     A compra de insumos continua no fluxo de caixa (fornecedores); sem produção do mês, fica a compra. */
  function realAdjMap() {
    if (memo.raV === S.ver) return memo.ra;
    var out = {}, procs = S.procs || [], ins = S.insumos || [], ficha = PR.temFichaCMV(procs, ins);
    Object.keys(S.real).forEach(function (k) {
      var d = S.real[k], p = S.prod[k];
      if (!d || d.fonte === 'exemplo' || !d.dre || !p || !p.itens || !ficha) { out[k] = d; return; }
      var C = PR.consumoMes(p, S.prod.depara, procs, ins);
      if (!PR.usaConsumo(C)) { out[k] = Object.assign({}, d, { cmvCob: C.cob }); return; }
      var dre = Object.assign({}, d.dre), det = Object.assign({}, d.det || {}), dd = Object.assign({}, det.dre || {}), compra = {};
      PR.LINHAS_CMV.forEach(function (id) { compra[id] = +dre[id] || 0; dre[id] = C.dre[id]; dd[id] = C.det[id]; });
      det.dre = dd;
      out[k] = Object.assign({}, d, { dre: dre, det: det, cmvFonte: 'consumo', cmvCompra: compra, cmvSemFicha: C.semRec });
    });
    memo.ra = out; memo.raV = S.ver; return out;
  }
  function realDoc(ano, m) { return realAdjMap()[ym(ano, m)] || null; }
  function listaMeses(ms) { // jan a jul, out · meses seguidos viram intervalo
    var g = [], ini = null, ant = null;
    ms.slice().sort(function (x, y) { return x - y; }).concat([99]).forEach(function (m) { if (ini == null) ini = m; else if (m !== ant + 1) { g.push(ini === ant ? mesNome(ini) : mesNome(ini) + ' a ' + mesNome(ant).toLowerCase()); ini = m; } ant = m; });
    return g.join(', ');
  }
  function notaCMV(a, ms) {
    var cons = ms.filter(function (m) { var r = realDoc(a, m); return r && r.cmvFonte === 'consumo'; }), comp = ms.filter(function (m) { return cons.indexOf(m) < 0; });
    if (!ms.length || !cons.length && !S.procs) return '';
    var cmpC = 0, cmpU = 0;
    cons.forEach(function (m) { var r = realDoc(a, m); PR.LINHAS_CMV.forEach(function (id) { cmpC += r.cmvCompra[id] || 0; cmpU += +r.dre[id] || 0; }); });
    return '<div class="banner info"><span><b>' + (visaoCliente() ? 'Medicamentos e materiais pelo consumo.' : 'CMV pelo consumo.') + '</b> ' + (cons.length ? 'De ' + listaMeses(cons) + (visaoCliente() ? ' o custo de medicamentos e materiais é o que os atendimentos realizados usaram: ' : ' o CMV é o que os procedimentos realizados usaram, pela ficha técnica: ') + R0(cmpU) + '. As compras de insumos desses meses (' + R0(cmpC) + ') ficam só no fluxo de caixa.' : '') +
      (comp.length ? ' ' + listaMeses(comp) + (comp.length === 1 ? ' está' : ' estão') + ' pela compra, porque ainda não ' + (comp.some(function (m) { var r = realDoc(a, m); return r && r.cmvCob != null; }) ? 'há procedimentos realizados suficientes ligados à precificação (mínimo ' + Math.round(PR.COB_MIN * 100) + '% do valor do mês).' : 'há procedimentos realizados importados.') : '') +
      (!PR.temFichaCMV(S.procs || [], S.insumos || []) && cons.length === 0 ? ' A ficha técnica da precificação ainda não tem insumos com custo, então o CMV segue pela compra.' : '') + '</span></div>';
  }
  function ultimoReal(ano) { for (var m = 11; m >= 0; m--) if (realDoc(ano, m)) return m; return -1; }
  function realSerie(ano, kind) {
    var leaves = kind === 'dre' ? T.DRE_LEAVES : T.DFC_LEAVES, v = {}, has = [];
    leaves.forEach(function (id) { v[id] = T.z12(); });
    for (var m = 0; m < 12; m++) {
      var d = realDoc(ano, m); has[m] = !!d;
      if (d) leaves.forEach(function (id) { v[id][m] = +((d[kind] || {})[id] || 0); });
    }
    return { v: v, has: has };
  }
  function anos() {
    var set = {}; var y = new Date().getFullYear(); set[y] = 1;
    Object.keys(S.orcs).forEach(function (a) { set[a] = 1; });
    Object.keys(S.real).forEach(function (k) { set[k.slice(0, 4)] = 1; });
    if (S.cfg && S.cfg.ano) set[S.cfg.ano] = 1;
    return Object.keys(set).map(Number).sort();
  }
  function ano() { return S.ui.ano || (S.cfg && S.cfg.ano) || new Date().getFullYear(); }
  function mesSel() {
    if (S.ui.mes != null) return S.ui.mes;
    var u = ultimoReal(ano()); if (u >= 0) return u;
    var now = new Date(); return ano() === now.getFullYear() ? now.getMonth() : 11;
  }
  function idxs() { var m = mesSel(); return S.ui.per === 'mes' ? [m] : S.ui.per === 'ano' ? range(0, 11) : range(0, m); }
  function perLabel() {
    var m = mesSel();
    if (S.ui.per === 'mes') return mesNome(m) + '/' + ano();
    if (S.ui.per === 'ano') return 'Ano ' + ano();
    return 'Acumulado jan–' + mesNome(m).toLowerCase() + '/' + ano();
  }
  function temExemplo() { return Object.keys(S.real).some(function (k) { return S.real[k].fonte === 'exemplo'; }) || Object.keys(S.orcs).some(function (k) { return S.orcs[k].exemplo; }); }

  /* ================= Persistência ================= */
  var W = { timers: {}, chain: {} };
  function save(path, getData, delay) {
    if (!S.db || !S.canWrite) return;
    clearTimeout(W.timers[path]);
    W.timers[path] = setTimeout(function () {
      delete W.timers[path];
      var data = getData();
      W.chain[path] = (W.chain[path] || Promise.resolve()).then(function () { return write(path, data); });
    }, delay == null ? 700 : delay);
    status();
  }
  function write(path, data, tries) {
    S.saving++; status();
    return S.db.doc(path).set(data).then(function () { S.lastSave = new Date(); })
      .catch(function (e) { return writeErr(e, path, data, tries); })
      .then(function () { S.saving--; status(); });
  }
  function writeErr(e, path, data, tries) {
    var code = e && e.code;
    if (code === 'unavailable' && !tries) return new Promise(function (r) { setTimeout(r, 600 + Math.random() * 800); }).then(function () { S.saving++; return write(path, data, 1).then(function () { S.saving--; }); });
    if (e && e.permissao) { S.bloqueado = true; S.canWrite = false; toast('Seu acesso não permite essa alteração. Ela não foi salva.'); render(); return; }
    if (code === 'invalid_argument') { toast('Não foi possível salvar: ' + (e.message || 'dados inválidos') + '.'); return; }
    if (code === 'quota_exceeded') { toast('O armazenamento da plataforma está cheio. Remova meses antigos do realizado e tente de novo.'); return; }
    toast('Não foi possível salvar agora. Verifique a conexão e repita a alteração.');
  }
  function del(path) {
    if (!S.db) return Promise.resolve();
    return S.db.doc(path).delete().catch(function (e) { toast('Não foi possível remover: ' + (e && e.message || '')); });
  }
  function saveProcs() { save('base/procedimentos', function () { return { items: S.procs, atualizadoEm: iso() }; }); }
  function saveIns() { save('base/insumos', function () { return { items: S.insumos, atualizadoEm: iso() }; }); }
  function saveCfg() { save('config/geral', function () { return S.cfg; }, 400); }
  function saveOrc(a) { save('orcamento/' + a, function () { return S.orcs[String(a)]; }); }
  function saveDepara() { save('erp/depara', function () { return { map: S.depara }; }, 300); }
  function saveErpCfg() { save('erp/config', function () { return S.erpcfg; }, 300); }
  function touch() { S.ver++; }

  function status() {
    var el = $('#sync'); if (!el) return;
    var pend = Object.keys(W.timers).length;
    var txt = !S.db ? 'Sem conexão com a base' : !S.canWrite ? 'Somente leitura' : (S.saving || pend) ? 'Salvando alterações…' : S.lastSave ? 'Salvo às ' + S.lastSave.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Base sincronizada';
    el.innerHTML = '<span class="dot' + ((!S.db || S.saving || pend) ? ' off' : '') + '"></span>' + esc(txt);
  }

  /* ================= Carga ================= */
  function boot() {
    S.db = ctx.db; S.uid = ctx.uid; S.dl = ctx.dl; S.canWrite = !!ctx.canWrite;
    route(); render();
    if (!S.db) { S.ready = true; if (ctx.isAdmin && S.ui.view !== 'admin') location.hash = '#admin'; render(); return; }
    setTimeout(function () { if (!S.ready) { S.slow = true; render(); } }, 10000);
    subDoc('config/geral', function (d) { S.cfg = d; });
    subDoc('base/insumos', function (d) { S.insumos = d ? d.items || [] : null; });
    subDoc('base/procedimentos', function (d) { S.procs = d ? d.items || [] : null; });
    subDoc('erp/depara', function (d) { S.depara = (d && d.map) || {}; });
    subDoc('erp/config', function (d) { S.erpcfg = d || {}; });
    subCol('orcamento', function (docs) { S.orcs = docs; });
    subCol('realizado', function (docs) { S.real = docs; });
    subCol('banco', function (docs) { S.banco = docs; });
    subCol('cartao', function (docs) { S.cartao = docs; });
    subCol('producao', function (docs) { S.prod = docs; });
    subDoc('conexoes/openfinance', function (d) { S.ofin = d; });
    subDoc('simulador/config', function (d) { if (!W.timers['simulador/config']) S.simDoc = d; });
    subDoc('estrutura/config', function (d) { if (!W.timers['estrutura/config']) S.estDoc = d; });
  }
  function subDoc(path, apply) {
    S.db.doc(path).onSnapshot(function (snap) {
      var local = W.timers[path] || snap.metadata.hasPendingWrites;
      if (!local || !S.got[path]) apply(snap.exists ? clone(snap.data()) : null);
      S.got[path] = true; touch(); ready(); later();
    }, function (e) { S.got[path] = true; ready(); later(); console.warn(path, e); });
  }
  function subCol(path, apply) {
    S.db.collection(path).onSnapshot(function (snap) {
      var o = {}; snap.docs.forEach(function (d) { if (d.exists) o[d.id] = clone(d.data()); });
      var pendLocal = Object.keys(W.timers).some(function (k) { return k.indexOf(path + '/') === 0; });
      if (!pendLocal || !S.got[path]) apply(o);
      else { Object.keys(o).forEach(function (k) { if (!W.timers[path + '/' + k]) S[COLS[path]][k] = o[k]; }); }
      S.got[path] = true; touch(); ready(); later();
    }, function (e) { S.got[path] = true; ready(); later(); console.warn(path, e); });
  }
  function ready() { if (!S.ready && REQ.every(function (p) { return S.got[p]; })) { S.ready = true; if (!S.ui.ano && S.cfg && S.cfg.ano) S.ui.ano = +S.cfg.ano; } }
  var raf = 0;
  function later(local) {
    var a = document.activeElement;
    if (!local && a && /INPUT|TEXTAREA/.test(a.tagName) && rootEl.contains(a) && a.type !== 'file' && a.type !== 'checkbox') { S.ui.pend = true; return; }
    if (raf) return; raf = requestAnimationFrame(function () { raf = 0; render(); });
  }

  /* ================= Roteamento ================= */
  var VIEWS = [
    { id: 'resumo', n: 'Resumo do mês', sec: 'Gestão', ic: '<path d="M6 3h9l4 4v14H6z"/><path d="M9.5 11h6M9.5 14.5h6M9.5 18h4"/>' },
    { id: 'visao', n: 'Desempenho', ic: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>' },
    { id: 'dre', n: 'DRE', ic: '<path d="M4 6h16M4 12h10M4 18h13"/>' },
    { id: 'dfc', n: 'Fluxo de caixa', ic: '<path d="M3 15c3-6 6 6 9 0s6-6 9 0"/><path d="M3 9h4M17 9h4"/>' },
    { id: 'orcamento', n: 'Planejamento', ic: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' },
    { id: 'sim', n: 'Simulador', ic: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h2M12 18h4"/>' },
    { id: 'custohora', n: 'Custo-hora', ic: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>' },
    { id: 'precificacao', n: 'Precificação', sec: 'Custos', ic: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.5"/>' },
    { id: 'procedimentos', n: 'Procedimentos', ic: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM8.5 11h7M8.5 15h5"/>' },
    { id: 'insumos', n: 'Insumos CMV · CSV', ic: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>' },
    { id: 'erp', n: 'Conexões', sec: 'Dados', ic: '<path d="M8 7V3M16 7V3M6 7h12v4a6 6 0 0 1-12 0V7zM12 17v4"/>' },
    { id: 'conc', n: 'Conciliação', ic: '<path d="M4 7h11M4 7l3-3M4 7l3 3M20 17H9M20 17l-3-3M20 17l-3 3"/>' },
    { id: 'premissas', n: 'Premissas', ic: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>' },
    { id: 'admin', n: 'Administração', sec: 'TBW', ic: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6"/>' }
  ];
  /* Visão do cliente: o dono da clínica vê resultados e preços, sem as telas internas da TBW (conexões, conciliação, premissas, insumos, administração). */
  var CLIENTE_VIEWS = ['resumo', 'visao', 'dre', 'dfc', 'orcamento', 'sim', 'custohora', 'precificacao'];
  function visaoCliente() { return ctx.papel === 'cliente' || !!S.ui.comoCliente; }
  function podeVer(id) {
    if (id === 'admin') return !!ctx.isAdmin && !visaoCliente();
    if (ctx.papel === 'cadastro') return CADASTRO_VIEWS.indexOf(id) >= 0;
    if (ctx.papel === 'gestor') return true;
    if (id === 'orcamento' && visaoCliente() && S.ready && !temOrcamento(ano())) return false; // sem orçamento, o cliente não vê uma tela vazia
    return !visaoCliente() || CLIENTE_VIEWS.indexOf(id) >= 0;
  }
  function route() {
    var h = (location.hash || '').replace('#', '');
    S.ui.view = VIEWS.some(function (v) { return v.id === h && podeVer(v.id); }) ? h : (ctx.clinica ? (soCadastro() ? 'procedimentos' : visaoCliente() || ctx.papel === 'gestor' ? 'resumo' : 'visao') : (podeVer('admin') ? 'admin' : 'visao'));
  }
  window.addEventListener('hashchange', function () { route(); if (S.ui.view !== 'precificacao') S.ui.sel = null; render(); window.scrollTo(0, 0); });

  /* ================= Render ================= */
  function render() {
    var root = rootEl;
    if (S.db) S.canWrite = escritaNaTela();
    var a = document.activeElement, fid = a && a.id && root.contains(a) ? a.id : null, ss = null, se = null;
    try { if (fid && a.selectionStart != null) { ss = a.selectionStart; se = a.selectionEnd; } } catch (e) { }
    var scrolls = {}; root.querySelectorAll('[data-keep]').forEach(function (el) { scrolls[el.dataset.keep] = [el.scrollTop, el.scrollLeft]; });
    var y = window.scrollY;
    S.ui.pend = false;
    root.innerHTML = shell();
    if (visaoCliente()) { // sem atalhos para telas internas e sem botões de edição
      root.querySelectorAll('a[href^="#"]').forEach(function (a) { var id = a.getAttribute('href').slice(1); if (id && !podeVer(id)) a.remove(); });
      root.querySelectorAll('button[disabled]').forEach(function (b) { b.remove(); });
      var add = root.querySelector('#r-add-ins'); if (add && add.closest('.row')) add.closest('.row').remove();
      var addO = root.querySelector('#o-add-sel'); if (addO) addO.remove();
    }
    root.querySelectorAll('[data-keep]').forEach(function (el) { var s = scrolls[el.dataset.keep]; if (s) { el.scrollTop = s[0]; el.scrollLeft = s[1]; } });
    window.scrollTo(0, y);
    if (fid) { var el = document.getElementById(fid); if (el) { el.focus({ preventScroll: true }); try { if (ss != null) el.setSelectionRange(ss, se); } catch (e) { } } }
    status();
  }
  function shell() {
    var c = cfg(), v = S.ui.view;
    var nav = VIEWS.filter(function (x) { return podeVer(x.id) && (ctx.clinica || x.id === 'admin'); }).map(function (x) {
      return (x.sec ? '<div class="sec">' + x.sec + '</div>' : '') + '<a href="#' + x.id + '"' + (x.id === v ? ' aria-current="page"' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + x.ic + '</svg>' + x.n + '</a>';
    }).join('');
    var body;
    if (!S.ready) body = loading();
    else if (v === 'admin' && podeVer('admin')) body = vAdmin();
    else if (!ctx.clinica) body = top('Nenhuma clínica cadastrada', '') + '<div class="view"><div class="card empty"><h2>Cadastre a primeira clínica</h2><p class="note">Na Administração, crie a clínica e depois importe a planilha de precificação dela.</p><a class="btn pri" href="#admin">Abrir administração</a></div></div>';
    else if (!S.procs && v !== 'premissas') body = visaoCliente() ? emPreparo() : onboarding();
    else body = viewHtml(v);
    return '<div class="app"><aside class="side"><div class="brand"><div class="brand-mark"><img src="/marca/logo-tbw-branco.png" alt="TBW" width="99" height="36"><span class="health">HEALTH</span></div><small>' + (soCadastro() ? 'Cadastro da clínica' : visaoCliente() ? 'Área do cliente' : 'Gestão financeira da clínica') + '</small></div>' + sideClinica() + '<nav class="nav" aria-label="Seções">' + nav + '</nav>' +
      '<div class="side-foot">' + (visaoCliente() ? atualizacao() : '<div id="sync"></div>') + '<div class="who"><b>' + esc(ctx.perfil.nome || ctx.perfil.email) + '</b><span>' + esc(ctx.perfil.email) + ' · ' + esc(PAPEL[ctx.papel] || ctx.papel) + '</span></div><div class="row" style="gap:6px"><button class="btn sm side-btn" data-act="senha">Alterar senha</button><button class="btn sm side-btn" data-act="sair">Sair</button></div>' +
      (eEquipe() && ctx.clinica ? '<button class="btn sm side-btn wide" data-act="comocliente">' + (S.ui.comoCliente ? 'Voltar à visão TBW' : 'Ver como o cliente vê') + '</button>' : '') + '</div></aside><main class="main">' +
      (S.ui.comoCliente ? '<div class="preview-cli"><span><b>Visão do cliente.</b> É assim que o cliente vê a plataforma: só estas telas, sem editar.</span><button class="btn sm" data-act="comocliente">Voltar à visão TBW</button></div>' : '') + body + '</main></div>' + overlays();
  }
  var PAPEL = { admin: 'Administrador TBW', editor: 'Edição', leitura: 'Consulta', cliente: 'Cliente', gestor: 'Gestor da clínica', cadastro: 'Cadastro' };
  var CADASTRO_VIEWS = ['procedimentos', 'insumos'];
  function soCadastro() { return ctx.papel === 'cadastro'; }
  function eEquipe() { return ctx.papel === 'admin' || ctx.papel === 'editor' || ctx.papel === 'leitura'; }
  /* Gestor e cadastro gravam só o cadastro (procedimentos, insumos e fichas); o banco também só deixa gravar esses documentos. */
  function escritaNaTela() {
    if (S.ui.comoCliente || S.bloqueado) return false;
    if (ctx.canWrite) return true;
    if (ctx.papel === 'cadastro') return CADASTRO_VIEWS.indexOf(S.ui.view) >= 0;
    if (ctx.papel === 'gestor') return CADASTRO_VIEWS.concat(['precificacao']).indexOf(S.ui.view) >= 0;
    return false;
  }
  function atualizacao() {
    var ult = null, ultMes = null;
    Object.keys(S.real).forEach(function (k) { var d = S.real[k]; if (!d || d.fonte === 'exemplo') return; if (!ultMes || k > ultMes) ultMes = k; if (d.importadoEm && (!ult || d.importadoEm > ult)) ult = d.importadoEm; });
    if (!ultMes) return '<div class="side-upd">Dados em preparação pela TBW</div>';
    return '<div class="side-upd">Realizado até ' + MESES_LONGOS[+ultMes.slice(5) - 1] + '/' + ultMes.slice(0, 4) + (ult ? '<br>Atualizado pela TBW em ' + new Date(ult).toLocaleDateString('pt-BR') : '') + '</div>';
  }
  function emPreparo() {
    return top('Bem-vindo à TBW Health', esc(ctx.clinica ? ctx.clinica.nome : '')) + '<div class="view"><div class="card empty"><h2>Os dados da clínica estão sendo preparados</h2><p class="note">A TBW está carregando a precificação e os números da clínica. Assim que estiver pronto, o desempenho, a DRE e o fluxo de caixa aparecem aqui.</p></div></div>';
  }
  function sideClinica() {
    if (!ctx.clinicas.length) return '';
    if (ctx.clinicas.length === 1) return '<div class="side-clin"><span>Clínica</span><b>' + esc(ctx.clinicas[0].nome) + '</b></div>';
    return '<div class="side-clin"><label for="sb-clin">Clínica</label><select id="sb-clin" data-in="trocaclin">' + ctx.clinicas.map(function (c) { return '<option value="' + esc(c.id) + '"' + (ctx.clinica && c.id === ctx.clinica.id ? ' selected' : '') + '>' + esc(c.nome) + (c.ativo ? '' : ' (inativa)') + '</option>'; }).join('') + '</select></div>';
  }
  function loading() {
    return '<div class="top"><div class="ttl"><h1>Carregando a base da clínica…</h1></div></div><div class="view"><div class="card stack">' +
      (S.slow ? '<p class="note">A base ainda não respondeu. Verifique a conexão; a página continua tentando sozinha.</p>' : '') +
      '<div class="skel" style="width:40%"></div><div class="skel"></div><div class="skel" style="width:80%"></div><div class="skel" style="width:60%"></div></div></div>';
  }
  function top(t, sub, ctl) { return '<div class="top"><div class="ttl"><h1>' + t + '</h1>' + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="ctl">' + (ctl || '') + usuarioTopo() + '</div></div>'; }
  function usuarioTopo() {
    var nome = ctx.perfil.nome || ctx.perfil.email || '', ini = nome.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(function (x) { return x[0].toUpperCase(); }).join('');
    return '<div class="usr" title="' + esc(ctx.perfil.email) + '"><span class="avatar" aria-hidden="true">' + esc(ini) + '</span><span class="usr-nome">' + esc(nome) + '</span>' +
      '<button class="btn sm" data-act="sair" aria-label="Sair da plataforma"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg>Sair</button></div>';
  }
  function dis() { return S.canWrite ? '' : ' disabled'; }
  function sel(id, opts, val, attrs) {
    return '<select class="inp" id="' + id + '" ' + (attrs || '') + '>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  }
  function seg(act, opts, val) { return '<div class="seg" role="group">' + opts.map(function (o) { return '<button type="button" data-act="' + act + '" data-v="' + o[0] + '" aria-pressed="' + (o[0] === val) + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function anoCtl() { return sel('ctl-ano', anos().map(function (a) { return [a, a]; }), ano(), 'data-in="ano" aria-label="Ano"'); }
  function perCtl() {
    var m = mesSel();
    return seg('per', [['mes', 'Mês'], ['ytd', 'Acumulado'], ['ano', 'Ano']], S.ui.per) + sel('ctl-mes', T.MESES.map(function (n, i) { return [i, n + (realDoc(ano(), i) ? ' ✓' : '')]; }), m, 'data-in="mes" aria-label="Mês de referência"' + (S.ui.per === 'ano' ? ' disabled' : ''));
  }
  function bannerEx() {
    if (!temExemplo()) return '';
    var oe = Object.keys(S.orcs).filter(function (k) { return S.orcs[k].exemplo; }), re = Object.keys(S.real).some(function (k) { return S.real[k].fonte === 'exemplo'; });
    var o = [oe.length ? 'do orçamento ' + oe.join(', ') : '', re ? 'do realizado marcado como exemplo' : ''].filter(Boolean).join(' e ');
    return '<div class="banner"><span><b>Cenário de exemplo.</b> Os números ' + o + ' são fictícios, para demonstrar a plataforma. A precificação é a da planilha real da clínica. ' + (visaoCliente() ? 'A TBW substitui pelos números reais da clínica.</span>' : 'Importe o ERP e ajuste o orçamento para substituir.</span><a class="btn sm" href="#erp">Ir para a integração</a>') + '</div>';
  }
  function roBanner() { return S.canWrite || visaoCliente() ? '' : '<div class="banner"><span><b>Somente leitura.</b> Você pode consultar tudo, mas só editores salvam alterações.</span></div>'; }

  function viewHtml(v) {
    switch (v) {
      case 'precificacao': return vPrec();
      case 'insumos': return vIns();
      case 'procedimentos': return vProcs();
      case 'orcamento': return vOrc();
      case 'dre': return vDem('dre');
      case 'dfc': return vDem('dfc');
      case 'erp': return vErp();
      case 'conc': return vConc();
      case 'sim': return vSim();
      case 'resumo': return vResumo();
      case 'custohora': return vCustoHora();
      case 'premissas': return vPrem();
      default: return vVisao();
    }
  }

  function onboarding() {
    return top('Bem-vindo à plataforma TBW Health', 'Comece pela planilha de precificação da clínica') +
      '<div class="view"><div class="card empty"><h2>A base de precificação ainda não foi carregada</h2><p class="note">Importe a planilha de precificação no layout TBW (abas “Input e Lista de Procedimentos”, “Material IMPUT” e “Procedimento PRECIFICAÇÃO”). Os procedimentos, as fichas técnicas e os custos de insumos viram a base de CMV e CSV.</p>' +
      '<label class="btn pri" for="base-file">Importar planilha de precificação (.xlsx)</label><input type="file" id="base-file" accept=".xlsx,.xlsm,.xls" hidden data-in="base-file"' + dis() + '></div></div>';
  }

  /* ================= Precificação ================= */
  function grupoNome(g) { var x = T.GRUPOS.filter(function (y) { return y.id === g; })[0]; return x ? x.n : 'Outros'; }
  function statusP(u) {
    var meta = cfg().meta;
    if (!(u.E > 0)) return 'sp';
    if (u.pix.mg < 0 || u.car.mg < 0) return 'neg';
    if (u.pix.mgp < meta) return 'meta';
    return 'ok';
  }
  var ST = { sp: ['Sem preço', 'warn'], neg: ['Margem negativa', 'bad'], meta: ['Abaixo da meta', 'warn'], ok: ['Dentro da meta', 'good'] };
  function chipSt(st) { return '<span class="chip ' + ST[st][1] + '">' + ST[st][0] + '</span>'; }
  function precRows() {
    var im = insMap(), c = cfg();
    return (S.procs || []).map(function (p) { var u = T.unit(p, c, im); return { p: p, u: u, st: statusP(u) }; });
  }
  function vPrec() {
    var P = S.ui.prec, c = cfg(), rows = precRows();
    var cnt = { all: rows.length, sp: 0, neg: 0, meta: 0, ok: 0 };
    rows.forEach(function (r) { cnt[r.st]++; });
    var q = T.semAcento(P.q);
    var list = rows.filter(function (r) {
      return (!P.g || r.p.g === P.g) && (!P.st || r.st === P.st) && (!q || T.semAcento(r.p.n).indexOf(q) >= 0);
    });
    var f = P.forma;
    function val(r, k) {
      var x = r.u[f];
      switch (k) {
        case 'o': return r.p.o; case 'n': return r.p.n; case 'g': return grupoNome(r.p.g);
        case 'pix': return r.u.E; case 'car': return r.u.I; case 'imp': return x.imp + x.tx;
        case 'cmv': return r.u.cmv; case 'csv': return x.csv; case 'mg': return x.mg; case 'mgp': return x.mgp;
        case 'mgPix': return r.u.E > 0 ? r.u.pix.mgp : -Infinity; case 'mgCar': return r.u.I > 0 ? r.u.car.mgp : -Infinity;
      }
    }
    list.sort(function (a, b) { var A = val(a, P.sort), B = val(b, P.sort); return (typeof A === 'string' ? A.localeCompare(B, 'pt-BR') : A - B) * P.dir; });
    function th(k, n, cls) { return '<th class="' + (cls || '') + '"><button class="sort" data-act="psort" data-k="' + k + '">' + n + (P.sort === k ? (P.dir > 0 ? ' ↑' : ' ↓') : '') + '</button></th>'; }
    var mgCel = function (x, preco) { return '<td class="n mg2' + (x.mg < 0 ? ' neg' : '') + '">' + (preco > 0 ? '<b>' + pct(x.mgp) + '</b><small>' + R2(x.mg) + '</small>' : '—') + '</td>'; };
    var body = list.map(function (r) {
      return '<tr class="click' + (S.ui.sel === r.p.id ? ' sel' : '') + '" data-act="psel" data-id="' + r.p.id + '"><td class="n muted">' + r.p.o + '</td><td class="nm"><span class="clip">' + esc(r.p.n) + '</span></td><td class="muted nowrap">' + esc(grupoNome(r.p.g)) + '</td>' +
        '<td class="n">' + R2(r.u.E) + '</td><td class="n">' + R2(r.u.I) + '</td><td class="n">' + f2(r.u.cmv) + '</td>' +
        mgCel(r.u.pix, r.u.E) + mgCel(r.u.car, r.u.I) + '<td>' + chipSt(r.st) + '</td></tr>';
    }).join('');
    function stChip(k, n, cls) { return '<button class="chip ' + cls + '" data-act="pst" data-v="' + k + '" aria-pressed="' + (P.st === k) + '">' + n + ' · ' + (k ? cnt[k] : cnt.all) + '</button>'; }
    var html = top('Precificação e margem por procedimento', esc(visaoCliente() ? rows.length + ' procedimentos da tabela da clínica' : rows.length + ' procedimentos · base: ' + (c.origem || 'planilha da clínica') + ' · modelo ' + (c.modo === 'revisado' ? 'revisado TBW' : 'planilha v6')),
      '<button class="btn" data-act="pnovo"' + dis() + '>Novo procedimento</button><button class="btn" data-act="exp-prec">Exportar Excel</button>') +
      '<div class="view">' + roBanner() +
      '<div class="row">' + stChip('', 'Todos', 'info') + stChip('ok', 'Dentro da meta', 'good') + stChip('meta', 'Abaixo da meta de ' + pct(c.meta), 'warn') + stChip('neg', 'Margem negativa', 'bad') + stChip('sp', 'Sem preço', 'warn') + '</div>' +
      '<div class="spread"><div class="row"><input class="inp" id="p-busca" type="search" placeholder="Buscar procedimento" value="' + esc(P.q) + '" data-in="pq" style="width:240px">' +
      sel('p-grupo', [['', 'Todas as linhas']].concat(T.GRUPOS.map(function (g) { return [g.id, g.n]; })), P.g, 'data-in="pg" aria-label="Linha de receita"') + '</div>' +
      '</div>' +
      '<div class="tw max" data-keep="prec"><table class="t"><thead><tr>' + th('o', '#', 'n') + th('n', 'Procedimento') + th('g', 'Linha') + th('pix', 'Preço PIX', 'n') + th('car', 'Preço cartão', 'n') + th('cmv', 'CMV', 'n') + th('mgPix', 'Margem no PIX', 'n') + th('mgCar', 'Margem no cartão', 'n') + '<th>Situação</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="9" class="muted">Nenhum procedimento com esses filtros.</td></tr>') + '</tbody></table></div>' +
      (visaoCliente() ? '<p class="note">Margem = o que sobra do preço depois de impostos, taxa do cartão, honorário e insumos, em % do preço de cada forma de pagamento. CMV = medicamentos e materiais usados no procedimento. Clique em um procedimento para ver a conta completa.</p></div>' : '<p class="note">Margem = preço − impostos − taxa do cartão − honorário − insumos (CMV e CSV) − custo extra, em % do preço de cada forma de pagamento. Situação: abaixo da meta pela margem no PIX; margem negativa em qualquer das duas. CMV = medicamentos, implantes, kits e materiais da ficha técnica. CSV = honorário médico, exames terceirizados, estrutura de atendimento e custo extra. Clique em um procedimento para editar nome, preço, honorário e ficha técnica, duplicar ou excluir. Procedimento novo pode ser criado do zero (Novo procedimento) ou a partir de um parecido (Duplicar).</p></div>');
    return html;
  }

  function drawer() {
    var p = procMap()[S.ui.sel]; if (!p) return '';
    var c = cfg(), im = insMap(), u = T.unit(p, c, im), st = statusP(u);
    var meta = S.ui.meta != null ? S.ui.meta : c.meta;
    var alvo = T.precoAlvo(p, c, im, meta);
    function wf(x, rec, nome) {
      var csvIns = u.csvIns, partes = [
        ['Impostos', x.imp, '#7A8CA6'], ['Taxa de cartão', x.tx, '#A9B8CC'], ['Honorário médico (CSV)', x.hon, '#F2B01E'],
        ['Exames e estrutura (CSV)', csvIns, '#D9922B'], ['Custo extra (CSV)', u.P, '#B5651D'], ['CMV', u.cmv, '#12508F']];
      var bar = partes.map(function (q) { return q[1] > 0 && rec > 0 ? '<span style="width:' + Math.min(100, q[1] / rec * 100) + '%;background:' + q[2] + '"></span>' : ''; }).join('') + (x.mg > 0 && rec > 0 ? '<span style="width:' + (x.mg / rec * 100) + '%;background:#17845A"></span>' : '');
      return '<div class="card"><header><h3>' + nome + '</h3>' + '<span class="chip ' + (x.mg < 0 ? 'bad' : x.mgp < c.meta ? 'warn' : 'good') + '">' + (rec > 0 ? pct(x.mgp) : '—') + '</span></header><div class="stackbar">' + bar + '</div>' +
        '<div class="wf"><div class="ln"><span>Preço</span><b class="num">' + R2(rec) + '</b></div>' +
        partes.map(function (q) { return '<div class="ln"><span class="muted">(−) ' + q[0] + '</span><span class="num">' + f2(q[1]) + '</span></div>'; }).join('') +
        '<div class="ln tot"><span>Margem</span><span class="num ' + (x.mg < 0 ? 'neg' : '') + '">' + R2(x.mg) + '</span></div></div></div>';
    }
    var ficha = (p.r || []).map(function (it, i) {
      var ins = im[it[0]]; var cat = ins ? T.CATS[ins.cat] : null, tot = ins ? it[1] * ins.c : 0;
      return '<tr><td class="nm">' + esc(ins ? ins.n : 'Insumo removido') + '</td><td>' + (cat ? '<span class="chip ' + cat.grupo.toLowerCase() + '">' + cat.grupo + '</span> <span class="muted">' + esc(cat.n) + '</span>' : '') + '</td>' +
        '<td class="n" style="width:90px"><input class="inp cell n" id="rq-' + i + '" data-in="rq" data-i="' + i + '" value="' + esc(nf2.format(it[1]).replace(/,00$/, '')) + '"' + dis() + ' aria-label="Quantidade"></td><td class="n">' + f2(ins ? ins.c : 0) + '</td><td class="n">' + f2(tot) + '</td>' +
        '<td><button class="btn ghost danger" data-act="rdel" data-i="' + i + '" aria-label="Remover insumo"' + dis() + '>✕</button></td></tr>';
    }).join('');
    var opts = (S.insumos || []).map(function (i) { return '<option value="' + esc(i.n) + '"></option>'; }).join('');
    var alvoTxt = alvo === null ? 'Com esse honorário e esses impostos, a margem de ' + pct(meta) + ' não é alcançável.' : alvo === 'livre' ? 'Sem custo direto: a margem percentual não depende do preço.' : 'Preço PIX de <b>' + R2(alvo) + '</b> (cartão ' + R2(c.fc ? alvo * c.fc : alvo / (1 - c.t - c.c)) + ') entrega ' + pct(meta) + ' de margem no PIX.';
    return '<div class="drawer-bg" data-act="pclose"></div><aside class="drawer" role="dialog" aria-label="Procedimento"><header><div><small>Procedimento #' + p.o + ' · ' + esc(grupoNome(p.g)) + '</small><h2>' + esc(p.n) + '</h2></div><div class="row" style="flex-wrap:nowrap">' + (S.canWrite ? '<button class="btn sm" data-act="pdup">Duplicar</button>' + (soCadastro() ? '' : '<button class="btn sm" data-act="pdel">Excluir</button>') : '') + '<button class="btn sm" data-act="pclose">Fechar</button></div></header><div class="body">' +
      (soCadastro() ? (p.plat ? '<div class="row"><span class="chip info">Cadastrado na plataforma</span></div>' : '') : '<div class="row">' + chipSt(st) + (p.plat ? '<span class="chip info">Cadastrado na plataforma</span>' : '') + '<span class="note">Modelo de cálculo: ' + (c.modo === 'revisado' ? 'revisado TBW' : 'planilha v6') + '</span></div>') +
      '<div class="card"><div class="fields">' +
      '<label class="f" style="grid-column:1/-1">Nome do procedimento<input class="inp" id="pp-n" data-in="pnome" value="' + esc(p.n) + '"' + dis() + '></label>' +
      '<label class="f">Preço PIX (R$)<input class="inp n" id="pp-pr" data-in="ppr" value="' + esc(inNum(p.pr, 1)) + '"' + dis() + '></label>' +
      '<label class="f">Preço no cartão (R$)<input class="inp n" id="pp-car" value="' + esc(nf2.format(u.I)) + '" readonly></label>' +
      '<label class="f">Honorário médico (% do preço)<input class="inp n" id="pp-h" data-in="ph" value="' + esc(nf1.format(p.h * 100)) + '"' + dis() + '></label>' +
      '<label class="f">Custo extra (R$)<input class="inp n" id="pp-x" data-in="px" value="' + esc(inNum(p.x, 1)) + '"' + dis() + '></label>' +
      '<label class="f">Linha de receita' + sel('pp-g', T.GRUPOS.map(function (g) { return [g.id, g.n]; }), p.g, 'data-in="pg2"' + dis()) + '</label>' +
      '</div><div class="fields ch-fields">' +
      '<label class="f">Tempo de sala (min)<input class="inp n" id="pp-ts" data-in="chts" data-id="' + p.id + '" value="' + (+p.ts > 0 ? p.ts : '') + '" placeholder="sem tempo"' + dis() + '></label>' +
      '<label class="f">Tempo do médico (min)<input class="inp n" id="pp-tm" data-in="chtm" data-id="' + p.id + '" value="' + (+p.tm > 0 ? p.tm : '') + '" placeholder="igual ao da sala"' + dis() + '></label>' +
      '<label class="f">Recurso usado' + selRecurso('pp-rc', p) + '</label>' +
      '</div><p class="note">Tempos e recurso alimentam a tela Custo-hora: margem por hora de agenda, ocupação real e preço mínimo que paga a estrutura.</p></div>' +
      (soCadastro() ? '' : '<div class="grid g2">' + wf(u.pix, u.E, 'Venda no PIX / dinheiro') + wf(u.car, u.I, 'Venda no cartão') + '</div>') +
      '<div class="card"><header><div><h3>Ficha técnica</h3><p>Custo direto por atendimento: CMV ' + R2(u.cmv) + ' · CSV de insumos ' + R2(u.csvIns) + '</p></div></header>' +
      '<div class="tw"><table class="t"><thead><tr><th>Insumo</th><th>Classificação</th><th class="n">Qtd</th><th class="n">Custo unit.</th><th class="n">Total</th><th></th></tr></thead><tbody>' + (ficha || '<tr><td colspan="6" class="muted">Sem insumos na ficha técnica.</td></tr>') + '</tbody></table></div>' +
      '<div class="row" style="margin-top:10px"><input class="inp" id="r-add-ins" list="dl-ins" placeholder="Adicionar insumo" style="flex:1;min-width:200px"' + dis() + '><datalist id="dl-ins">' + opts + '</datalist><input class="inp n" id="r-add-q" placeholder="Qtd" style="width:80px" value="1"' + dis() + '><button class="btn" data-act="radd"' + dis() + '>Adicionar</button></div></div>' +
      (soCadastro() ? '' : '<div class="card"><header><h3>Preço sugerido pela margem-alvo</h3></header><div class="row"><label class="f">Margem-alvo no PIX (%)<input class="inp n" id="pp-meta" data-in="pmeta" value="' + esc(nf1.format(meta * 100)) + '" style="width:120px"></label><p class="note" style="flex:1">' + alvoTxt + '</p>' +
      (typeof alvo === 'number' ? '<button class="btn pri" data-act="paplica" data-v="' + alvo + '"' + dis() + '>Aplicar preço</button>' : '') + '</div></div>') +
      '</div></aside>';
  }

  /* ================= Procedimentos (cadastro) ================= */
  function vProcs() {
    var F = S.ui.pr, q = T.semAcento(F.q), im = insMap(), c = cfg(), procs = S.procs || [];
    var cmvDe = function (p) { return T.unit(p, c, im).cmv; };
    var semPreco = function (p) { return !(+p.pr > 0); }, semFicha = function (p) { return !(p.r || []).length; }, semTempo = function (p) { return !(+p.ts > 0); };
    var cnt = { sp: procs.filter(semPreco).length, sf: procs.filter(semFicha).length, st: procs.filter(semTempo).length, pl: procs.filter(function (p) { return p.plat; }).length };
    var list = procs.filter(function (p) {
      return p.id === F.novo || ((!F.g || p.g === F.g) && (!q || T.semAcento(p.n).indexOf(q) >= 0) &&
        (F.f === 'sp' ? semPreco(p) : F.f === 'sf' ? semFicha(p) : F.f === 'st' ? semTempo(p) : F.f === 'pl' ? !!p.plat : true));
    }).sort(function (a, b) { return (a.id === F.novo ? -1 : 0) - (b.id === F.novo ? -1 : 0) || a.o - b.o; });
    var gOpts = T.GRUPOS.map(function (g) { return [g.id, g.n]; }), d = dis();
    var rows = list.map(function (p) {
      var nf = (p.r || []).length, cm = nf ? cmvDe(p) : 0;
      return '<tr' + (p.id === F.novo ? ' class="sel"' : '') + '><td class="n muted">' + p.o + '</td>' +
        '<td class="nm" style="min-width:260px"><input class="inp cell" id="pr-n-' + p.id + '" data-in="prnome" data-id="' + p.id + '" value="' + esc(p.n) + '"' + d + ' aria-label="Nome do procedimento">' + (p.plat ? '<small class="muted">cadastrado na plataforma</small>' : '') + '</td>' +
        '<td style="width:200px">' + sel('pr-g-' + p.id, gOpts, p.g, 'data-in="prg" data-id="' + p.id + '" aria-label="Linha de receita"' + d) + '</td>' +
        '<td class="n" style="width:110px"><input class="inp cell n" id="pr-pr-' + p.id + '" data-in="prpr" data-id="' + p.id + '" value="' + esc(inNum(+p.pr || 0, 1)) + '" placeholder="sem preço"' + d + ' aria-label="Preço PIX"></td>' +
        '<td class="n" style="width:84px"><input class="inp cell n" id="pr-h-' + p.id + '" data-in="prh" data-id="' + p.id + '" value="' + esc(nf1.format((+p.h || 0) * 100).replace(/,0$/, '')) + '"' + d + ' aria-label="Honorário (%)"></td>' +
        '<td class="n" style="width:96px"><input class="inp cell n" id="pr-x-' + p.id + '" data-in="prx" data-id="' + p.id + '" value="' + esc(inNum(+p.x || 0, 1)) + '" placeholder="0"' + d + ' aria-label="Custo extra"></td>' +
        '<td class="nowrap"><button class="btn sm' + (nf ? '' : ' warn-b') + '" data-act="prficha" data-id="' + p.id + '">' + (nf ? nf + (nf === 1 ? ' insumo' : ' insumos') + ' · CMV ' + R0(cm) : 'Montar ficha') + '</button></td>' +
        '<td class="n" style="width:76px"><input class="inp cell n" id="pr-ts-' + p.id + '" data-in="chts" data-id="' + p.id + '" value="' + (+p.ts > 0 ? p.ts : '') + '" placeholder="min"' + d + ' aria-label="Tempo de sala"></td>' +
        '<td class="n" style="width:76px"><input class="inp cell n" id="pr-tm-' + p.id + '" data-in="chtm" data-id="' + p.id + '" value="' + (+p.tm > 0 ? p.tm : '') + '" placeholder="= sala"' + d + ' aria-label="Tempo do médico"></td>' +
        '<td style="width:190px">' + selRecurso('pr-rc-' + p.id, p) + '</td>' +
        '<td class="nowrap">' + (S.canWrite ? '<button class="btn ghost sm" data-act="pdup" data-id="' + p.id + '" title="Duplicar">Duplicar</button>' + (soCadastro() ? '' : '<button class="btn ghost danger" data-act="pdel" data-id="' + p.id + '" aria-label="Excluir procedimento">✕</button>') : '') + '</td></tr>';
    }).join('');
    var tiles = '<div class="kpis">' + kpi('Procedimentos', f0(procs.length), cnt.pl ? cnt.pl + (cnt.pl === 1 ? ' cadastrado' : ' cadastrados') + ' na plataforma' : 'todos vindos da planilha de precificação') +
      kpi('Sem preço', f0(cnt.sp), 'não entram na margem', cnt.sp ? 'bad' : 'good') + kpi('Sem ficha técnica', f0(cnt.sf), 'CMV zero no consumo da DRE', cnt.sf ? 'bad' : 'good') +
      kpi('Sem tempo', f0(cnt.st), 'ficam fora do custo-hora', cnt.st ? 'bad' : 'good') + '</div>';
    return top('Procedimentos · cadastro', procs.length + ' procedimentos · nome, linha de receita, preço, honorário, ficha técnica, tempos e recurso', '<button class="btn pri" data-act="pnovo"' + d + '>Novo procedimento</button>') +
      '<div class="view">' + roBanner() + tiles +
      '<div class="spread"><div class="row"><input class="inp" id="pr-busca" type="search" placeholder="Buscar procedimento" value="' + esc(F.q) + '" data-in="prq" style="width:260px">' +
      sel('pr-gf', [['', 'Todas as linhas']].concat(gOpts), F.g, 'data-in="prgf" aria-label="Filtrar linha"') + '</div>' +
      seg('prf', [['', 'Todos'], ['sp', 'Sem preço · ' + cnt.sp], ['sf', 'Sem ficha · ' + cnt.sf], ['st', 'Sem tempo · ' + cnt.st], ['pl', 'Da plataforma · ' + cnt.pl]], F.f) + '</div>' +
      '<div class="tw max" data-keep="procs"><table class="t"><thead><tr><th class="n">#</th><th>Procedimento</th><th>Linha de receita</th><th class="n">Preço PIX (R$)</th><th class="n">Honorário (%)</th><th class="n">Custo extra (R$)</th><th>Ficha técnica</th><th class="n">Sala (min)</th><th class="n">Médico (min)</th><th>Recurso</th><th></th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="11" class="muted">Nenhum procedimento com esses filtros.</td></tr>') + '</tbody></table></div>' +
      '<p class="note">Tudo aqui salva ao sair do campo. "Ficha técnica" abre o painel do procedimento, onde se adicionam os insumos e aparecem a margem e o preço sugerido; os insumos são cadastrados em Insumos CMV · CSV. Procedimentos criados aqui continuam quando a planilha de precificação é carregada de novo.</p></div>';
  }

  /* ================= Insumos ================= */
  function consumoOrcado() {
    var a = ano(), o = orcDoc(a), pm = procMap(), out = {};
    if (!o || !o.vol) return out;
    Object.keys(o.vol).forEach(function (pid) {
      var p = pm[pid]; if (!p) return; var v = sum(o.vol[pid] || []);
      (p.r || []).forEach(function (it) { out[it[0]] = (out[it[0]] || 0) + v * it[1]; });
    });
    return out;
  }
  function vIns() {
    var F = S.ui.ins, q = T.semAcento(F.q), uso = {}, cons = consumoOrcado();
    (S.procs || []).forEach(function (p) { (p.r || []).forEach(function (it) { uso[it[0]] = (uso[it[0]] || 0) + 1; }); });
    var list = (S.insumos || []).filter(function (i) { return (!F.cat || i.cat === F.cat) && (!q || T.semAcento(i.n).indexOf(q) >= 0); });
    var porCat = {}; Object.keys(T.CATS).forEach(function (k) { porCat[k] = { n: 0, v: 0 }; });
    (S.insumos || []).forEach(function (i) { if (porCat[i.cat]) { porCat[i.cat].n++; porCat[i.cat].v += (cons[i.id] || 0) * i.c; } });
    var catOpts = Object.keys(T.CATS).map(function (k) { return [k, T.CATS[k].grupo + ' · ' + T.CATS[k].n]; });
    var rows = list.map(function (i) {
      var cat = T.CATS[i.cat] || T.CATS.med;
      return '<tr><td class="nm"><input class="inp cell" id="in-' + i.id + '" data-in="inome" data-id="' + i.id + '" value="' + esc(i.n) + '"' + dis() + ' aria-label="Nome do insumo"></td>' +
        '<td style="width:110px"><input class="inp cell" id="iu-' + i.id + '" data-in="iun" data-id="' + i.id + '" value="' + esc(i.u) + '"' + dis() + ' aria-label="Unidade"></td>' +
        '<td class="n" style="width:130px"><input class="inp cell n" id="ic-' + i.id + '" data-in="icus" data-id="' + i.id + '" value="' + esc(nf2.format(i.c)) + '"' + dis() + ' aria-label="Custo unitário"></td>' +
        '<td style="width:290px">' + sel('ik-' + i.id, catOpts, i.cat, 'data-in="icat" data-id="' + i.id + '" aria-label="Classificação"' + dis()) + '</td>' +
        '<td><span class="chip ' + cat.grupo.toLowerCase() + '">' + cat.grupo + '</span></td>' +
        '<td class="n">' + (uso[i.id] || 0) + '</td><td class="n">' + (cons[i.id] ? f0(cons[i.id] * i.c) : '—') + '</td></tr>';
    }).join('');
    var tiles = Object.keys(T.CATS).map(function (k) {
      var x = T.CATS[k];
      return '<div class="kpi"><div class="lb"><span class="chip ' + x.grupo.toLowerCase() + '">' + x.grupo + '</span> ' + esc(x.n) + '</div><div class="vl">' + porCat[k].n + '</div><div class="sb">Consumo orçado ' + ano() + ': ' + R0(porCat[k].v) + '</div></div>';
    }).join('');
    return top('Insumos · classificação em CMV e CSV', (S.insumos || []).length + ' insumos · o custo alterado aqui recalcula todos os procedimentos e o orçamento', '<button class="btn" data-act="inovo"' + dis() + '>Novo insumo</button>') +
      '<div class="view">' + roBanner() + '<div class="kpis">' + tiles + '</div>' +
      '<div class="row"><input class="inp" id="i-busca" type="search" placeholder="Buscar insumo" value="' + esc(F.q) + '" data-in="iq" style="width:260px">' + sel('i-cat', [['', 'Todas as classificações']].concat(catOpts), F.cat, 'data-in="icatf" aria-label="Filtrar classificação"') + '</div>' +
      '<div class="tw max" data-keep="ins"><table class="t"><thead><tr><th>Insumo</th><th>Unidade</th><th class="n">Custo unitário (R$)</th><th>Classificação</th><th>Grupo</th><th class="n">Usado em</th><th class="n">Consumo orçado ' + ano() + ' (R$)</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="muted">Nenhum insumo com esses filtros.</td></tr>') + '</tbody></table></div>' +
      '<p class="note">CMV reúne o que a clínica compra e aplica no paciente (medicamentos, implantes, kits e materiais). CSV reúne o custo do serviço prestado: exames de laboratórios parceiros, estrutura de atendimento, além do honorário médico e do custo extra de cada procedimento.</p></div>';
  }

  /* ================= Orçamento ================= */
  function vOrc() {
    var a = ano(), o = orcDoc(a), c = cfg();
    if (!o && visaoCliente()) return top('Planejamento orçamentário ' + a, 'Nenhum orçamento para este ano', anoCtl()) + '<div class="view"><div class="card empty"><h2>Orçamento de ' + a + ' ainda não disponível</h2><p class="note">A TBW monta o orçamento com a clínica. Escolha outro ano no seletor acima.</p></div></div>';
    if (!o) {
      var prev = orcDoc(a - 1);
      return top('Planejamento orçamentário ' + a, 'Nenhum orçamento para este ano', anoCtl()) + '<div class="view">' + roBanner() + '<div class="card empty"><h2>Monte o orçamento de ' + a + '</h2>' +
        (prev ? '<p class="note">Copie o orçamento de ' + (a - 1) + ' aplicando um crescimento de volume e reajuste de despesas.</p><div class="row"><label class="f">Crescimento (%)<input class="inp n" id="o-cresc" data-in="ocresc" value="' + esc(nf1.format(S.ui.orcCresc)) + '" style="width:110px"></label><button class="btn pri" data-act="ocopia"' + dis() + '>Copiar de ' + (a - 1) + '</button></div>' : '') +
        '<button class="btn" data-act="ovazio"' + dis() + '>Começar orçamento em branco</button></div></div>';
    }
    var R = O(a), pm = procMap(), im = insMap();
    var anual = {}; T.DRE_LEAVES.forEach(function (id) { anual[id] = sum(R.dre[id]); });
    var D = T.fechaDRE(anual);
    var dfcA = {}; T.DFC_LEAVES.forEach(function (id) { dfcA[id] = sum(R.dfc[id]); });
    var FC = T.fechaDFC(dfcA, o.saldoInicial);
    var fixos = D.dop + D.dep + D.fin_desp - D.fin_rec + D.ir, mcp = D.rb ? D.mc / D.rb : 0, pe = mcp > 0 ? fixos / mcp / 12 : null;
    var stOpts = [['exemplo', 'Exemplo'], ['elaboracao', 'Em elaboração'], ['aprovado', 'Aprovado']];
    var mix = T.num(o.mixCartao), pz = o.prazos || {};
    function cells(kind, id, arr, dec) {
      return range(0, 11).map(function (m) { return '<td><input class="inp cell n" id="o-' + kind + '-' + id + '-' + m + '" data-in="o' + kind + '" data-id="' + id + '" data-m="' + m + '" value="' + inNum(T.num(arr[m]), dec) + '"' + dis() + ' aria-label="' + mesNome(m) + '"></td>'; }).join('');
    }
    var mh = range(0, 11).map(function (m) { return '<th class="n">' + mesNome(m) + '</th>'; }).join('');
    // Receitas
    var vol = o.vol || {}, recM = T.z12();
    var linhas = Object.keys(vol).filter(function (pid) { return pm[pid]; }).sort(function (x, y) { return pm[x].o - pm[y].o; }).map(function (pid) {
      var p = pm[pid], u = T.unit(p, c, im), pm_ = (1 - mix) * u.E + mix * u.I, arr = vol[pid], v = sum(arr);
      for (var m = 0; m < 12; m++) recM[m] += T.num(arr[m]) * pm_;
      return '<tr><td class="stick nm"><span class="clip">' + esc(p.n) + '</span><small class="muted">' + esc(grupoNome(p.g)) + ' · ' + R2(pm_) + ' médio</small></td>' + cells('vol', pid, arr, false) +
        '<td class="n">' + f0(v) + '</td><td class="n">' + f0(v * pm_) + '</td><td><div class="row" style="gap:2px;flex-wrap:nowrap"><button class="btn ghost sm" data-act="orep" data-k="vol" data-id="' + pid + '" title="Repetir janeiro nos 12 meses"' + dis() + '>Jan→</button><button class="btn ghost danger sm" data-act="odel" data-id="' + pid + '" aria-label="Remover"' + dis() + '>✕</button></div></td></tr>';
    }).join('');
    var naoUsados = (S.procs || []).filter(function (p) { return !vol[p.id] && p.pr > 0; });
    var addSel = sel('o-add-sel', [['', 'Adicionar procedimento ao orçamento…']].concat(naoUsados.map(function (p) { return [p.id, p.n]; })), '', 'aria-label="Procedimento"' + dis());
    // Despesas e caixa
    var despRows = T.ORC_DESP.map(function (id) {
      var arr = (o.desp || {})[id] || T.z12();
      return '<tr><td class="stick">' + esc(T.DRE_BY[id].n) + '</td>' + cells('desp', id, arr, false) + '<td class="n">' + f0(sum(arr)) + '</td><td><button class="btn ghost sm" data-act="orep" data-k="desp" data-id="' + id + '" title="Repetir janeiro nos 12 meses"' + dis() + '>Jan→</button></td></tr>';
    }).join('');
    var cxRows = T.ORC_CAIXA.map(function (id) {
      var arr = (o.caixa || {})[id] || T.z12();
      return '<tr><td class="stick">' + esc(T.DFC_BY[id].n) + '</td>' + cells('cx', id, arr, false) + '<td class="n">' + f0(sum(arr)) + '</td><td><button class="btn ghost sm" data-act="orep" data-k="caixa" data-id="' + id + '" title="Repetir janeiro nos 12 meses"' + dis() + '>Jan→</button></td></tr>';
    }).join('');
    var kp = '<div class="kpis">' +
      kpi('Receita bruta orçada', R0(D.rb), 'Média mensal ' + R0(D.rb / 12)) +
      kpi('Margem de contribuição', pct(mcp), R0(D.mc) + ' no ano') +
      kpi('EBITDA', R0(D.ebitda), 'Margem ' + pct(D.rb ? D.ebitda / D.rb : 0), D.ebitda < 0 ? 'bad' : '') +
      kpi('Resultado líquido', R0(D.res), 'Margem ' + pct(D.rb ? D.res / D.rb : 0), D.res < 0 ? 'bad' : '') +
      kpi('Caixa no fim do ano', R0(FC.sf), 'Geração operacional ' + R0(FC.fco), FC.sf < 0 ? 'bad' : '') +
      kpi('Ponto de equilíbrio', pe ? R0(pe) + '/mês' : '—', 'Receita mínima para cobrir os custos fixos') + '</div>';
    return top('Planejamento orçamentário ' + a, 'Receitas pelo volume de cada procedimento × preço da precificação; CMV, CSV, impostos e taxas saem da ficha técnica', anoCtl() + sel('o-status', stOpts, o.status || (o.exemplo ? 'exemplo' : 'elaboracao'), 'data-in="ostatus" aria-label="Situação do orçamento"' + dis()) + '<button class="btn" data-act="exp-orc">Exportar Excel</button>') +
      '<div class="view">' + roBanner() + (o.exemplo ? '<div class="banner"><span><b>Orçamento de exemplo.</b> Volumes e despesas são ilustrativos.' + (visaoCliente() ? ' A TBW substitui pelo orçamento real da clínica.' : ' Ajuste os números e mude a situação para “Em elaboração” ou “Aprovado”.') + '</span></div>' : '') + kp +
      '<div class="card"><header><div><h2>Premissas do orçamento</h2><p>O mix de pagamento define quanto da receita entra pelo preço de cartão (com impostos e taxa) e quando o dinheiro chega ao caixa.</p></div></header><div class="fields">' +
      '<label class="f">Vendas no cartão (%)<input class="inp n" id="o-mix" data-in="omix" value="' + esc(nf1.format(mix * 100)) + '"' + dis() + '></label>' +
      '<label class="f">Recebimento do cartão (meses)<input class="inp n" id="o-pz-cartao" data-in="opz" data-k="cartao" value="' + T.num(pz.cartao) + '"' + dis() + '></label>' +
      '<label class="f">Pagamento a fornecedores (meses)<input class="inp n" id="o-pz-forn" data-in="opz" data-k="fornecedores" value="' + T.num(pz.fornecedores) + '"' + dis() + '></label>' +
      '<label class="f">Repasse de honorários (meses)<input class="inp n" id="o-pz-hon" data-in="opz" data-k="honorarios" value="' + T.num(pz.honorarios) + '"' + dis() + '></label>' +
      '<label class="f">Pagamento de impostos (meses)<input class="inp n" id="o-pz-imp" data-in="opz" data-k="impostos" value="' + T.num(pz.impostos) + '"' + dis() + '></label>' +
      '<label class="f">Saldo de caixa em 1º/jan (R$)<input class="inp n" id="o-si" data-in="osi" value="' + esc(inNum(T.num(o.saldoInicial))) + '"' + dis() + '></label>' +
      '</div><p class="note" style="margin-top:10px">Prazos em meses após a competência. Para janeiro, o caixa usa dezembro do próprio orçamento como estimativa dos saldos a receber e a pagar do ano anterior.</p></div>' +
      '<div class="card"><header><div><h2>Receitas · volume de atendimentos por mês</h2><p>' + Object.keys(vol).length + ' procedimentos orçados · ' + f0(sum(range(0, 11).map(function (m) { return R.aux.vol[m]; }))) + ' atendimentos no ano</p></div><div class="row">' + addSel + '<button class="btn" data-act="oadd"' + dis() + '>Adicionar</button></div></header>' +
      '<div class="tw" data-keep="orc-rec"><table class="t grid-in"><thead><tr><th class="stick">Procedimento</th>' + mh + '<th class="n">Volume</th><th class="n">Receita (R$)</th><th></th></tr></thead><tbody>' + (linhas || '<tr><td colspan="16" class="muted">Adicione os procedimentos que a clínica pretende vender.</td></tr>') + '</tbody>' +
      '<tfoot><tr><td class="stick">Receita bruta (R$)</td>' + recM.map(function (v) { return '<td class="n">' + f0(v) + '</td>'; }).join('') + '<td></td><td class="n">' + f0(sum(recM)) + '</td><td></td></tr></tfoot></table></div></div>' +
      '<div class="card"><header><div><h2>Despesas operacionais e resultado financeiro (R$)</h2><p>Valores por competência. Depreciação entra só na DRE; as demais também no caixa.</p></div></header><div class="tw" data-keep="orc-desp"><table class="t grid-in"><thead><tr><th class="stick">Linha da DRE</th>' + mh + '<th class="n">Total</th><th></th></tr></thead><tbody>' + despRows + '</tbody></table></div></div>' +
      '<div class="card"><header><div><h2>Investimentos e financiamentos (R$)</h2><p>Movimentos só de caixa, sem efeito na DRE.</p></div></header><div class="tw" data-keep="orc-cx"><table class="t grid-in"><thead><tr><th class="stick">Linha do fluxo de caixa</th>' + mh + '<th class="n">Total</th><th></th></tr></thead><tbody>' + cxRows + '</tbody></table></div></div>' +
      '</div>';
  }
  function kpi(lb, vl, sb, cls) { return '<div class="kpi ' + (cls || '') + '"><div class="lb">' + lb + '</div><div class="vl">' + vl + '</div><div class="sb">' + (sb || '') + '</div></div>'; }

  /* ================= DRE e DFC ================= */
  /* Base de comparação: o orçado quando existe; sem orçamento, o mesmo período do ano anterior (se houver realizado em
     todos os meses) ou, na visão de um mês, o mês anterior; senão nenhuma. */
  function temOrcamento(a) {
    var R = O(a); return !!orcDoc(a) && T.DRE_LEAVES.some(function (id) { return (R.dre[id] || []).some(function (v) { return Math.abs(+v || 0) >= 1; }); });
  }
  function baseComp(a) {
    var ix = idxs(), key = S.ver + '|' + a + '|' + ix.join(','); if (memo.bcK === key) return memo.bc;
    var r;
    if (temOrcamento(a)) r = { tipo: 'orc', nome: 'Orçado', curto: 'orçado', aba: 'Orçado × realizado' };
    else {
      var ant = realSerie(a - 1, 'dre');
      if (ix.every(function (m) { return ant.has[m]; })) r = { tipo: 'ant', nome: String(a - 1), curto: String(a - 1), aba: 'Realizado × ' + (a - 1), dre: ant, dfc: realSerie(a - 1, 'dfc') };
      else if (ix.length === 1) {
        var m0 = ix[0], pa = m0 ? a : a - 1, pm = m0 ? m0 - 1 : 11;
        if (realDoc(pa, pm)) {
          var mk = function (kind) { var leaves = kind === 'dre' ? T.DRE_LEAVES : T.DFC_LEAVES, v = {}, has = []; leaves.forEach(function (id) { v[id] = T.z12(); }); for (var m = 0; m < 12; m++) { var d = realDoc(m ? a : a - 1, m ? m - 1 : 11); has[m] = !!d; if (d) leaves.forEach(function (id) { v[id][m] = +((d[kind] || {})[id] || 0); }); } return { v: v, has: has }; };
          r = { tipo: 'mesant', nome: 'Mês anterior', curto: 'mês anterior', aba: 'Realizado × mês anterior', dre: mk('dre'), dfc: mk('dfc') };
        }
      }
      if (!r) r = { tipo: null, nome: '', curto: '', aba: 'Realizado' };
    }
    memo.bc = r; memo.bcK = key; return r;
  }
  function dadosDem(kind, a) {
    var o = orcDoc(a), R = O(a), B = baseComp(a), real = realSerie(a, kind), orcS;
    if (B.tipo === 'orc') orcS = kind === 'dre' ? R.dre : R.dfc;
    else if (B.tipo) orcS = B[kind].v;
    else { orcS = {}; (kind === 'dre' ? T.DRE_LEAVES : T.DFC_LEAVES).forEach(function (id) { orcS[id] = T.z12(); }); }
    return { o: o, orcS: orcS, real: real, base: B };
  }
  function fecha(kind, leaves, si) { return kind === 'dre' ? T.fechaDRE(leaves) : T.fechaDFC(leaves, si); }
  function siAte(kind, a, m0, base) { // saldo inicial do mês m0
    if (kind !== 'dfc') return 0;
    var o = orcDoc(a), si = T.num(o && o.saldoInicial), d = dadosDem('dfc', a);
    for (var m = 0; m < m0; m++) {
      if (base === 'orc') si += T.fechaDFC(T.somaMeses(d.orcS, [m]), 0)['var'];
      else if (d.real.has[m]) si += T.fechaDFC(T.somaMeses(d.real.v, [m]), 0)['var'];
    }
    return si;
  }
  function vDem(kind) {
    var a = ano(), d = dadosDem(kind, a), defs = kind === 'dre' ? T.DRE : T.DFC, ix = idxs();
    var ixR = ix.filter(function (m) { return d.real.has[m]; });
    var nome = kind === 'dre' ? 'DRE gerencial' : 'Fluxo de caixa (DFC)';
    var viewK = kind + 'View', baseK = kind + 'Base', vw = S.ui[viewK];
    var faltam = ix.filter(function (m) { return !d.real.has[m]; });
    var sub = kind === 'dre' ? 'Regime de competência · orçado do planejamento, realizado do ERP' : 'Regime de caixa (método direto) · orçado do planejamento, realizado do ERP';
    if (kind !== 'dre' && vw === 'proc') vw = 'cmp';
    var B = d.base, semBase = !B.tipo;
    if (kind === 'dre' && visaoCliente() && !S.ui.dreViewSet) vw = 'res';
    if (kind !== 'dre' && vw === 'res') vw = 'cmp';
    var abas = (kind === 'dre' ? [['res', 'Resumida']] : []).concat([['cmp', kind === 'dre' && B.tipo ? B.aba : kind === 'dre' ? 'Detalhada' : B.aba], ['mensal', 'Mês a mês']]).concat(kind === 'dre' ? [['proc', 'Margem por procedimento']] : []);
    if (visaoCliente()) sub = kind === 'dre' ? 'Resultado pelo mês em que o atendimento aconteceu' : 'Dinheiro que entrou e saiu, pela data do pagamento';
    var ctl = anoCtl() + (vw === 'cmp' || vw === 'proc' || vw === 'res' ? perCtl() : '') + seg(viewK, abas, vw) + '<button class="btn" data-act="exp-' + (vw === 'proc' ? 'mproc' : kind) + '">Exportar Excel</button>';
    if (vw === 'proc') sub = 'A DRE do período distribuída pelos procedimentos realizados no sistema da clínica';
    var html = top(nome + ' · ' + a, sub, ctl) + '<div class="view">' + bannerEx();
    if (vw === 'proc') return html + vMargemProc() + '</div>';
    if (vw === 'res') return html + vDreRes(a, d, ix, ixR) + '</div>';
    if (kind === 'dre') html += notaCMV(a, vw === 'mensal' ? range(0, 11).filter(function (m) { return d.real.has[m]; }) : ixR);
    if (!d.o && !d.real.has.some(Boolean)) return html + '<div class="card empty"><h2>Sem orçamento e sem realizado para ' + a + '</h2><p class="note">' + (visaoCliente() ? 'A TBW ainda não lançou o orçamento nem o realizado deste ano. Escolha outro ano no seletor acima.' : 'Monte o orçamento no Planejamento ou importe o realizado na Integração ERP.') + '</p>' + (visaoCliente() ? '' : '<div class="row"><a class="btn pri" href="#orcamento">Abrir planejamento</a><a class="btn" href="#erp">Importar do ERP</a></div>') + '</div></div>';
    if (vw === 'cmp') {
      var siO = siAte(kind, a, ix[0], 'orc'), siR = siAte(kind, a, ix[0], 'real');
      var FO = fecha(kind, T.somaMeses(d.orcS, ix), siO), FR = fecha(kind, T.somaMeses(d.real.v, ixR), siR);
      var base = kind === 'dre' ? 'rb' : 'ent';
      var rows = defs.map(function (l) {
        if (kind === 'dfc' && l.id === 'si') { return linhaCmp(l, B.tipo === 'orc' ? FO.si : null, FR.si, null, null, kind, semBase); }
        var vo = l.k === 'saldo' && B.tipo !== 'orc' ? null : FO[l.id], vr = ixR.length ? FR[l.id] : null;
        var out = linhaCmp(l, vo, vr, FO[base], FR[base], kind, semBase);
        if (l.k === 'leaf' && S.ui.open[kind + l.id] && ixR.length) out += detRows(kind, a, l, ixR);
        return out;
      }).join('');
      html += (faltam.length && S.ui.per !== 'mes' && ixR.length ? '<p class="note">Realizado disponível em ' + ixR.length + ' de ' + ix.length + ' meses do período (' + ixR.map(mesNome).join(', ') + ').' + (B.tipo === 'orc' ? ' O orçado considera todos os meses do período.' : '') + '</p>' : '') +
        (!ixR.length ? '<div class="banner"><span>Não há realizado importado para ' + esc(perLabel()) + '. A coluna realizado fica vazia até ' + (visaoCliente() ? 'a TBW lançar o mês.</span>' : 'a importação do ERP.</span><a class="btn sm" href="#erp">Importar</a>') + '</div>' : '') +
        '<div class="tw"><table class="t dem"><thead><tr><th>' + esc(perLabel()) + '</th>' + (semBase ? '' : '<th class="n">' + esc(B.nome) + '</th><th class="n">' + (kind === 'dre' ? '% RB' : '') + '</th>') + '<th class="n">Realizado</th><th class="n">' + (kind === 'dre' ? '% RB' : '') + '</th>' + (semBase ? '' : '<th class="n">Variação R$</th><th class="n">Variação %</th><th></th>') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="note">' + (semBase ? (temOrcamento(a) ? '' : 'Ainda não há orçamento para ' + a + (B.tipo === null && S.ui.per !== 'mes' ? ' nem realizado do mesmo período de ' + (a - 1) : '') + ' para comparar. ') : B.tipo !== 'orc' ? 'Sem orçamento para ' + a + ': a comparação é com ' + (B.tipo === 'ant' ? 'o mesmo período de ' + (a - 1) : 'o mês anterior') + '. ' : '') +
        (kind === 'dre' ? 'Custos e deduções aparecem com sinal negativo.' + (semBase ? '' : ' Variação verde é favorável ao resultado.') + ' Passe o mouse no nome de uma linha para ver o que ela quer dizer; clique para ver as categorias do ERP que a compõem.' : 'Saídas aparecem com sinal negativo. Clique numa linha para ver as categorias do ERP que a compõem.') + '</p>';
    } else {
      var b = semBase ? 'real' : S.ui[baseK];
      var siBase = T.num(d.o && d.o.saldoInicial);
      var cols = range(0, 11).map(function (m) {
        var fo = fecha(kind, T.somaMeses(d.orcS, [m]), siAte(kind, a, m, 'orc')), fr = d.real.has[m] ? fecha(kind, T.somaMeses(d.real.v, [m]), siAte(kind, a, m, 'real')) : null;
        return { o: fo, r: fr };
      });
      var totO = fecha(kind, T.somaMeses(d.orcS, range(0, 11)), siBase), rIx = range(0, 11).filter(function (m) { return d.real.has[m]; });
      var totR = rIx.length ? fecha(kind, T.somaMeses(d.real.v, rIx), siBase) : null, totOR = fecha(kind, T.somaMeses(d.orcS, rIx), siBase);
      var mh = range(0, 11).map(function (m) { return '<th class="n">' + mesNome(m) + (d.real.has[m] ? '' : (b === 'orc' ? '' : '*')) + '</th>'; }).join('');
      var fmt = kind === 'dre' ? S.ui.dreFmt : 'rs';
      // célula com valor e/ou percentual (análise vertical sobre a receita bruta; na variação, variação % sobre o orçado)
      function cel(x, p, cls, bold) {
        if (x == null) return '<td class="n">—</td>';
        var a = f0(x), pp = p == null || !isFinite(p) || Math.round(x) === 0 ? '' : pct(p);
        var inner = fmt === 'av' ? (pp || '—') : fmt === 'ambos' && pp ? a + '<small class="av-p">' + pp + '</small>' : a;
        return '<td class="n' + (cls || '') + '">' + (bold ? '<b>' + inner + '</b>' : inner) + '</td>';
      }
      function rbDe(F) { return F ? T.exibe(T.DRE_BY.rb, F.rb) : 0; }
      var body = defs.map(function (l) {
        var cls = 'lv-' + l.k;
        function v(c) {
          if (b === 'orc') return T.exibe(l, c.o[l.id]);
          if (b === 'real') return c.r ? T.exibe(l, c.r[l.id]) : null;
          return c.r ? T.exibe(l, c.r[l.id]) - T.exibe(l, c.o[l.id]) : null;
        }
        function p(c, x) {
          if (kind !== 'dre' || x == null) return null;
          if (b === 'var') { var o = T.exibe(l, c.o[l.id]); return o ? x / Math.abs(o) : null; }
          var base = rbDe(b === 'orc' ? c.o : c.r); return base ? x / base : null;
        }
        var tds = cols.map(function (c) { var x = v(c); return cel(x, p(c, x), b === 'var' && x != null ? (x >= 0 ? ' pos' : ' neg') : ''); }).join('');
        var tv, tp = null;
        if (l.k === 'saldo') tv = l.id === 'si' ? (b === 'orc' ? totO.si : totR ? totR.si : null) : (b === 'orc' ? totO.sf : totR ? totR.sf : null);
        else tv = b === 'orc' ? T.exibe(l, totO[l.id]) : b === 'real' ? (totR ? T.exibe(l, totR[l.id]) : null) : (totR ? T.exibe(l, totR[l.id]) - T.exibe(l, totOR[l.id]) : null);
        if (l.k === 'saldo' && b === 'var') tv = null;
        if (kind === 'dre' && tv != null) {
          if (b === 'var') { var to = T.exibe(l, totOR[l.id]); tp = to ? tv / Math.abs(to) : null; }
          else { var tb = rbDe(b === 'orc' ? totO : totR); tp = tb ? tv / tb : null; }
        }
        return '<tr class="' + cls + '"><td class="stick' + (GLOSS[l.id] ? ' gl' : '') + '"' + (GLOSS[l.id] ? ' data-tip="' + esc(GLOSS[l.id]) + '"' : '') + '>' + esc(l.n) + '</td>' + tds + cel(tv, tp, '', true) + '</tr>';
      }).join('');
      html += '<div class="row">' + (semBase ? '' : seg(baseK, [['real', 'Realizado'], ['orc', B.nome], ['var', 'Variação (real − ' + B.curto + ')']], b)) +
        (kind === 'dre' ? seg('dreFmt', [['ambos', 'R$ e %'], ['rs', 'Só R$'], ['av', b === 'var' ? 'Só variação %' : 'Só %']], fmt) + '<span class="note">' + (b === 'var' ? '% = variação sobre o orçado' : '% = participação na receita bruta do mês') + '</span>' : '') + '</div>' +
        '<div class="tw" data-keep="dem-' + kind + '"><table class="t dem"><thead><tr><th class="stick">R$</th>' + mh + '<th class="n">' + (b === 'orc' ? 'Ano' : 'Acumulado real') + '</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
        (b !== 'orc' ? '<p class="note">* mês sem realizado importado. O total acumulado soma só os meses com realizado' + (b === 'var' ? ' e compara com o orçado desses mesmos meses' : '') + '.</p>' : '');
    }
    return html + '</div>';
  }
  function linhaCmp(l, vo, vr, baseO, baseR, kind, semBase) {
    var dO = vo == null ? null : l.k === 'saldo' ? vo : T.exibe(l, vo), dR = vr == null ? null : (l.k === 'saldo' ? vr : T.exibe(l, vr));
    var diff = dR == null || dO == null ? null : dR - dO, vp = diff == null || !dO ? null : diff / Math.abs(dO);
    var fav = dR == null || dO == null ? null : T.favoravel(l, vo, vr);
    var chip = '';
    if (vp != null && Math.abs(vp) >= 0.1 && Math.abs(diff) >= 500 && l.k !== 'saldo') chip = '<span class="chip ' + (fav ? 'good' : 'bad') + '">' + (fav ? 'favorável' : 'atenção') + '</span>';
    var drill = l.k === 'leaf' && dR != null ? ' drill' + (S.ui.open[kind + l.id] ? ' open' : '') : '';
    var avO = kind === 'dre' && baseO && dO != null ? pct(dO / baseO) : '', avR = kind === 'dre' && baseR && dR != null ? pct(dR / baseR) : '';
    var gl = GLOSS[l.id], nm = '<td' + (gl ? ' class="gl" data-tip="' + esc(gl) + '"' : '') + '>' + esc(l.n) + '</td>';
    if (semBase) return '<tr class="lv-' + l.k + drill + '"' + (drill ? ' data-act="drill" data-id="' + kind + l.id + '"' : '') + '>' + nm + '<td class="n">' + (dR == null ? '—' : f0(dR)) + '</td><td class="n av">' + avR + '</td></tr>';
    return '<tr class="lv-' + l.k + drill + '"' + (drill ? ' data-act="drill" data-id="' + kind + l.id + '"' : '') + '>' + nm + '<td class="n">' + f0(dO) + '</td><td class="n av">' + avO + '</td><td class="n">' + (dR == null ? '—' : f0(dR)) + '</td><td class="n av">' + avR + '</td>' +
      '<td class="n ' + (diff == null || Math.abs(diff) < 0.5 ? '' : fav ? 'pos' : 'neg') + '">' + (diff == null ? '—' : f0(diff)) + '</td><td class="n ' + (vp == null ? '' : fav ? 'pos' : 'neg') + '">' + (vp == null ? '—' : pct(vp)) + '</td><td>' + chip + '</td></tr>';
  }
  function vDreRes(a, d, ix, ixR) {
    var B = d.base, FR = T.fechaDRE(T.somaMeses(d.real.v, ixR)), FO = T.fechaDRE(T.somaMeses(d.orcS, B.tipo === 'orc' ? ix : ixR.length ? ixR : ix));
    if (!ixR.length) return '<div class="card empty"><h2>Sem realizado em ' + esc(perLabel()) + '</h2><p class="note">' + (visaoCliente() ? 'O resultado aparece quando a TBW lançar o mês.' : 'Importe o realizado em Conexões.') + '</p></div>';
    var fin = function (D) { return D.dep + D.fin_desp - D.fin_rec + D.ir; };
    var L = [['Faturamento', function (D) { return D.rb; }, 1, 'Tudo o que foi vendido no período'], ['Impostos, taxas e devoluções', function (D) { return D.ded; }, -1, 'Impostos sobre o faturamento, taxas de cartão e devoluções'],
      ['Custos dos atendimentos', function (D) { return D.cmv + D.csv; }, -1, 'Medicamentos, materiais, honorários e equipe que atende'], ['Margem de contribuição', function (D) { return D.mc; }, 0, 'O que sobra das vendas para pagar a estrutura da clínica'],
      ['Despesas da clínica', function (D) { return D.dop; }, -1, 'Pessoal, aluguel, sistemas, marketing e manutenção'], ['Resultado operacional', function (D) { return D.ebitda; }, 0, 'Antes de juros, depreciação e imposto sobre o lucro (EBITDA)'],
      ['Juros, depreciação e impostos sobre o lucro', fin, -1, 'Despesas financeiras, desgaste de equipamentos e IR/CSLL'], ['Resultado líquido', function (D) { return D.res; }, 2, 'O que sobrou no período depois de tudo']];
    var rows = L.map(function (l) {
      var vr = l[1](FR), vo = l[1](FO), sg = l[2] < 0 ? -1 : 1, dr = sg * vr, dO = sg * vo, pr = FR.rb ? vr / FR.rb : null;
      if (l[2] === -1 && Math.abs(vr) < 1 && Math.abs(vo) < 1 && l[0].indexOf('Juros') === 0) return '';
      var diff = dr - dO, fav = diff >= 0, vp = dO ? diff / Math.abs(dO) : null;
      var bar = pr != null && l[2] !== 1 ? '<span class="rsd-bar' + (l[2] < 0 ? ' c' : vr < 0 ? ' n' : ' t') + '"><i style="width:' + Math.min(100, Math.abs(pr) * 100).toFixed(1) + '%"></i></span>' : '';
      return '<tr class="' + (l[2] === 0 ? 'lv-sum' : l[2] === 2 ? 'lv-tot' : '') + '"><td><b>' + (l[2] < 0 ? '(−) ' : l[2] === 0 || l[2] === 2 ? '(=) ' : '') + l[0] + '</b><small>' + l[3] + '</small></td>' +
        '<td class="n rsd-v' + (dr < 0 ? ' neg' : '') + '">' + R0(dr) + '</td><td class="n rsd-p">' + (pr == null ? '—' : pct(Math.abs(pr))) + bar + '</td>' +
        (B.tipo ? '<td class="n">' + R0(dO) + '</td><td class="n ' + (Math.abs(diff) < 0.5 ? '' : fav ? 'pos' : 'neg') + '">' + (vp == null ? '—' : (diff >= 0 ? '+' : '') + pct(vp)) + '</td>' : '') + '</tr>';
    }).join('');
    return '<div class="grid g-21"><div class="card"><header><div><h2>Resultado ' + esc(perLabel().replace(/^Acumulado /, 'de ')) + '</h2><p>A DRE em oito linhas' + (B.tipo ? ', comparada com ' + (B.tipo === 'orc' ? 'o orçado' : B.tipo === 'ant' ? 'o mesmo período de ' + (a - 1) : 'o mês anterior') : '') + '</p></div>' +
      '<button class="btn" data-act="dreView" data-v="cmp">Ver DRE detalhada</button></header>' +
      '<div class="tw"><table class="t dem rsd"><thead><tr><th></th><th class="n">Realizado</th><th class="n">% do faturamento</th>' + (B.tipo ? '<th class="n">' + esc(B.nome) + '</th><th class="n">Variação</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (ixR.length < ix.length ? '<p class="note">Realizado em ' + ixR.length + ' de ' + ix.length + ' meses do período (' + listaMeses(ixR) + ').</p>' : '') + '</div>' +
      '<div class="card"><header><div><h2>De cada R$ 100 faturados</h2><p>Para onde foi o dinheiro das vendas</p></div></header>' + cem(FR) + '</div></div>';
  }
  var GLOSS = {
    rb: 'Tudo o que foi vendido no período, antes de impostos.',
    ded: 'Impostos sobre o faturamento, taxas de cartão e devoluções.',
    rl: 'Faturamento depois de impostos, taxas e devoluções.',
    cmv: 'CMV: custo dos medicamentos, implantes e materiais usados nos atendimentos, pela ficha técnica de cada procedimento realizado.',
    csv: 'CSV: custo dos serviços prestados — honorários médicos, exames terceirizados e equipe que atende diretamente.',
    mc: 'O que sobra das vendas depois dos custos diretos dos atendimentos. É o que paga a estrutura da clínica.',
    dop: 'Despesas da estrutura: pessoal, aluguel, sistemas, marketing, manutenção e demais gastos fixos.',
    ebitda: 'EBITDA: resultado da operação, antes de juros, depreciação e imposto sobre o lucro.',
    dep: 'Desgaste de equipamentos e obras ao longo do tempo. Não sai do caixa no mês.',
    res: 'O que sobrou no período depois de todos os custos, despesas e impostos.',
    ent: 'Todo o dinheiro que entrou no caixa no período.',
    sai: 'Todo o dinheiro que saiu para pagar a operação da clínica.',
    fco: 'Quanto a operação gerou de caixa: entradas menos saídas da operação.',
    inv: 'Compras de equipamentos, obras e instalações.',
    fcf: 'Empréstimos tomados ou pagos e retiradas dos sócios.',
    'var': 'Quanto o caixa aumentou ou diminuiu no período.'
  };
  function detRows(kind, a, l, ixR) {
    var agg = {};
    ixR.forEach(function (m) { var d = realDoc(a, m); var det = d && d.det && d.det[kind] && d.det[kind][l.id]; if (det) Object.keys(det).forEach(function (c) { agg[c] = (agg[c] || 0) + det[c]; }); });
    var ks = Object.keys(agg).sort(function (x, y) { return Math.abs(agg[y]) - Math.abs(agg[x]); });
    if (!ks.length) return '<tr class="det"><td colspan="8">Sem detalhamento por categoria para este período.</td></tr>';
    return ks.map(function (c) { return '<tr class="det"><td>' + esc(c) + '</td><td></td><td></td><td class="n">' + f0(l.s * agg[c]) + '</td><td colspan="4"></td></tr>'; }).join('');
  }

  /* ================= Margem por procedimento (aba da DRE) =================
     Tudo amarrado à DRE do período: receita, deduções e CSV da DRE distribuídos por procedimento; CMV pelo consumo. */
  function prodDoc(a, m) { return S.prod[ym(a, m)] || null; }
  function prodMeses(a) { return range(0, 11).filter(function (m) { return prodDoc(a, m); }); }
  function prodDocs() { var o = {}; Object.keys(S.prod).forEach(function (k) { if (/^\d{4}-\d{2}$/.test(k)) o[k] = S.prod[k]; }); return o; }
  function mesesDRE(a, ix) { return ix.filter(function (m) { var r = realDoc(a, m); return r && r.dre && r.fonte !== 'exemplo'; }); }
  function dadosMP(a, ms) {
    var X = PR.margensDRE(ms.map(function (m) { return { k: ym(a, m), prod: prodDoc(a, m), dre: realDoc(a, m).dre }; }), S.procs || [], S.insumos || [], S.prod.depara);
    X.its = PR.somaItens(ms.map(function (m) { return prodDoc(a, m); }).filter(Boolean));
    X.mapa = PR.resolve(X.its.map(function (x) { return x.n; }), S.prod.depara, S.procs || []);
    return X;
  }
  function nomeLimpo(n, max) { var s = String(n).replace(/\*/g, '').replace(/\s+/g, ' ').trim().replace(/^novo\s+/i, '').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')'); return max && s.length > max ? s.slice(0, max - 1) + '…' : s; }
  function tipMP(r) {
    return nomeLimpo(r.n) + (r.sem ? '\nSem ficha na precificação' : PR.chave(r.n) !== PR.chave(r.proc) ? '\nNa precificação: ' + nomeLimpo(r.proc, 60) : '') +
      '\nNo sistema: ' + f0(r.q) + (r.q === 1 ? ' atendimento' : ' atendimentos') + ' · ' + R0(r.liq) +
      '\nReceita (DRE)   ' + R0(r.rec) + '\nDeduções       −' + R0(r.ded) + '\nCMV (consumo)  −' + R0(r.cmv) + '\nCSV            −' + R0(r.csv) +
      '\nMargem          ' + R0(r.mc) + ' (' + pct(r.mcp) + ')';
  }
  function barrasH(items, aria, o) {
    if (!items.length) return '<p class="note">Sem procedimentos no período.</p>';
    o = o || {};
    var W = o.W || 760, rh = 26, L = o.L || 300, Rm = o.Rm || 150, H = items.length * rh + 6, iw = W - L - Rm;
    var vs = items.map(function (r) { return r.v; }), lo = Math.min(0, Math.min.apply(null, vs)), hi = Math.max(1, Math.max.apply(null, vs));
    var x = function (v) { return L + (v - lo) / (hi - lo) * iw; }, x0 = x(0);
    var s = items.map(function (r, i) {
      var yy = i * rh + 3, xv = x(r.v), xa = Math.min(x0, xv), w = Math.max(1.5, Math.abs(xv - x0));
      return '<text x="' + (L - 12) + '" y="' + (yy + 15) + '" text-anchor="end">' + (r.rank ? '<tspan class="rk">' + r.rank + '</tspan>   ' : '') + esc(r.lbl) + '</text>' +
        '<rect class="b-real' + (r.v < 0 ? ' neg' : '') + '" x="' + xa + '" y="' + (yy + 5) + '" width="' + w + '" height="14" rx="3"/>' +
        '<text class="lbl-strong" x="' + (W - Rm + 12) + '" y="' + (yy + 15) + '">' + R0(r.v) + '</text><text x="' + (W - 4) + '" y="' + (yy + 15) + '" text-anchor="end">' + (r.dir || '') + '</text>' +
        '<rect class="hit" x="0" y="' + yy + '" width="' + W + '" height="' + rh + '" data-tip="' + esc(r.tip) + '"/>';
    }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(aria) + '">' + (lo < 0 ? '<line class="zero" x1="' + x0 + '" x2="' + x0 + '" y1="0" y2="' + H + '"/>' : '') + s + '</svg>';
  }
  function mpCascata(D) {
    var abaixo = D.dep - D.fin_rec + D.fin_desp + D.ir;
    var st = [['Receita bruta', D.rb, 'tot'], ['Deduções', -D.ded], ['CMV (consumo)', -D.cmv], ['CSV', -D.csv], ['Margem de contribuição', D.mc, 'tot'], ['Despesas operacionais', -D.dop], ['EBITDA', D.ebitda, 'tot']];
    if (Math.abs(abaixo) > 0.5) st.push(['Financeiro, deprec. e IR', -abaixo]);
    st.push(['Resultado líquido', D.res, 'res']);
    return cascata(st, D.rb, 'DRE do período da receita ao resultado', 'da receita bruta');
  }
  function cascata(st, base, aria, baseNome, W) {
    var run = 0, bars = st.map(function (s) { var a, b; if (s[2]) { a = 0; b = s[1]; } else { a = run; b = run + s[1]; } run = b; return { n: s[0], v: s[1], a: a, b: b, k: s[2] }; });
    W = W || 680; var H = 270, T0 = 20, B = 44, n = bars.length, bw = W / n, ih = H - T0 - B;
    var hi = Math.max.apply(null, bars.map(function (b) { return Math.max(b.a, b.b); }).concat([1])), lo = Math.min(0, Math.min.apply(null, bars.map(function (b) { return Math.min(b.a, b.b); })));
    var y = function (v) { return T0 + (hi - v) / (hi - lo) * ih; };
    var s = bars.map(function (b, i) {
      var x = i * bw + bw * 0.16, w = bw * 0.68, y1 = y(Math.max(b.a, b.b)), h = Math.max(1.5, Math.abs(y(b.a) - y(b.b)));
      var cls = b.k === 'tot' ? 'w-tot' : b.k === 'res' ? (b.v < 0 ? 'w-res neg' : 'w-res') : b.v > 0 ? 'w-inc' : 'w-dec';
      var ln = i < n - 1 ? '<line class="w-ln" x1="' + (x + w) + '" x2="' + ((i + 1) * bw + bw * 0.16) + '" y1="' + y(b.b) + '" y2="' + y(b.b) + '"/>' : '';
      var ws = b.n.split(' '), l1 = [], l2 = [];
      ws.forEach(function (p) { (!l1.length || (l1.join(' ').length + p.length < Math.max(11, Math.round(bw / 7.2)) && !l2.length) ? l1 : l2).push(p); });
      return '<rect class="' + cls + '" x="' + x + '" y="' + y1 + '" width="' + w + '" height="' + h + '" rx="3"/>' + ln +
        '<text class="lbl-strong" x="' + (x + w / 2) + '" y="' + (y1 - 6) + '" text-anchor="middle">' + compact(b.v) + '</text>' +
        '<text x="' + (x + w / 2) + '" y="' + (H - B + 18) + '" text-anchor="middle">' + esc(l1.join(' ')) + '</text>' + (l2.length ? '<text x="' + (x + w / 2) + '" y="' + (H - B + 32) + '" text-anchor="middle">' + esc(l2.join(' ')) + '</text>' : '') +
        '<rect class="hit" x="' + (i * bw) + '" y="0" width="' + bw + '" height="' + H + '" data-tip="' + esc(b.n + '\n' + R0(b.v) + (base ? ' · ' + pct(b.v / base) + ' ' + baseNome : '')) + '"/>';
    }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(aria) + '">' + (lo < 0 ? '<line class="zero" x1="0" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>' : '') + s + '</svg>';
  }
  function mpMensal(a) {
    var ms = mesesDRE(a, range(0, 11)); if (ms.length < 2) return '';
    var pts = range(0, 11).map(function (m) { if (ms.indexOf(m) < 0) return null; var D = T.fechaDRE(realDoc(a, m).dre); return { m: m, rb: D.rb, mc: D.mc, dop: D.dop, eb: D.ebitda, p: !!prodDoc(a, m) }; });
    var W = 1100, H = 230, L = 52, Rm = 8, T0 = 12, B = 24, iw = W - L - Rm, ih = H - T0 - B, cw = iw / 12, ok_ = pts.filter(Boolean);
    var hi = niceMax(Math.max.apply(null, ok_.map(function (p) { return Math.max(p.mc, p.dop); }).concat([1]))), lo = Math.min(0, Math.min.apply(null, ok_.map(function (p) { return p.mc; })));
    var y = function (v) { return T0 + (hi - v) / (hi - lo) * ih; };
    var grid = [0, 0.5, 1].map(function (f) { var v = lo + (hi - lo) * f; return '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v).replace('R$ ', '') + '</text>'; }).join('');
    var s = pts.map(function (p, m) {
      var cx = L + m * cw, lbl = '<text x="' + (cx + cw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + mesNome(m) + '</text>';
      if (!p) return lbl;
      var y1 = y(Math.max(0, p.mc)), h = Math.max(1.5, Math.abs(y(p.mc) - y(0)));
      return lbl + '<rect class="b-real' + (p.mc < 0 ? ' neg' : '') + '" x="' + (cx + cw * 0.2) + '" y="' + y1 + '" width="' + (cw * 0.6) + '" height="' + h + '" rx="3"/>' +
        '<line class="mk-orc" x1="' + (cx + cw * 0.1) + '" x2="' + (cx + cw * 0.9) + '" y1="' + y(p.dop) + '" y2="' + y(p.dop) + '"/>' +
        '<rect class="hit" x="' + cx + '" y="0" width="' + cw + '" height="' + H + '" data-tip="' + esc(MESES_LONGOS[m] + (p.p ? '' : ' · sem procedimentos importados') + '\nReceita bruta           ' + R0(p.rb) + '\nMargem de contribuição  ' + R0(p.mc) + '\nDespesas operacionais   ' + R0(p.dop) + '\nEBITDA                  ' + R0(p.eb)) + '"/>';
    }).join('');
    return '<div class="card"><header><div><h2>Margem de contribuição × despesas operacionais, mês a mês</h2><p>Valores da DRE · barra: margem de contribuição · traço: despesas operacionais. Barra abaixo do traço = EBITDA negativo no mês.</p></div></header>' +
      '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Margem de contribuição e despesas operacionais por mês">' + '<g class="grid">' + grid + '</g>' + s + '</svg></div>';
  }
  function vMargemProc() {
    var a = ano(), ix = idxs(), U = S.ui.mp, podeImp = S.canWrite && !visaoCliente();
    var ms = mesesDRE(a, ix), msP = ms.filter(function (m) { return prodDoc(a, m); }), soP = ix.filter(function (m) { return prodDoc(a, m) && ms.indexOf(m) < 0; });
    if (!msP.length) return '<div class="card empty"><h2>' + (!ms.length ? 'Sem realizado na DRE em ' + esc(perLabel()) : 'Sem procedimentos realizados em ' + esc(perLabel())) + '</h2>' +
      '<p class="note">A margem por procedimento distribui a DRE do mês pelos procedimentos realizados no sistema da clínica. Precisa do realizado da DRE e do relatório de procedimentos realizados do mesmo mês.' + (prodMeses(a).length ? ' Meses com procedimentos em ' + a + ': ' + listaMeses(prodMeses(a)) + '.' : '') + '</p>' +
      (podeImp ? '<a class="btn pri" href="#erp">Abrir conexões</a>' : '') + '</div>';
    if (!S.procs || !S.procs.length) return '<div class="card empty"><h2>Precificação não carregada</h2><p class="note">O CMV de cada procedimento vem das fichas técnicas da precificação. Importe a planilha de precificação em Premissas.</p></div>';
    var X = dadosMP(a, ms), D = X.D, t = X.tot, rows = X.rows, nao = X.nao;
    var neg = rows.filter(function (r) { return r.mc < 0; }), negV = sum(neg.map(function (r) { return r.mc; })), p80 = PR.pareto(rows, 0.8);
    var honPrec = (S.procs || []).some(function (p) { return +p.h > 0; });
    var html = '<p class="note mp-opts">Valores da DRE de ' + esc(listaMeses(ms)) + ' distribuídos por procedimento: receita pelo peso de cada procedimento no valor líquido do sistema da clínica, deduções e CSV na mesma proporção, CMV pelo consumo da ficha técnica. A soma fecha com a margem de contribuição da DRE.' +
      (honPrec && !(D.csv_hon > 0) ? ' O honorário médico da precificação não é custo nesta DRE (sai como retirada dos sócios) e por isso não entra na margem.' : '') + '</p>';
    html += '<div class="kpis k4">' +
      kpi('Receita bruta (DRE)', R0(D.rb), f0(t.q) + ' atendimentos · ' + rows.length + ' procedimentos') +
      kpi('Margem de contribuição', R0(D.mc), pct(D.rb ? D.mc / D.rb : 0) + ' da receita bruta', D.mc < 0 ? 'bad' : '') +
      kpi('Despesas operacionais', R0(D.dop), D.dop ? 'a margem cobre ' + pct(D.mc / D.dop) : '') +
      kpi('EBITDA', R0(D.ebitda), pct(D.rb ? D.ebitda / D.rb : 0) + ' da receita · resultado líquido ' + R0(D.res), D.ebitda < 0 ? 'bad' : 'good') + '</div>';
    var ins = [];
    if (rows.length) ins.push('<span class="chip info">' + p80 + ' de ' + rows.length + ' procedimentos fazem 80% da margem</span>');
    if (rows[0] && t.mc > 0) ins.push('<span class="chip info">' + esc(nomeLimpo(rows[0].n, 40)) + ': ' + pct(rows[0].part) + ' da margem</span>');
    if (neg.length) ins.push('<span class="chip bad">' + neg.length + (neg.length === 1 ? ' procedimento' : ' procedimentos') + ' com margem negativa: ' + R0(negV) + '</span>');
    if (t.desc > 0.5) ins.push('<span class="chip warn">Descontos no sistema: ' + R0(t.desc) + ' (' + pct(t.bruto ? t.desc / t.bruto : 0) + ' do valor de tabela)</span>');
    if (X.sem.length) ins.push('<span class="chip warn">' + X.sem.length + (X.sem.length === 1 ? ' nome sem ficha' : ' nomes sem ficha') + ' na precificação: sem CMV</span>');
    if (nao.meses.length) ins.push('<span class="chip warn">' + listaMeses(nao.meses.map(function (k) { return +k.slice(5) - 1; })) + ' sem procedimentos importados: ' + R0(nao.mc) + ' de margem sem procedimento</span>');
    else if (Math.abs(nao.cmv) > 0.5) ins.push('<span class="chip warn">' + R0(nao.cmv) + ' de CMV da DRE fora das fichas técnicas</span>');
    html += '<div class="row">' + ins.join('') + '</div>';
    if (soP.length) html += '<p class="note">' + listaMeses(soP) + (soP.length === 1 ? ' tem' : ' têm') + ' procedimentos importados, mas ainda não tem realizado na DRE; entra aqui quando o realizado for importado.</p>';
    var tlq = t.liq; if (Math.abs(tlq - (D.rb - nao.rec)) > Math.max(1, 0.01 * D.rb)) html += '<p class="note">No sistema da clínica os atendimentos somam ' + R0(tlq) + '; a receita bruta da DRE nos mesmos meses é ' + R0(D.rb - nao.rec) + ' (diferença de data entre atendimento e recebimento). Cada procedimento recebe a receita da DRE na proporção do que representou no sistema.</p>';
    // ranking
    var lista = U.rk === 'piores' ? rows.slice().sort(function (x, y) { return x.mc - y.mc; }) : rows, n = U.top === 'todos' ? lista.length : +U.top;
    var itR = lista.slice(0, n).map(function (r) { return { rank: r.rank, lbl: nomeLimpo(r.n, 44), v: r.mc, dir: t.mc > 0 ? pct(r.part) : '', tip: tipMP(r) }; });
    html += '<div class="card"><header><div><h2>Ranking de margem de contribuição por procedimento</h2><p>Parte da margem de contribuição da DRE de ' + esc(perLabel()) + ' que veio de cada procedimento</p></div>' +
      '<div class="row">' + seg('mprk', [['maiores', 'Maiores'], ['piores', 'Menores']], U.rk) + sel('mp-top', [['10', 'Top 10'], ['15', 'Top 15'], ['25', 'Top 25'], ['todos', 'Todos']], U.top, 'data-in="mptop" aria-label="Quantidade"') + '</div></header>' +
      barrasH(itR, 'Ranking de margem de contribuição por procedimento') + '</div>';
    var Lg = PR.porLinha(rows).map(function (g) { return { lbl: grupoNome(g.g), v: g.mc, dir: t.mc > 0 ? pct(g.mc / t.mc) : '', tip: grupoNome(g.g) + '\n' + g.k + ' procedimentos · ' + f0(g.q) + ' atendimentos\nReceita ' + R0(g.rec) + '\nMargem ' + R0(g.mc) + ' (' + pct(g.rec ? g.mc / g.rec : 0) + ')' }; });
    html += '<div class="grid g2"><div class="card"><header><div><h2>DRE do período</h2><p>Da receita bruta ao resultado, com os mesmos números da aba Orçado × realizado</p></div></header>' + mpCascata(D) + '</div>' +
      '<div class="card"><header><div><h2>Margem por linha de serviço</h2><p>Soma da margem dos procedimentos de cada linha</p></div></header>' + barrasH(Lg, 'Margem por linha de serviço', { W: 520, L: 175, Rm: 120 }) + '</div></div>';
    html += mpMensal(a);
    // tabela
    var q = T.semAcento(U.q || ''), lt = rows.filter(function (r) { return !q || T.semAcento(r.n + ' ' + r.proc).indexOf(q) >= 0; });
    var key = U.sort, dir = U.dir;
    lt.sort(function (x, y) { var A = key === 'n' ? nomeLimpo(x.n) : key === 'g' ? grupoNome(x.g) : x[key], B2 = key === 'n' ? nomeLimpo(y.n) : key === 'g' ? grupoNome(y.g) : y[key]; return (typeof A === 'string' ? A.localeCompare(B2, 'pt-BR') : A - B2) * dir; });
    function th(k, nm, cls) { return '<th class="' + (cls || '') + '"><button class="sort" data-act="mpsort" data-k="' + k + '">' + nm + (key === k ? (dir > 0 ? ' ↑' : ' ↓') : '') + '</button></th>'; }
    var body = lt.map(function (r) {
      var outro = !r.sem && PR.chave(r.n) !== PR.chave(r.proc);
      return '<tr><td class="n muted">' + r.rank + '</td><td class="nm"><span class="clip">' + esc(nomeLimpo(r.n)) + '</span>' + (r.sem ? '<small class="mp-sub"><span class="chip warn">sem ficha</span></small>' : outro ? '<small class="muted mp-sub" title="' + esc(r.proc) + '">precificação: ' + esc(nomeLimpo(r.proc, 60)) + '</small>' : '') + '</td><td class="muted nowrap">' + esc(grupoNome(r.g)) + '</td>' +
        '<td class="n">' + f0(r.q) + '</td><td class="n">' + f0(r.rec) + '</td><td class="n neg">' + f0(-r.ded) + '</td><td class="n neg">' + f0(-r.cmv) + '</td><td class="n neg">' + f0(-r.csv) + '</td>' +
        '<td class="n ' + (r.mc < 0 ? 'neg' : '') + '"><b>' + f0(r.mc) + '</b></td><td class="n">' + f2(r.mcu) + '</td><td class="n ' + (r.mcp < 0 ? 'neg' : '') + '">' + (r.rec ? pct(r.mcp) : '—') + '</td><td class="n">' + (t.mc > 0 ? pct(r.part) : '—') + '</td></tr>';
    }).join('');
    function linhaTot(nm, rec, ded, cmv, csv, mc, cls) { return '<tr class="tot' + (cls ? ' ' + cls : '') + '"><td></td><td>' + nm + '</td><td></td><td></td><td class="n">' + f0(rec) + '</td><td class="n neg">' + f0(-ded) + '</td><td class="n neg">' + f0(-cmv) + '</td><td class="n neg">' + f0(-csv) + '</td><td class="n"><b>' + f0(mc) + '</b></td><td></td><td class="n">' + (rec ? pct(mc / rec) : '') + '</td><td></td></tr>'; }
    var foot = linhaTot('Procedimentos', t.rec, t.ded, t.cmv, t.csv, t.mc) +
      (nao.meses.length || Math.abs(nao.cmv) > 0.5 ? linhaTot('Sem procedimento' + (nao.meses.length ? ' (' + listaMeses(nao.meses.map(function (k) { return +k.slice(5) - 1; })) + ')' : ' (CMV fora das fichas)'), nao.rec, nao.ded, nao.cmv, nao.csv, nao.mc) : '') +
      linhaTot('DRE · margem de contribuição', D.rb, D.ded, D.cmv, D.csv, D.mc, 'dre');
    html += '<div class="card"><header><div><h2>Todos os procedimentos realizados</h2><p>Receita, deduções e CSV da DRE distribuídos por procedimento · CMV pelo consumo da ficha técnica</p></div>' +
      '<input class="inp" id="mp-q" data-in="mpq" placeholder="Buscar procedimento" value="' + esc(U.q || '') + '" style="width:220px"></header>' +
      '<div class="tw max" data-keep="mp"><table class="t"><thead><tr>' + th('rank', '#', 'n') + th('n', 'Procedimento') + th('g', 'Linha') + th('q', 'Qtd', 'n') + th('rec', 'Receita', 'n') + th('ded', 'Deduções', 'n') + th('cmv', 'CMV', 'n') + th('csv', 'CSV', 'n') +
      th('mc', 'Margem', 'n') + th('mcu', 'Margem/atend.', 'n') + th('mcp', 'Margem %', 'n') + th('part', 'Part.', 'n') + '</tr></thead><tbody>' + (body || '<tr><td colspan="12" class="muted">Nenhum procedimento encontrado.</td></tr>') + '</tbody>' +
      '<tfoot>' + foot + '</tfoot></table></div></div>';
    html += mpDepara(X, podeImp);
    return html;
  }
  function mpDepara(X, podeImp) {
    var sem = X.sem;
    var cab = '<div class="card"><header><div><h2>Correspondência com a precificação</h2><p>' + (sem.length ? sem.length + (sem.length === 1 ? ' nome do sistema da clínica está' : ' nomes do sistema da clínica estão') + ' sem procedimento na precificação: recebem receita e deduções, mas ficam sem CMV' : 'Todos os procedimentos realizados no período têm ficha na precificação') + '</p></div>' +
      (podeImp ? '<button class="btn" data-act="mpdp">' + (S.ui.mp.dp ? 'Fechar' : 'Revisar correspondência') + '</button>' : '') + '</header>';
    var cria = podeImp && S.canWrite;
    var semHtml = sem.length ? '<div class="tw"><table class="t"><thead><tr><th>Nome no sistema</th><th class="n">Qtd</th><th class="n">Valor no sistema</th>' + (cria ? '<th></th>' : '') + '</tr></thead><tbody>' + sem.map(function (x) { return '<tr><td>' + esc(nomeLimpo(x.n)) + '</td><td class="n">' + f0(x.q) + '</td><td class="n">' + f0(x.liq) + '</td>' + (cria ? '<td class="nowrap">' + btnCria(x) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' +
      (cria ? '<p class="note">Cadastrar na precificação cria o procedimento com o nome do sistema e o preço médio de tabela do período, e já faz a correspondência. A ficha técnica é preenchida depois, em Precificação.</p>' : '') : '';
    if (!podeImp || !S.ui.mp.dp) return cab + semHtml + '</div>';
    var ops = [['', '— sem correspondência —']].concat((S.procs || []).slice().sort(function (a, b) { return a.n.localeCompare(b.n, 'pt-BR'); }).map(function (p) { return [p.id, nomeLimpo(p.n, 80) + ' · ' + p.o]; }));
    var COMO_ = { igual: ['mesmo nome', 'good'], auto: ['sugerido', 'info'], manual: ['definido pela TBW', 'info'], sem: ['sem ficha', 'warn'] };
    var its = X.its.slice().sort(function (a, b) { var ma = X.mapa[a.n], mb = X.mapa[b.n]; return ((ma.id ? 1 : 0) - (mb.id ? 1 : 0)) || (ma.como === 'auto' ? -1 : 0) - (mb.como === 'auto' ? -1 : 0) || b.liq - a.liq; });
    var rows = its.map(function (x, i) {
      var mp = X.mapa[x.n], c = COMO_[mp.como] || COMO_.sem;
      return '<tr><td>' + esc(nomeLimpo(x.n)) + '<br><small class="muted">' + f0(x.q) + ' atend. · ' + R0(x.liq) + '</small></td><td>' + sel('mpdp-' + i, ops, mp.id || '', 'data-in="mpmap" data-n="' + esc(x.n) + '" style="max-width:420px"') + '</td><td><span class="chip ' + c[1] + '">' + c[0] + '</span>' + (!mp.id && cria ? ' ' + btnCria(x) : '') + '</td></tr>';
    }).join('');
    return cab + '<p class="note">A sugestão automática compara os nomes (mesoterapia conta como eletroporação, que é o nome novo na precificação). O que for escolhido aqui fica salvo, vale para todos os meses e muda também o CMV da DRE.</p>' +
      '<div class="tw max" data-keep="mpdp"><table class="t"><thead><tr><th>Nome no sistema da clínica</th><th>Procedimento na precificação</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function btnCria(x) { var q = +x.q || 0, v = +x.bruto || +x.liq || 0; return '<button class="btn sm" data-act="mpcria" data-n="' + esc(x.n) + '" data-pr="' + (q > 0 ? Math.round(v / q * 100) / 100 : 0) + '">Cadastrar na precificação</button>'; }
  function salvaMapa(nome, id) {
    if (!S.canWrite) return;
    var d = Object.assign({}, S.prod.depara || {}); d.map = Object.assign({}, d.map || {}); d.map[PR.chave(nome)] = id; d.atualizadoEm = iso(); d.por = S.uid || null;
    S.prod.depara = d; save('producao/depara', function () { return S.prod.depara; }, 300); touch(); render();
  }
  function expMP() {
    var a = ano(), ms = mesesDRE(a, idxs()); if (!ms.filter(function (m) { return prodDoc(a, m); }).length) return;
    var X = dadosMP(a, ms), D = X.D, t = X.tot, nao = X.nao;
    var aoa = [['#', 'Nome no sistema', 'Procedimento na precificação', 'Linha', 'Qtd', 'Valor no sistema (líquido)', 'Receita (DRE)', 'Deduções', 'CMV (consumo)', 'CSV', 'Margem', 'Margem por atendimento', 'Margem %', 'Participação na margem']].concat(X.rows.map(function (r) {
      return [r.rank, nomeLimpo(r.n), r.sem ? '(sem ficha)' : r.proc, grupoNome(r.g), r.q, rnd2(r.liq), rnd2(r.rec), rnd2(r.ded), rnd2(r.cmv), rnd2(r.csv), rnd2(r.mc), rnd2(r.mcu), Math.round(r.mcp * 10000) / 10000, Math.round(r.part * 10000) / 10000];
    }));
    var fech = [['Fechamento com a DRE', 'Receita bruta', 'Deduções', 'CMV', 'CSV', 'Margem de contribuição'], ['Procedimentos', rnd2(t.rec), rnd2(t.ded), rnd2(t.cmv), rnd2(t.csv), rnd2(t.mc)], ['Sem procedimento', rnd2(nao.rec), rnd2(nao.ded), rnd2(nao.cmv), rnd2(nao.csv), rnd2(nao.mc)], ['DRE', rnd2(D.rb), rnd2(D.ded), rnd2(D.cmv), rnd2(D.csv), rnd2(D.mc)],
      [], ['Despesas operacionais', rnd2(D.dop)], ['EBITDA', rnd2(D.ebitda)], ['Resultado líquido', rnd2(D.res)]];
    exportar('Margem_por_procedimento_' + perLabel().replace(/[^\wÀ-ú]+/g, '_') + '.xlsx', [{ name: 'Margem por procedimento', aoa: aoa, cols: [{ wch: 5 }, { wch: 50 }, { wch: 50 }, { wch: 24 }] }, { name: 'Fechamento com a DRE', aoa: fech, cols: [{ wch: 28 }] }]);
  }

  /* ---------- Importação do relatório de procedimentos realizados ---------- */
  function abrirProd(file) {
    if (!file || !S.canWrite) return;
    toast('Lendo ' + file.name + '…');
    lerArquivo(file).then(function (sheets) {
      var hoje = new Date(), mp = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
      S.ui.impP = { nome: file.name, sheets: sheets, sheet: maiorSheet(sheets), sel: {}, mes: mp };
      prepProd(); prodCalc(); toast(null); render(); mostraPassos();
    }).catch(function (e) { toast('Não foi possível ler o relatório: ' + (e && e.message || e) + '.'); });
  }
  function prepProd() { var P = S.ui.impP; P.aoa = P.sheets[P.sheet].aoa; P.hr = CX.achaCabecalho(P.aoa, PR.cabecalhoProd); P.cols = CX.colunasAuto(P.aoa[P.hr] || [], PR.CAMPOS_PROD); }
  function prodCalc() { var P = S.ui.impP; P.res = PR.producaoDaPlanilha(P.aoa, P.hr, P.cols, P.cols.data == null ? P.mes : null); Object.keys(P.res.meses).forEach(function (k) { if (P.sel[k] == null) P.sel[k] = true; }); }
  function prodSteps() {
    var P = S.ui.impP, R = P.res, ks = Object.keys(R.meses).sort(), nSel = ks.filter(function (k) { return P.sel[k]; }).length;
    var hdr = P.aoa[P.hr] || [], colOpts = [['', '— não usar —']].concat(hdr.map(function (x, i) { return [i, x == null || x === '' ? 'Coluna ' + (i + 1) : String(x)]; }));
    var rows = ks.map(function (k) {
      var M = R.meses[k], nomes = Object.keys(M.itens), mp = PR.resolve(nomes, S.prod.depara, S.procs || []), sem = nomes.filter(function (n) { return !mp[n].id; }).length;
      return '<tr><td><input type="checkbox" id="pm-' + k + '" data-in="pmes" data-k="' + k + '"' + (P.sel[k] ? ' checked' : '') + '></td><td><label for="pm-' + k + '">' + MESES_LONGOS[+k.slice(5) - 1] + '/' + k.slice(0, 4) + '</label></td><td class="n">' + nomes.length + '</td><td class="n">' + f0(M.q) + '</td><td class="n">' + f0(M.bruto) + '</td><td class="n">' + f0(M.desc) + '</td><td class="n">' + f0(M.liq) + '</td><td class="n">' + (sem ? '<span class="chip warn">' + sem + '</span>' : '0') + '</td><td>' + (S.prod[k] ? '<span class="chip warn">substitui</span>' : '') + '</td></tr>';
    }).join('');
    return '<div class="card steps"><div class="spread"><div class="step-h"><span class="no">1</span><h2>Procedimentos realizados · ' + esc(P.nome) + '</h2></div><div class="row">' + (P.sheets.length > 1 ? sel('pimp-sheet', P.sheets.map(function (s, i) { return [i, s.name]; }), P.sheet, 'data-in="psheet" aria-label="Aba"') : '') + '<button class="btn" data-act="pimp-cancel">Cancelar</button></div></div>' +
      '<div class="step-h"><span class="no">2</span><h3>Colunas do relatório</h3><span class="note">' + R.n + ' linhas reconhecidas' + (R.ign ? ' · ' + R.ign + ' linhas de total ou sem valor ignoradas' : '') + '</span></div><div class="fields">' +
      PR.CAMPOS_PROD.map(function (c) { return '<label class="f">' + c[1] + sel('pc-' + c[0], colOpts, P.cols[c[0]] == null ? '' : P.cols[c[0]], 'data-in="pcol" data-k="' + c[0] + '"') + '</label>'; }).join('') +
      (P.cols.data == null ? '<label class="f">Mês do relatório (sem coluna de data)<input class="inp" type="month" id="pimp-mes" data-in="pmesrel" value="' + esc(P.mes) + '"></label>' : '') + '</div>' +
      '<div class="step-h"><span class="no">3</span><h3>Meses a gravar</h3><span class="note">Cada mês marcado substitui os procedimentos já gravados desse mês</span></div>' +
      '<div class="tw"><table class="t"><thead><tr><th></th><th>Mês</th><th class="n">Procedimentos</th><th class="n">Atendimentos</th><th class="n">Valor de tabela</th><th class="n">Descontos</th><th class="n">Líquido</th><th class="n">Sem ficha</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="9" class="muted">Nenhum mês reconhecido. Confira as colunas de procedimento, data e valor.</td></tr>') + '</tbody></table></div>' +
      '<div class="row"><button class="btn pri" data-act="pimp-go"' + (nSel && S.canWrite ? '' : ' disabled') + '>Gravar ' + nSel + ' ' + (nSel === 1 ? 'mês' : 'meses') + '</button><span class="note">Nomes sem ficha podem ser ligados à precificação na DRE, aba Margem por procedimento.</span></div></div>';
  }
  function importarProd() {
    var P = S.ui.impP; if (!P || !S.canWrite) return;
    var ks = Object.keys(P.res.meses).filter(function (k) { return P.sel[k]; }).sort(); if (!ks.length) return;
    var E = S.erpcfg || {}, agora = iso(), seq = Promise.resolve();
    ks.forEach(function (k) {
      var doc = Object.assign({ ano: +k.slice(0, 4), mes: +k.slice(5) }, P.res.meses[k], { fonte: 'arquivo', sistema: E.erp || 'A definir', arquivo: P.nome, importadoEm: agora, por: S.uid || null });
      S.prod[k] = doc; seq = seq.then(function () { return write('producao/' + k, doc); });
    });
    seq.then(function () { toast('Procedimentos de ' + ks.length + (ks.length === 1 ? ' mês gravados.' : ' meses gravados.')); S.ui.impP = null; touch(); render(); });
  }

  /* ================= Visão geral ================= */
  function vVisao() {
    var a = ano(), ix = idxs(), dre = dadosDem('dre', a), dfc = dadosDem('dfc', a), c = cfg();
    var ixR = ix.filter(function (m) { return dre.real.has[m]; }), temR = ixR.length > 0;
    var DO = T.fechaDRE(T.somaMeses(dre.orcS, ix)), DR = T.fechaDRE(T.somaMeses(dre.real.v, ixR));
    var siO = siAte('dfc', a, ix[0], 'orc'), siR = siAte('dfc', a, ix[0], 'real');
    var FO = T.fechaDFC(T.somaMeses(dfc.orcS, ix), siO), FR = T.fechaDFC(T.somaMeses(dfc.real.v, ix.filter(function (m) { return dfc.real.has[m]; })), siR);
    var B = dre.base, nB = B.nome;
    function tile(lb, lid, fo, fr, fmtv, extra) {
      var l = T.DRE_BY[lid] || T.DFC_BY[lid] || { k: 'tot', s: 1 }, vo = fo, vr = temR ? fr : null;
      if (!B.tipo || (lid === 'sf' && B.tipo !== 'orc')) return '<div class="kpi"><div class="lb">' + lb + '</div><div class="vl">' + (vr == null ? '—' : fmtv(vr)) + '</div><div class="sb">' + (extra || (vr == null ? 'sem realizado' : esc(perLabel()))) + '</div></div>';
      var d = vr == null ? null : vr - vo, vp = d == null || !vo ? null : d / Math.abs(vo), fav = vr == null ? null : (l.k === 'leaf' || l.k === 'sum' ? l.s * d >= 0 : d >= 0);
      return '<div class="kpi ' + (vr == null ? '' : fav ? 'good' : 'bad') + '"><div class="lb">' + lb + '</div><div class="vl">' + (vr == null ? fmtv(vo) : fmtv(vr)) + '</div><div class="sb">' +
        (vr == null ? nB + ' · sem realizado' : nB + ' ' + fmtv(vo) + (vp != null ? ' <span class="chip ' + (fav ? 'good' : 'bad') + '">' + (d >= 0 ? '+' : '') + pct(vp) + '</span>' : '')) + (extra ? ' · ' + extra : '') + '</div></div>';
    }
    var mcp = temR ? (DR.rb ? DR.mc / DR.rb : 0) : (DO.rb ? DO.mc / DO.rb : 0), ebp = temR ? (DR.rb ? DR.ebitda / DR.rb : 0) : (DO.rb ? DO.ebitda / DO.rb : 0);
    var kp = '<div class="kpis azul">' + tile('Receita bruta', 'rb', DO.rb, DR.rb, R0) + tile('Margem de contribuição', 'mc', DO.mc, DR.mc, R0, pct(mcp) + ' da receita') + tile('EBITDA', 'ebitda', DO.ebitda, DR.ebitda, R0, 'margem ' + pct(ebp)) +
      tile('Resultado líquido', 'res', DO.res, DR.res, R0) + tile('Caixa operacional gerado', 'fco', FO.fco, FR.fco, R0) + tile('Saldo de caixa no fim do período', 'sf', FO.sf, FR.sf, R0) + '</div>';
    // gráficos
    var rbO = range(0, 11).map(function (m) { return T.fechaDRE(T.somaMeses(dre.orcS, [m])).rb; }), rbR = range(0, 11).map(function (m) { return dre.real.has[m] ? T.fechaDRE(T.somaMeses(dre.real.v, [m])).rb : null; });
    var ebO = range(0, 11).map(function (m) { return T.fechaDRE(T.somaMeses(dre.orcS, [m])).ebitda; }), ebR = range(0, 11).map(function (m) { return dre.real.has[m] ? T.fechaDRE(T.somaMeses(dre.real.v, [m])).ebitda : null; });
    var linhas = T.DRE_BY.rb.of.map(function (id) { return { n: T.DRE_BY[id].n, o: DO[id], r: temR ? DR[id] : null }; }).filter(function (x) { return x.o || x.r; });
    // desvios
    var desv = T.DRE_LEAVES.map(function (id) { var l = T.DRE_BY[id], o = DO[id], r = DR[id], d = r - o; return { l: l, o: o, r: r, d: d, fav: T.favoravel(l, o, r) }; })
      .filter(function (x) { return Math.abs(x.d) >= 1; }).sort(function (x, y) { return Math.abs(y.d) - Math.abs(x.d); }).slice(0, 7);
    var desvTit = B.tipo === 'orc' ? 'Maiores desvios da DRE' : B.tipo ? 'Maiores variações · ' + B.curto : 'Para onde vai o faturamento';
    if (!B.tipo) desv = T.DRE_LEAVES.filter(function (id) { return T.DRE_BY[id].s < 0 && DR[id] >= 1; }).map(function (id) { return { l: T.DRE_BY[id], r: DR[id] }; }).sort(function (x, y) { return y.r - x.r; }).slice(0, 7);
    var desvHtml = temR && !B.tipo ? '<table class="t"><thead><tr><th>Para onde foi</th><th class="n">Realizado</th><th class="n">% do faturamento</th></tr></thead><tbody>' + desv.map(function (x) {
      return '<tr><td' + (GLOSS[x.l.id] ? ' data-tip="' + esc(GLOSS[x.l.id]) + '"' : '') + '>' + esc(x.l.n) + '</td><td class="n">' + f0(x.r) + '</td><td class="n">' + (DR.rb ? pct(x.r / DR.rb) : '—') + '</td></tr>';
    }).join('') + '</tbody></table>' : temR ? '<table class="t"><thead><tr><th>Linha</th><th class="n">' + esc(nB) + '</th><th class="n">Realizado</th><th class="n">Variação</th></tr></thead><tbody>' + desv.map(function (x) {
      return '<tr><td>' + esc(x.l.n) + '</td><td class="n">' + f0(x.o) + '</td><td class="n">' + f0(x.r) + '</td><td class="n ' + (x.fav ? 'pos' : 'neg') + '">' + (x.d >= 0 ? '+' : '') + f0(x.d) + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="note">Importe o realizado para ver os desvios.</p>';
    // ponto de equilíbrio
    var base = temR ? DR : DO, nM = temR ? ixR.length : ix.length;
    var fixos = base.dop + base.dep + base.fin_desp - base.fin_rec + base.ir, mcpB = base.rb ? base.mc / base.rb : 0;
    var pe = mcpB > 0 ? fixos / mcpB / nM : null, rbMed = base.rb / nM, folga = pe ? rbMed / pe - 1 : null;
    var custos = temR ? blocoCustos(a, ix, ixR, dre, dfc, DR, FR) : '';
    // precificação
    var pr = precRows(), cnt = { sp: 0, neg: 0, meta: 0, ok: 0 }; pr.forEach(function (r) { cnt[r.st]++; });
    var porG = T.GRUPOS.map(function (g) { var xs = pr.filter(function (r) { return r.p.g === g.id && r.u.E > 0; }); var rec = sum(xs.map(function (r) { return r.u.E; })), mg = sum(xs.map(function (r) { return r.u.pix.mg; })); return { n: g.n, k: xs.length, mgp: rec ? mg / rec : null }; }).filter(function (x) { return x.k; });
    var piores = pr.filter(function (r) { return r.u.E > 0; }).sort(function (x, y) { return x.u.pix.mgp - y.u.pix.mgp; }).slice(0, 5);
    var precHtml = '<div class="row" style="margin-bottom:10px"><a class="chip bad" href="#precificacao" data-act="gost" data-v="neg">' + cnt.neg + ' com margem negativa</a><a class="chip warn" href="#precificacao" data-act="gost" data-v="meta">' + cnt.meta + ' abaixo da meta</a><a class="chip warn" href="#precificacao" data-act="gost" data-v="sp">' + cnt.sp + ' sem preço</a></div>' +
      hbarsPct(porG, c.meta) + '<h3 style="margin:14px 0 6px">Menores margens no PIX</h3><table class="t"><tbody>' + piores.map(function (r) { return '<tr class="click" data-act="gosel" data-id="' + r.p.id + '"><td class="nm"><span class="clip">' + esc(r.p.n) + '</span></td><td class="n">' + R2(r.u.E) + '</td><td class="n ' + (r.u.pix.mg < 0 ? 'neg' : '') + '">' + pct(r.u.pix.mgp) + '</td></tr>'; }).join('') + '</tbody></table>';
    return top('Desempenho da clínica', esc(perLabel() + (temR ? ' · realizado até ' + mesNome(ixR[ixR.length - 1]).toLowerCase() : ' · sem realizado importado')), anoCtl() + perCtl()) +
      '<div class="view">' + bannerEx() + kp +
      '<div class="grid g-21"><div class="card"><header><div><h2>Receita bruta mensal</h2><p>' + (B.tipo ? 'Barras claras: ' + B.curto + ' · barras azuis: realizado' : 'Realizado por mês') + '</p></div></header>' + chartBars(rbO, rbR, B.tipo ? nB : null) + '</div>' +
      '<div class="card"><header><div><h2>Ponto de equilíbrio</h2><p>' + (temR ? 'Pelo realizado do período' : 'Pelo orçado do período') + '</p></div></header><div class="stack">' +
      '<div><div class="muted" style="font-size:12px">Receita mínima por mês</div><div class="bignum">' + (pe ? R0(pe) : '—') + '</div></div>' +
      '<div class="wf"><div class="ln"><span>Receita média do período</span><span class="num">' + R0(rbMed) + '</span></div><div class="ln"><span>Custos fixos médios</span><span class="num">' + R0(fixos / nM) + '</span></div><div class="ln"><span>Margem de contribuição</span><span class="num">' + pct(mcpB) + '</span></div>' +
      '<div class="ln tot"><span>Folga sobre o equilíbrio</span><span class="num ' + (folga < 0 ? 'neg' : 'pos') + '">' + (folga == null ? '—' : pct(folga)) + '</span></div></div></div></div></div>' +
      custos +
      '<div class="grid g2"><div class="card"><header><div><h2>EBITDA mensal</h2><p>' + (B.tipo ? 'Tracejado: ' + B.curto + ' · linha cheia: realizado' : 'Resultado da operação por mês') + '</p></div></header>' + chartLines(ebO, ebR, B.tipo ? nB : null) + '</div>' +
      '<div class="card"><header><div><h2>Receita por linha de serviço</h2><p>' + esc(perLabel()) + (B.tipo ? ' · marcador: ' + B.curto : '') + '</p></div></header>' + hbars(linhas, B.tipo ? nB : null) + '</div></div>' +
      '<div class="grid g2"><div class="card"><header><div><h2>' + desvTit + '</h2><p>' + esc(perLabel()) + ', em R$</p></div><a class="btn ghost" href="#dre">Abrir DRE</a></header><div class="tw">' + desvHtml + '</div></div>' +
      '<div class="card"><header><div><h2>Precificação · pontos de atenção</h2><p>Margem média no PIX por linha · meta ' + pct(c.meta) + '</p></div><a class="btn ghost" href="#precificacao">Abrir precificação</a></header>' + precHtml + '</div></div>' +
      '</div>';
  }

  /* ================= Resumo do mês (área do cliente) ================= */
  function mesesReal() {
    return Object.keys(S.real || {}).filter(function (k) { var d = S.real[k]; return /^\d{4}-\d{2}$/.test(k) && d && d.fonte !== 'exemplo' && d.dre; }).sort();
  }
  function temCaixa(d) { return !!(d && d.dfc && Object.keys(d.dfc).some(function (k) { return Math.abs(+d.dfc[k] || 0) >= 1; })); }
  function cem(D) { // de cada R$ 100 faturados
    if (!(D.rb > 0)) return '';
    var fin = D.dep + D.fin_desp - D.fin_rec + D.ir;
    var it = [['Impostos e taxas', D.ded, 'c-imp'], ['Custos dos atendimentos', D.cmv + D.csv, 'c-ate'], ['Despesas da clínica', D.dop, 'c-des']];
    if (fin >= 1) it.push(['Juros, depreciação e IR', fin, 'c-fin']);
    var gasto = it.reduce(function (t, x) { return t + Math.max(0, x[1]); }, 0), sobra = D.rb - gasto - (fin < 1 ? fin : 0), tot = Math.max(D.rb, gasto);
    if (sobra > 0) it.push(['Sobrou', sobra, 'c-sob']);
    var seg = it.filter(function (x) { return x[1] > 0; }).map(function (x) { var w = x[1] / tot * 100; return '<span class="' + x[2] + '" style="width:' + w.toFixed(2) + '%" data-tip="' + esc(x[0] + '\n' + R0(x[1]) + ' · R$ ' + nf0.format(x[1] / D.rb * 100) + ' de cada R$ 100') + '">' + (w >= 12 ? 'R$ ' + nf0.format(x[1] / D.rb * 100) : '') + '</span>'; }).join('');
    var leg = it.filter(function (x) { return x[1] > 0; }).map(function (x) { return '<li><i class="' + x[2] + '"></i><span>' + x[0] + '</span><b>R$ ' + nf0.format(x[1] / D.rb * 100) + '</b></li>'; }).join('');
    return '<div class="rs-cem" role="img" aria-label="De cada 100 reais faturados">' + seg + '</div><ul class="rs-leg">' + leg + (sobra <= 0 ? '<li class="neg"><span>Faltaram</span><b>R$ ' + nf0.format(-sobra / D.rb * 100) + '</b></li>' : '') + '</ul>';
  }
  function vResumo() {
    var ks = mesesReal();
    if (!ks.length) return top('Resumo do mês', '') + '<div class="view"><div class="card empty"><h2>Ainda não há meses fechados</h2><p class="note">' + (visaoCliente() ? 'O resumo aparece quando a TBW lançar o primeiro mês.' : 'Importe o realizado em Conexões.') + '</p></div></div>';
    var k = S.ui.rs && ks.indexOf(S.ui.rs) >= 0 ? S.ui.rs : ks[ks.length - 1], a = +k.slice(0, 4), m = +k.slice(5) - 1;
    var d = realDoc(a, m), D = T.fechaDRE(d.dre), pa = m ? a : a - 1, pmn = m ? m - 1 : 11, dp = realDoc(pa, pmn), P = dp ? T.fechaDRE(dp.dre) : null;
    var F = temCaixa(d) ? T.fechaDFC(d.dfc, 0) : null, nomeM = MESES_LONGOS[m], nomeP = MESES_LONGOS[pmn];
    var vrb = P && P.rb ? D.rb / P.rb - 1 : null, mres = D.rb ? D.res / D.rb : null;
    // procedimentos do mês
    var prod = S.prod[k], MP = null;
    if (prod && prod.itens && (S.procs || []).length) { try { MP = PR.margensDRE([{ k: k, prod: prod, dre: d.dre }], S.procs, S.insumos || [], S.prod.depara); } catch (e) { MP = null; } }
    var rowsMP = MP ? MP.rows.slice().sort(function (x, y) { return y.mc - x.mc; }) : [], qMes = prod && prod.itens ? PR.somaItens([prod]).reduce(function (t, x) { return t + (+x.q || 0); }, 0) : 0;
    // texto
    var t1 = 'Em ' + nomeM + ' a clínica faturou <b>' + R0(D.rb) + '</b>' + (vrb == null ? '' : Math.abs(vrb) < 0.02 ? ', praticamente o mesmo que em ' + nomeP : ', ' + pct(Math.abs(vrb)) + (vrb > 0 ? ' a mais' : ' a menos') + ' que em ' + nomeP) + '.';
    var t2 = ' Depois de impostos, custos dos atendimentos e despesas da clínica, ' + (D.res >= 0 ? 'sobraram <b>' + R0(D.res) + '</b> de resultado (' + pct(mres) + ' do faturamento).' : 'faltaram <b>' + R0(-D.res) + '</b>: o mês fechou no prejuízo.');
    var saiu = F ? F.sai + F.inv + F.fin_sai + F.fin_dist : 0;
    var t3 = F ? ' No caixa entraram ' + R0(F.ent + F.fin_ent) + ' e saíram ' + R0(saiu) + (F['var'] >= 0 ? '; o mês terminou com <b>' + R0(F['var']) + ' a mais</b> no caixa' : '; o caixa <b>diminuiu ' + R0(-F['var']) + '</b>') + (F.fin_dist >= 1 ? ', já contando ' + R0(F.fin_dist) + ' de retiradas dos sócios' : '') + '.' : '';
    var topP = rowsMP.length && MP.tot.mc > 0 ? rowsMP[0] : null;
    var t4 = qMes ? ' Foram ' + f0(qMes) + ' atendimentos' + (topP ? '; ' + esc(nomeLimpo(topP.n)) + ' foi o que mais contribuiu, com ' + pct(topP.mc / MP.tot.mc) + ' da margem do mês.' : '.') : '';
    // pontos de atenção
    var pts = [];
    rowsMP.filter(function (r) { return r.mc < -300; }).forEach(function (r) {
      var p = r.id && procMap()[r.id], u = p ? T.unit(p, cfg(), insMap()) : null;
      pts.push({ s: -r.mc, t: '<b>' + esc(nomeLimpo(r.n)) + '</b> deu prejuízo de ' + R0(-r.mc) + ' em ' + nomeM + ' (' + f0(r.q) + ' atendimentos).' + (u && u.cmv > u.E ? ' Pela ficha técnica, os insumos custam ' + R2(u.cmv) + ' por atendimento e o preço é ' + R2(u.E) + '.' : '') });
    });
    if (vrb != null && vrb <= -0.1) pts.push({ s: P.rb - D.rb, t: 'O faturamento caiu <b>' + pct(-vrb) + '</b> em relação a ' + nomeP + ' (' + R0(P.rb) + ' → ' + R0(D.rb) + ').' });
    if (F && F['var'] < -1000) pts.push({ s: -F['var'], t: 'Saiu mais dinheiro do que entrou: o caixa diminuiu <b>' + R0(-F['var']) + '</b>' + (F.fin_dist >= 1 ? ', principalmente pelas retiradas de ' + R0(F.fin_dist) : '') + '.' });
    var ant = [1, 2, 3].map(function (i) { var mm = m - i, aa = a; if (mm < 0) { mm += 12; aa--; } var x = realDoc(aa, mm); return x ? T.fechaDRE(x.dre) : null; }).filter(Boolean);
    if (ant.length >= 2) T.DRE_LEAVES.filter(function (id) { return /^(do_|csv_)/.test(id); }).forEach(function (id) {
      var med = ant.reduce(function (t, x) { return t + (x[id] || 0); }, 0) / ant.length, v = D[id] || 0;
      if (v - med >= 3000 && med > 0 && v / med - 1 >= 0.3) pts.push({ s: (v - med) * 0.8, t: '<b>' + esc(T.DRE_BY[id].n) + '</b> ficou em ' + R0(v) + ', ' + pct(v / med - 1) + ' acima da média dos meses anteriores (' + R0(med) + ').' });
    });
    pts.sort(function (x, y) { return y.s - x.s; });
    var ptsHtml = pts.length ? '<ol class="rs-pts">' + pts.slice(0, 3).map(function (x) { return '<li>' + x.t + '</li>'; }).join('') + '</ol>' : '<p class="rs-ok">Nenhum ponto de atenção em ' + nomeM + ': faturamento, despesas e caixa dentro do esperado.</p>';
    // números do mês
    var stat = function (lb, vl, sb, cls) { return '<div class="ch-stat"><span>' + lb + '</span><b class="' + (cls || '') + '">' + vl + '</b><small>' + sb + '</small></div>'; };
    var vs = function (v, vp) { if (vp == null || !isFinite(vp) || !P) return 'sem mês anterior para comparar'; var x = v - vp; return (x >= 0 ? '+' : '−') + R0(Math.abs(x)).replace('R$ ', 'R$ ') + ' vs ' + nomeP; };
    var nums = '<div class="ch-stats">' + stat('Faturamento', R0(D.rb), vs(D.rb, P && P.rb)) + stat('Resultado', R0(D.res), (mres == null ? '' : pct(mres) + ' do faturamento · ') + vs(D.res, P && P.res), D.res < 0 ? 'neg' : '') +
      (F ? stat('Caixa do mês', (F['var'] >= 0 ? '+' : '−') + R0(Math.abs(F['var'])), 'entrou ' + compact(F.ent + F.fin_ent) + ' · saiu ' + compact(saiu), F['var'] < 0 ? 'neg' : '') : stat('Margem de contribuição', pct(D.rb ? D.mc / D.rb : 0), 'o que sobra das vendas para pagar a estrutura')) +
      (qMes ? stat('Atendimentos', f0(qMes), D.rb ? 'ticket médio ' + R0(D.rb / qMes) : '') : stat('Despesas da clínica', R0(D.dop), pct(D.rb ? D.dop / D.rb : 0) + ' do faturamento')) + '</div>';
    var ops = ks.slice().reverse().map(function (x) { var mm = +x.slice(5) - 1; return [x, MESES_LONGOS[mm].charAt(0).toUpperCase() + MESES_LONGOS[mm].slice(1) + ' de ' + x.slice(0, 4)]; });
    var rbA = range(0, 11).map(function (mm) { var x = realDoc(a, mm); return x ? T.fechaDRE(x.dre).rb : null; }), resA = range(0, 11).map(function (mm) { var x = realDoc(a, mm); return x ? T.fechaDRE(x.dre).res : null; });
    var titulo = nomeM.charAt(0).toUpperCase() + nomeM.slice(1) + ' de ' + a;
    return top('Resumo do mês', 'O mês da clínica em poucas linhas', sel('rs-mes', ops, k, 'data-in="rsmes" aria-label="Mês"')) +
      '<div class="view rs">' +
      '<section class="ch-hero rs-hero"><div><p class="ch-k">' + titulo + '</p><p class="rs-txt">' + t1 + t2 + t3 + t4 + '</p></div>' + nums + '</section>' +
      '<div class="grid g2"><div class="card"><header><div><h2>Pontos de atenção</h2><p>O que merece uma conversa em ' + nomeM + '</p></div></header>' + ptsHtml + '</div>' +
      '<div class="card"><header><div><h2>De cada R$ 100 faturados</h2><p>Para onde foi o dinheiro das vendas de ' + nomeM + '</p></div></header>' + cem(D) + '</div></div>' +
      '<div class="card"><header><div><h2>Faturamento e resultado em ' + a + '</h2><p>Mês a mês; passe o mouse para ver os valores</p></div></header>' + chartPar(rbA, resA, ['Faturamento', 'Resultado'], 'Faturamento e resultado por mês', null, 1100) + '</div>' +
      '<div class="rs-links"><a class="btn" href="#visao">Desempenho completo</a><a class="btn" href="#dre">DRE</a><a class="btn" href="#dfc">Fluxo de caixa</a><a class="btn" href="#custohora">Custo-hora</a></div>' +
      '</div>';
  }

  /* Desempenho · MatMed, médicos e fluxo de caixa */
  function blocoCustos(a, ix, ixR, dre, dfc, DR, FR) {
    var rb = DR.rb || 0, pctR = function (v) { return rb ? pct(v / rb) + ' da receita' : ''; }, CMV = ['cmv_med', 'cmv_imp', 'cmv_mat'];
    var ixF = ix.filter(function (m) { return dfc.real.has[m]; }), temF = ixF.length > 0 && (Math.abs(FR.ent) >= 1 || Math.abs(FR.sai) >= 1);
    var serie = function (src, ids, m) { return src.has[m] ? ids.reduce(function (t, id) { return t + (+src.v[id][m] || 0); }, 0) : null; };
    var noPer = function (m) { return ix.indexOf(m) >= 0; };
    // MatMed
    var cons = range(0, 11).map(function (m) { return noPer(m) ? serie(dre.real, CMV, m) : null; }), comp = range(0, 11).map(function (m) { return noPer(m) ? serie(dfc.real, ['sai_forn'], m) : null; });
    var porConsumo = ixR.some(function (m) { var d = realDoc(a, m); return d && d.cmvFonte === 'consumo'; });
    var top = {}; ixR.forEach(function (m) { var d = realDoc(a, m); if (!d || d.cmvFonte !== 'consumo' || !d.det || !d.det.dre) return; CMV.forEach(function (l) { var o = d.det.dre[l] || {}; Object.keys(o).forEach(function (n) { top[n] = (top[n] || 0) + (+o[n] || 0); }); }); });
    var topL = Object.keys(top).map(function (n) { return [n, top[n]]; }).filter(function (x) { return x[1] > 0; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 5);
    var cobre = DR.cmv > 0 && temF ? FR.sai_forn / DR.cmv : null;
    var linha = function (n, v, sub) { return '<div class="ln"><span>' + n + (sub ? '<small>' + sub + '</small>' : '') + '</span><span class="num">' + R0(v) + '</span></div>'; };
    var matmed = '<div class="card"><header><div><h2>Medicamentos e materiais (MatMed)</h2><p>Quanto os atendimentos consumiram e quanto foi pago aos fornecedores</p></div></header>' +
      '<div class="cx-big"><b>' + R0(DR.cmv) + '</b><span>' + (porConsumo ? 'consumidos nos atendimentos' : 'de medicamentos e materiais na DRE') + ' · ' + pctR(DR.cmv) + '</span></div>' +
      '<div class="wf">' + linha('Medicamentos e ativos', DR.cmv_med) + linha('Implantes, kits e dispositivos', DR.cmv_imp) + linha('Materiais e descartáveis', DR.cmv_mat) +
      (temF ? '<div class="ln tot"><span>Pago a fornecedores no período<small>saída de caixa</small></span><span class="num">' + R0(FR.sai_forn) + '</span></div>' : '') + '</div>' +
      chartPar(cons, comp, ['Consumido', 'Pago a fornecedores'], 'Medicamentos e materiais por mês: consumido e pago') +
      (topL.length ? '<h3 class="cx-h3">Quem mais consome</h3><div class="wf">' + topL.map(function (x) { return linha(esc(nomeLimpo(x[0], 46)), x[1]); }).join('') + '</div>' : '') +
      (porConsumo ? '<p class="note">Consumo = procedimentos realizados × ficha técnica da precificação. O pago a fornecedores é o que saiu do caixa no período.' + (!visaoCliente() && cobre != null && cobre < 0.5 ? ' <b>Atenção TBW:</b> as compras pagas cobrem só ' + pct(cobre) + ' do consumo; confira se parte das compras está em outra categoria do ERP.' : '') + '</p>' : '') + '</div>';
    // Médicos
    var hon = range(0, 11).map(function (m) { return noPer(m) ? serie(dre.real, ['csv_hon'], m) : null; }), pro = range(0, 11).map(function (m) { return noPer(m) ? serie(dre.real, ['do_pro'], m) : null; }), dist = range(0, 11).map(function (m) { return noPer(m) ? serie(dfc.real, ['fin_dist'], m) : null; });
    var tHon = DR.csv_hon || 0, tPro = DR.do_pro || 0, tDist = temF ? FR.fin_dist || 0 : 0, tot = tHon + tPro + tDist;
    var ref = 0, refLiq = 0; ixR.forEach(function (m) { var d = prodDoc(a, m); if (!d || !d.itens) return; var its = PR.somaItens([d]), R = PR.resolve(its.map(function (x) { return x.n; }), S.prod.depara, S.procs || []), pm = procMap(); its.forEach(function (it) { var p = R[it.n] && pm[R[it.n].id]; if (p) { ref += (+it.liq || 0) * (+p.h || 0); refLiq += +it.liq || 0; } }); });
    var medicos = '<div class="card"><header><div><h2>Médicos: honorários, pró-labore e retiradas</h2><p>O que foi pago aos médicos e sócios no período</p></div></header>' +
      '<div class="cx-big"><b>' + R0(tot) + '</b><span>' + pctR(tot) + '</span></div>' +
      '<div class="wf">' + linha('Honorários médicos', tHon, 'custo dos atendimentos (DRE)') + linha('Pró-labore', tPro, 'despesa da clínica (DRE)') + (temF ? linha('Retiradas e distribuição de lucros', tDist, 'saída de caixa') : '') + '</div>' +
      chartPilha([{ n: 'Honorários', cls: 's-1', v: hon }, { n: 'Pró-labore', cls: 's-2', v: pro }, { n: 'Retiradas', cls: 's-3', v: dist }], 'Pagamentos aos médicos e sócios por mês') +
      (ref > 0 ? '<p class="note">Pela precificação, o honorário dos procedimentos realizados no período seria ' + R0(ref) + ' (' + pct(refLiq ? ref / refLiq : 0) + ' do valor realizado). ' + (tHon < ref * 0.5 ? 'Como o honorário não aparece como custo na DRE, o médico é pago pelas retiradas e pelo pró-labore.' : '') + '</p>' : '') + '</div>';
    // Fluxo de caixa
    if (!temF) return '<div class="grid g2">' + matmed + medicos + '</div>';
    var st = [['Recebimentos', FR.ent, 'tot'], ['Fornecedores MatMed', -FR.sai_forn], ['Honorários médicos', -FR.sai_hon], ['Laboratórios e serviços', -FR.sai_terc], ['Taxas de cartão', -FR.sai_tx], ['Impostos', -FR.sai_imp], ['Pessoal e pró-labore', -FR.sai_pes], ['Despesas da clínica', -FR.sai_desp], ['Juros e tarifas', -FR.sai_fin]]
      .filter(function (x) { return x[2] || Math.abs(x[1]) >= 1; });
    st.push(['Caixa da operação', FR.fco, 'tot']);
    if (Math.abs(FR.inv) >= 1) st.push(['Investimentos', -FR.inv]);
    if (Math.abs(FR.fin_dist) >= 1) st.push(['Retiradas dos sócios', -FR.fin_dist]);
    if (Math.abs(FR.fin_ent - FR.fin_sai) >= 1) st.push(['Empréstimos', FR.fin_ent - FR.fin_sai]);
    st.push(['Sobrou no caixa', FR['var'], 'res']);
    var ent = range(0, 11).map(function (m) { return noPer(m) ? serie(dfc.real, ['ent_rec', 'ent_fin', 'ent_out', 'fin_ent'], m) : null; });
    var sai = range(0, 11).map(function (m) { return noPer(m) ? serie(dfc.real, ['sai_forn', 'sai_hon', 'sai_terc', 'sai_tx', 'sai_imp', 'sai_pes', 'sai_desp', 'sai_fin', 'inv_cap', 'fin_sai', 'fin_dist'], m) : null; });
    var mini = function (lb, v, cls) { return '<div><span>' + lb + '</span><b class="' + (cls || '') + '">' + R0(v) + '</b></div>'; };
    var fluxo = '<div class="card"><header><div><h2>Fluxo de caixa: para onde foi o dinheiro</h2><p>' + esc(perLabel()) + ' · tudo o que entrou e saiu do caixa, pela data do pagamento</p></div><a class="btn ghost" href="#dfc">Abrir fluxo de caixa</a></header>' +
      '<div class="cx-mini">' + mini('Entrou', FR.ent + FR.fin_ent) + mini('Saiu na operação', FR.sai) + mini('Investimentos', FR.inv) + mini('Retiradas', FR.fin_dist) + mini('Sobrou no caixa', FR['var'], FR['var'] < 0 ? 'neg' : 'pos') + '</div>' +
      cascata(st, FR.ent, 'Fluxo de caixa do período, dos recebimentos ao que sobrou', 'dos recebimentos', 1100) +
      '<h3 class="cx-h3">Entradas e saídas por mês</h3>' + chartPar(ent, sai, ['Entradas', 'Saídas'], 'Entradas e saídas de caixa por mês', 'Sobrou', 1100) + '</div>';
    return '<div class="grid g2">' + matmed + medicos + '</div>' + fluxo;
  }

  /* ================= Gráficos (SVG) ================= */
  function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))); var ms = [1, 2, 2.5, 5, 10]; for (var i = 0; i < ms.length; i++) if (ms[i] * p >= v) return ms[i] * p; return 10 * p; }
  function chartBars(orc, real, nomeB) {
    if (nomeB === undefined) nomeB = 'Orçado';
    var W = 640, H = 230, L = 64, Rm = 8, Tp = 10, B = 24, iw = W - L - Rm, ih = H - Tp - B;
    var mx = niceMax(Math.max.apply(null, orc.concat(real.filter(ok)).concat([1])));
    function y(v) { return Tp + ih - Math.max(0, v) / mx * ih; }
    var g = '<g class="grid">' + [0, 0.25, 0.5, 0.75, 1].map(function (f) { var v = mx * f; return '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + '</text>'; }).join('') + '</g>';
    var bw = iw / 12, bars = '';
    for (var m = 0; m < 12; m++) {
      var x0 = L + m * bw, o = orc[m] || 0, r = real[m];
      if (nomeB) bars += '<rect class="b-orc" x="' + (x0 + bw * 0.12) + '" y="' + y(o) + '" width="' + (bw * 0.76) + '" height="' + (Tp + ih - y(o)) + '" rx="2"/>';
      if (ok(r)) bars += '<rect class="b-real" x="' + (x0 + (nomeB ? bw * 0.3 : bw * 0.2)) + '" y="' + y(r) + '" width="' + (bw * (nomeB ? 0.4 : 0.6)) + '" height="' + (Tp + ih - y(r)) + '" rx="2"/>';
      bars += '<text x="' + (x0 + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + mesNome(m) + '</text>';
      bars += '<rect class="hit" x="' + x0 + '" y="' + Tp + '" width="' + bw + '" height="' + ih + '" data-tip="' + esc(mesNome(m) + (nomeB ? '\n' + nomeB + ' ' + R0(o) : '') + '\nRealizado ' + (ok(r) ? R0(r) + (nomeB && o ? '\nVariação  ' + pct((r - o) / o) : '') : '—')) + '"/>';
    }
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Receita bruta mensal">' + g + bars + '</svg>';
  }
  function chartPar(a, b, nomes, aria, saldo, W) { // duas séries lado a lado por mês (null = sem dado)
    W = W || 640; var H = 214, L = 60, Rm = 8, Tp = saldo ? 22 : 12, B = 24, iw = W - L - Rm, ih = H - Tp - B;
    var mx = niceMax(Math.max.apply(null, a.concat(b).filter(ok).concat([1])));
    function y(v) { return Tp + ih - Math.max(0, v) / mx * ih; }
    var g = '<g class="grid">' + [0, 0.5, 1].map(function (f) { var v = mx * f; return '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + '</text>'; }).join('') + '</g>';
    var bw = iw / 12, s = '';
    for (var m = 0; m < 12; m++) {
      var x0 = L + m * bw, w = bw * 0.32, va = a[m], vb = b[m];
      if (ok(va)) s += '<rect class="p-a" x="' + (x0 + bw * 0.16) + '" y="' + y(va) + '" width="' + w + '" height="' + (Tp + ih - y(va)) + '" rx="2"/>';
      if (ok(vb)) s += '<rect class="p-b" x="' + (x0 + bw * 0.16 + w + 2) + '" y="' + y(vb) + '" width="' + w + '" height="' + (Tp + ih - y(vb)) + '" rx="2"/>';
      if (saldo && ok(va) && ok(vb)) { var d = va - vb; s += '<text class="' + (d >= 0 ? 'p-pos' : 'p-neg') + '" x="' + (x0 + bw / 2) + '" y="' + (Math.min(y(va), y(vb)) - 6) + '" text-anchor="middle">' + (d >= 0 ? '+' : '') + compact(d).replace('R$ ', '') + '</text>'; }
      s += '<text x="' + (x0 + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + mesNome(m) + '</text>';
      if (ok(va) || ok(vb)) s += '<rect class="hit" x="' + x0 + '" y="' + Tp + '" width="' + bw + '" height="' + ih + '" data-tip="' + esc(mesNome(m) + '\n' + nomes[0] + ' ' + R0(va) + '\n' + nomes[1] + ' ' + R0(vb) + (saldo && ok(va) && ok(vb) ? '\n' + saldo + ' ' + R0(va - vb) : '')) + '"/>';
    }
    return '<div class="leg-p"><span><i class="p-a"></i>' + nomes[0] + '</span><span><i class="p-b"></i>' + nomes[1] + '</span></div><svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(aria) + '">' + g + s + '</svg>';
  }
  function chartPilha(series, aria) { // barras empilhadas por mês; series [{n, cls, v:[12]}]
    var W = 640, H = 214, L = 60, Rm = 8, Tp = 12, B = 24, iw = W - L - Rm, ih = H - Tp - B;
    var tot = range(0, 11).map(function (m) { return series.reduce(function (t, x) { return t + Math.max(0, +x.v[m] || 0); }, 0); });
    var mx = niceMax(Math.max.apply(null, tot.concat([1])));
    function y(v) { return Tp + ih - v / mx * ih; }
    var g = '<g class="grid">' + [0, 0.5, 1].map(function (f) { var v = mx * f; return '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + '</text>'; }).join('') + '</g>';
    var bw = iw / 12, s = '';
    for (var m = 0; m < 12; m++) {
      var x0 = L + m * bw + bw * 0.2, w = bw * 0.6, acc = 0, tip = mesNome(m);
      series.forEach(function (x) { var v = Math.max(0, +x.v[m] || 0); if (!v) return; var h = v / mx * ih; s += '<rect class="' + x.cls + '" x="' + x0 + '" y="' + (y(acc) - h + (acc ? 1 : 0)) + '" width="' + w + '" height="' + Math.max(1, h - (acc ? 2 : 0)) + '" rx="2"/>'; acc += v; tip += '\n' + x.n + ' ' + R0(v); });
      s += '<text x="' + (x0 + w / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + mesNome(m) + '</text>';
      if (tot[m]) s += '<rect class="hit" x="' + (L + m * bw) + '" y="' + Tp + '" width="' + bw + '" height="' + ih + '" data-tip="' + esc(tip + '\nTotal ' + R0(tot[m])) + '"/>';
    }
    return '<div class="leg-p">' + series.map(function (x) { return '<span><i class="' + x.cls + '"></i>' + esc(x.n) + '</span>'; }).join('') + '</div><svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(aria) + '">' + g + s + '</svg>';
  }
  function chartLines(orc, real, nomeB) {
    if (nomeB === undefined) nomeB = 'Orçado';
    if (!nomeB) orc = real.map(function (v) { return ok(v) ? v : 0; });
    var W = 640, H = 220, L = 64, Rm = 12, Tp = 12, B = 24, iw = W - L - Rm, ih = H - Tp - B;
    var vals = orc.concat(real.filter(ok)), mx = Math.max.apply(null, vals.concat([0])), mn = Math.min.apply(null, vals.concat([0]));
    var span = niceMax(Math.max(mx - mn, 1)), step = span / 4, lo = Math.floor(mn / step) * step, hi = lo + span; if (hi < mx) hi = lo + span * 1.25;
    function y(v) { return Tp + ih - (v - lo) / (hi - lo) * ih; }
    function x(m) { return L + (m + 0.5) * iw / 12; }
    var ticks = ''; for (var v = lo; v <= hi + 1e-6; v += (hi - lo) / 4) ticks += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + '</text>';
    var pO = orc.map(function (v, m) { return (m ? 'L' : 'M') + x(m) + ' ' + y(v); }).join('');
    var pts = real.map(function (v, m) { return ok(v) ? [x(m), y(v), v, m] : null; }).filter(Boolean);
    var pR = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join('');
    var area = pts.length > 1 ? '<path class="a-real" d="' + pR + 'L' + pts[pts.length - 1][0] + ' ' + y(Math.max(lo, 0)) + 'L' + pts[0][0] + ' ' + y(Math.max(lo, 0)) + 'Z"/>' : '';
    var dots = pts.map(function (p, i) { return '<circle class="d-real" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (i === pts.length - 1 ? 4.5 : 3) + '"/>'; }).join('');
    var hits = range(0, 11).map(function (m) { return '<rect class="hit" x="' + (L + m * iw / 12) + '" y="' + Tp + '" width="' + (iw / 12) + '" height="' + ih + '" data-tip="' + esc(mesNome(m) + (nomeB ? '\n' + nomeB + ' ' + R0(orc[m]) : '') + '\nRealizado ' + (ok(real[m]) ? R0(real[m]) : '—')) + '"/>'; }).join('');
    var labels = range(0, 11).map(function (m) { return '<text x="' + x(m) + '" y="' + (H - 6) + '" text-anchor="middle">' + mesNome(m) + '</text>'; }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="EBITDA mensal, orçado e realizado"><g class="grid">' + ticks + '</g>' + (lo < 0 ? '<line class="zero" x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>' : '') + area + (nomeB ? '<path class="l-orc" d="' + pO + '"/>' : '') + '<path class="l-real" d="' + pR + '"/>' + dots + labels + hits + '</svg>';
  }
  function hbars(rows, nomeB) {
    if (nomeB === undefined) nomeB = 'Orçado';
    if (!nomeB) rows = rows.map(function (r) { return Object.assign({}, r, { o: 0 }); });
    if (!rows.length) return '<p class="note">Sem receita no período.</p>';
    var W = 640, rh = 30, L = 190, Rm = 80, H = rows.length * rh + 8, iw = W - L - Rm;
    var mx = niceMax(Math.max.apply(null, rows.map(function (r) { return Math.max(r.o || 0, r.r || 0); }).concat([1])));
    var s = rows.map(function (r, i) {
      var yy = i * rh + 4, wr = ok(r.r) ? Math.max(0, r.r) / mx * iw : 0, xo = L + Math.max(0, r.o || 0) / mx * iw, semO = !nomeB;
      return '<text x="' + (L - 10) + '" y="' + (yy + 17) + '" text-anchor="end">' + esc(r.n) + '</text>' + (semO ? '' : '<rect class="b-orc" x="' + L + '" y="' + (yy + 6) + '" width="' + Math.max(0, (r.o || 0) / mx * iw) + '" height="16" rx="3"/>') +
        (ok(r.r) ? '<rect class="b-real" x="' + L + '" y="' + (yy + (semO ? 7 : 9)) + '" width="' + wr + '" height="' + (semO ? 14 : 10) + '" rx="3"/>' : '') + (semO ? '' : '<line class="mk-orc" x1="' + xo + '" x2="' + xo + '" y1="' + (yy + 3) + '" y2="' + (yy + 25) + '"/>') +
        '<text class="lbl-strong" x="' + (L + iw + 8) + '" y="' + (yy + 17) + '">' + compact(ok(r.r) ? r.r : r.o) + '</text><rect class="hit" x="0" y="' + yy + '" width="' + W + '" height="' + rh + '" data-tip="' + esc(r.n + (semO ? '' : '\n' + nomeB + ' ' + R0(r.o)) + '\nRealizado ' + (ok(r.r) ? R0(r.r) : '—')) + '"/>';
    }).join('');
    return '<svg class="chart hb" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Receita por linha de serviço">' + s + '</svg>';
  }
  function hbarsPct(rows, meta) {
    var W = 640, rh = 26, L = 190, Rm = 60, H = rows.length * rh + 22, iw = W - L - Rm, mx = 1;
    var xm = L + meta * iw;
    var s = rows.map(function (r, i) {
      var yy = i * rh + 4, v = Math.max(0, r.mgp || 0);
      return '<text x="' + (L - 10) + '" y="' + (yy + 15) + '" text-anchor="end">' + esc(r.n) + '</text><rect class="b-orc" x="' + L + '" y="' + (yy + 4) + '" width="' + iw + '" height="14" rx="3"/><rect class="b-real' + ((r.mgp || 0) < meta ? ' neg' : '') + '" x="' + L + '" y="' + (yy + 4) + '" width="' + (v / mx * iw) + '" height="14" rx="3"/>' +
        '<text class="lbl-strong" x="' + (L + iw + 8) + '" y="' + (yy + 15) + '">' + pct(r.mgp) + '</text><rect class="hit" x="0" y="' + yy + '" width="' + W + '" height="' + rh + '" data-tip="' + esc(r.n + '\n' + r.k + ' procedimentos com preço\nMargem média no PIX ' + pct(r.mgp)) + '"/>';
    }).join('');
    return '<svg class="chart hb" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Margem média por linha">' + s + '<line class="mk-orc" x1="' + xm + '" x2="' + xm + '" y1="0" y2="' + (H - 16) + '"/><text x="' + xm + '" y="' + (H - 3) + '" text-anchor="middle">meta ' + pct(meta) + '</text></svg>';
  }

  /* ================= Integração ERP ================= */
  var DESTINOS = (function () {
    var o = [['', 'Escolha o destino…']];
    T.DRE.filter(function (l) { return l.k === 'leaf'; }).forEach(function (l) { o.push([l.id, 'DRE · ' + l.n]); });
    ['inv_cap', 'fin_ent', 'fin_sai', 'fin_dist'].forEach(function (id) { o.push([id, 'Só caixa · ' + T.DFC_BY[id].n]); });
    o.push(['ign', 'Ignorar (transferências, aplicações)']);
    return o;
  })();
  var CAMPOS = [
    ['comp', 'Data de competência', /compet/],
    ['venc', 'Data de vencimento', /venc/],
    ['pag', 'Data de pagamento / recebimento', /pagamento|pago em|baixa|quitac|data.*receb|liquida|data do pag/],
    ['cat', 'Categoria (plano de contas)', /categoria|plano de conta|conta gerencial|classifica/],
    ['desc', 'Descrição', /descri|historico|observ/],
    ['cli', 'Cliente / paciente', /cliente|paciente|fornecedor|favorecido/],
    ['val', 'Valor', /^valor|valor \(r\$\)|montante|^total/],
    ['tipo', 'Tipo (receita / despesa)', /^tipo|natureza|operac|entrada.*saida|receita.*despesa/],
    ['sit', 'Situação', /situac|status/]
  ];
  var SIST = {
    erp: ['A definir', 'Support Clinic', 'Amigo', 'Planilha própria', 'Conta Azul', 'Omie', 'Klingo', 'Bling', 'Outro'],
    banco: ['A definir', 'Sicoob', 'Sicredi', 'Itaú', 'Bradesco', 'Banco do Brasil', 'Caixa', 'Santander', 'Inter', 'Outro'],
    cartao: ['A definir', 'InfinitePay', 'Stone', 'Cielo', 'Rede', 'PagBank', 'Getnet', 'Mercado Pago', 'SumUp', 'Outro']
  };
  var COMO = {
    erp: 'Exporte do financeiro do ERP o relatório de contas pagas e recebidas (Excel ou CSV) com competência, pagamento, categoria e valor.',
    banco: 'Exporte o extrato da conta em OFX (preferível) ou Excel. Só os dias cobertos pelo arquivo são substituídos.',
    cartao: 'Exporte o relatório de vendas do mês completo (CSV ou Excel) com valor bruto, taxa, líquido e forma de pagamento.',
    prod: 'Exporte o relatório de procedimentos realizados (Excel ou CSV) com data, procedimento, quantidade e valor. Pode ter vários meses.'
  };
  function opts(l) { return l.map(function (x) { return [x, x]; }); }
  function fmtDia(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
  function barra(fn) { var a = ano(); return '<div class="mesbar">' + range(0, 11).map(function (m) { var r = fn(ym(a, m)); return '<span class="' + (r ? r[0] : '') + '" title="' + esc(r ? r[1] : 'Sem dados') + '">' + mesNome(m) + '</span>'; }).join('') + '</div>'; }
  function ultImport(col) {
    var o = col === 'banco' ? S.banco : col === 'cartao' ? S.cartao : col === 'producao' ? prodDocs() : S.real, best = null;
    Object.keys(o).forEach(function (k) {
      var d = o[k], cand = col === 'banco' ? Object.keys(d.contas || {}).map(function (c) { return d.contas[c]; }) : [d];
      cand.forEach(function (x) { if (x && x.importadoEm && (col !== 'realizado' || x.fonte === 'erp') && (!best || x.importadoEm > best.importadoEm)) best = x; });
    });
    return best;
  }
  function quando(x) { return x ? esc(x.fonte === 'openfinance' ? 'Open Finance' : (x.arquivo || '')) + ' · ' + new Date(x.importadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nenhuma ainda'; }
  function contasBanco() { // última foto de cada conta
    var o = {};
    Object.keys(S.banco).sort().forEach(function (k) {
      var cs = S.banco[k].contas || {};
      Object.keys(cs).forEach(function (c) { var x = cs[c]; o[c] = o[c] || {}; o[c].nome = x.nome; o[c].conta = x.conta; o[c].fonte = x.fonte; if (x.saldo) o[c].saldo = x.saldo; });
    });
    return o;
  }
  function fonteCard(tipo, rot, campo, bar, ult, extra, fileId, accept) {
    return '<div class="card fonte"><header><div><span class="eyebrow">' + rot + '</span>' + campo + '</div></header>' + bar +
      '<p class="note">Última importação: ' + quando(ult) + '</p>' + (extra || '') +
      (S.canWrite ? '<label class="drop sm" data-drop="' + tipo + '" for="' + fileId + '"><b>Importar arquivo</b><span class="note">' + COMO[tipo] + '</span></label><input type="file" id="' + fileId + '" accept="' + accept + '" hidden data-in="' + fileId + '">' : '<p class="note">' + COMO[tipo] + '</p>') + '</div>';
  }
  function vErp() {
    var I = S.ui.imp, E = S.erpcfg || {};
    var barE = barra(function (k) { var d = S.real[k]; return d ? [d.fonte === 'exemplo' ? 'ex' : 'erp', (d.fonte === 'exemplo' ? 'Exemplo' : 'ERP') + ' · ' + (d.arquivo || '') + ' · ' + (d.linhas || 0) + ' lançamentos'] : null; });
    var barB = barra(function (k) { var d = S.banco[k], cs = d && d.contas ? Object.keys(d.contas) : []; return cs.length ? ['erp', cs.map(function (c) { return d.contas[c].nome + ': ' + d.contas[c].n + ' lançamentos'; }).join(' · ')] : null; });
    var barC = barra(function (k) { var d = S.cartao[k]; return d ? ['erp', d.n + ' vendas · ' + R0(d.bruto)] : null; });
    var barP = barra(function (k) { var d = S.prod[k]; return d && /^\d{4}-\d{2}$/.test(k) ? ['erp', Object.keys(d.itens || {}).length + ' procedimentos · ' + f0(d.q) + ' atendimentos · ' + R0(d.liq)] : null; });
    var cts = contasBanco(), ctsHtml = Object.keys(cts).map(function (c) {
      var x = cts[c];
      return '<div class="spread conta"><span>' + esc(x.nome) + (x.conta ? ' · ' + esc(x.conta) : '') + (x.fonte === 'openfinance' ? ' <span class="chip info">Open Finance</span>' : '') + '</span>' + (x.saldo ? '<b>' + R2(x.saldo.valor) + ' <small class="muted">em ' + fmtDia(x.saldo.data) + '</small></b>' : '') + '</div>';
    }).join('');
    var limpa = temExemplo() && Object.keys(S.real).some(function (k) { return S.real[k].fonte === 'exemplo'; }) ? '<button class="btn sm danger" data-act="erp-limpa"' + dis() + '>Remover realizado de exemplo</button>' : '';
    var html = top('Conexões da clínica', 'ERP, banco e maquininha alimentam o realizado, o fluxo de caixa e a conciliação', anoCtl()) + '<div class="view">' + roBanner() +
      '<div class="grid g2 fontes">' +
      fonteCard('erp', 'ERP · gestão da clínica', '<label class="f">Sistema' + sel('erp-nome', opts(SIST.erp), E.erp || 'A definir', 'data-in="erpnome"' + dis()) + '</label>', barE, ultImport('realizado'), limpa, 'erp-file', '.xlsx,.xls,.csv,.txt') +
      fonteCard('banco', 'Banco · extrato', '<label class="f">Banco' + sel('banco-nome', opts(SIST.banco), E.banco || 'A definir', 'data-in="bconome"' + dis()) + '</label>', barB, ultImport('banco'), ctsHtml ? '<div class="contas">' + ctsHtml + '</div>' : '', 'banco-file', '.ofx,.xlsx,.xls,.csv,.txt') +
      fonteCard('cartao', 'Maquininha · vendas', '<label class="f">Maquininha' + sel('cartao-nome', opts(SIST.cartao), E.cartao || 'A definir', 'data-in="cartnome"' + dis()) + '</label>', barC, ultImport('cartao'), '', 'cartao-file', '.xlsx,.xls,.csv,.txt') +
      fonteCard('prod', 'Procedimentos realizados · produção', '<p class="note" style="margin:4px 0 0">Relatório do ' + esc(E.erp && E.erp !== 'A definir' ? E.erp : 'ERP') + ' com o que foi feito em cada mês. Alimenta a margem por procedimento na DRE.</p>', barP, ultImport('producao'), '', 'prod-file', '.xlsx,.xls,.csv,.txt') +
      '</div>' + (S.ui.impB ? bancoSteps() : '') + (S.ui.impC ? cartaoSteps() : '') + (S.ui.impP ? prodSteps() : '');
    if (!I) {
      html += ofCard() + deparaCard();
      html += '<p class="note">O ERP gera a DRE (competência) e o fluxo de caixa (pagamento). O extrato do banco e o relatório da maquininha não alteram esses números: eles conferem o caixa e as taxas na tela Conciliação.</p>';
      return html + '</div>';
    }
    // passo 2: colunas
    var hdr = I.aoa[I.hr] || [];
    var colOpts = [['', '— não usar —']].concat(hdr.map(function (h, i) { return [i, (h == null || h === '' ? 'Coluna ' + (i + 1) : String(h))]; }));
    var campos = CAMPOS.map(function (c) { return '<label class="f">' + c[1] + sel('ic-' + c[0], colOpts, I.cols[c[0]] == null ? '' : I.cols[c[0]], 'data-in="icol" data-k="' + c[0] + '"') + '</label>'; }).join('');
    var prev = I.aoa.slice(I.hr + 1, I.hr + 7).map(function (r) { return '<tr>' + hdr.map(function (_, i) { var v = r[i]; return '<td>' + esc(v instanceof Date ? v.toLocaleDateString('pt-BR') : v == null ? '' : v) + '</td>'; }).join('') + '</tr>'; }).join('');
    var R = I.res || { cats: {}, meses: {}, n: 0, ign: 0 };
    var catRows = Object.keys(R.cats).sort(function (x, y) { return Math.abs(R.cats[y].t) - Math.abs(R.cats[x].t); }).map(function (k, i) {
      var c = R.cats[k], dest = I.dest[k] || '';
      return '<tr><td class="nm">' + esc(k) + '</td><td class="n">' + c.n + '</td><td class="n ' + (c.t < 0 ? 'neg' : '') + '">' + f0(c.t) + '</td><td>' + sel('dp-' + i, DESTINOS, dest, 'data-in="idest" data-cat="' + esc(k) + '"') + '</td><td>' + (S.depara[k] ? '<span class="chip info">salvo</span>' : '<span class="chip warn">sugestão</span>') + '</td></tr>';
    }).join('');
    var ms = Object.keys(R.meses).sort();
    var mesRows = ms.map(function (k) {
      var M = R.meses[k], ex = S.real[k], D = T.fechaDRE(M.dre), F = T.fechaDFC(M.dfc, 0);
      var PM = I.prod && I.prod.ok ? I.prod.meses[k] : null, propria = S.prod[k] && S.prod[k].fonte !== 'erp-receitas';
      return '<tr><td><input type="checkbox" id="im-' + k + '" data-in="imes" data-k="' + k + '"' + (I.sel[k] ? ' checked' : '') + '></td><td><label for="im-' + k + '">' + MESES_LONGOS[+k.slice(5) - 1] + '/' + k.slice(0, 4) + '</label></td><td class="n">' + M.n + '</td><td class="n">' + f0(D.rb) + '</td><td class="n">' + f0(D.ebitda) + '</td><td class="n">' + f0(F['var']) + '</td>' +
        (I.prod && I.prod.ok ? '<td class="n">' + (propria ? '<span class="muted" title="O mês já tem relatório de procedimentos próprio">mantém relatório</span>' : PM ? f0(PM.q) : '—') + '</td>' : '') + '<td>' + (ex ? '<span class="chip ' + (ex.fonte === 'exemplo' ? 'warn' : 'info') + '">substitui ' + (ex.fonte === 'exemplo' ? 'exemplo' : 'importação anterior') + '</span>' : '') + '</td></tr>';
    }).join('');
    var nSel = ms.filter(function (k) { return I.sel[k]; }).length, semDest = Object.keys(R.cats).filter(function (k) { return !I.dest[k]; }).length;
    html += '<div class="card steps"><div class="spread"><div class="step-h"><span class="no">1</span><h2>' + esc(I.nome) + '</h2></div><div class="row">' + (I.sheets.length > 1 ? sel('imp-sheet', I.sheets.map(function (s, i) { return [i, s.name]; }), I.sheet, 'data-in="isheet" aria-label="Aba"') : '') + '<button class="btn" data-act="imp-cancel">Cancelar</button></div></div>' +
      '<div class="step-h"><span class="no">2</span><h3>Colunas reconhecidas</h3><span class="note">' + R.n + ' lançamentos válidos' + (R.ign ? ' · ' + R.ign + ' linhas sem valor ou data ignoradas' : '') + '</span></div><div class="fields">' + campos + '</div>' +
      '<details><summary class="note">Ver as primeiras linhas do arquivo</summary><div class="tw" style="margin-top:8px"><table class="t"><thead><tr>' + hdr.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' + prev + '</tbody></table></div></details>' +
      '<div class="step-h"><span class="no">3</span><h3>De-para das categorias do ERP</h3><span class="note">' + (semDest ? semDest + ' categoria(s) sem destino ficam fora da importação' : 'Todas as categorias têm destino') + '</span></div>' +
      '<div class="tw max" data-keep="dp"><table class="t"><thead><tr><th>Categoria no ERP</th><th class="n">Lançamentos</th><th class="n">Total (R$)</th><th>Destino na DRE / caixa</th><th></th></tr></thead><tbody>' + (catRows || '<tr><td colspan="5" class="muted">Indique a coluna de categoria e a de valor.</td></tr>') + '</tbody></table></div>' +
      '<div class="step-h"><span class="no">4</span><h3>Meses a importar</h3><span class="note">Cada mês marcado substitui o realizado já gravado</span></div>' +
      '<div class="tw"><table class="t"><thead><tr><th></th><th>Mês</th><th class="n">Lançamentos</th><th class="n">Receita bruta</th><th class="n">EBITDA</th><th class="n">Variação de caixa</th>' + (I.prod && I.prod.ok ? '<th class="n">Atendimentos</th>' : '') + '<th></th></tr></thead><tbody>' + (mesRows || '<tr><td colspan="8" class="muted">Nenhum mês reconhecido. Confira as colunas de data.</td></tr>') + '</tbody></table></div>' +
      (I.prod && I.prod.ok ? '<p class="note">As receitas deste arquivo trazem o nome do procedimento (' + pct(I.prod.casou) + ' da receita casa com a precificação). A importação também grava os procedimentos realizados de cada mês marcado: o CMV da DRE sai pelo consumo e a margem por procedimento fica disponível. Meses que já têm relatório de procedimentos próprio não são alterados.</p>' : '') +
      '<div class="row"><button class="btn pri" data-act="imp-go"' + (nSel && S.canWrite ? '' : ' disabled') + '>Importar ' + nSel + ' ' + (nSel === 1 ? 'mês' : 'meses') + '</button><span class="note">O de-para usado nesta importação fica salvo para as próximas.</span></div></div>';
    return html + ofCard() + '</div>';
  }
  function deparaCard() {
    var ks = Object.keys(S.depara || {}).sort(function (x, y) { return x.localeCompare(y, 'pt-BR'); });
    if (!ks.length) return '';
    var rows = ks.map(function (k, i) { return '<tr><td class="nm">' + esc(k) + '</td><td>' + sel('dps-' + i, DESTINOS, S.depara[k], 'data-in="dpsave" data-cat="' + esc(k) + '"' + dis()) + '</td></tr>'; }).join('');
    return '<div class="card"><header><div><h2>De-para salvo</h2><p>' + ks.length + ' categorias do ERP já vinculadas às linhas da DRE e do caixa. Alterações valem para as próximas importações.</p></div></header><div class="tw max" data-keep="dps"><table class="t"><thead><tr><th>Categoria no ERP</th><th>Destino</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function impCalc() {
    var I = S.ui.imp; if (!I) return;
    var c = I.cols, rows = [], cats = {}, ign = 0, sat = /aberto|pendente|vencid|a receber|a pagar|atrasad|previst|agendad/;
    for (var r = I.hr + 1; r < I.aoa.length; r++) {
      var row = I.aoa[r]; if (!row) continue;
      var val = c.val != null ? T.parseValor(row[c.val]) : NaN;
      if (isNaN(val) || val === 0) { if (row.some(function (x) { return x != null && x !== ''; })) ign++; continue; }
      var v = val;
      if (c.tipo != null && row[c.tipo] != null && row[c.tipo] !== '') {
        var tp = T.semAcento(row[c.tipo]).trim();
        if (/despesa|saida|pagar|debito|^d$|pagamento/.test(tp)) v = -Math.abs(val); else if (/receita|entrada|receber|credito|^c$|recebimento/.test(tp)) v = Math.abs(val);
      }
      var comp = (c.comp != null && T.parseMes(row[c.comp])) || (c.venc != null && T.parseMes(row[c.venc])) || (c.pag != null && T.parseMes(row[c.pag])) || null;
      if (!comp) { ign++; continue; }
      var aberto = c.sit != null && sat.test(T.semAcento(row[c.sit]));
      var caixa;
      if (aberto) caixa = null;
      else if (c.pag != null) caixa = T.parseMes(row[c.pag]);
      else if (c.sit != null) caixa = (c.venc != null && T.parseMes(row[c.venc])) || comp;
      else caixa = comp;
      var cat = c.cat != null && row[c.cat] != null && String(row[c.cat]).trim() ? String(row[c.cat]).trim() : '(sem categoria)';
      rows.push({ comp: comp, caixa: caixa, cat: cat, v: v, cli: c.cli != null && row[c.cli] != null ? String(row[c.cli]) : '', desc: c.desc != null && row[c.desc] != null ? String(row[c.desc]) : '' });
      cats[cat] = cats[cat] || { n: 0, t: 0 }; cats[cat].n++; cats[cat].t += v;
    }
    Object.keys(cats).forEach(function (k) { if (I.dest[k] == null) I.dest[k] = S.depara[k] || T.sugereDestino(k, cats[k].t); });
    var meses = T.agregaRealizado(rows, I.dest);
    Object.keys(meses).forEach(function (k) { if (I.sel[k] == null) I.sel[k] = k.slice(0, 4) === String(ano()) || !Object.keys(meses).some(function (q) { return q.slice(0, 4) === String(ano()); }); });
    I.res = { cats: cats, meses: meses, n: rows.length, ign: ign };
    // receitas com nome de procedimento também viram procedimentos realizados (CMV pelo consumo e margem por procedimento)
    I.prod = PR.producaoDasReceitas(rows, I.dest, S.procs || [], S.prod.depara);
  }
  function autoCols(hdr) {
    var cols = {}, used = {};
    var hs = hdr.map(function (h) { return T.semAcento(h == null ? '' : h).trim(); });
    CAMPOS.forEach(function (c) {
      for (var i = 0; i < hs.length; i++) { if (!used[i] && hs[i] && c[2].test(hs[i])) { cols[c[0]] = i; used[i] = 1; break; } }
    });
    if (cols.comp == null && cols.venc == null) { var di = hs.findIndex(function (h, i) { return !used[i] && /^data/.test(h); }); if (di >= 0) { cols.comp = di; used[di] = 1; } }
    if (cols.val == null) { var vi = hs.findIndex(function (h, i) { return !used[i] && /valor/.test(h); }); if (vi >= 0) cols.val = vi; }
    return cols;
  }
  function acharCabecalho(aoa) {
    for (var r = 0; r < Math.min(aoa.length, 40); r++) {
      var row = aoa[r] || [], txt = row.filter(function (x) { return typeof x === 'string' && x.trim(); }).map(T.semAcento);
      if (txt.length >= 3 && txt.some(function (t) { return /valor/.test(t); }) && txt.some(function (t) { return /data|venc|compet/.test(t); })) return r;
    }
    return 0;
  }
  function parseCSV(text) {
    var first = text.split(/\r?\n/)[0] || '', d = [';', ',', '\t'].sort(function (x, y) { return first.split(y).length - first.split(x).length; })[0];
    var out = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur || row.length) { row.push(cur); out.push(row); }
    return out.map(function (r) { return r.map(function (x) { var s = x.trim(); return s === '' ? null : s; }); });
  }
  var xlsxP = null;
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxP) xlsxP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = function () { res(window.XLSX); }; s.onerror = function () { xlsxP = null; rej(new Error('Não foi possível carregar o leitor de Excel. Verifique a conexão.')); };
      document.head.appendChild(s);
    });
    return xlsxP;
  }
  function lerArquivo(file) {
    var nome = file.name || 'arquivo';
    if (/\.(csv|txt)$/i.test(nome)) {
      return file.arrayBuffer().then(function (buf) {
        var t = new TextDecoder('utf-8').decode(buf); if (t.indexOf(String.fromCharCode(0xFFFD)) >= 0) t = new TextDecoder('windows-1252').decode(buf);
        return [{ name: 'CSV', aoa: parseCSV(t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t) }];
      });
    }
    return Promise.all([loadXLSX(), file.arrayBuffer()]).then(function (r) {
      var X = r[0], wb = X.read(new Uint8Array(r[1]), { type: 'array', cellDates: true });
      CX.corrigeData1904(wb);
      return wb.SheetNames.map(function (n) { return { name: n, aoa: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: false }) }; });
    });
  }
  function abrirImport(file) {
    if (!file) return;
    toast('Lendo ' + file.name + '…');
    lerArquivo(file).then(function (sheets) {
      var fx = CX.planilhaFluxo(sheets), best = 0;
      if (fx) sheets = [{ name: 'Entradas e saídas', aoa: fx }].concat(sheets);
      else sheets.forEach(function (s, i) { if (s.aoa.length > sheets[best].aoa.length) best = i; });
      S.ui.imp = { nome: file.name, sheets: sheets, sheet: best, dest: {}, sel: {} };
      prepSheet(); impCalc(); toast(null); render(); mostraPassos();
    }).catch(function (e) { toast('Não foi possível ler o arquivo: ' + (e && e.message || e)); });
  }
  function prepSheet() { var I = S.ui.imp; I.aoa = I.sheets[I.sheet].aoa; I.hr = acharCabecalho(I.aoa); I.cols = autoCols(I.aoa[I.hr] || []); }
  function importar() {
    var I = S.ui.imp; if (!I || !I.res || !S.canWrite) return;
    var ks = Object.keys(I.res.meses).filter(function (k) { return I.sel[k]; }).sort();
    if (!ks.length) return;
    var agora = iso(), seq = Promise.resolve();
    ks.forEach(function (k) {
      var M = I.res.meses[k];
      var doc = { ano: +k.slice(0, 4), mes: +k.slice(5), dre: M.dre, dfc: M.dfc, det: M.det, linhas: M.n, fonte: 'erp', erp: S.erpcfg.erp || 'A definir', arquivo: I.nome, importadoEm: agora, por: S.uid || null };
      seq = seq.then(function () { return write('realizado/' + k, doc); });
      var PM = I.prod && I.prod.ok ? I.prod.meses[k] : null;
      if (PM && (!S.prod[k] || S.prod[k].fonte === 'erp-receitas')) {
        var pd = Object.assign({ ano: +k.slice(0, 4), mes: +k.slice(5) }, PM, { fonte: 'erp-receitas', sistema: S.erpcfg.erp || 'A definir', arquivo: I.nome, importadoEm: agora, por: S.uid || null });
        S.prod[k] = pd; seq = seq.then(function () { return write('producao/' + k, pd); });
      }
    });
    Object.keys(I.dest).forEach(function (c) { if (I.dest[c] && I.res.cats[c]) S.depara[c] = I.dest[c]; });
    seq.then(function () { return write('erp/depara', { map: S.depara }); }).then(function () {
      toast(ks.length + (ks.length === 1 ? ' mês importado' : ' meses importados') + ' de ' + I.nome + '.');
      S.ui.imp = null; S.ui.ano = +ks[ks.length - 1].slice(0, 4); S.ui.mes = null; render();
    });
  }

  /* ================= Banco (extrato) ================= */
  function decodifica(buf) { var t = new TextDecoder('utf-8').decode(buf); if (t.indexOf(String.fromCharCode(0xFFFD)) >= 0) t = new TextDecoder('windows-1252').decode(buf); return t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t; }
  function slug(s) { return String(s || '').normalize('NFD').replace(/[^0-9A-Za-z]/g, '').slice(0, 20) || 'conta'; }
  function mostraPassos() { requestAnimationFrame(function () { var el = rootEl.querySelector('.steps'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }
  function maiorSheet(sheets) { var b = 0; sheets.forEach(function (s, i) { if (s.aoa.length > sheets[b].aoa.length) b = i; }); return b; }
  function abrirBanco(file) {
    if (!file || !S.canWrite) return;
    toast('Lendo ' + file.name + '…');
    file.arrayBuffer().then(function (buf) {
      var t = decodifica(buf);
      if (CX.ehOFX(t)) {
        var contas = CX.lerOFX(t).filter(function (c) { return c.itens.length; });
        if (!contas.length) throw new Error('o OFX não tem lançamentos no período');
        contas.forEach(function (c) { c.chave = CX.chaveConta(c.banco, c.conta); });
        S.ui.impB = { nome: file.name, tipo: 'ofx', contas: contas, sel: {} };
        return;
      }
      return lerArquivo(file).then(function (sheets) {
        var E = S.erpcfg || {};
        S.ui.impB = { nome: file.name, tipo: 'planilha', sheets: sheets, sheet: maiorSheet(sheets), rotulo: E.banco && E.banco !== 'A definir' ? E.banco : 'Conta bancária', sel: {} };
        prepBanco();
      });
    }).then(function () { bancoCalc(); toast(null); render(); mostraPassos(); })
      .catch(function (e) { toast('Não foi possível ler o extrato: ' + (e && e.message || e) + '.'); });
  }
  function prepBanco() { var B = S.ui.impB; B.aoa = B.sheets[B.sheet].aoa; B.hr = CX.achaCabecalho(B.aoa, CX.cabecalhoBanco); B.cols = CX.colunasAuto(B.aoa[B.hr] || [], CX.CAMPOS_BANCO); }
  function bancoCalc() {
    var B = S.ui.impB; if (!B) return;
    if (B.tipo === 'planilha') {
      var ex = CX.extratoDaPlanilha(B.aoa, B.hr, B.cols); B.ign = ex.ign;
      B.contas = [{ banco: '', agencia: '', conta: '', nome: B.rotulo, ini: ex.ini, fim: ex.fim, saldo: null, itens: ex.itens, chave: 'pl-' + slug(B.rotulo) }];
    }
    B.meses = {};
    B.contas.forEach(function (c, i) { var r = CX.resumoBanco(c.itens); Object.keys(r).forEach(function (k) { (B.meses[k] = B.meses[k] || {})[i] = r[k]; }); });
    Object.keys(B.meses).forEach(function (k) { if (B.sel[k] == null) B.sel[k] = true; });
  }
  function bancoSteps() {
    var B = S.ui.impB, ks = Object.keys(B.meses || {}).sort(), nSel = ks.filter(function (k) { return B.sel[k]; }).length;
    var h = '<div class="card steps"><div class="spread"><div class="step-h"><span class="no">1</span><h2>Extrato · ' + esc(B.nome) + '</h2></div><div class="row">' +
      (B.tipo === 'planilha' && B.sheets.length > 1 ? sel('bimp-sheet', B.sheets.map(function (s, i) { return [i, s.name]; }), B.sheet, 'data-in="bsheet" aria-label="Aba"') : '') + '<button class="btn" data-act="bimp-cancel">Cancelar</button></div></div>';
    if (B.tipo === 'planilha') {
      var hdr = B.aoa[B.hr] || [], colOpts = [['', '— não usar —']].concat(hdr.map(function (x, i) { return [i, x == null || x === '' ? 'Coluna ' + (i + 1) : String(x)]; }));
      h += '<div class="step-h"><span class="no">2</span><h3>Colunas do extrato</h3><span class="note">' + (B.contas[0].itens.length) + ' lançamentos' + (B.ign ? ' · ' + B.ign + ' linhas de saldo ou sem valor ignoradas' : '') + '</span></div><div class="fields">' +
        '<label class="f">Nome da conta<input class="inp" id="bimp-rot" data-in="brot" value="' + esc(B.rotulo) + '"></label>' +
        CX.CAMPOS_BANCO.map(function (c) { return '<label class="f">' + c[1] + sel('bc-' + c[0], colOpts, B.cols[c[0]] == null ? '' : B.cols[c[0]], 'data-in="bcol" data-k="' + c[0] + '"') + '</label>'; }).join('') + '</div>';
    } else {
      h += '<div class="step-h"><span class="no">2</span><h3>' + (B.contas.length === 1 ? 'Conta' : B.contas.length + ' contas') + ' no arquivo OFX</h3></div><div class="contas">' + B.contas.map(function (c) {
        return '<div class="spread conta"><span><b>' + esc(c.nome) + '</b>' + (c.agencia ? ' · ag. ' + esc(c.agencia) : '') + ' · conta ' + esc(c.conta || '—') + ' · ' + fmtDia(c.ini) + ' a ' + fmtDia(c.fim) + ' · ' + c.itens.length + ' lançamentos</span>' + (c.saldo ? '<b>Saldo ' + R2(c.saldo.valor) + ' <small class="muted">em ' + fmtDia(c.saldo.data) + '</small></b>' : '') + '</div>';
      }).join('') + '</div>';
    }
    var rows = ks.map(function (k) {
      return B.contas.map(function (c, i) {
        var r = B.meses[k][i]; if (!r) return '';
        var ex = S.banco[k] && S.banco[k].contas && S.banco[k].contas[c.chave];
        return '<tr><td>' + (i === 0 || !B.meses[k][i - 1] ? '<input type="checkbox" id="bm-' + k + '" data-in="bmes" data-k="' + k + '"' + (B.sel[k] ? ' checked' : '') + '>' : '') + '</td><td><label for="bm-' + k + '">' + MESES_LONGOS[+k.slice(5) - 1] + '/' + k.slice(0, 4) + '</label></td><td>' + esc(c.nome) + '</td><td class="n">' + r.n + '</td><td class="n">' + f2(r.ent) + '</td><td class="n neg">' + f2(-r.sai) + '</td><td class="n">' + f2(r.ent - r.sai) + '</td><td>' + (ex ? '<span class="chip info">atualiza o período</span>' : '') + '</td></tr>';
      }).join('');
    }).join('');
    return h + '<div class="step-h"><span class="no">3</span><h3>Meses a gravar</h3><span class="note">Lançamentos de outros dias do mês já gravados são mantidos</span></div>' +
      '<div class="tw"><table class="t"><thead><tr><th></th><th>Mês</th><th>Conta</th><th class="n">Lançamentos</th><th class="n">Entradas</th><th class="n">Saídas</th><th class="n">Variação</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="8" class="muted">Nenhum lançamento reconhecido. Confira as colunas de data e valor.</td></tr>') + '</tbody></table></div>' +
      '<div class="row"><button class="btn pri" data-act="bimp-go"' + (nSel && S.canWrite ? '' : ' disabled') + '>Gravar ' + nSel + ' ' + (nSel === 1 ? 'mês' : 'meses') + ' do extrato</button></div></div>';
  }
  function importarBanco() {
    var B = S.ui.impB; if (!B || !S.canWrite) return;
    var ks = Object.keys(B.meses).filter(function (k) { return B.sel[k]; }).sort(); if (!ks.length) return;
    var agora = iso(), seq = Promise.resolve(), n = 0;
    ks.forEach(function (k) {
      var doc = S.banco[k] || null;
      B.contas.forEach(function (c) {
        var its = c.itens.filter(function (x) { return x.d.slice(0, 7) === k; }); if (!its.length) return;
        var ini = c.ini && c.ini > k + '-01' ? c.ini : k + '-01', fim = c.fim && c.fim < k + '-31' ? c.fim : k + '-31';
        var info = { nome: c.nome, banco: c.banco || '', agencia: c.agencia || '', conta: c.conta || '', fonte: B.tipo, arquivo: B.nome, importadoEm: agora, por: S.uid || null };
        if (c.saldo && c.saldo.data && c.saldo.data.slice(0, 7) === k) info.saldo = c.saldo;
        doc = CX.mesclaConta(doc, c.chave, info, its, ini, fim); n += its.length;
      });
      if (doc) { S.banco[k] = doc; seq = seq.then(function () { return write('banco/' + k, doc); }); }
    });
    var E = S.erpcfg = S.erpcfg || {}, nm = B.contas[0] && B.contas[0].nome;
    if ((!E.banco || E.banco === 'A definir') && SIST.banco.indexOf(nm) > 0) { E.banco = nm; saveErpCfg(); }
    seq.then(function () { toast(n + ' lançamentos do extrato gravados em ' + ks.length + (ks.length === 1 ? ' mês.' : ' meses.')); S.ui.impB = null; touch(); render(); });
  }

  /* ================= Maquininha (vendas) ================= */
  function abrirCartao(file) {
    if (!file || !S.canWrite) return;
    toast('Lendo ' + file.name + '…');
    lerArquivo(file).then(function (sheets) {
      S.ui.impC = { nome: file.name, sheets: sheets, sheet: maiorSheet(sheets), sel: {} };
      prepCartao(); cartaoCalc(); toast(null); render(); mostraPassos();
    }).catch(function (e) { toast('Não foi possível ler o relatório: ' + (e && e.message || e) + '.'); });
  }
  function prepCartao() { var C = S.ui.impC; C.aoa = C.sheets[C.sheet].aoa; C.hr = CX.achaCabecalho(C.aoa, CX.cabecalhoCartao); C.cols = CX.colunasAuto(C.aoa[C.hr] || [], CX.CAMPOS_CARTAO); }
  function cartaoCalc() { var C = S.ui.impC; C.res = CX.vendasDaPlanilha(C.aoa, C.hr, C.cols); Object.keys(C.res.meses).forEach(function (k) { if (C.sel[k] == null) C.sel[k] = true; }); }
  function cartaoSteps() {
    var C = S.ui.impC, R = C.res, ks = Object.keys(R.meses).sort(), nSel = ks.filter(function (k) { return C.sel[k]; }).length;
    var hdr = C.aoa[C.hr] || [], colOpts = [['', '— não usar —']].concat(hdr.map(function (x, i) { return [i, x == null || x === '' ? 'Coluna ' + (i + 1) : String(x)]; }));
    var rows = ks.map(function (k) {
      var M = R.meses[k], tc = CX.taxaCartao(M), px = M.formas.pix;
      return '<tr><td><input type="checkbox" id="cm-' + k + '" data-in="cmes" data-k="' + k + '"' + (C.sel[k] ? ' checked' : '') + '></td><td><label for="cm-' + k + '">' + MESES_LONGOS[+k.slice(5) - 1] + '/' + k.slice(0, 4) + '</label></td><td class="n">' + M.n + '</td><td class="n">' + f2(M.bruto) + '</td><td class="n">' + f2(px ? px.bruto : 0) + '</td><td class="n">' + f2(tc ? tc.bruto : 0) + '</td><td class="n neg">' + f2(-M.taxa) + '</td><td class="n">' + (tc ? pct(tc.pct) : '—') + '</td><td class="n">' + (M.canc.n ? M.canc.n + ' · ' + f2(M.canc.bruto) : '—') + '</td><td>' + (S.cartao[k] ? '<span class="chip info">substitui</span>' : '') + '</td></tr>';
    }).join('');
    return '<div class="card steps"><div class="spread"><div class="step-h"><span class="no">1</span><h2>Vendas · ' + esc(C.nome) + '</h2></div><div class="row">' + (C.sheets.length > 1 ? sel('cimp-sheet', C.sheets.map(function (s, i) { return [i, s.name]; }), C.sheet, 'data-in="csheet" aria-label="Aba"') : '') + '<button class="btn" data-act="cimp-cancel">Cancelar</button></div></div>' +
      '<div class="step-h"><span class="no">2</span><h3>Colunas do relatório</h3><span class="note">' + R.n + ' vendas reconhecidas' + (R.ign ? ' · ' + R.ign + ' linhas sem data ou valor ignoradas' : '') + '</span></div><div class="fields">' +
      CX.CAMPOS_CARTAO.map(function (c) { return '<label class="f">' + c[1] + sel('cc-' + c[0], colOpts, C.cols[c[0]] == null ? '' : C.cols[c[0]], 'data-in="ccol" data-k="' + c[0] + '"') + '</label>'; }).join('') + '</div>' +
      '<div class="step-h"><span class="no">3</span><h3>Meses a gravar</h3><span class="note">Cada mês marcado substitui o que já foi importado da maquininha</span></div>' +
      '<div class="tw"><table class="t"><thead><tr><th></th><th>Mês</th><th class="n">Vendas</th><th class="n">Bruto</th><th class="n">Pix</th><th class="n">Cartão</th><th class="n">Taxas</th><th class="n">Taxa efetiva cartão</th><th class="n">Cancelamentos</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="10" class="muted">Nenhuma venda reconhecida. Confira as colunas de data e valor.</td></tr>') + '</tbody></table></div>' +
      '<div class="row"><button class="btn pri" data-act="cimp-go"' + (nSel && S.canWrite ? '' : ' disabled') + '>Gravar ' + nSel + ' ' + (nSel === 1 ? 'mês' : 'meses') + ' de vendas</button></div></div>';
  }
  function importarCartao() {
    var C = S.ui.impC; if (!C || !S.canWrite) return;
    var ks = Object.keys(C.res.meses).filter(function (k) { return C.sel[k]; }).sort(); if (!ks.length) return;
    var E = S.erpcfg = S.erpcfg || {}, agora = iso(), seq = Promise.resolve();
    if ((!E.cartao || E.cartao === 'A definir') && /infinite/i.test(C.nome)) { E.cartao = 'InfinitePay'; saveErpCfg(); }
    ks.forEach(function (k) {
      var doc = Object.assign({}, C.res.meses[k], { sistema: E.cartao || 'A definir', fonte: 'arquivo', arquivo: C.nome, importadoEm: agora, por: S.uid || null });
      S.cartao[k] = doc; seq = seq.then(function () { return write('cartao/' + k, doc); });
    });
    seq.then(function () { toast('Vendas de ' + ks.length + (ks.length === 1 ? ' mês gravadas.' : ' meses gravadas.')); S.ui.impC = null; touch(); render(); });
  }

  /* ================= Open Finance ================= */
  var PLUGGY_JS = 'https://cdn.pluggy.ai/pluggy-connect/v2.7.0/pluggy-connect.js', pluggyP = null;
  function ofStatus() {
    S.ui.of.busy = true;
    ctx.api({ acao: 'status' }, 'openfinance').then(function (r) { S.ui.of.cfg = !!r.configurado; })
      .catch(function () { S.ui.of.cfg = false; }).then(function () { S.ui.of.busy = false; later(true); });
  }
  function ofCard() {
    var st = S.ui.of; if (st.cfg == null && !st.busy) { st.busy = true; setTimeout(ofStatus, 0); }
    var itens = (S.ofin && S.ofin.itens) || [], body;
    if (st.cfg == null) body = '<p class="note">Verificando a conexão…</p>';
    else if (!st.cfg) body = '<p class="note">Com o Open Finance, o extrato do banco e as movimentações da conta da maquininha entram sozinhos todo dia, com o consentimento dado pela clínica no próprio app do banco. Para ativar, a TBW contrata um agregador autorizado pelo Banco Central (Pluggy) e cadastra PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET na Vercel. Até lá, a importação por arquivo cobre as três fontes.</p>';
    else {
      body = (itens.length ? '<div class="contas">' + itens.map(function (it) {
        return '<div class="spread conta"><span><b>' + esc(it.conector || 'Instituição') + '</b> · ' + (it.contas || []).length + ' conta(s)' + (it.status && it.status !== 'UPDATED' ? ' <span class="chip warn">' + esc(it.status === 'LOGIN_ERROR' || it.status === 'OUTDATED' ? 'reconectar' : it.status.toLowerCase()) + '</span>' : '') + '<br><small class="muted">' + (it.ultimaSync ? 'Sincronizado em ' + new Date(it.ultimaSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Ainda não sincronizado') + '</small></span>' +
          (S.canWrite ? '<button class="btn sm" data-act="of-del" data-id="' + esc(it.id) + '">Desvincular</button>' : '') + '</div>';
      }).join('') + '</div>' : '<p class="note">Nenhuma instituição conectada. Conecte o Sicoob e a conta InfinitePay da clínica: o titular autoriza no app do banco.</p>') +
        (S.canWrite ? '<div class="row"><button class="btn pri" data-act="of-con"' + (st.busy ? ' disabled' : '') + '>Conectar instituição</button>' + (itens.length ? '<button class="btn" data-act="of-sinc"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'Sincronizando…' : 'Sincronizar agora') + '</button>' : '') + '<span class="note">Sincroniza os últimos 3 meses; a rotina diária mantém atualizado.</span></div>' : '');
    }
    return '<div class="card"><header><div><h2>Conexão automática · Open Finance</h2><p>Extrato direto da instituição, sem exportar arquivo</p></div><span class="chip ' + (st.cfg ? 'good' : 'warn') + '">' + (st.cfg == null ? '…' : st.cfg ? 'Ativa' : 'A ativar') + '</span></header>' + body + '</div>';
  }
  function carregaPluggy() {
    if (window.PluggyConnect) return Promise.resolve(window.PluggyConnect);
    if (!pluggyP) pluggyP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = PLUGGY_JS;
      s.onload = function () { res(window.PluggyConnect); }; s.onerror = function () { pluggyP = null; rej(new Error('não foi possível abrir o conector do Open Finance')); };
      document.head.appendChild(s);
    });
    return pluggyP;
  }
  function ofApi(corpo, msg) {
    S.ui.of.busy = true; render();
    return ctx.api(Object.assign({ clinica: ctx.clinica.id }, corpo), 'openfinance').then(function (r) { if (msg) toast(msg(r)); return r; })
      .catch(function (e) { toast('Open Finance: ' + (e && e.message || e) + '.'); }).then(function (r) { S.ui.of.busy = false; render(); return r; });
  }
  function ofSincMsg(r) { return r ? (r.lancamentos || 0) + ' lançamentos de ' + (r.contas || 0) + ' conta(s) sincronizados' + (r.avisos && r.avisos.length ? ' · ' + r.avisos.join(' · ') : '') + '.' : ''; }
  function ofConectar() {
    S.ui.of.busy = true; render();
    Promise.all([ctx.api({ acao: 'token', clinica: ctx.clinica.id }, 'openfinance'), carregaPluggy()]).then(function (r) {
      var PC = r[1] && r[1].default ? r[1].default : r[1];
      new PC({
        connectToken: r[0].accessToken, language: 'pt',
        onSuccess: function (d) { ofApi({ acao: 'vincular', itemId: d.item.id }, ofSincMsg); },
        onError: function (e) { toast('Conexão não concluída: ' + (e && e.message || 'erro na instituição') + '.'); }
      }).init();
    }).catch(function (e) { toast('Open Finance: ' + (e && e.message || e) + '.'); }).then(function () { S.ui.of.busy = false; render(); });
  }

  /* ================= Conciliação ================= */
  function vConc() {
    var a = ano(), c = cfg(), U = S.ui.conc;
    var rowsB = '', rowsC = '', nOk = 0, nCmp = 0, tb = 0, tt = 0, tAll = 0, mesesB = [];
    range(0, 11).forEach(function (m) {
      var k = ym(a, m), bd = S.banco[k], rd = S.real[k] && S.real[k].fonte !== 'exemplo' ? S.real[k] : null, cd = S.cartao[k];
      var b = bd && bd.contas && Object.keys(bd.contas).length ? CX.totaisBancoMes(bd) : null, e = rd ? CX.caixaErpMes(rd.dfc) : null;
      if (b) mesesB.push(m);
      if (b || e) {
        var st = CX.situacao(b, e), lb = { ok: ['good', 'Conferido'], diverge: ['warn', 'Divergente'], 'sem-extrato': ['', 'Sem extrato'], 'sem-erp': ['', 'Sem ERP'] }[st];
        if (st === 'ok' || st === 'diverge') { nCmp++; if (st === 'ok') nOk++; }
        rowsB += '<tr><td>' + mesNome(m) + '</td><td class="n">' + (b ? f0(b.ent) : '—') + '</td><td class="n neg">' + (b ? f0(-b.sai) : '—') + '</td><td class="n">' + (b ? f0(b['var']) : '—') + '</td><td class="n">' + (e ? f0(e.ent) : '—') + '</td><td class="n neg">' + (e ? f0(-e.sai) : '—') + '</td><td class="n">' + (e ? f0(e['var']) : '—') + '</td><td class="n ' + (b && e && st === 'diverge' ? 'neg' : '') + '">' + (b && e ? f0(b['var'] - e['var']) : '—') + '</td><td><span class="chip ' + lb[0] + '">' + lb[1] + '</span></td></tr>';
      }
      if (cd) {
        var tc = CX.taxaCartao(cd), px = cd.formas && cd.formas.pix, etx = rd && rd.dre ? +(rd.dre.ded_tx || 0) : null;
        if (tc) { tb += tc.bruto; tt += tc.taxa; } tAll += +cd.taxa || 0;
        var alto = tc && tc.pct > c.c + 0.002;
        rowsC += '<tr><td>' + mesNome(m) + '</td><td class="n">' + cd.n + '</td><td class="n">' + f0(cd.bruto) + '</td><td class="n">' + f0(px ? px.bruto : 0) + '</td><td class="n">' + f0(tc ? tc.bruto : 0) + '</td><td class="n neg">' + f2(-cd.taxa) + '</td><td class="n ' + (alto ? 'neg' : '') + '">' + (tc ? pct(tc.pct) : '—') + '</td><td class="n">' + (etx != null ? f2(-etx) : '—') + '</td><td class="n">' + (etx != null ? f2(etx - cd.taxa) : '—') + '</td><td class="n">' + (rd ? pct(cd.bruto / Math.max(1, T.fechaDRE(rd.dre).rb)) : '—') + '</td></tr>';
      }
    });
    var cts = contasBanco(), saldo = 0, nS = 0, dS = '';
    Object.keys(cts).forEach(function (k) { var s = cts[k].saldo; if (s) { saldo += s.valor; nS++; if (s.data > dS) dS = s.data; } });
    var txAno = tb > 0 ? tt / tb : null;
    var html = top('Conciliação', 'Extrato do banco × caixa do ERP · taxas reais da maquininha × premissa da precificação', anoCtl()) + '<div class="view">' +
      '<div class="kpis">' + kpi('Saldo em conta', nS ? R0(saldo) : '—', nS ? nS + (nS === 1 ? ' conta' : ' contas') + ' · ' + fmtDia(dS) : 'importe o extrato com saldo') +
      kpi('Meses conferidos · ' + a, nCmp ? nOk + ' de ' + nCmp : '—', nCmp ? (nCmp - nOk ? (nCmp - nOk) + ' com divergência' : 'extrato bate com o ERP') : 'precisa de extrato e ERP no mesmo mês', nCmp ? (nOk === nCmp ? 'good' : 'bad') : '') +
      kpi('Taxa efetiva de cartão', txAno != null ? pct(txAno) : '—', 'premissa ' + pct(c.c), txAno == null ? '' : txAno > c.c + 0.002 ? 'bad' : 'good') +
      kpi('Taxas de maquininha · ' + a, tAll ? R0(tAll) : '—', tb ? 'sobre ' + R0(tb) + ' em cartão' : 'importe o relatório de vendas') + '</div>';
    if (txAno != null && Math.abs(txAno - c.c) > 0.005) html += '<div class="banner"><span><b>A taxa real de cartão em ' + a + ' é ' + pct(txAno) + ', contra ' + pct(c.c) + ' usada na precificação.</b> ' + (txAno > c.c ? 'As margens dos procedimentos pagos no cartão estão superestimadas.' : 'Há folga nas margens do cartão.') + '</span><a class="btn sm" href="#premissas">Ajustar premissa</a></div>';
    html += '<div class="card"><header><div><h2>Banco × ERP · fluxo de caixa</h2><p>Variação do extrato (todas as contas) contra a variação de caixa do ERP. Tolerância de 1% do movimento ou R$ 50.</p></div></header>' +
      (rowsB ? '<div class="tw"><table class="t"><thead><tr><th>Mês</th><th class="n">Entradas extrato</th><th class="n">Saídas extrato</th><th class="n">Variação extrato</th><th class="n">Entradas ERP</th><th class="n">Saídas ERP</th><th class="n">Variação ERP</th><th class="n">Diferença</th><th></th></tr></thead><tbody>' + rowsB + '</tbody></table></div><p class="note" style="margin-top:10px">Diferença costuma ser baixa esquecida no ERP, tarifa bancária não lançada ou transferência para conta que não foi importada (a da maquininha, por exemplo).</p>'
        : '<div class="empty"><p class="note">Sem extrato nem realizado do ERP em ' + a + '.</p><a class="btn pri" href="#erp">Abrir conexões</a></div>') + '</div>';
    html += '<div class="card"><header><div><h2>Maquininha · vendas e taxas</h2><p>Taxa efetiva só sobre crédito e débito, comparável à premissa de ' + pct(c.c) + '</p></div></header>' +
      (rowsC ? '<div class="tw"><table class="t"><thead><tr><th>Mês</th><th class="n">Vendas</th><th class="n">Bruto</th><th class="n">Pix</th><th class="n">Cartão</th><th class="n">Taxas</th><th class="n">Taxa efetiva</th><th class="n">Taxa no ERP</th><th class="n">ERP − maquininha</th><th class="n">% da receita</th></tr></thead><tbody>' + rowsC + '</tbody></table></div>'
        : '<div class="empty"><p class="note">Nenhum relatório de vendas importado em ' + a + '.</p><a class="btn pri" href="#erp">Importar vendas</a></div>') + '</div>';
    if (mesesB.length) {
      var m = U.mes != null && mesesB.indexOf(U.mes) >= 0 ? U.mes : mesesB[mesesB.length - 1], doc = S.banco[ym(a, m)], ks = Object.keys(doc.contas), q = T.semAcento(U.q || '');
      var lst = [];
      ks.forEach(function (ck) { if (U.conta && U.conta !== ck) return; (doc.contas[ck].itens || []).forEach(function (x) { if (!q || T.semAcento(x.desc).indexOf(q) >= 0) lst.push([x, doc.contas[ck].nome]); }); });
      lst.sort(function (p, r) { return p[0].d.localeCompare(r[0].d); });
      var ent = 0, sai = 0; lst.forEach(function (p) { if (p[0].v > 0) ent += p[0].v; else sai -= p[0].v; });
      html += '<div class="card"><header><div><h2>Lançamentos do extrato</h2><p>' + lst.length + ' lançamentos · entradas ' + R2(ent) + ' · saídas ' + R2(sai) + '</p></div><div class="row">' +
        sel('conc-mes', mesesB.map(function (x) { return [x, MESES_LONGOS[x] + '/' + a]; }), m, 'data-in="cmesv" aria-label="Mês"') +
        (ks.length > 1 ? sel('conc-conta', [['', 'Todas as contas']].concat(ks.map(function (ck) { return [ck, doc.contas[ck].nome + (doc.contas[ck].conta ? ' · ' + doc.contas[ck].conta : '')]; })), U.conta || '', 'data-in="ccontav" aria-label="Conta"') : '') +
        '<input class="inp" id="conc-q" data-in="cq" placeholder="Buscar no histórico" value="' + esc(U.q || '') + '" style="width:200px"></div></header>' +
        '<div class="tw max" data-keep="cl"><table class="t"><thead><tr><th>Data</th>' + (ks.length > 1 ? '<th>Conta</th>' : '') + '<th>Histórico</th><th class="n">Valor</th></tr></thead><tbody>' +
        (lst.slice(0, 600).map(function (p) { return '<tr><td>' + fmtDia(p[0].d) + '</td>' + (ks.length > 1 ? '<td>' + esc(p[1]) + '</td>' : '') + '<td class="nm">' + esc(p[0].desc) + '</td><td class="n ' + (p[0].v < 0 ? 'neg' : '') + '">' + f2(p[0].v) + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="muted">Nada encontrado.</td></tr>') +
        '</tbody></table></div>' + (lst.length > 600 ? '<p class="note">Mostrando os 600 primeiros. Use a busca para filtrar.</p>' : '') + '</div>';
    }
    return html + '</div>';
  }

  /* ================= Simulador: custo-hora, hora de poltrona e reserva ================= */
  function simCfg() { var c = SIM.config(S.simDoc, S.ui.sim.local); if (c.meta == null || !isFinite(c.meta)) c.meta = cfg().meta; return c; }
  function simSet(mut) {
    if (S.canWrite) { var d = Object.assign({}, S.simDoc || {}); d.fixo = Object.assign({}, d.fixo || {}); d.valor = Object.assign({}, d.valor || {}); d.caixa = Object.assign({}, d.caixa || {}); mut(d); S.simDoc = d; save('simulador/config', function () { return S.simDoc; }, 400); }
    else { var l = S.ui.sim.local; l.fixo = l.fixo || {}; l.valor = l.valor || {}; l.caixa = l.caixa || {}; mut(l); }
    later(true);
  }
  function mesCurto(k) { return T.MESES[+k.slice(5) - 1].toLowerCase() + '/' + k.slice(2, 4); }
  function vSim() {
    var c = simCfg(), r = SIM.calcula(realAdjMap(), c);
    var html = top('Simulador de custo-hora e reserva', r ? 'Base: média de ' + mesCurto(r.meses[0]) + ' a ' + mesCurto(r.meses[r.n - 1]) + ' (' + r.n + (r.n === 1 ? ' mês' : ' meses') + ' do realizado)' : 'Sem realizado para calcular', '') + '<div class="view">';
    if (!r) return html + '<div class="card empty"><h2>O simulador usa a média do realizado</h2><p class="note">' + (visaoCliente() ? 'A TBW ainda não lançou os meses realizados da clínica.' : 'Importe os meses realizados em Conexões para calcular o custo da hora e a reserva.') + '</p>' + (visaoCliente() ? '' : '<a class="btn pri" href="#erp">Abrir conexões</a>') + '</div></div>';
    var P = r.poltrona, Rv = r.reserva, NUM = function (k, rot, val, suf, ph) { return '<label class="f">' + rot + '<input class="inp n" id="sim-' + k + '" data-in="simv" data-k="' + k + '" value="' + esc(val) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + (suf ? '<small class="muted">' + suf + '</small>' : '') + '</label>'; };
    var pc = function (x) { return x == null ? '' : nf1.format(x * 100); };
    html += (S.canWrite ? '' : '<div class="banner info"><span>Altere as premissas à vontade: a simulação vale só nesta tela e não muda os números da clínica.</span></div>') +
      '<div class="card"><header><div><h2>Premissas da simulação</h2><p>Horas de funcionamento, poltronas e cenário de caixa</p></div>' + sel('sim-meses', [[12, 'Média de 12 meses'], [6, 'Média de 6 meses'], [3, 'Média de 3 meses']], c.meses, 'data-in="simmeses" aria-label="Base"') + '</header><div class="fields">' +
      NUM('dias', 'Dias de atendimento por mês', inNum(c.dias)) + NUM('horas', 'Horas abertas por dia', inNum(c.horas)) +
      NUM('poltronas', 'Poltronas de soro', inNum(c.poltronas)) + NUM('horasPoltrona', 'Horas de poltrona por dia', inNum(c.horasPoltrona)) +
      NUM('ocupacao', 'Ocupação das poltronas (%)', pc(c.ocupacao)) + NUM('parcela', 'Custos fixos cobertos pelas poltronas (%)', c.parcela != null ? pc(c.parcela) : '', c.parcela != null ? '' : 'automático: peso da soroterapia e injetáveis na receita', pc(P.parcelaAuto)) +
      NUM('meta', 'Meta de margem (%)', pc(c.meta)) + NUM('mesesReserva', 'Meses de reserva', inNum(c.mesesReserva)) + NUM('queda', 'Queda de receita no cenário (%)', pc(c.queda)) +
      '</div></div>';
    html += '<div class="kpis k4">' +
      kpi('Custo fixo por hora aberta', R2(r.custoHora), R0(r.F) + '/mês ÷ ' + f0(r.H) + ' h') +
      kpi('Receita mínima por hora', R2(r.eqHora), 'equilíbrio · custos variáveis de ' + pct(r.v) + ' da receita') +
      kpi('Custo fixo da hora de poltrona', P.custoHora != null ? R2(P.custoHora) : '—', f0(c.poltronas) + ' poltronas · ' + pct(c.ocupacao) + ' de ocupação') +
      kpi('Reserva para o mês seguinte', R0(Rv.recomendada), 'maior mês da base: ' + R0(Rv.recomendadaPior), Rv.quedaFalta > 0 ? 'bad' : '') + '</div>';
    // custo da hora
    var row = function (a, b, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + a + '</td><td class="n">' + b + '</td></tr>'; };
    html += '<div class="grid g2"><div class="card"><header><div><h2>Custo da hora da clínica</h2><p>Quanto cada hora aberta precisa faturar</p></div></header><div class="tw"><table class="t"><tbody>' +
      row('Custos fixos por mês', R0(r.F)) + row('Horas abertas por mês', f0(r.H) + ' h <small class="muted">(' + f0(c.dias) + ' dias × ' + f0(c.horas) + ' h)</small>') +
      row('<b>Custo fixo por hora</b>', '<b>' + R2(r.custoHora) + '</b>') + row('Custos variáveis (impostos, materiais e itens marcados como variáveis)', pct(r.v) + ' da receita') +
      row('Receita mínima por mês (ponto de equilíbrio)', R0(r.eqMes)) + row('<b>Receita mínima por hora</b>', '<b>' + R2(r.eqHora) + '</b>') +
      row('Receita por hora para margem de ' + pct(c.meta), r.metaHora != null ? R2(r.metaHora) : '—') +
      row('Receita média realizada por hora', R2(r.recHora) + (r.folga != null ? ' <small class="' + (r.folga >= 0 ? 'pos' : 'neg') + '">' + (r.folga >= 0 ? '+' : '') + pct(r.folga) + ' sobre o equilíbrio</small>' : '')) +
      '</tbody></table></div></div>';
    // poltronas
    var procs = (S.procs || []).filter(function (p) { return p.pr > 0; }).slice().sort(function (a, b) { return (a.g === 'sor' ? 0 : 1) - (b.g === 'sor' ? 0 : 1) || a.n.localeCompare(b.n); });
    var sp = S.ui.sim, p = procs.filter(function (x) { return x.id === sp.proc; })[0] || procs[0], teste = '';
    if (p && P.custoHora != null) {
      var im = T.insMapOf(S.insumos || []), u = T.unit(p, cfg(), im), abs = P.custoHora * (+sp.dur || 0) / 60, pm = SIM.precoComFixo(u, abs);
      var cad = (p.r || []).filter(function (it) { var i = im[it[0]]; return i && i.cat === 'cad'; }).reduce(function (s, it) { return s + im[it[0]].c * it[1]; }, 0);
      teste = '<h3 style="margin-top:14px">Teste um procedimento</h3><div class="fields">' +
        '<label class="f" style="grid-column:span 2">Procedimento' + sel('sim-proc', procs.map(function (x) { return [x.id, x.n]; }), p.id, 'data-in="simproc"') + '</label>' +
        '<label class="f">Tempo na poltrona (min)<input class="inp n" id="sim-dur" data-in="simdur" value="' + esc(inNum(+sp.dur || 0)) + '"></label></div>' +
        '<div class="tw"><table class="t"><thead><tr><th></th><th class="n">PIX</th><th class="n">Cartão</th></tr></thead><tbody>' +
        '<tr><td>Preço praticado</td><td class="n">' + R2(u.E) + '</td><td class="n">' + R2(u.I) + '</td></tr>' +
        '<tr><td>Margem de contribuição (precificação)</td><td class="n">' + R2(u.pix.mg) + '</td><td class="n">' + R2(u.car.mg) + '</td></tr>' +
        '<tr><td>(−) Custo fixo da poltrona no atendimento</td><td class="n neg">' + R2(-abs) + '</td><td class="n neg">' + R2(-abs) + '</td></tr>' +
        '<tr class="tot"><td>Resultado por atendimento</td><td class="n ' + (pm.pix.resultado < 0 ? 'neg' : 'pos') + '">' + R2(pm.pix.resultado) + '</td><td class="n ' + (pm.car.resultado < 0 ? 'neg' : 'pos') + '">' + R2(pm.car.resultado) + '</td></tr>' +
        '<tr><td>Preço mínimo nesta forma de pagamento (paga insumos, impostos, honorário e poltrona)</td><td class="n">' + R2(pm.pix.minimo) + '</td><td class="n">' + R2(pm.car.minimo) + '</td></tr></tbody></table></div>' +
        (cad ? '<p class="note">A ficha técnica deste procedimento já cobra ' + R2(cad) + ' de "tempo de cadeira"; o custo fixo calculado para ' + f0(+sp.dur || 0) + ' minutos é ' + R2(abs) + '. Ele está contado nas duas linhas: use um ou outro.</p>' : '');
    }
    html += '<div class="card"><header><div><h2>Hora de poltrona</h2><p>Faz sentido cobrar pela poltrona? Quanto custa cada hora ocupada</p></div></header><div class="tw"><table class="t"><tbody>' +
      row('Custos fixos atribuídos às poltronas', R0(P.fixoAlocado) + ' <small class="muted">(' + pct(P.parcela) + ')</small>') +
      row('Horas de poltrona disponíveis por mês', f0(P.hpCap) + ' h <small class="muted">(' + f0(c.poltronas) + ' × ' + f0(c.dias) + ' dias × ' + f0(c.horasPoltrona) + ' h)</small>') +
      row('Horas ocupadas (' + pct(c.ocupacao) + ')', f0(P.hp) + ' h') +
      row('<b>Custo fixo por hora de poltrona ocupada</b>', '<b>' + (P.custoHora != null ? R2(P.custoHora) : '—') + '</b>') +
      row('Receita mínima por hora de poltrona', P.eqHora != null ? R2(P.eqHora) : '—') +
      '</tbody></table></div>' + teste + '</div></div>';
    // reserva
    var cx = r.caixa.map(function (x) { return '<label class="chk"><input type="checkbox" data-in="simcx" data-k="' + x.id + '"' + (x.usa ? ' checked' : '') + '> ' + esc(x.n) + ' <small class="muted">' + R0(x.media) + '/mês</small></label>'; }).join('');
    html += '<div class="card"><header><div><h2>Reserva de caixa para o mês seguinte</h2><p>Quanto deixar em conta para pagar o mês mesmo se a receita cair</p></div></header><div class="grid g2"><div class="tw"><table class="t"><tbody>' +
      row('Custos fixos do mês', R0(r.F)) + row('Outras saídas fixas de caixa marcadas ao lado', R0(Rv.extra)) +
      row('<b>Saídas fixas do mês</b>', '<b>' + R0(Rv.saidasFixas) + '</b>') +
      row('Se o mês não tiver receita', R0(Rv.semReceita)) +
      row('Se a receita cair ' + pct(Rv.queda) + ' (para ' + R0(Rv.quedaReceita) + ')', Rv.quedaFalta > 0 ? '<span class="neg">faltam ' + R0(Rv.quedaFalta) + '</span>' : '<span class="pos">a receita cobre</span>') +
      row('Se a receita ficar na média (' + R0(r.R) + ')', Rv.mediaFalta > 0 ? '<span class="neg">faltam ' + R0(Rv.mediaFalta) + '</span>' : '<span class="pos">a receita cobre</span>') +
      row('Maior mês de saídas fixas da base (' + mesCurto(Rv.pior.k) + ')', R0(Rv.pior.saidasFixas)) +
      row('<b>Reserva recomendada (' + f0(c.mesesReserva) + (+c.mesesReserva === 1 ? ' mês' : ' meses') + ')</b>', '<b>' + R0(Rv.recomendada) + '</b> <small class="muted">ou ' + R0(Rv.recomendadaPior) + ' pelo maior mês</small>') +
      '</tbody></table></div><div class="stack"><h3>Saídas de caixa que entram na reserva</h3>' + cx + '<p class="note">Retiradas de sócios ficam de fora por padrão: são decisão do mês, não compromisso. A receita do mês seguinte entra pelo cenário de queda.</p></div></div></div>';
    // linhas de custo
    var linhas = r.linhas.map(function (l) {
      return '<tr><td><label class="chk"><input type="checkbox" data-in="simfixo" data-k="' + l.id + '"' + (l.fixo ? ' checked' : '') + '> ' + esc(l.n) + '</label>' + (l.cats.length ? '<br><small class="muted">' + l.cats.slice(0, 3).map(function (x) { return esc(x[0]) + ' ' + R0(x[1]); }).join(' · ') + '</small>' : '') + '</td>' +
        '<td class="n">' + R0(l.media) + '</td><td class="n">' + R0(l.ultimo) + '</td><td class="n">' + (l.fixo ? '<input class="inp n" style="width:120px" data-in="simval" data-k="' + l.id + '" placeholder="' + esc(inNum(l.media)) + '" value="' + esc(l.ajustado ? inNum(l.valor) : '') + '">' : '<span class="muted">' + pct(r.R ? l.media / r.R : 0) + ' da receita</span>') + '</td></tr>';
    }).join('');
    html += '<div class="card"><header><div><h2>Custos considerados</h2><p>Marque o que é fixo. Para um custo que mudou (contrato encerrado, reajuste), digite o valor do mês seguinte.</p></div></header><div class="tw"><table class="t"><thead><tr><th>Linha da DRE · fixo</th><th class="n">Média da base</th><th class="n">Último mês</th><th class="n">Valor considerado</th></tr></thead><tbody>' + linhas +
      '<tr class="tot"><td>Custos fixos</td><td class="n" colspan="3">' + R0(r.F) + '/mês</td></tr><tr class="tot"><td>Custos variáveis</td><td class="n" colspan="3">' + R0(r.V) + '/mês · ' + pct(r.v) + ' da receita</td></tr></tbody></table></div></div>';
    // base mês a mês
    html += '<div class="card"><header><div><h2>Base mês a mês</h2><p>Receita, custos e saídas fixas de cada mês da média</p></div></header><div class="tw"><table class="t"><thead><tr><th>Mês</th><th class="n">Receita</th><th class="n">Custos variáveis</th><th class="n">Custos fixos</th><th class="n">Resultado</th><th class="n">Saídas fixas de caixa</th></tr></thead><tbody>' +
      r.porMes.map(function (m) { return '<tr><td>' + mesCurto(m.k) + '</td><td class="n">' + f0(m.rb) + '</td><td class="n neg">' + f0(-m.variaveis) + '</td><td class="n neg">' + f0(-m.fixos) + '</td><td class="n ' + (m.resultado < 0 ? 'neg' : '') + '">' + f0(m.resultado) + '</td><td class="n">' + f0(m.saidasFixas) + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="note">O custo-hora varia com o tipo de procedimento; a média dos meses dilui essa diferença. Para um procedimento específico, use o teste da hora de poltrona.</p></div>';
    return html + '</div>';
  }

  /* ================= Premissas e base ================= */
  function vPrem() {
    var c = cfg();
    var html = top('Premissas e base de cálculo', 'Valem para a precificação, o orçamento e a análise de margem') + '<div class="view">' + roBanner() +
      '<div class="card"><header><h2>Clínica e tributação</h2></header><div class="fields">' +
      '<label class="f">Nome da clínica<input class="inp" id="c-nome" data-in="cnome" value="' + esc(c.clinica) + '"' + dis() + '></label>' +
      '<label class="f">Impostos sobre o faturamento (%)<input class="inp n" id="c-t" data-in="ct" value="' + esc(nf2.format(c.t * 100)) + '"' + dis() + '></label>' +
      '<label class="f">Taxa média de cartão (%)<input class="inp n" id="c-c" data-in="cc" value="' + esc(nf2.format(c.c * 100)) + '"' + dis() + '></label>' +
      '<label class="f">Cartão: acréscimo sobre o PIX (%)<input class="inp n" id="c-fc" data-in="cfc" placeholder="calculado" value="' + (c.fc ? esc(nf2.format((c.fc - 1) * 100)) : '') + '"' + dis() + '></label>' +
      '<label class="f">Meta de margem no PIX (%)<input class="inp n" id="c-meta" data-in="cmeta" value="' + esc(nf1.format(c.meta * 100)) + '"' + dis() + '></label>' +
      '<label class="f">Ano em foco<input class="inp n" id="c-ano" data-in="cano" value="' + esc(c.ano || ano()) + '"' + dis() + '></label></div></div>' +
      (S.procs ? premEstrutura() : '') +
      '<div class="card"><header><div><h2>Modelo de cálculo da margem</h2><p>Escolha como impostos, taxa de cartão e honorário incidem em cada procedimento.</p></div>' + (S.canWrite ? seg('cmodo', [['planilha', 'Planilha v6'], ['revisado', 'Revisado TBW']], c.modo) : '') + '</header>' +
      '<div class="grid g2"><div class="stack"><h3>Planilha v6 (padrão)</h3><p class="note">Reproduz a planilha da clínica célula a célula. Preço no cartão = ' + (c.fc ? 'preço PIX × ' + c.fc.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) + ' (acréscimo fixo)' : 'preço PIX ÷ (1 − impostos − taxa)') + '. Imposto do PIX calculado “por dentro” (preço ÷ (1 − ' + pct(c.t) + ') × ' + pct(c.t) + ', ' + pct(c.t / (1 - c.t)) + ' efetivo). Honorário calculado sobre o preço de cartão nas duas formas de pagamento.</p></div>' +
      '<div class="stack"><h3>Revisado TBW</h3><p class="note">Impostos de ' + pct(c.t) + ' e taxa de cartão de ' + pct(c.c) + ' aplicados sobre o preço efetivamente cobrado' + (c.fc ? ', com o cartão a preço PIX × ' + c.fc.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) : '') + '. Honorário sobre o preço de cada forma de pagamento (PIX ou cartão). Tende a mostrar margem maior no PIX que a planilha.</p></div></div></div>' +
      '<div class="card"><header><div><h2>Base de precificação</h2><p>' + esc((S.procs || []).length + ' procedimentos e ' + (S.insumos || []).length + ' insumos · origem: ' + (c.origem || '—')) + '</p></div>' +
      '<label class="btn" for="base-file2">Importar nova versão da planilha</label><input type="file" id="base-file2" accept=".xlsx,.xlsm,.xls" hidden data-in="base-file"' + dis() + '></header>' +
      '<p class="note">A importação substitui preços, honorários, fichas técnicas e custos pelos da planilha nova (layout TBW). Classificação CMV/CSV e linha de receita são mantidas para os itens com o mesmo nome. Os volumes do orçamento continuam ligados pelo número de ordem do procedimento.</p></div>' +
      '</div>';
    return html;
  }
  function parseBase(file) {
    return Promise.all([loadXLSX(), file.arrayBuffer()]).then(function (r) {
      return lerPlanilha(r[0], new Uint8Array(r[1]), file.name, { insumos: S.insumos, procs: S.procs });
    }).then(function (b) { return { ins: b.insumos, procs: b.procs, t: b.t, c: b.c, fc: b.fc, modo: b.modo, nome: b.nome, ignoradas: b.ignoradas || [] }; });
  }

  /* ================= Custo-hora ================= */
  var GCURTO = { con: 'Consultas', sor: 'Soros e injetáveis', imp: 'Implantes', ita: 'ITA', est: 'Estética', tec: 'Tecnologias', exa: 'Exames', out: 'Outros' };
  function pct0(v) { return ok(v) ? Math.round(v * 100) + '%' : '—'; }
  function minTxt(v) { return v ? f0(v) + ' min' : '—'; }
  function estCfg() { return CH.config(S.estDoc, S.simDoc, S.procs || []); }
  function estSet(mut) {
    if (!S.canWrite) return;
    var c = estCfg(), d = { dias: c.dias, horas: c.horas, ocupRef: c.ocupRef, medico: Object.assign({}, c.medico), recursos: c.recursos.map(function (r) { return Object.assign({}, r, { linhas: r.linhas.slice() }); }) };
    mut(d); S.estDoc = d; touch(); save('estrutura/config', function () { return S.estDoc; }, 300); later(true);
  }
  function selRecurso(id, p) {
    var c = estCfg(), autoId = CH.recursoDe(Object.assign({}, p, { rc: null }), c), auto = c.recursos.filter(function (r) { return r.id === autoId; })[0];
    var ops = [['', 'Automático' + (auto ? ' · ' + auto.n : '')]].concat(c.recursos.map(function (r) { return [r.id, r.n]; }));
    return sel(id, ops, p.rc && c.recursos.some(function (r) { return r.id === p.rc; }) ? p.rc : '', 'data-in="chrc" data-id="' + p.id + '"' + dis() + ' aria-label="Recurso"');
  }
  function editProcId(id, fn) { var p = procMap()[id]; if (!p || !S.canWrite) return; fn(p); touch(); saveProcs(); later(true); }
  function dadosCH() {
    var U = S.ui.ch, key = S.ver + '|' + U.forma + '|' + U.base;
    if (memo.chK === key) return memo.ch;
    var sc = Object.assign({}, simCfg()); if (U.base) sc.meses = U.base;
    var r = SIM.calcula(realAdjMap(), sc), c = estCfg();
    var prod = r ? r.meses.map(function (k) { return S.prod[k]; }).filter(function (d) { return d && d.itens; }) : [];
    var A = CH.calcula({ F: r ? r.F : 0, prod: prod, procs: S.procs || [], insumos: S.insumos || [], cfgPrec: cfg(), depara: S.prod.depara, c: c, forma: U.forma });
    memo.ch = { sim: r, A: A, c: c }; memo.chK = key; return memo.ch;
  }

  function chAgenda(A) {
    var c = A.c, sem = !A.cobertura.comTempo, out = '';
    A.R.forEach(function (r) {
      var h = r.horasDia || c.horas, n = Math.max(1, Math.min(4, Math.round(r.qtd) || 1)), cheio = Math.min(1, r.ocup) * h, nc = Math.max(1, Math.ceil(h));
      for (var u = 0; u < n; u++) {
        var cells = '';
        for (var i = 0; i < nc; i++) {
          var f = sem ? 0 : Math.max(0, Math.min(1, cheio - i));
          cells += '<span class="ch-cell' + (f >= 0.999 ? ' on' : f > 0 ? ' part' : '') + '"' + (f > 0 && f < 0.999 ? ' style="--f:' + Math.round(f * 100) + '%"' : '') + '></span>';
        }
        var lb = u === 0 ? '<b>' + esc(r.n) + '</b><small>' + (r.qtd > 1 ? f0(r.qtd) + ' × ' : '') + nf1.format(h).replace(/,0$/, '') + ' h por dia</small>' : (u === n - 1 && r.qtd > 4 ? '<small>+ ' + f0(r.qtd - 4) + ' iguais</small>' : '');
        var vs = u === 0 ? '<div class="ch-ag-v"><b>' + (sem ? '—' : pct0(r.ocup)) + '</b><small>ocupado</small></div><div class="ch-ag-v"><b>' + (r.horaRef != null ? R0(r.horaRef) : '—') + '</b><small>hora vendida</small></div>' : '<div></div><div></div>';
        out += '<div class="ch-ag-row' + (u ? ' sub' : '') + '"><div class="ch-ag-lb">' + lb + '</div><div class="ch-ag-cells" style="--n:' + nc + '">' + cells + '</div>' + vs + '</div>';
      }
    });
    return '<div class="ch-agenda" role="img" aria-label="Agenda média de um dia por recurso"><div class="ch-ag-head"><span>Um dia médio na agenda</span><span class="ch-leg"><i class="on"></i>hora ocupada<i></i>hora parada</span></div>' + out +
      (sem ? '<p class="ch-ag-msg">A ocupação aparece quando os procedimentos tiverem tempo cadastrado.</p>' : '') + '</div>';
  }
  function chHero(X, mini) {
    var A = X.A, c = A.c, r = X.sim, sem = !A.cobertura.comTempo;
    if (mini) return '<section class="ch-hero mini"><div><span>Hora aberta</span><b>' + R2(A.horaAberta) + '</b></div><div><span>Ocupação real</span><b>' + (sem ? '—' : pct0(A.ocup)) + '</b></div><div><span>Ponto de equilíbrio</span><b>' + (A.eqHoras != null ? f0(A.eqHoras) + ' h/mês' : '—') + '</b></div><div><span>Margem por hora vendida</span><b>' + (A.mcHoraMedia != null ? R0(A.mcHoraMedia) : '—') + '</b></div>' +
      A.R.map(function (x) { return '<div><span>Hora vendida · ' + esc(x.n) + '</span><b>' + R0(x.horaRef) + '</b></div>'; }).join('') + '</section>';
    var stat = function (lb, vl, sb) { return '<div class="ch-stat"><span>' + lb + '</span><b>' + vl + '</b><small>' + sb + '</small></div>'; };
    return '<section class="ch-hero"><div class="ch-hero-top"><div class="ch-hero-main"><p class="ch-k">Uma hora com a clínica aberta custa</p><div class="ch-big">' + R2(A.horaAberta) + '</div>' +
      '<p class="ch-sub">' + R0(A.F) + ' de custos fixos por mês ÷ ' + f0(A.horasFunc) + ' horas de funcionamento (' + f0(c.dias) + ' dias × ' + nf1.format(c.horas).replace(/,0$/, '') + ' h). Média de ' + mesCurto(r.meses[0]) + ' a ' + mesCurto(r.meses[r.n - 1]) + ', com as marcações de fixo e variável do Simulador.</p></div>' + chAgenda(A) + '</div>' +
      '<div class="ch-stats">' +
      stat('Ocupação real', sem ? '—' : pct0(A.ocup), sem ? 'falta o tempo dos procedimentos' : f0(A.usoTot) + ' de ' + f0(A.capTot) + ' horas de capacidade por mês') +
      stat('Capacidade parada custa', sem ? '—' : R0(A.ociosa), sem ? 'depende da ocupação' : 'por mês, em horas vazias') +
      stat('Ponto de equilíbrio', A.eqHoras != null ? f0(A.eqHoras) + ' h/mês' : '—', A.eqAtendDia != null ? nf1.format(A.eqAtendDia) + ' atendimentos por dia' : 'com os tempos cadastrados') +
      stat('Margem por hora vendida', A.mcHoraMedia != null ? R0(A.mcHoraMedia) : '—', 'média dos realizados, já sem impostos, insumos e médico') +
      '</div></section>';
  }
  function chCobertura(A) {
    var cb = A.cobertura, pp = cb.procs ? cb.comTempo / cb.procs : 0;
    if (cb.part >= 0.95 && pp >= 0.95) return '';
    if (visaoCliente()) return '<div class="banner info"><span><b>Em construção.</b> A TBW está levantando com a clínica o tempo de cada procedimento. ' + (cb.comTempo ? 'Por enquanto ' + f0(cb.comTempo) + ' de ' + f0(cb.procs) + ' têm tempo (' + pct0(cb.part) + ' do faturamento); os demais ainda não entram na ocupação.' : 'Quando estiverem cadastrados, a ocupação e a margem por hora aparecem aqui.') + '</span></div>';
    var bar = function (v) { return '<div class="ch-bar thin"><span style="width:' + Math.round(Math.min(1, v) * 100) + '%"></span></div>'; };
    return '<div class="card ch-cob"><div class="ch-cob-t"><h3>' + (cb.comTempo ? 'Faltam tempos para fechar a conta' : 'Cadastre o tempo de cada procedimento') + '</h3><p class="note">' + (cb.comTempo ? 'Procedimentos sem tempo não entram na ocupação nem no ranking por hora.' : 'O tempo de sala e o tempo do médico ligam a precificação à agenda: com eles a plataforma calcula a ocupação real, a margem por hora e o preço mínimo de cada procedimento.') + '</p></div>' +
      '<div class="ch-cob-n"><div><b>' + f0(cb.comTempo) + ' de ' + f0(cb.procs) + '</b><span>procedimentos com tempo</span>' + bar(pp) + '</div><div><b>' + pct0(cb.part) + '</b><span>do faturamento da base coberto</span>' + bar(cb.part) + '</div></div>' +
      '<div class="row">' + (S.canWrite ? '<button class="btn pri" data-act="chaba" data-v="tempos">Preencher tempos</button>' : '') + '<button class="btn" data-act="chtexp">Baixar planilha de tempos</button>' +
      (S.canWrite ? '<label class="btn" for="ch-tfile">Importar planilha preenchida</label><input type="file" id="ch-tfile" accept=".xlsx,.xls,.csv" hidden data-in="tempos-file">' : '') + '</div></div>';
  }

  function chRank(rows) {
    if (!rows.length) return '<p class="note">Nenhum procedimento com tempo cadastrado' + (dadosCH().A.nP ? ' entre os realizados da base' : '') + '.</p>';
    var W = 980, rh = 30, L = 340, Rm = 210, H = rows.length * rh + 8, iw = W - L - Rm;
    var lo = Math.min(0, Math.min.apply(null, rows.map(function (r) { return r.mcHora; }))), hi = Math.max(1, Math.max.apply(null, rows.map(function (r) { return Math.max(r.mcHora, r.horaRef || 0); })));
    var x = function (v) { return L + (v - lo) / (hi - lo) * iw; }, x0 = x(0);
    var s = rows.map(function (r, i) {
      var yy = i * rh + 4, xv = x(r.mcHora), xa = Math.min(x0, xv), w = Math.max(2, Math.abs(xv - x0)), paga = r.horaRef != null && r.mcHora >= r.horaRef;
      var nm = nomeLimpo(r.n, 46), tip = nomeLimpo(r.n) + '\n' + r.rcN + ' · ' + minTxt(r.ts) + ' de sala' + (r.tm !== r.ts ? ' · ' + minTxt(r.tm) + ' do médico' : '') +
        '\nMargem por atendimento ' + R2(r.mcU) + ' → ' + R0(r.mcHora) + ' por hora\nHora vendida do recurso ' + R0(r.horaRef) + (r.qMes ? '\n' + nf1.format(r.qMes) + ' atendimentos e ' + nf1.format(r.horasMes) + ' h por mês' : '');
      return '<text x="' + (L - 14) + '" y="' + (yy + 16) + '" text-anchor="end"><tspan class="rk">' + (i + 1) + '</tspan>   ' + esc(nm) + '</text>' +
        '<rect class="ch-b ' + (r.mcHora < 0 ? 'neg' : paga ? 'paga' : 'fraca') + '" x="' + xa + '" y="' + (yy + 6) + '" width="' + w + '" height="14" rx="3"/>' +
        (r.horaRef != null ? '<line class="ch-ref" x1="' + x(r.horaRef) + '" x2="' + x(r.horaRef) + '" y1="' + (yy + 2) + '" y2="' + (yy + 24) + '"/>' : '') +
        '<text class="lbl-strong" x="' + (W - Rm + 16) + '" y="' + (yy + 16) + '">' + R0(r.mcHora) + '/h</text>' +
        '<text x="' + (W - 4) + '" y="' + (yy + 16) + '" text-anchor="end" class="' + (paga ? 'ch-ok' : 'ch-no') + '">' + (r.mcHora < 0 ? 'perde por hora' : paga ? nf1.format(r.mcHora / r.horaRef) + '× a hora' : 'não paga a hora') + '</text>' +
        '<rect class="hit" x="0" y="' + yy + '" width="' + W + '" height="' + rh + '" data-tip="' + esc(tip) + '"/>';
    }).join('');
    return '<svg class="chart ch-rank" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Margem por hora de agenda por procedimento">' + (lo < 0 ? '<line class="zero" x1="' + x0 + '" x2="' + x0 + '" y1="0" y2="' + H + '"/>' : '') + s + '</svg>';
  }
  function niceStep(span, n) { var raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
  function chMatriz(A) {
    var pts = A.rows.filter(function (r) { return r.ts && r.qMes > 0 && r.mcHora != null; });
    if (pts.length < 2) return '<p class="note">A matriz aparece com pelo menos dois procedimentos realizados que tenham tempo cadastrado.</p>';
    var W = 640, H = 420, Lm = 70, Rm = 150, Tm = 18, Bm = 48, iw = W - Lm - Rm, ih = H - Tm - Bm;
    var refs = {}; pts.forEach(function (r) { if (r.horaRef != null) refs[r.rc] = { v: r.horaRef, n: r.rcN }; });
    var refV = Object.keys(refs).map(function (k) { return refs[k].v; });
    var xmax = Math.max.apply(null, pts.map(function (r) { return r.horasMes; })) || 1;
    var ylo = Math.min(0, Math.min.apply(null, pts.map(function (r) { return r.mcHora; }))), yhi = Math.max.apply(null, pts.map(function (r) { return r.mcHora; }).concat(refV)) * 1.08 || 1;
    var st = niceStep(yhi - ylo, 4); ylo = Math.floor(ylo / st) * st; yhi = Math.ceil(yhi / st) * st;
    var x = function (v) { return Lm + Math.sqrt(Math.max(0, v) / xmax) * iw; }, y = function (v) { return Tm + (yhi - v) / (yhi - ylo) * ih; };
    var g = '';
    for (var v = ylo; v <= yhi + 1e-9; v += st) g += '<line x1="' + Lm + '" x2="' + (Lm + iw) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (Lm - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (v === 0 ? '0' : 'R$ ' + nf0.format(v)) + '</text>';
    var xt = [0.25, 0.5, 1].map(function (f) { return f * xmax; }).concat([0]);
    xt.forEach(function (t) { g += '<text x="' + x(t) + '" y="' + (Tm + ih + 18) + '" text-anchor="middle">' + f0(t) + ' h</text>'; });
    var medX = x(A.medianaHoras);
    var grp = {}; Object.keys(refs).forEach(function (k) { var key = Math.round(refs[k].v); (grp[key] = grp[key] || { v: refs[k].v, n: [] }).n.push(refs[k].n); });
    var lastY = -99, refsSvg = Object.keys(grp).map(function (k) { return grp[k]; }).sort(function (a, b) { return b.v - a.v; }).map(function (gr) {
      var yy = y(gr.v), ty = Math.max(yy + 4, lastY + 26); lastY = ty;
      return '<line class="ch-refl" x1="' + Lm + '" x2="' + (Lm + iw) + '" y1="' + yy + '" y2="' + yy + '"/><text class="ch-refl-t" x="' + (Lm + iw + 8) + '" y="' + ty + '">Hora vendida ' + R0(gr.v) + '</text><text class="ch-refl-s" x="' + (Lm + iw + 8) + '" y="' + (ty + 13) + '">' + esc(nomeLimpo(gr.n.join(' e '), 26)) + '</text>';
    }).join('');
    var qt = function (tx, xx, yy, anc) { return '<text class="ch-q" x="' + xx + '" y="' + yy + '" text-anchor="' + anc + '">' + tx + '</text>'; };
    var maxL = Math.max.apply(null, pts.map(function (r) { return r.liqMes; })) || 1;
    var top6 = pts.slice().sort(function (a, b) { return b.mcMes - a.mcMes; }).slice(0, 6).map(function (r) { return r.id; });
    var labs = [], dots = pts.slice().sort(function (a, b) { return b.liqMes - a.liqMes; }).map(function (r) {
      var rr = 4 + 11 * Math.sqrt(Math.max(0, r.liqMes) / maxL), cx = x(r.horasMes), cy = y(r.mcHora), paga = r.horaRef != null && r.mcHora >= r.horaRef;
      var tip = nomeLimpo(r.n) + '\n' + nf1.format(r.horasMes) + ' h de agenda por mês · ' + nf1.format(r.qMes) + ' atendimentos\nMargem por hora ' + R0(r.mcHora) + ' (hora vendida ' + R0(r.horaRef) + ')\nMargem no mês ' + R0(r.mcMes);
      if (top6.indexOf(r.id) >= 0) { var t = nomeLimpo(r.n, 24), w = t.length * 6.1, dir = cx + rr + 6 + w > Lm + iw ? -1 : 1; labs.push({ t: t, x: cx + dir * (rr + 5), y: cy + 4, a: dir > 0 ? 'start' : 'end', x0: dir > 0 ? cx + rr + 5 : cx - rr - 5 - w, x1: dir > 0 ? cx + rr + 5 + w : cx - rr - 5 }); }
      return '<circle class="ch-dot ' + (paga ? 'paga' : 'fraca') + '" cx="' + cx + '" cy="' + cy + '" r="' + rr + '" data-tip="' + esc(tip) + '"/>';
    }).join('');
    labs.sort(function (a, b) { return a.y - b.y; });
    labs.forEach(function (l, i) { for (var j = 0; j < i; j++) { var o = labs[j]; if (l.x0 < o.x1 && o.x0 < l.x1 && Math.abs(l.y - o.y) < 13) l.y = o.y + 13; } });
    dots += labs.map(function (l) { return '<text class="ch-dl" x="' + l.x + '" y="' + l.y + '" text-anchor="' + l.a + '">' + esc(l.t) + '</text>'; }).join('');
    return '<svg class="chart ch-mat" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Horas de agenda por mês e margem por hora de cada procedimento">' +
      '<g class="grid">' + g + '</g>' + '<line class="ch-med" x1="' + medX + '" x2="' + medX + '" y1="' + Tm + '" y2="' + (Tm + ih) + '"/>' + refsSvg +
      qt('Merece mais agenda', Lm + 8, Tm + 14, 'start') + qt('Carro-chefe', Lm + iw - 8, Tm + 14, 'end') + qt('Rever preço ou tempo', Lm + 8, Tm + ih - 8, 'start') + qt('Ocupa agenda e paga pouco', Lm + iw - 8, Tm + ih - 8, 'end') +
      dots + '<text x="' + (Lm + iw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">Horas de agenda por mês</text>' +
      '<text x="14" y="' + (Tm + ih / 2) + '" text-anchor="middle" transform="rotate(-90 14 ' + (Tm + ih / 2) + ')">Margem por hora</text></svg>';
  }
  function chRecursos(A) {
    var sem = !A.cobertura.comTempo;
    return A.R.map(function (r) {
      var h = r.horasDia || A.c.horas;
      return '<div class="ch-rc"><header><b>' + esc(r.n) + '</b><span>' + (r.qtd !== 1 ? f0(r.qtd) + ' × ' : '') + nf1.format(h).replace(/,0$/, '') + ' h · ' + f0(r.cap) + ' h/mês</span></header>' +
        '<div class="ch-bar"><span style="width:' + (sem ? 0 : Math.round(Math.min(1, r.ocup) * 100)) + '%"></span><i style="left:' + Math.round(A.c.ocupRef * 100) + '%" title="Ocupação de referência"></i></div>' +
        '<div class="ch-rc-n"><span>' + (sem ? 'Ocupação aparece com os tempos' : '<b>' + pct0(r.ocup) + '</b> ocupado · ' + f0(r.uso) + ' h vendidas') + '</span>' + (sem ? '' : '<span>parada custa <b>' + R0(r.ociosa) + '</b>/mês</span>') + '</div>' +
        '<dl><div><dt>Hora disponível</dt><dd>' + R0(r.horaDisp) + '</dd></div><div><dt>Hora vendida a ' + pct0(A.c.ocupRef) + '</dt><dd>' + R0(r.horaRef) + '</dd></div><div><dt>Custo do recurso</dt><dd>' + R0(r.custo) + '/mês</dd></div></dl></div>';
    }).join('');
  }
  function chMedico(A) {
    var c = A.c, rows = A.rows.filter(function (r) { return r.tm && r.medicoHora != null && (r.qMes > 0 || !A.nP); }).sort(function (a, b) { return b.medicoHora - a.medicoHora; }).slice(0, 10);
    if (c.medico.modo === 'hora') return '<p class="note">O custo-hora usa ' + R0(c.medico.valorHora) + ' por hora do médico, definido em Premissas, no lugar do honorário da precificação.</p>';
    if (!rows.length) return '<p class="note">Aparece quando os procedimentos tiverem tempo do médico (ou de sala) cadastrado.</p>';
    var mx = rows[0].medicoHora || 1;
    return '<div class="ch-med-l">' + rows.map(function (r) {
      return '<div class="ch-med-r" data-tip="' + esc(nomeLimpo(r.n) + '\nHonorário ' + R2(r.medico) + ' em ' + minTxt(r.tm)) + '"><span class="nm">' + esc(nomeLimpo(r.n, 42)) + '</span><span class="ch-med-b"><i style="width:' + Math.max(2, Math.round(r.medicoHora / mx * 100)) + '%"></i></span><b>' + R0(r.medicoHora) + '/h</b></div>';
    }).join('') + '</div><p class="note">Honorário da precificação ÷ tempo do médico em cada procedimento.</p>';
  }
  function chAbaixo(A) {
    var rows = A.rows.filter(function (r) { return r.falta > 0.5 && (r.qMes > 0 || !A.nP); }).sort(function (a, b) { return b.falta * Math.max(1, b.qMes) - a.falta * Math.max(1, a.qMes); }).slice(0, 10);
    if (!rows.length) return '<p class="note">' + (A.cobertura.comTempo ? 'Todos os procedimentos com tempo pagam a hora vendida do seu recurso.' : 'Aparece quando os procedimentos tiverem tempo cadastrado.') + '</p>';
    return '<table class="t ch-mini"><thead><tr><th>Procedimento</th><th class="n">Preço</th><th class="n">Mínimo</th><th class="n">Falta</th></tr></thead><tbody>' + rows.map(function (r) {
      return '<tr><td class="nm"><span class="clip">' + esc(nomeLimpo(r.n)) + '</span><small class="muted">' + minTxt(r.ts) + ' · ' + esc(r.rcN) + (r.qMes ? ' · ' + nf1.format(r.qMes) + '/mês' : '') + '</small></td><td class="n">' + R2(r.preco) + '</td><td class="n">' + R2(r.minimo) + '</td><td class="n neg">' + R2(r.falta) + '</td></tr>';
    }).join('') + '</tbody></table><p class="note">Preço mínimo = insumos + custo do tempo de sala na hora vendida' + (A.c.medico.modo === 'hora' ? ' + hora do médico' : '') + ', com impostos, taxa' + (A.c.medico.modo === 'hora' ? '' : ' e honorário') + ' por dentro.</p>';
  }

  function chFiltra(A) {
    var U = S.ui.ch, q = T.semAcento(U.q);
    return A.rows.filter(function (r) {
      return (!U.g || r.g === U.g) && (!U.rc || r.rc === U.rc) && (!q || T.semAcento(r.n).indexOf(q) >= 0) &&
        (U.so === 'tempo' ? !!r.ts : U.so === 'sem' ? !r.ts : U.so === 'real' ? r.qMes > 0 : true);
    });
  }
  function chTabela(A) {
    var U = S.ui.ch, list = chFiltra(A);
    var val = function (r, k) { var v = r[k]; return k === 'n' ? r.n : k === 'rcN' ? r.rcN : v == null ? -Infinity : v; };
    list.sort(function (a, b) { var x = val(a, U.sort), y = val(b, U.sort); return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * U.dir; });
    var th = function (k, n, cls) { return '<th class="' + (cls == null ? 'n' : cls) + '"><button class="sort" data-act="chsort" data-k="' + k + '">' + n + (U.sort === k ? (U.dir > 0 ? ' ↑' : ' ↓') : '') + '</button></th>'; };
    var body = list.map(function (r) {
      return '<tr class="click" data-act="gosel" data-id="' + r.id + '"><td class="n muted">' + r.o + '</td><td class="nm"><span class="clip">' + esc(nomeLimpo(r.n)) + '</span><small class="muted">' + esc(GCURTO[r.g] || 'Outros') + '</small></td><td class="nowrap">' + esc(r.rcN) + '</td>' +
        '<td class="n">' + (r.ts ? f0(r.ts) : '<span class="chip warn">sem</span>') + '</td><td class="n">' + (r.tm ? f0(r.tm) : '—') + '</td><td class="n">' + R2(r.preco) + '</td><td class="n' + (r.mcU < 0 ? ' neg' : '') + '">' + f2(r.mcU) + '</td>' +
        '<td class="n"><b>' + (r.mcHora != null ? f0(r.mcHora) : '—') + '</b></td><td class="n">' + f2(r.custoTempo) + '</td><td class="n' + (r.resultado < 0 ? ' neg' : '') + '">' + f2(r.resultado) + '</td>' +
        '<td class="n">' + (r.minimo != null ? f2(r.minimo) + (r.falta > 0.5 ? ' <span class="chip bad">abaixo</span>' : '') : '—') + '</td><td class="n">' + (r.medicoHora != null ? f0(r.medicoHora) : '—') + '</td>' +
        '<td class="n">' + (r.qMes ? nf1.format(r.qMes) : '—') + '</td><td class="n">' + (r.horasMes ? nf1.format(r.horasMes) : '—') + '</td></tr>';
    }).join('');
    var gs = [['', 'Todas as linhas']].concat(T.GRUPOS.filter(function (g) { return A.rows.some(function (r) { return r.g === g.id; }); }).map(function (g) { return [g.id, g.n]; }));
    var rcs = [['', 'Todos os recursos']].concat(A.R.map(function (r) { return [r.id, r.n]; }));
    return '<div class="spread"><div class="row"><input class="inp" id="ch-q" type="search" placeholder="Buscar procedimento" value="' + esc(U.q) + '" data-in="chq" style="width:240px">' + sel('ch-g', gs, U.g, 'data-in="chg" aria-label="Linha"') + sel('ch-rcf', rcs, U.rc, 'data-in="chrcf" aria-label="Recurso"') + '</div>' +
      seg('chso', [['', 'Todos'], ['real', 'Realizados'], ['tempo', 'Com tempo'], ['sem', 'Sem tempo']], U.so) + '</div>' +
      '<div class="tw max" data-keep="ch"><table class="t ch-tab"><thead><tr>' + th('o', '#') + th('n', 'Procedimento', '') + th('rcN', 'Recurso', '') + th('ts', 'Sala (min)') + th('tm', 'Médico (min)') + th('preco', 'Preço') + th('mcU', 'Margem por atend.') + th('mcHora', 'Margem por hora') + th('custoTempo', 'Custo do tempo') + th('resultado', 'Resultado por atend.') + th('minimo', 'Preço mínimo') + th('medicoHora', 'Hora do médico') + th('qMes', 'Atend. por mês') + th('horasMes', 'Horas por mês') + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="14" class="muted">Nenhum procedimento com esses filtros.</td></tr>') + '</tbody></table></div>' +
      '<p class="note">Margem por atendimento = preço − impostos − taxa − insumos (CMV e CSV) − ' + (A.c.medico.modo === 'hora' ? 'hora do médico' : 'honorário') + '. Custo do tempo = tempo de sala × hora vendida do recurso. Clique numa linha para abrir o procedimento na Precificação.</p>';
  }
  function chTempos(A) {
    var U = S.ui.ch, q = T.semAcento(U.tq), pm = {}; A.rows.forEach(function (r) { pm[r.id] = r; });
    var list = (S.procs || []).filter(function (p) { var r = pm[p.id] || {}; return (!q || T.semAcento(p.n).indexOf(q) >= 0) && (U.tso === 'sem' ? !(+p.ts > 0) : U.tso === 'real' ? r.qMes > 0 : true); })
      .sort(function (a, b) { return ((pm[b.id] || {}).qMes || 0) - ((pm[a.id] || {}).qMes || 0) || a.o - b.o; });
    var rows = list.map(function (p) {
      var r = pm[p.id] || {};
      return '<tr><td class="n muted">' + p.o + '</td><td class="nm"><span class="clip">' + esc(nomeLimpo(p.n)) + '</span><small class="muted">' + esc(GCURTO[p.g] || 'Outros') + ' · ' + R2(p.pr) + '</small></td>' +
        '<td style="width:230px">' + selRecurso('cht-rc-' + p.id, p) + '</td>' +
        '<td class="n" style="width:110px"><input class="inp cell n" id="cht-ts-' + p.id + '" data-in="chts" data-id="' + p.id + '" value="' + (+p.ts > 0 ? p.ts : '') + '" placeholder="min"' + dis() + ' aria-label="Tempo de sala"></td>' +
        '<td class="n" style="width:120px"><input class="inp cell n" id="cht-tm-' + p.id + '" data-in="chtm" data-id="' + p.id + '" value="' + (+p.tm > 0 ? p.tm : '') + '" placeholder="= sala"' + dis() + ' aria-label="Tempo do médico"></td>' +
        '<td class="n">' + (r.qMes ? nf1.format(r.qMes) : '—') + '</td></tr>';
    }).join('');
    var cb = A.cobertura;
    return '<div class="card"><header><div><h2>Tempo de cada procedimento</h2><p>' + f0(cb.comTempo) + ' de ' + f0(cb.procs) + ' com tempo · ' + pct0(cb.part) + ' do faturamento da base coberto. Os mais realizados aparecem primeiro.</p></div>' +
      '<div class="row"><button class="btn" data-act="chtexp">Baixar planilha de tempos</button>' + (S.canWrite ? '<label class="btn" for="ch-tfile2">Importar planilha preenchida</label><input type="file" id="ch-tfile2" accept=".xlsx,.xls,.csv" hidden data-in="tempos-file">' : '') + '<a class="btn" href="#premissas">Estrutura e recursos</a></div></header>' +
      '<div class="spread"><input class="inp" id="ch-tq" type="search" placeholder="Buscar procedimento" value="' + esc(U.tq) + '" data-in="chtq" style="width:260px">' + seg('chtso', [['', 'Todos'], ['real', 'Realizados'], ['sem', 'Sem tempo']], U.tso) + '</div>' +
      '<div class="tw max" data-keep="cht"><table class="t"><thead><tr><th class="n">#</th><th>Procedimento</th><th>Recurso</th><th class="n">Tempo de sala (min)</th><th class="n">Tempo do médico (min)</th><th class="n">Atend. por mês</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6" class="muted">Nenhum procedimento com esses filtros.</td></tr>') + '</tbody></table></div>' +
      '<p class="note">Tempo de sala: quanto o consultório, a poltrona ou o aparelho fica ocupado, do paciente entrar até liberar para o próximo. Tempo do médico: quanto do tempo do médico o atendimento consome; vazio, vale o de sala. Recurso automático segue a linha de receita configurada em Premissas.</p></div>';
  }

  function vCustoHora() {
    if (!S.procs) return top('Custo-hora', '') + '<div class="view"><div class="card empty"><h2>Carregue a precificação primeiro</h2></div></div>';
    var X = dadosCH(), A = X.A, U = S.ui.ch, r = X.sim;
    var ctl = seg('chbase', [['12', '12 meses'], ['6', '6 meses'], ['3', '3 meses']], String(U.base || simCfg().meses)) + seg('chforma', [['pix', 'PIX'], ['car', 'Cartão']], U.forma) + '<button class="btn" data-act="chexp">Exportar Excel</button>';
    var html = top('Custo-hora da clínica', 'Quanto custa cada hora de agenda e quanto cada procedimento devolve por hora', ctl) + '<div class="view">';
    if (!r) return html + '<div class="card empty"><h2>O custo-hora usa a média do realizado</h2><p class="note">' + (visaoCliente() ? 'A TBW ainda não lançou os meses realizados da clínica.' : 'Importe os meses realizados em Conexões para calcular os custos fixos.') + '</p></div></div>';
    if (visaoCliente() && U.aba === 'tempos') U.aba = 'geral';
    html += chHero(X, U.aba !== 'geral') + (U.aba === 'geral' ? chCobertura(A) : '');
    html += '<div class="ch-tabs">' + seg('chaba', [['geral', 'Visão geral'], ['procs', 'Procedimentos']].concat(visaoCliente() ? [] : [['tempos', 'Tempos e recursos']]), U.aba) + '</div>';
    if (U.aba === 'procs') return html + chTabela(A) + '</div>';
    if (U.aba === 'tempos') return html + chTempos(A) + '</div>';
    var base = A.rows.filter(function (x) { return x.mcHora != null && (x.qMes > 0 || !A.nP); });
    var rk = base.slice().sort(function (a, b) { return U.rk === 'piores' ? a.mcHora - b.mcHora : b.mcHora - a.mcHora; });
    if (U.top !== 'todos') rk = rk.slice(0, +U.top);
    html += '<div class="card"><header><div><h2>Margem por hora de agenda</h2><p>' + (A.nP ? 'Procedimentos realizados na base' : 'Procedimentos com tempo') + ', pelo que deixam a cada hora que ocupam o recurso. O traço marca a hora vendida do recurso: barra que passa do traço paga a estrutura.</p></div>' +
      '<div class="row">' + seg('chrk', [['melhores', 'Melhores'], ['piores', 'Piores']], U.rk) + sel('ch-top', [['10', 'Top 10'], ['15', 'Top 15'], ['25', 'Top 25'], ['todos', 'Todos']], U.top, 'data-in="chtop" aria-label="Quantidade"') + '</div></header>' +
      '<div class="ch-leg2"><span><i class="paga"></i>paga a hora</span><span><i class="fraca"></i>não paga a hora</span><span><i class="ref"></i>hora vendida do recurso</span></div>' + chRank(rk) + '</div>';
    html += '<div class="grid ch-g75"><div class="card"><header><div><h2>Volume × margem por hora</h2><p>Cada ponto é um procedimento realizado; o tamanho é o faturamento. A linha tracejada vertical é a mediana de horas.</p></div></header>' + chMatriz(A) + '</div>' +
      '<div class="card"><header><div><h2>Recursos</h2><p>Custos fixos rateados pela capacidade de cada recurso' + (A.proprio ? ', mais o custo próprio de cada um' : '') + '.</p></div>' + (S.canWrite && !visaoCliente() ? '<a class="btn sm" href="#premissas">Editar estrutura</a>' : '') + '</header><div class="ch-rcs">' + chRecursos(A) + '</div></div></div>';
    html += '<div class="grid g2"><div class="card"><header><div><h2>Quanto rende a hora do médico</h2><p>Os 10 procedimentos que mais pagam por hora do médico.</p></div></header>' + chMedico(A) + '</div>' +
      '<div class="card"><header><div><h2>Abaixo do preço mínimo</h2><p>Procedimentos cujo preço não cobre insumos, médico e o tempo de sala.</p></div></header>' + chAbaixo(A) + '</div></div>';
    return html + '</div>';
  }
  function expCH() {
    var X = dadosCH(), A = X.A; if (!X.sim) return;
    var aoa = [['#', 'Procedimento', 'Linha', 'Recurso', 'Tempo de sala (min)', 'Tempo do médico (min)', 'Preço', 'Margem por atendimento', 'Margem por hora', 'Custo do tempo', 'Resultado por atendimento', 'Preço mínimo', 'Hora do médico', 'Atendimentos por mês', 'Horas por mês']].concat(A.rows.map(function (r) {
      return [r.o, nomeLimpo(r.n), grupoNome(r.g), r.rcN, r.ts || '', r.ts ? r.tm : '', r.preco, r.mcU, r.mcHora == null ? '' : r.mcHora, r.custoTempo == null ? '' : r.custoTempo, r.resultado == null ? '' : r.resultado, r.minimo == null ? '' : r.minimo, r.medicoHora == null ? '' : r.medicoHora, rnd2(r.qMes), rnd2(r.horasMes)];
    }));
    var rec = [['Recurso', 'Quantidade', 'Horas por dia', 'Capacidade (h/mês)', 'Horas vendidas (h/mês)', 'Ocupação', 'Custo do recurso (R$/mês)', 'Hora disponível', 'Hora vendida a ' + pct0(A.c.ocupRef), 'Capacidade parada (R$/mês)']].concat(A.R.map(function (r) {
      return [r.n, r.qtd, r.horasDia || A.c.horas, r.cap, r.uso, Math.round(r.ocup * 10000) / 10000, r.custo, r.horaDisp, r.horaRef, r.ociosa];
    })).concat([[], ['Custos fixos por mês', A.F], ['Hora aberta da clínica', A.horaAberta], ['Ocupação real', Math.round(A.ocup * 10000) / 10000], ['Ponto de equilíbrio (h/mês)', A.eqHoras], ['Atendimentos por dia no equilíbrio', A.eqAtendDia]]);
    exportar('Custo_hora_' + (cfg().clinica || 'clinica').replace(/[^\wÀ-ú]+/g, '_') + '.xlsx', [{ name: 'Por procedimento', aoa: aoa, cols: [{ wch: 5 }, { wch: 50 }, { wch: 24 }, { wch: 20 }] }, { name: 'Recursos e clínica', aoa: rec, cols: [{ wch: 34 }] }]);
  }
  function expTempos() {
    var c = estCfg(), rn = {}; c.recursos.forEach(function (r) { rn[r.id] = r.n; });
    var rows = (S.procs || []).slice().sort(function (a, b) { return a.o - b.o; }).map(function (p) { return [p.o, p.n, grupoNome(p.g), rn[CH.recursoDe(p, c)] || '', +p.ts > 0 ? +p.ts : '', +p.tm > 0 ? +p.tm : '', p.pr]; });
    var como = [['Como preencher'], [], ['Tempo de sala (min)', 'Quanto tempo o consultório, a poltrona ou o aparelho fica ocupado no atendimento, do paciente entrar até a sala ficar livre para o próximo.'], ['Tempo do médico (min)', 'Quanto tempo do médico o atendimento consome. Deixe vazio quando for igual ao tempo de sala (ex.: consulta). Num soro de 60 min em que o médico passa 5 min, preencha 60 e 5.'],
      ['Recurso', 'Onde o procedimento acontece. Use um destes nomes: ' + c.recursos.map(function (r) { return r.n; }).join(', ') + '.'], ['Não altere', 'As colunas # e Procedimento: são elas que ligam a linha ao procedimento na plataforma.']];
    exportar('Tempos_dos_procedimentos_' + (cfg().clinica || 'clinica').replace(/[^\wÀ-ú]+/g, '_') + '.xlsx', [{ name: 'Tempos', aoa: [CH.CAB_TEMPOS].concat(rows), cols: [{ wch: 5 }, { wch: 60 }, { wch: 24 }, { wch: 22 }, { wch: 18 }, { wch: 20 }, { wch: 12 }] }, { name: 'Como preencher', aoa: como, cols: [{ wch: 24 }, { wch: 110 }] }]);
  }
  function importaTempos(file) {
    if (!S.canWrite || !file) return;
    toast('Lendo ' + file.name + '…');
    Promise.all([loadXLSX(), file.arrayBuffer()]).then(function (r) {
      var X = r[0], wb = X.read(new Uint8Array(r[1]), { type: 'array' }), nm = wb.SheetNames.filter(function (n) { return /tempo/i.test(n); })[0] || wb.SheetNames[0];
      var aoa = X.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: true, defval: null, blankrows: false });
      var L = CH.leTempos(aoa, S.procs || [], estCfg().recursos); toast(null);
      if (!L.mud.length) { toast('Nenhum tempo preenchido na planilha.'); return; }
      confirmar('Atualizar os tempos?', L.mud.length + (L.mud.length === 1 ? ' procedimento' : ' procedimentos') + ' com tempo na planilha. Os que vieram em branco continuam como estão.' + (L.nao.length ? ' ' + L.nao.length + (L.nao.length === 1 ? ' nome não foi encontrado' : ' nomes não foram encontrados') + ' na precificação e ficam de fora: ' + L.nao.slice(0, 5).join('; ') + (L.nao.length > 5 ? '…' : '') + '.' : ''), 'Atualizar tempos', function () {
        var pm = procMap(), ec = estCfg();
        L.mud.forEach(function (m) {
          var p = pm[m.id]; if (!p) return;
          if (m.ts != null) p.ts = m.ts;
          var sala = m.ts != null ? m.ts : +p.ts || null;
          if (m.tm != null && m.tm !== sala) p.tm = m.tm; else delete p.tm; // vazio ou igual ao de sala = mesmo tempo
          if (m.rc) { var auto = CH.recursoDe(Object.assign({}, p, { rc: null }), ec); if (m.rc === auto) delete p.rc; else p.rc = m.rc; }
        });
        touch(); saveProcs(); toast('Tempos atualizados em ' + L.mud.length + (L.mud.length === 1 ? ' procedimento.' : ' procedimentos.')); render();
      });
    }).catch(function (e) { toast('Não foi possível ler a planilha: ' + (e && e.message || e) + '.'); });
  }

  /* Premissas · estrutura e capacidade */
  function premEstrutura() {
    var c = estCfg(), d = dis();
    var tipos = CH.TIPOS;
    var rows = c.recursos.map(function (r) {
      var lin = T.GRUPOS.map(function (g) { return '<button type="button" class="ch-lin" data-act="erlin" data-id="' + r.id + '" data-g="' + g.id + '" aria-pressed="' + (r.linhas.indexOf(g.id) >= 0) + '"' + d + '>' + esc(GCURTO[g.id]) + '</button>'; }).join('');
      var f = function (k, v, w, ph) { return '<input class="inp cell n" id="er-' + k + '-' + r.id + '" data-in="erec" data-id="' + r.id + '" data-k="' + k + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' style="width:' + w + 'px"' + d + '>'; };
      return '<tr><td><input class="inp cell" id="er-n-' + r.id + '" data-in="erec" data-id="' + r.id + '" data-k="n" value="' + esc(r.n) + '"' + d + ' aria-label="Nome do recurso"></td>' +
        '<td>' + sel('er-tipo-' + r.id, tipos, r.tipo, 'data-in="erec" data-id="' + r.id + '" data-k="tipo"' + d) + '</td>' +
        '<td class="n">' + f('qtd', inNum(r.qtd), 64) + '</td><td class="n">' + f('horasDia', r.horasDia ? nf1.format(r.horasDia).replace(/,0$/, '') : '', 76, nf1.format(c.horas).replace(/,0$/, '')) + '</td>' +
        '<td><div class="ch-lins">' + lin + '</div></td><td class="n">' + f('peso', nf2.format(r.peso).replace(/,00$/, ''), 60) + '</td><td class="n">' + f('custoMes', inNum(r.custoMes), 96, '0') + '</td>' +
        '<td>' + (c.recursos.length > 1 ? '<button class="btn ghost danger" data-act="erdel" data-id="' + r.id + '" aria-label="Remover recurso"' + d + '>✕</button>' : '') + '</td></tr>';
    }).join('');
    return '<div class="card"><header><div><h2>Estrutura e capacidade</h2><p>Base do custo-hora: quanto tempo a clínica fica aberta, quais recursos atendem e como o médico entra na conta.</p></div><a class="btn" href="#custohora">Abrir custo-hora</a></header>' +
      (c.padrao ? '<div class="banner info"><span><b>Estrutura sugerida.</b> Montada a partir do Simulador e das linhas de receita da clínica. Ajuste qualquer campo e ela fica salva.</span></div>' : '') +
      '<div class="fields">' +
      '<label class="f">Dias de atendimento por mês<input class="inp n" id="e-dias" data-in="edias" value="' + esc(nf1.format(c.dias).replace(/,0$/, '')) + '"' + d + '></label>' +
      '<label class="f">Horas abertas por dia<input class="inp n" id="e-horas" data-in="ehoras" value="' + esc(nf1.format(c.horas).replace(/,0$/, '')) + '"' + d + '></label>' +
      '<label class="f">Ocupação para preço (%)<input class="inp n" id="e-ocup" data-in="eocup" value="' + esc(nf1.format(c.ocupRef * 100).replace(/,0$/, '')) + '"' + d + '></label>' +
      '<label class="f">Médico no custo-hora' + sel('e-modo', [['honorario', 'Honorário da precificação'], ['hora', 'Hora de referência']], c.medico.modo, 'data-in="emodo"' + d) + '</label>' +
      '<label class="f">Valor da hora do médico (R$)<input class="inp n" id="e-vh" data-in="evh" value="' + esc(inNum(c.medico.valorHora)) + '" placeholder="' + (c.medico.modo === 'hora' ? 'definir' : 'só no modo por hora') + '"' + (c.medico.modo === 'hora' ? d : ' disabled') + '></label></div>' +
      '<div class="tw" style="margin-top:14px"><table class="t ch-est"><thead><tr><th>Recurso</th><th>Tipo</th><th class="n">Qtd</th><th class="n">Horas por dia</th><th>Linhas que usam por padrão</th><th class="n">Peso no rateio</th><th class="n">Custo próprio (R$/mês)</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (S.canWrite ? '<div class="row" style="margin-top:10px"><button class="btn" data-act="eradd">Adicionar recurso</button></div>' : '') +
      '<p class="note">Horas por dia vazio = horário da clínica. Peso no rateio: quanto uma hora do recurso consome da estrutura comparada a uma hora de peso 1 (ex.: poltrona 0,5 se ocupa metade do espaço e da equipe de um consultório). Custo próprio: parcela, aluguel ou manutenção do próprio recurso (aparelho, por exemplo), já incluída nas despesas da DRE; ele vai só para esse recurso e o restante é rateado. Médico por hora de referência: use quando o médico-sócio não recebe honorário como custo na DRE; o custo-hora passa a cobrar o tempo dele pelo valor informado.</p></div>';
  }

  /* ================= Exportação ================= */
  function exportar(nome, sheets) {
    if (!S.dl) { toast('O download não está disponível nesta visualização. Abra a plataforma no claude.ai.'); return; }
    loadXLSX().then(function (X) {
      var wb = X.utils.book_new();
      sheets.forEach(function (s) { var ws = X.utils.aoa_to_sheet(s.aoa); ws['!cols'] = s.cols || [{ wch: 44 }].concat(s.aoa[0].slice(1).map(function () { return { wch: 14 }; })); X.utils.book_append_sheet(wb, ws, s.name.slice(0, 31)); });
      var buf = X.write(wb, { bookType: 'xlsx', type: 'array' });
      return S.dl.save({ filename: nome, data: new Uint8Array(buf) });
    }).then(function (r) { if (r) toast('Arquivo ' + nome + ' pronto.'); }).catch(function (e) { if (!e || e.code !== 'declined') toast('Não foi possível gerar o arquivo: ' + (e && e.message || e)); });
  }
  function rnd2(v) { return Math.round(v * 100) / 100; }
  function expDem(kind) {
    var a = ano(), d = dadosDem(kind, a), defs = kind === 'dre' ? T.DRE : T.DFC, ix = idxs(), ixR = ix.filter(function (m) { return d.real.has[m]; });
    var FO = fecha(kind, T.somaMeses(d.orcS, ix), siAte(kind, a, ix[0], 'orc')), FR = fecha(kind, T.somaMeses(d.real.v, ixR), siAte(kind, a, ix[0], 'real'));
    var dre = kind === 'dre', p4 = function (x) { return Math.round(x * 10000) / 10000; };
    var cmp = [[perLabel(), 'Orçado'].concat(dre ? ['% RB orçado'] : [], ['Realizado'], dre ? ['% RB realizado'] : [], ['Variação R$', 'Variação %'])].concat(defs.map(function (l) {
      var o = l.k === 'saldo' ? FO[l.id] : T.exibe(l, FO[l.id]), r = ixR.length ? (l.k === 'saldo' ? FR[l.id] : T.exibe(l, FR[l.id])) : null;
      return [l.n, rnd2(o)].concat(dre ? [FO.rb ? p4(o / FO.rb) : ''] : [], [r == null ? '' : rnd2(r)], dre ? [r != null && FR.rb ? p4(r / FR.rb) : ''] : [], [r == null ? '' : rnd2(r - o), r == null || !o ? '' : rnd2((r - o) / Math.abs(o) * 100) / 100]);
    }));
    function mensal(base, pc) {
      return [[pc ? '% da receita bruta' : 'R$'].concat(T.MESES)].concat(defs.map(function (l) {
        return [l.n].concat(range(0, 11).map(function (m) {
          if (base === 'real' && !d.real.has[m]) return '';
          var F = base === 'orc' ? fecha(kind, T.somaMeses(d.orcS, [m]), siAte(kind, a, m, 'orc')) : fecha(kind, T.somaMeses(d.real.v, [m]), siAte(kind, a, m, 'real'));
          var x = l.k === 'saldo' ? F[l.id] : T.exibe(l, F[l.id]);
          return pc ? (F.rb ? p4(x / F.rb) : '') : rnd2(x);
        }));
      }));
    }
    exportar((kind === 'dre' ? 'DRE' : 'DFC') + '_' + a + '_' + cfg().clinica.replace(/[^\wÀ-ú]+/g, '_') + '.xlsx', [{ name: 'Orçado x Realizado', aoa: cmp }, { name: 'Realizado mês a mês', aoa: mensal('real') }].concat(dre ? [{ name: 'Realizado mês a mês (%)', aoa: mensal('real', true) }] : [], [{ name: 'Orçado mês a mês', aoa: mensal('orc') }], dre ? [{ name: 'Orçado mês a mês (%)', aoa: mensal('orc', true) }] : []));
  }
  function expPrec() {
    var rows = precRows();
    var aoa = [['Ordem', 'Procedimento', 'Linha', 'Preço PIX', 'Preço cartão', 'Impostos PIX', 'Impostos cartão', 'Taxa cartão', 'Honorário PIX', 'Honorário cartão', 'CMV', 'CSV insumos', 'Custo extra', 'Margem PIX', 'Margem PIX %', 'Margem cartão', 'Margem cartão %', 'Situação']].concat(rows.map(function (r) {
      var u = r.u; return [r.p.o, r.p.n, grupoNome(r.p.g), rnd2(u.E), rnd2(u.I), rnd2(u.F), rnd2(u.J), rnd2(u.Sc), rnd2(u.Np), rnd2(u.Nc), rnd2(u.cmv), rnd2(u.csvIns), rnd2(u.P), rnd2(u.pix.mg), Math.round(u.pix.mgp * 10000) / 10000, rnd2(u.car.mg), Math.round(u.car.mgp * 10000) / 10000, ST[r.st][0]];
    }));
    var im = insMap(), ficha = [['Ordem', 'Procedimento', 'Insumo', 'Classificação', 'Grupo', 'Qtd', 'Custo unit.', 'Total']];
    (S.procs || []).forEach(function (p) { (p.r || []).forEach(function (it) { var i = im[it[0]]; if (!i) return; ficha.push([p.o, p.n, i.n, T.CATS[i.cat].n, T.CATS[i.cat].grupo, it[1], rnd2(i.c), rnd2(it[1] * i.c)]); }); });
    exportar('Precificacao_' + cfg().clinica.replace(/[^\wÀ-ú]+/g, '_') + '.xlsx', [{ name: 'Precificação', aoa: aoa, cols: [{ wch: 7 }, { wch: 52 }, { wch: 24 }] }, { name: 'Fichas técnicas', aoa: ficha, cols: [{ wch: 7 }, { wch: 52 }, { wch: 36 }, { wch: 28 }] }]);
  }
  function expOrc() {
    var a = ano(), o = orcDoc(a); if (!o) return;
    var pm = procMap(), R = O(a);
    var vol = [['Procedimento'].concat(T.MESES, ['Total'])].concat(Object.keys(o.vol || {}).filter(function (k) { return pm[k]; }).map(function (k) { return [pm[k].n].concat(o.vol[k].map(T.num), [sum(o.vol[k])]); }));
    var dre = [['R$'].concat(T.MESES, ['Ano'])].concat(T.DRE.map(function (l) {
      var ms = range(0, 11).map(function (m) { return rnd2(T.exibe(l, T.fechaDRE(T.somaMeses(R.dre, [m]))[l.id])); });
      return [l.n].concat(ms, [rnd2(T.exibe(l, T.fechaDRE(T.somaMeses(R.dre, range(0, 11)))[l.id]))]);
    }));
    exportar('Orcamento_' + a + '.xlsx', [{ name: 'DRE orçada', aoa: dre }, { name: 'Volumes', aoa: vol }]);
  }

  /* ================= Administração TBW ================= */
  var ACT_ADM = {}, IN_ADM = {};
  S.adm = { ok: false, carregando: false, erro: null, clinicas: [], perfis: [], membros: [], novo: { tipo: 'clinica', papel: 'cliente', clinica: '', senha: '' } };
  function admCarregar() {
    if (S.adm.carregando) return;
    S.adm.carregando = true;
    Promise.all([
      ctx.supa.from('clinicas').select('*').order('nome'),
      ctx.supa.from('perfis').select('*').order('nome'),
      ctx.supa.from('membros').select('*')
    ]).then(function (r) {
      var e = r.filter(function (x) { return x.error; })[0];
      S.adm.carregando = false; S.adm.ok = true;
      if (e) { S.adm.erro = e.error.message; } else { S.adm.erro = null; S.adm.clinicas = r[0].data || []; S.adm.perfis = r[1].data || []; S.adm.membros = r[2].data || []; }
      later(true);
    });
  }
  function senhaAleatoria() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', a = new Uint32Array(10), out = '';
    crypto.getRandomValues(a); a.forEach(function (n) { out += abc[n % abc.length]; });
    return out;
  }
  function vAdmin() {
    var A = S.adm;
    if (!A.ok) { admCarregar(); return top('Administração TBW', 'Carregando clínicas e usuários…') + '<div class="view"><div class="card stack"><div class="skel"></div><div class="skel" style="width:70%"></div></div></div>'; }
    if (!A.novo.clinica && A.clinicas.length) A.novo.clinica = (ctx.clinica || A.clinicas[0]).id;
    if (!A.novo.senha) A.novo.senha = senhaAleatoria();
    var nUsu = {}; A.membros.forEach(function (m) { nUsu[m.clinica_id] = (nUsu[m.clinica_id] || 0) + 1; });
    var nomeClin = {}; A.clinicas.forEach(function (c) { nomeClin[c.id] = c.nome; });
    var clinOpts = A.clinicas.map(function (c) { return [c.id, c.nome]; });
    var clinRows = A.clinicas.map(function (c) {
      return '<tr><td class="nm"><input class="inp cell" id="ac-n-' + c.id + '" data-in="admclinnome" data-id="' + c.id + '" value="' + esc(c.nome) + '" aria-label="Nome da clínica"></td>' +
        '<td><span class="chip ' + (c.ativo ? 'good' : 'warn') + '">' + (c.ativo ? 'Ativa' : 'Inativa') + '</span></td><td class="n">' + (nUsu[c.id] || 0) + '</td><td class="muted">' + new Date(c.criado_em).toLocaleDateString('pt-BR') + '</td>' +
        '<td><div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn sm" data-act="admabrir" data-id="' + c.id + '">Abrir</button><button class="btn ghost sm" data-act="admclinativo" data-id="' + c.id + '" data-v="' + (c.ativo ? 0 : 1) + '">' + (c.ativo ? 'Desativar' : 'Reativar') + '</button></div></td></tr>';
    }).join('');
    var userRows = A.perfis.map(function (p) {
      var ms = A.membros.filter(function (m) { return m.user_id === p.user_id; });
      var acesso = p.tbw_admin ? '<span class="chip info">Administrador TBW · todas as clínicas</span>' : (ms.length ? ms.map(function (m) {
        return '<span class="chip ' + (m.papel === 'editor' ? 'cmv' : m.papel === 'cliente' || m.papel === 'gestor' ? 'info' : m.papel === 'cadastro' ? 'warn' : 'csv') + '">' + esc(nomeClin[m.clinica_id] || 'Clínica') + ' · ' + (PAPEL[m.papel] || m.papel) + ' <button class="x" data-act="admdesvinc" data-u="' + p.user_id + '" data-c="' + m.clinica_id + '" aria-label="Remover acesso">✕</button></span>';
      }).join(' ') : '<span class="muted">Sem clínica</span>');
      var eu = p.user_id === ctx.uid;
      return '<tr><td><b>' + esc(p.nome || '—') + '</b>' + (eu ? ' <span class="chip">você</span>' : '') + (p.trocar_senha ? ' <span class="chip warn">senha provisória</span>' : '') + '<br><span class="muted">' + esc(p.email) + '</span></td>' +
        '<td><div class="row" style="gap:4px">' + acesso + '</div></td><td><span class="chip ' + (p.ativo ? 'good' : 'bad') + '">' + (p.ativo ? 'Ativo' : 'Desativado') + '</span></td>' +
        '<td><div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn sm" data-act="admsenha" data-id="' + p.user_id + '">Nova senha</button>' + (eu ? '' : '<button class="btn ghost sm' + (p.ativo ? ' danger' : '') + '" data-act="admativo" data-id="' + p.user_id + '" data-v="' + (p.ativo ? 0 : 1) + '">' + (p.ativo ? 'Desativar' : 'Reativar') + '</button>') + '</div></td></tr>';
    }).join('');
    var N = A.novo;
    var userOpts = A.perfis.filter(function (p) { return !p.tbw_admin; }).map(function (p) { return [p.user_id, (p.nome || p.email) + ' · ' + p.email]; });
    return top('Administração TBW', A.clinicas.length + ' clínicas · ' + A.perfis.length + ' usuários') + '<div class="view">' +
      (A.erro ? '<div class="banner"><span><b>Erro ao carregar.</b> ' + esc(A.erro) + '</span><button class="btn sm" data-act="admrecarregar">Tentar de novo</button></div>' : '') +
      '<div class="card"><header><div><h2>Clínicas</h2><p>Cada clínica tem dados isolados: precificação, orçamento, realizado e de-para do ERP.</p></div>' +
      '<div class="row"><input class="inp" id="adm-nova-clin" placeholder="Nome da nova clínica" style="width:260px"><button class="btn pri" data-act="admclincriar">Criar clínica</button></div></header>' +
      '<div class="tw"><table class="t"><thead><tr><th>Clínica</th><th>Situação</th><th class="n">Usuários</th><th>Criada em</th><th></th></tr></thead><tbody>' + (clinRows || '<tr><td colspan="5" class="muted">Nenhuma clínica ainda.</td></tr>') + '</tbody></table></div></div>' +
      '<div class="card"><header><div><h2>Novo usuário</h2><p>A pessoa entra com a senha provisória e define a própria senha no primeiro acesso.</p></div></header><div class="fields">' +
      '<label class="f">Nome<input class="inp" id="nu-nome" autocomplete="off"></label>' +
      '<label class="f">E-mail<input class="inp" id="nu-email" type="email" autocomplete="off"></label>' +
      '<label class="f">Senha provisória<input class="inp" id="nu-senha" value="' + esc(N.senha) + '" data-in="admnovo" data-k="senha"></label>' +
      '<label class="f">Tipo de acesso' + sel('nu-tipo', [['clinica', 'Usuário de clínica'], ['admin', 'Administrador TBW']], N.tipo, 'data-in="admnovo" data-k="tipo"') + '</label>' +
      (N.tipo === 'clinica' ? '<label class="f">Clínica' + sel('nu-clin', clinOpts.length ? clinOpts : [['', 'Crie uma clínica antes']], N.clinica, 'data-in="admnovo" data-k="clinica"') + '</label>' +
        '<label class="f">Permissão' + sel('nu-papel', PAPEIS, N.papel, 'data-in="admnovo" data-k="papel"') + '</label>' : '') +
      '</div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="admcriaruser">Criar usuário</button><button class="btn ghost" data-act="admgerar">Gerar outra senha</button><span class="note">Administrador TBW vê e edita todas as clínicas e gerencia usuários.</span></div></div>' +
      '<div class="card"><header><div><h2>Usuários</h2><p>Cliente (médico): Resumo do mês, Desempenho, DRE, Fluxo de caixa, Simulador, Custo-hora e Precificação, sem editar. Gestor da clínica: todas as telas da clínica; edita só o cadastro de procedimentos, insumos e fichas técnicas. Cadastro (secretária): só Procedimentos e Insumos, para cadastrar e editar; não vê margens nem resultados. Edição (equipe TBW): altera tudo e importa os dados. Consulta (equipe TBW): vê tudo sem editar.</p></div></header>' +
      '<div class="tw"><table class="t"><thead><tr><th>Usuário</th><th>Acesso</th><th>Situação</th><th></th></tr></thead><tbody>' + (userRows || '<tr><td colspan="4" class="muted">Nenhum usuário.</td></tr>') + '</tbody></table></div>' +
      (userOpts.length && clinOpts.length ? '<div class="row" style="margin-top:12px"><span class="note">Dar acesso a outra clínica:</span>' + sel('vinc-u', userOpts, '', 'aria-label="Usuário"') + sel('vinc-c', clinOpts, '', 'aria-label="Clínica"') + sel('vinc-p', PAPEIS, 'cliente', 'aria-label="Permissão"') + '<button class="btn" data-act="admvinc">Vincular</button></div>' : '') +
      '</div></div>';
  }
  var PAPEIS = [['cliente', 'Cliente (médico)'], ['gestor', 'Gestor da clínica'], ['cadastro', 'Cadastro (secretária)'], ['editor', 'Edição (equipe TBW)'], ['leitura', 'Consulta (equipe TBW)']];
  function admExec(p, okMsg) {
    return Promise.resolve(p).then(function (r) {
      if (r && r.error) throw r.error;
      if (okMsg) toast(okMsg);
      S.adm.ok = false; admCarregar();
      return r;
    }).catch(function (e) { toast('Não foi possível concluir: ' + (e && e.message || e)); });
  }
  Object.assign(ACT_ADM, {
    admrecarregar: function () { S.adm.ok = false; render(); },
    admclincriar: function () {
      var nome = (($('#adm-nova-clin') || {}).value || '').trim(); if (!nome) { toast('Informe o nome da clínica.'); return; }
      admExec(ctx.supa.from('clinicas').insert({ nome: nome }), 'Clínica ' + nome + ' criada. Abra a clínica e importe a planilha de precificação.');
    },
    admclinativo: function (b) { admExec(ctx.supa.from('clinicas').update({ ativo: b.dataset.v === '1' }).eq('id', b.dataset.id), 'Situação da clínica atualizada.'); },
    admabrir: function (b) { ctx.trocarClinica(b.dataset.id); },
    admgerar: function () { S.adm.novo.senha = senhaAleatoria(); render(); },
    admcriaruser: function () {
      var N = S.adm.novo, nome = ($('#nu-nome').value || '').trim(), email = ($('#nu-email').value || '').trim(), senha = ($('#nu-senha').value || '').trim();
      if (!nome || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Informe nome e um e-mail válido.'); return; }
      if (senha.length < 8) { toast('A senha provisória precisa de pelo menos 8 caracteres.'); return; }
      if (N.tipo === 'clinica' && !N.clinica) { toast('Escolha a clínica do usuário.'); return; }
      var corpo = { acao: 'criar', nome: nome, email: email, senha: senha, tbw_admin: N.tipo === 'admin', clinica_id: N.tipo === 'clinica' ? N.clinica : null, papel: N.papel };
      toast('Criando usuário…');
      ctx.api(corpo).then(function () {
        S.adm.novo.senha = senhaAleatoria();
        confirmar('Usuário criado', 'Envie a ' + nome + ' o endereço da plataforma, o e-mail ' + email + ' e a senha provisória abaixo. No primeiro acesso a pessoa define a própria senha.', 'Fechar', null);
        S.ui.modal.input = senha; render();
        S.adm.ok = false; admCarregar();
      }).catch(function (e) { toast('Não foi possível criar: ' + e.message); });
    },
    admsenha: function (b) {
      var id = b.dataset.id, nova = senhaAleatoria();
      confirmar('Nova senha provisória', 'O usuário entra com esta senha e precisa trocá-la no próximo acesso. Ajuste se quiser e confirme.', 'Definir senha', function (v) {
        var s = (v || '').trim(); if (s.length < 8) { toast('A senha precisa de pelo menos 8 caracteres.'); return; }
        ctx.api({ acao: 'senha', user_id: id, senha: s }).then(function () { toast('Senha provisória definida. Envie ao usuário: ' + s); S.adm.ok = false; admCarregar(); }).catch(function (e) { toast('Não foi possível: ' + e.message); });
      });
      S.ui.modal.input = nova; render();
    },
    admativo: function (b) {
      var ativo = b.dataset.v === '1';
      ctx.api({ acao: 'ativo', user_id: b.dataset.id, ativo: ativo }).then(function () { toast(ativo ? 'Usuário reativado.' : 'Usuário desativado.'); S.adm.ok = false; admCarregar(); }).catch(function (e) { toast('Não foi possível: ' + e.message); });
    },
    admvinc: function () {
      var u = $('#vinc-u').value, c = $('#vinc-c').value, p = $('#vinc-p').value;
      admExec(ctx.supa.from('membros').upsert({ user_id: u, clinica_id: c, papel: p }), 'Acesso concedido.');
    },
    admdesvinc: function (b) {
      admExec(ctx.supa.from('membros').delete().eq('user_id', b.dataset.u).eq('clinica_id', b.dataset.c), 'Acesso removido.');
    }
  });
  Object.assign(IN_ADM, {
    admclinnome: function (t) { var n = t.value.trim(); if (n) admExec(ctx.supa.from('clinicas').update({ nome: n }).eq('id', t.dataset.id), 'Nome da clínica atualizado.'); },
    admnovo: function (t) { S.adm.novo[t.dataset.k] = t.value; if (t.dataset.k === 'tipo') render(); }
  });

  /* ================= Modal, toast e tooltip ================= */
  function overlays() {
    var h = '';
    if ((S.ui.view === 'precificacao' || S.ui.view === 'procedimentos') && S.ui.sel) h += drawer();
    if (S.ui.modal) h += '<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true"><h2>' + esc(S.ui.modal.t) + '</h2><p>' + esc(S.ui.modal.m) + '</p>' + (S.ui.modal.input != null ? '<input class="inp" id="modal-in" value="' + esc(S.ui.modal.input) + '" aria-label="Valor">' : '') + '<div class="row" style="justify-content:flex-end">' + (S.ui.modal.fn ? '<button class="btn" data-act="mno">Cancelar</button>' : '') + '<button class="btn pri" data-act="myes">' + esc(S.ui.modal.ok || 'Confirmar') + '</button></div></div></div>';
    if (S.ui.toast) h += '<div class="toast" role="status">' + esc(S.ui.toast) + '</div>';
    return h;
  }
  var tTimer = 0;
  function toast(m) { S.ui.toast = m; clearTimeout(tTimer); if (m) tTimer = setTimeout(function () { S.ui.toast = null; later(true); }, 4200); later(true); }
  function confirmar(t, m, ok, fn) { S.ui.modal = { t: t, m: m, ok: ok, fn: fn }; render(); }
  var tip = null;
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) { if (tip) tip.style.display = 'none'; return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip); }
    tip.textContent = el.getAttribute('data-tip'); tip.style.display = 'block';
  });
  document.addEventListener('mousemove', function (e) {
    if (!tip || tip.style.display !== 'block') return;
    var w = tip.offsetWidth, h = tip.offsetHeight, x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14; if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
  });

  /* ================= Ações ================= */
  function proc() { return procMap()[S.ui.sel]; }
  function editProc(fn) { var p = proc(); if (!p || !S.canWrite) return; fn(p); touch(); saveProcs(); later(true); }
  function hPadrao(g) { // honorário mais comum na linha de receita (ou na clínica)
    var todos = {}, linha = {}, best = null;
    (S.procs || []).forEach(function (p) { if (!(p.pr > 0)) return; var k = String(+p.h || 0); todos[k] = (todos[k] || 0) + 1; if (p.g === g) linha[k] = (linha[k] || 0) + 1; });
    var src = Object.keys(linha).length ? linha : todos;
    Object.keys(src).forEach(function (k) { if (best === null || src[k] > src[best]) best = k; });
    return best === null ? 0 : +best;
  }
  function novoProc(dados) { // procedimento cadastrado na plataforma: id próprio (pt001…) para não colidir com a planilha
    var mx = 0, mo = 0;
    (S.procs || []).forEach(function (p) { var m = /^pt(\d+)$/.exec(p.id); if (m) mx = Math.max(mx, +m[1]); mo = Math.max(mo, +p.o || 0); });
    var g = dados.g || 'est';
    var p = Object.assign({ n: 'Novo procedimento', g: g, pr: 0, h: hPadrao(g), x: 0, r: [] }, dados, { id: 'pt' + String(mx + 1).padStart(3, '0'), o: mo + 1, plat: true });
    S.procs = S.procs || []; S.procs.push(p); touch(); saveProcs(); return p;
  }
  function nomesProd() { var n = {}; Object.keys(S.prod || {}).forEach(function (k) { var d = S.prod[k]; if (k !== 'depara' && d && d.itens) Object.keys(d.itens).forEach(function (x) { n[x] = 1; }); }); return Object.keys(n); }
  function focaNome() { var el = document.getElementById('pp-n'); if (el) { el.focus(); el.select(); } }
  function mantemPlat(b) { // ao carregar uma planilha nova, os procedimentos cadastrados na plataforma continuam
    var plat = (S.procs || []).filter(function (p) { return p.plat; }), ins = b.ins.slice(), troca = {}, n = 0, velhos = {};
    (S.procs || []).forEach(function (p) { velhos[T.semAcento(p.n)] = p; });
    var procs = b.procs.map(function (p) { // tempos e recurso do custo-hora não vêm da planilha: ficam os da plataforma
      var v = velhos[T.semAcento(p.n)]; if (!v) return p; var q = Object.assign({}, p);
      ['ts', 'tm', 'rc'].forEach(function (k) { if (v[k] != null && v[k] !== '') q[k] = v[k]; }); return q;
    });
    if (!plat.length) return { ins: ins, procs: procs, n: 0, troca: troca };
    var nomes = {}, porNome = {}, im = insMap(), mi = 0, mo = 0;
    procs.forEach(function (p) { nomes[T.semAcento(p.n)] = p.id; mo = Math.max(mo, +p.o || 0); });
    ins.forEach(function (i) { porNome[T.semAcento(i.n)] = i.id; mi = Math.max(mi, +String(i.id).slice(1) || 0); });
    plat.forEach(function (p) {
      var ja = nomes[T.semAcento(p.n)];
      if (ja) { troca[p.id] = ja; return; } // a planilha passou a ter o procedimento: vale a versão dela
      var q = clone(p); q.o = ++mo;
      q.r = (p.r || []).map(function (it) {
        var old = im[it[0]]; if (!old) return null; var k = T.semAcento(old.n);
        if (!porNome[k]) { var ni = clone(old); ni.id = 'i' + String(++mi).padStart(3, '0'); ins.push(ni); porNome[k] = ni.id; }
        return [porNome[k], it[1]];
      }).filter(Boolean);
      procs.push(q); n++;
    });
    return { ins: ins, procs: procs, n: n, troca: troca };
  }
  function orcAtual() { return orcDoc(ano()); }
  function editOrc(fn) { var o = orcAtual(); if (!o || !S.canWrite) return; fn(o); touch(); saveOrc(ano()); later(true); }
  function editCfg(fn) { if (!S.canWrite) return; S.cfg = S.cfg || {}; fn(S.cfg); touch(); saveCfg(); later(true); }
  function novoOrc(a, base, cresc) {
    var o;
    if (base) {
      o = clone(base); o.ano = a; o.exemplo = false; o.status = 'elaboracao';
      var f = 1 + (cresc || 0) / 100;
      Object.keys(o.vol || {}).forEach(function (k) { o.vol[k] = o.vol[k].map(function (v) { return Math.round(T.num(v) * f); }); });
      Object.keys(o.desp || {}).forEach(function (k) { o.desp[k] = o.desp[k].map(function (v) { return Math.round(T.num(v) * f); }); });
      var prevR = O(a - 1), si = T.num(base.saldoInicial);
      var dfcA = {}; T.DFC_LEAVES.forEach(function (id) { dfcA[id] = sum(prevR.dfc[id]); });
      o.saldoInicial = Math.round(T.fechaDFC(dfcA, si).sf);
    } else {
      o = { ano: a, exemplo: false, status: 'elaboracao', mixCartao: 0.6, prazos: { cartao: 1, fornecedores: 1, honorarios: 1, impostos: 1 }, saldoInicial: 0, vol: {}, desp: {}, caixa: {} };
    }
    S.orcs[String(a)] = o; touch(); saveOrc(a); render();
  }

  var ACT = {
    per: function (b) { S.ui.per = b.dataset.v; render(); },
    pforma: function (b) { S.ui.prec.forma = b.dataset.v; render(); },
    pst: function (b) { S.ui.prec.st = b.dataset.v; render(); },
    psort: function (b) { var k = b.dataset.k, P = S.ui.prec; if (P.sort === k) P.dir = -P.dir; else { P.sort = k; P.dir = /^(n|g)$/.test(k) || k === 'o' ? 1 : -1; } render(); },
    psel: function (b) { S.ui.sel = b.dataset.id; S.ui.meta = null; render(); },
    pclose: function () { S.ui.sel = null; render(); },
    gost: function (b, e) { e.preventDefault(); S.ui.prec.st = b.dataset.v; location.hash = '#precificacao'; },
    gosel: function (b) { S.ui.sel = b.dataset.id; location.hash = '#precificacao'; },
    rdel: function (b) { editProc(function (p) { p.r.splice(+b.dataset.i, 1); }); },
    radd: function () {
      var nome = ($('#r-add-ins') || {}).value || '', q = parseBR(($('#r-add-q') || {}).value || '1') || 1;
      var ins = (S.insumos || []).filter(function (i) { return i.n === nome.trim(); })[0];
      if (!ins) { toast('Escolha um insumo da lista.'); return; }
      editProc(function (p) { var ex = p.r.filter(function (it) { return it[0] === ins.id; })[0]; if (ex) ex[1] += q; else p.r.push([ins.id, q]); });
    },
    chaba: function (b) { S.ui.ch.aba = b.dataset.v; render(); },
    chrk: function (b) { S.ui.ch.rk = b.dataset.v; render(); },
    chso: function (b) { S.ui.ch.so = b.dataset.v; render(); },
    chtso: function (b) { S.ui.ch.tso = b.dataset.v; render(); },
    chforma: function (b) { S.ui.ch.forma = b.dataset.v; render(); },
    chbase: function (b) { S.ui.ch.base = +b.dataset.v; render(); },
    chsort: function (b) { var k = b.dataset.k, U = S.ui.ch; if (U.sort === k) U.dir = -U.dir; else { U.sort = k; U.dir = /^(n|o|rcN)$/.test(k) ? 1 : -1; } render(); },
    chexp: function () { expCH(); },
    chtexp: function () { expTempos(); },
    eradd: function () { estSet(function (d) { var mx = 0; d.recursos.forEach(function (r) { var m = /^r(\d+)$/.exec(r.id); if (m) mx = Math.max(mx, +m[1]); }); d.recursos.push({ id: 'r' + (mx + 1), n: 'Novo recurso', tipo: 'sala', qtd: 1, horasDia: null, linhas: [], peso: 1, custoMes: 0 }); }); },
    erdel: function (b) { var id = b.dataset.id; estSet(function (d) { d.recursos = d.recursos.filter(function (r) { return r.id !== id; }); }); toast('Recurso removido. Procedimentos que usavam ele voltam para o recurso automático.'); },
    erlin: function (b) { var id = b.dataset.id, g = b.dataset.g; estSet(function (d) { d.recursos.forEach(function (r) { var i = r.linhas.indexOf(g); if (r.id === id) { if (i >= 0) r.linhas.splice(i, 1); else r.linhas.push(g); } else if (i >= 0) r.linhas.splice(i, 1); }); }); },
    pnovo: function () {
      if (!S.canWrite) return;
      if (S.ui.view === 'procedimentos') {
        var n = novoProc({ g: S.ui.pr.g || 'est' }); S.ui.pr.novo = n.id; render();
        var el = document.getElementById('pr-n-' + n.id); if (el) { el.focus(); el.select(); } return;
      }
      var p = novoProc({ g: S.ui.prec.g || 'est' });
      S.ui.prec.st = ''; S.ui.prec.q = ''; S.ui.sel = p.id; S.ui.meta = null; render(); focaNome();
    },
    pdup: function (b) {
      var o = (b && b.dataset.id ? procMap()[b.dataset.id] : null) || proc(); if (!o || !S.canWrite) return;
      var d = { n: o.n + ' (cópia)', g: o.g, pr: o.pr, h: o.h, x: o.x, r: clone(o.r || []) }; ['ts', 'tm', 'rc'].forEach(function (k) { if (o[k] != null) d[k] = o[k]; });
      var p = novoProc(d);
      if (S.ui.view === 'procedimentos' && !S.ui.sel) { S.ui.pr.novo = p.id; render(); var el = document.getElementById('pr-n-' + p.id); if (el) { el.focus(); el.select(); } }
      else { S.ui.sel = p.id; S.ui.meta = null; render(); focaNome(); }
      toast('Cópia criada como #' + p.o + '. Ajuste o nome, o preço e a ficha técnica.');
    },
    prficha: function (b) { S.ui.sel = b.dataset.id; S.ui.meta = null; render(); },
    prf: function (b) { S.ui.pr.f = b.dataset.v; S.ui.pr.novo = null; render(); },
    pdel: function (b) {
      var p = (b && b.dataset.id ? procMap()[b.dataset.id] : null) || proc(); if (!p || !S.canWrite || soCadastro()) return;
      var anos = Object.keys(S.orcs || {}).filter(function (a) { var o = S.orcs[a]; return o && o.vol && o.vol[p.id]; });
      if (anos.length) { toast('Este procedimento está no orçamento de ' + anos.join(' e ') + '. Tire-o do orçamento antes de excluir.'); return; }
      var R = PR.resolve(nomesProd(), S.prod.depara, S.procs), lig = Object.keys(R).filter(function (n) { return R[n].id === p.id; });
      confirmar('Excluir ' + p.n + '?', 'O procedimento sai da precificação.' +
        (lig.length ? ' ' + lig.length + (lig.length === 1 ? ' nome do sistema da clínica ligado a ele fica' : ' nomes do sistema da clínica ligados a ele ficam') + ' sem correspondência e o CMV desses atendimentos deixa de entrar na DRE.' : '') +
        (p.plat ? '' : ' Ele veio da planilha de precificação: se a planilha for carregada de novo, ele volta.'), 'Excluir', function () {
        S.procs = S.procs.filter(function (x) { return x.id !== p.id; });
        var mp = (S.prod.depara || {}).map || {}, man = Object.keys(mp).filter(function (k) { return mp[k] === p.id; });
        if (man.length) { var d = Object.assign({}, S.prod.depara); d.map = Object.assign({}, mp); man.forEach(function (k) { delete d.map[k]; }); d.atualizadoEm = iso(); d.por = S.uid || null; S.prod.depara = d; save('producao/depara', function () { return S.prod.depara; }, 300); }
        S.ui.sel = null; if (S.ui.pr.novo === p.id) S.ui.pr.novo = null; touch(); saveProcs(); toast(p.n + ' excluído da precificação.'); render();
      });
    },
    mpcria: function (b) {
      if (!S.canWrite) return;
      var nome = b.dataset.n, p = novoProc({ n: nomeLimpo(nome), g: classificaProcedimento(nome), pr: +b.dataset.pr || 0 });
      salvaMapa(nome, p.id);
      toast(nomeLimpo(nome) + ' entrou na precificação como #' + p.o + ', preço ' + R2(p.pr) + '. Falta a ficha técnica: abra o procedimento em Precificação.');
    },
    paplica: function (b) { var v = +b.dataset.v; editProc(function (p) { p.pr = v; }); toast('Preço PIX atualizado para ' + R2(v) + '.'); },
    inovo: function () {
      if (!S.canWrite) return; var mx = 0; (S.insumos || []).forEach(function (i) { mx = Math.max(mx, +i.id.slice(1) || 0); });
      var id = 'i' + String(mx + 1).padStart(3, '0'); S.insumos.unshift({ id: id, n: 'Novo insumo', u: 'unidade', c: 0, cat: 'med' });
      S.ui.ins = { q: '', cat: '' }; touch(); saveIns(); render(); var el = document.getElementById('in-' + id); if (el) { el.focus(); el.select(); }
    },
    oadd: function () { var id = ($('#o-add-sel') || {}).value; if (!id) { toast('Escolha um procedimento.'); return; } editOrc(function (o) { o.vol = o.vol || {}; o.vol[id] = T.z12(); }); },
    odel: function (b) { editOrc(function (o) { delete o.vol[b.dataset.id]; }); },
    orep: function (b) { var k = b.dataset.k, id = b.dataset.id; editOrc(function (o) { o[k] = o[k] || {}; var arr = o[k][id] || T.z12(); var v = T.num(arr[0]); o[k][id] = T.z12().map(function () { return v; }); }); },
    ocopia: function () { var a = ano(); novoOrc(a, orcDoc(a - 1), S.ui.orcCresc); },
    ovazio: function () { novoOrc(ano(), null); },
    dreView: function (b) { S.ui.dreView = b.dataset.v; S.ui.dreViewSet = true; render(); },
    dfcView: function (b) { S.ui.dfcView = b.dataset.v; render(); },
    dreBase: function (b) { S.ui.dreBase = b.dataset.v; render(); },
    dreFmt: function (b) { S.ui.dreFmt = b.dataset.v; render(); },
    dfcBase: function (b) { S.ui.dfcBase = b.dataset.v; render(); },
    drill: function (b) { var k = b.dataset.id; S.ui.open[k] = !S.ui.open[k]; render(); },
    'exp-dre': function () { expDem('dre'); }, 'exp-dfc': function () { expDem('dfc'); }, 'exp-prec': expPrec, 'exp-orc': expOrc,
    'imp-cancel': function () { S.ui.imp = null; render(); },
    'bimp-cancel': function () { S.ui.impB = null; render(); },
    'bimp-go': importarBanco,
    'cimp-cancel': function () { S.ui.impC = null; render(); },
    'pimp-cancel': function () { S.ui.impP = null; render(); },
    'pimp-go': function () {
      var P = S.ui.impP; if (!P) return;
      var subst = Object.keys(P.res.meses).filter(function (k) { return P.sel[k] && S.prod[k]; });
      if (subst.length) confirmar('Substituir procedimentos já gravados?', subst.join(', ') + ' já têm procedimentos realizados. Os dados deste arquivo substituem os anteriores nesses meses.', 'Gravar e substituir', importarProd);
      else importarProd();
    },
    'exp-mproc': expMP,
    mprk: function (b) { S.ui.mp.rk = b.dataset.v; render(); },
    mpdp: function () { S.ui.mp.dp = !S.ui.mp.dp; render(); },
    mpsort: function (b) { var k = b.dataset.k, U = S.ui.mp; if (U.sort === k) U.dir = -U.dir; else { U.sort = k; U.dir = /^(n|g|rank)$/.test(k) ? 1 : -1; } render(); },
    'cimp-go': function () {
      var C = S.ui.impC; if (!C) return;
      var subst = Object.keys(C.res.meses).filter(function (k) { return C.sel[k] && S.cartao[k]; });
      if (subst.length) confirmar('Substituir vendas já importadas?', subst.join(', ') + ' já têm relatório da maquininha. Os dados deste arquivo substituem os anteriores nesses meses.', 'Gravar e substituir', importarCartao);
      else importarCartao();
    },
    'of-con': ofConectar,
    'of-sinc': function () { ofApi({ acao: 'sincronizar', meses: 3 }, ofSincMsg); },
    'of-del': function (b) { var id = b.dataset.id; confirmar('Desvincular a instituição?', 'A sincronização automática dessa instituição para. Os lançamentos já gravados continuam na plataforma.', 'Desvincular', function () { ofApi({ acao: 'desvincular', itemId: id }, function () { return 'Instituição desvinculada.'; }); }); },
    'imp-go': function () {
      var I = S.ui.imp; if (!I || !I.res) return;
      var ks = Object.keys(I.res.meses).filter(function (k) { return I.sel[k]; });
      var subst = ks.filter(function (k) { return S.real[k]; });
      if (subst.length) confirmar('Substituir realizado já gravado?', subst.length + ' dos ' + ks.length + ' meses marcados já têm realizado (' + subst.join(', ') + '). Eles serão substituídos pelos dados deste arquivo.', 'Importar e substituir', importar);
      else importar();
    },
    'erp-limpa': function () {
      confirmar('Remover o realizado de exemplo?', 'Os meses marcados como exemplo serão apagados. O orçamento e a precificação não mudam.', 'Remover', function () {
        var ks = Object.keys(S.real).filter(function (k) { return S.real[k].fonte === 'exemplo'; });
        ks.reduce(function (p, k) { return p.then(function () { return del('realizado/' + k); }); }, Promise.resolve()).then(function () { toast(ks.length + ' meses de exemplo removidos.'); });
      });
    },
    cmodo: function (b) { editCfg(function (c) { c.modo = b.dataset.v; }); },
    mno: function () { S.ui.modal = null; render(); },
    myes: function () { var f = S.ui.modal && S.ui.modal.fn, inp = document.getElementById('modal-in'), v = inp ? inp.value : null; S.ui.modal = null; render(); if (f) f(v); },
    senha: function () { ctx.trocarSenha(); },
    comocliente: function () {
      S.ui.comoCliente = !S.ui.comoCliente;
      S.canWrite = escritaNaTela();
      route(); if (('#' + S.ui.view) !== location.hash) location.hash = '#' + S.ui.view;
      render(); window.scrollTo(0, 0);
    },
    sair: function () { ctx.sair(); }
  };

  var IN = {
    ano: function (t) { S.ui.ano = +t.value; S.ui.mes = null; render(); },
    trocaclin: function (t) { ctx.trocarClinica(t.value); },
    mes: function (t) { S.ui.mes = +t.value; if (S.ui.per === 'ano') S.ui.per = 'ytd'; render(); },
    pq: function (t) { S.ui.prec.q = t.value; render(); },
    pg: function (t) { S.ui.prec.g = t.value; render(); },
    rsmes: function (t) { S.ui.rs = t.value; render(); },
    prq: function (t) { S.ui.pr.q = t.value; S.ui.pr.novo = null; render(); },
    prgf: function (t) { S.ui.pr.g = t.value; S.ui.pr.novo = null; render(); },
    prnome: function (t) { var v = t.value.replace(/\s+/g, ' ').trim(); if (!v) { later(true); return; } editProcId(t.dataset.id, function (p) { p.n = v; }); },
    prg: function (t) { editProcId(t.dataset.id, function (p) { p.g = t.value; }); },
    prpr: function (t) { var v = Math.max(0, parseBR(t.value)); editProcId(t.dataset.id, function (p) { p.pr = Math.round(v * 100) / 100; }); },
    prh: function (t) { var v = parseBR(t.value) / 100; editProcId(t.dataset.id, function (p) { p.h = Math.min(0.95, Math.max(0, v)); }); },
    prx: function (t) { var v = Math.max(0, parseBR(t.value)); editProcId(t.dataset.id, function (p) { p.x = Math.round(v * 100) / 100; }); },
    chq: function (t) { S.ui.ch.q = t.value; render(); },
    chtq: function (t) { S.ui.ch.tq = t.value; render(); },
    chg: function (t) { S.ui.ch.g = t.value; render(); },
    chrcf: function (t) { S.ui.ch.rc = t.value; render(); },
    chtop: function (t) { S.ui.ch.top = t.value; render(); },
    chts: function (t) { editProcId(t.dataset.id, function (p) { var v = Math.round(parseBR(t.value)); if (v > 0) p.ts = v; else delete p.ts; }); },
    chtm: function (t) { editProcId(t.dataset.id, function (p) { var v = Math.round(parseBR(t.value)); if (v > 0) p.tm = v; else delete p.tm; }); },
    chrc: function (t) { editProcId(t.dataset.id, function (p) { if (t.value) p.rc = t.value; else delete p.rc; }); },
    'tempos-file': function (t) { var f = t.files && t.files[0]; t.value = ''; importaTempos(f); },
    edias: function (t) { var v = parseBR(t.value); estSet(function (d) { if (v > 0 && v <= 31) d.dias = v; }); },
    ehoras: function (t) { var v = parseBR(t.value); estSet(function (d) { if (v > 0 && v <= 24) d.horas = v; }); },
    eocup: function (t) { var v = parseBR(t.value) / 100; estSet(function (d) { if (v > 0 && v <= 1) d.ocupRef = v; }); },
    emodo: function (t) { estSet(function (d) { d.medico.modo = t.value === 'hora' ? 'hora' : 'honorario'; }); },
    evh: function (t) { var v = Math.max(0, parseBR(t.value)); estSet(function (d) { d.medico.valorHora = v; }); },
    erec: function (t) {
      var k = t.dataset.k, id = t.dataset.id, v = t.value;
      estSet(function (d) {
        var r = d.recursos.filter(function (x) { return x.id === id; })[0]; if (!r) return;
        if (k === 'n') r.n = v.replace(/\s+/g, ' ').trim() || r.n;
        else if (k === 'tipo') r.tipo = v;
        else if (k === 'qtd') r.qtd = Math.max(0, Math.round(parseBR(v)));
        else if (k === 'horasDia') { var h = parseBR(v); r.horasDia = h > 0 && h <= 24 ? h : null; }
        else if (k === 'peso') { var w = parseBR(v); r.peso = w > 0 ? w : 1; }
        else if (k === 'custoMes') r.custoMes = Math.max(0, parseBR(v));
      });
    },
    pnome: function (t) { var v = t.value.replace(/\s+/g, ' ').trim(); if (!v) { later(true); return; } editProc(function (p) { p.n = v; }); },
    ppr: function (t) { var v = Math.max(0, parseBR(t.value)); editProc(function (p) { p.pr = Math.round(v * 100) / 100; }); },
    ph: function (t) { var v = parseBR(t.value) / 100; editProc(function (p) { p.h = Math.min(0.95, Math.max(0, v)); }); },
    px: function (t) { var v = Math.max(0, parseBR(t.value)); editProc(function (p) { p.x = v; }); },
    pg2: function (t) { editProc(function (p) { p.g = t.value; }); },
    rq: function (t) { var v = parseBR(t.value); editProc(function (p) { var it = p.r[+t.dataset.i]; if (it) it[1] = v; }); },
    pmeta: function (t) { S.ui.meta = Math.min(0.95, Math.max(0, parseBR(t.value) / 100)); render(); },
    iq: function (t) { S.ui.ins.q = t.value; render(); },
    icatf: function (t) { S.ui.ins.cat = t.value; render(); },
    inome: function (t) { editIns(t, function (i) { i.n = t.value.trim() || i.n; }); },
    iun: function (t) { editIns(t, function (i) { i.u = t.value.trim(); }); },
    icus: function (t) { editIns(t, function (i) { i.c = Math.max(0, parseBR(t.value)); }); },
    icat: function (t) { editIns(t, function (i) { i.cat = t.value; }); },
    ovol: function (t) { editOrc(function (o) { o.vol[t.dataset.id] = o.vol[t.dataset.id] || T.z12(); o.vol[t.dataset.id][+t.dataset.m] = Math.max(0, Math.round(parseBR(t.value))); }); },
    odesp: function (t) { editOrc(function (o) { o.desp = o.desp || {}; o.desp[t.dataset.id] = o.desp[t.dataset.id] || T.z12(); o.desp[t.dataset.id][+t.dataset.m] = parseBR(t.value); }); },
    ocx: function (t) { editOrc(function (o) { o.caixa = o.caixa || {}; o.caixa[t.dataset.id] = o.caixa[t.dataset.id] || T.z12(); o.caixa[t.dataset.id][+t.dataset.m] = Math.max(0, parseBR(t.value)); }); },
    omix: function (t) { editOrc(function (o) { o.mixCartao = Math.min(1, Math.max(0, parseBR(t.value) / 100)); }); },
    opz: function (t) { editOrc(function (o) { o.prazos = o.prazos || {}; o.prazos[t.dataset.k] = Math.min(6, Math.max(0, Math.round(parseBR(t.value)))); }); },
    osi: function (t) { editOrc(function (o) { o.saldoInicial = parseBR(t.value); }); },
    ostatus: function (t) { editOrc(function (o) { o.status = t.value; o.exemplo = t.value === 'exemplo'; }); },
    ocresc: function (t) { S.ui.orcCresc = parseBR(t.value); },
    erpnome: function (t) { if (!S.canWrite) return; S.erpcfg = S.erpcfg || {}; S.erpcfg.erp = t.value; saveErpCfg(); },
    'erp-file': function (t) { abrirImport(t.files && t.files[0]); t.value = ''; },
    'banco-file': function (t) { abrirBanco(t.files && t.files[0]); t.value = ''; },
    'cartao-file': function (t) { abrirCartao(t.files && t.files[0]); t.value = ''; },
    'prod-file': function (t) { abrirProd(t.files && t.files[0]); t.value = ''; },
    psheet: function (t) { var P = S.ui.impP; P.sheet = +t.value; P.sel = {}; prepProd(); prodCalc(); render(); },
    pcol: function (t) { var P = S.ui.impP; P.cols[t.dataset.k] = t.value === '' ? null : +t.value; P.sel = {}; prodCalc(); render(); },
    pmes: function (t) { S.ui.impP.sel[t.dataset.k] = t.checked; render(); },
    pmesrel: function (t) { var P = S.ui.impP; if (/^\d{4}-\d{2}$/.test(t.value)) { P.mes = t.value; P.sel = {}; prodCalc(); render(); } },
    mptop: function (t) { S.ui.mp.top = t.value; render(); },
    mpq: function (t) { S.ui.mp.q = t.value; render(); },
    mpmap: function (t) { salvaMapa(t.dataset.n, t.value); },
    bconome: function (t) { if (!S.canWrite) return; S.erpcfg = S.erpcfg || {}; S.erpcfg.banco = t.value; saveErpCfg(); },
    cartnome: function (t) { if (!S.canWrite) return; S.erpcfg = S.erpcfg || {}; S.erpcfg.cartao = t.value; saveErpCfg(); },
    bsheet: function (t) { var B = S.ui.impB; B.sheet = +t.value; B.sel = {}; prepBanco(); bancoCalc(); render(); },
    bcol: function (t) { var B = S.ui.impB; B.cols[t.dataset.k] = t.value === '' ? null : +t.value; B.sel = {}; bancoCalc(); render(); },
    brot: function (t) { var B = S.ui.impB; B.rotulo = t.value.trim() || B.rotulo; bancoCalc(); render(); },
    bmes: function (t) { S.ui.impB.sel[t.dataset.k] = t.checked; render(); },
    csheet: function (t) { var C = S.ui.impC; C.sheet = +t.value; C.sel = {}; prepCartao(); cartaoCalc(); render(); },
    ccol: function (t) { var C = S.ui.impC; C.cols[t.dataset.k] = t.value === '' ? null : +t.value; C.sel = {}; cartaoCalc(); render(); },
    cmes: function (t) { S.ui.impC.sel[t.dataset.k] = t.checked; render(); },
    cmesv: function (t) { S.ui.conc.mes = +t.value; render(); },
    ccontav: function (t) { S.ui.conc.conta = t.value; render(); },
    cq: function (t) { S.ui.conc.q = t.value; render(); },
    simv: function (t) {
      var k = t.dataset.k, raw = String(t.value || '').trim(), v = parseBR(raw), PCT = { ocupacao: 1, parcela: 1, meta: 1, queda: 1 };
      simSet(function (d) { if (k === 'parcela' && !raw) d.parcela = null; else d[k] = PCT[k] ? Math.min(1, Math.max(0, v / 100)) : Math.max(0, v); });
    },
    simmeses: function (t) { simSet(function (d) { d.meses = +t.value; }); },
    simfixo: function (t) { simSet(function (d) { d.fixo[t.dataset.k] = t.checked; }); },
    simval: function (t) { var raw = String(t.value || '').trim(); simSet(function (d) { if (!raw) delete d.valor[t.dataset.k]; else d.valor[t.dataset.k] = Math.max(0, parseBR(raw)); }); },
    simcx: function (t) { simSet(function (d) { d.caixa[t.dataset.k] = t.checked; }); },
    simproc: function (t) { S.ui.sim.proc = t.value; render(); },
    simdur: function (t) { S.ui.sim.dur = Math.max(0, parseBR(t.value)); render(); },
    isheet: function (t) { S.ui.imp.sheet = +t.value; S.ui.imp.dest = {}; S.ui.imp.sel = {}; prepSheet(); impCalc(); render(); },
    icol: function (t) { var I = S.ui.imp; I.cols[t.dataset.k] = t.value === '' ? null : +t.value; I.sel = {}; impCalc(); render(); },
    idest: function (t) { var I = S.ui.imp; I.dest[t.dataset.cat] = t.value; impCalc(); render(); },
    imes: function (t) { S.ui.imp.sel[t.dataset.k] = t.checked; render(); },
    dpsave: function (t) { if (!S.canWrite) return; S.depara[t.dataset.cat] = t.value; saveDepara(); },
    cnome: function (t) { editCfg(function (c) { c.clinica = t.value.trim() || c.clinica; }); },
    ct: function (t) { editCfg(function (c) { c.t = Math.min(0.6, Math.max(0, parseBR(t.value) / 100)); }); },
    cc: function (t) { editCfg(function (c) { c.c = Math.min(0.3, Math.max(0, parseBR(t.value) / 100)); }); },
    cfc: function (t) { var v = String(t.value || '').trim(); editCfg(function (c) { if (!v) delete c.fc; else c.fc = Math.round((1 + Math.min(100, Math.max(0, parseBR(v))) / 100) * 10000) / 10000; }); },
    cmeta: function (t) { editCfg(function (c) { c.meta = Math.min(0.95, Math.max(0, parseBR(t.value) / 100)); }); },
    cano: function (t) { var v = Math.round(parseBR(t.value)); if (v > 2000 && v < 2100) { editCfg(function (c) { c.ano = v; }); S.ui.ano = v; } },
    'base-file': function (t) {
      var f = t.files && t.files[0]; t.value = ''; if (!f || !S.canWrite) return;
      toast('Lendo ' + f.name + '…');
      parseBase(f).then(function (b) {
        var go = function () {
          var M = mantemPlat(b); S.insumos = M.ins; S.procs = M.procs;
          if (Object.keys(M.troca).length && S.prod.depara && S.prod.depara.map) { var dp = Object.assign({}, S.prod.depara); dp.map = Object.assign({}, dp.map); Object.keys(dp.map).forEach(function (k) { if (M.troca[dp.map[k]]) dp.map[k] = M.troca[dp.map[k]]; }); S.prod.depara = dp; write('producao/depara', dp); }
          S.cfg = S.cfg || { clinica: ctx.clinica.nome, modo: 'planilha', meta: 0.35, ano: new Date().getFullYear() };
          if (b.t != null && isFinite(b.t)) S.cfg.t = b.t; if (b.c != null && isFinite(b.c)) S.cfg.c = b.c; if (b.fc) S.cfg.fc = b.fc; else delete S.cfg.fc; if (b.modo) S.cfg.modo = b.modo; S.cfg.origem = b.nome;
          touch(); write('base/insumos', { items: S.insumos, atualizadoEm: iso() }); write('base/procedimentos', { items: S.procs, atualizadoEm: iso() }); write('config/geral', S.cfg);
          toast('Base atualizada: ' + b.procs.length + ' procedimentos e ' + b.ins.length + ' insumos' + (M.n ? ', mais ' + M.n + (M.n === 1 ? ' procedimento cadastrado' : ' procedimentos cadastrados') + ' na plataforma' : '') + '.'); render();
        };
        toast(null);
        var ign = b.ignoradas.length ? ' ' + b.ignoradas.length + (b.ignoradas.length === 1 ? ' linha da aba de precificação ficou' : ' linhas da aba de precificação ficaram') + ' de fora por estarem sem nome de procedimento (#N/A): ' + b.ignoradas.map(function (x) { return x.linha; }).join(', ') + '.' : '';
        if (S.procs) confirmar('Substituir a base de precificação?', b.nome + ' traz ' + b.procs.length + ' procedimentos e ' + b.ins.length + ' insumos. Preços, honorários, fichas técnicas e custos atuais serão substituídos.' + ((S.procs || []).some(function (p) { return p.plat; }) ? ' Os procedimentos cadastrados na plataforma continuam (se a planilha já tiver um com o mesmo nome, vale o da planilha).' : '') + ign, 'Substituir base', go);
        else go();
      }).catch(function (e) { toast('Não foi possível importar a planilha: ' + (e && e.message || e) + '.'); });
    }
  };
  Object.assign(ACT, ACT_ADM); Object.assign(IN, IN_ADM);
  function editIns(t, fn) { if (!S.canWrite) return; var i = (S.insumos || []).filter(function (x) { return x.id === t.dataset.id; })[0]; if (!i) return; fn(i); touch(); saveIns(); later(true); }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]'); if (!a) return;
    var f = ACT[a.dataset.act]; if (f) f(a, e);
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t.dataset || !t.dataset.in) return;
    if (t.dataset.in === 'pq' || t.dataset.in === 'iq' || t.dataset.in === 'cq' || t.dataset.in === 'mpq' || t.dataset.in === 'chq' || t.dataset.in === 'chtq' || t.dataset.in === 'prq') return;
    var f = IN[t.dataset.in]; if (f) f(t, e);
    if (S.ui.pend) later(true);
  });
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t.dataset) return;
    if (t.dataset.in === 'pq' || t.dataset.in === 'iq' || t.dataset.in === 'cq' || t.dataset.in === 'mpq' || t.dataset.in === 'chq' || t.dataset.in === 'chtq' || t.dataset.in === 'prq') IN[t.dataset.in](t);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('inp') && e.target.tagName === 'INPUT') { e.target.blur(); }
    if (e.key === 'Escape') { if (S.ui.modal) { S.ui.modal = null; render(); } else if (S.ui.sel) { S.ui.sel = null; render(); } }
  });
  document.addEventListener('focusin', function (e) { if (e.target.classList && e.target.classList.contains('cell')) { try { e.target.select(); } catch (x) { } } });
  document.addEventListener('focusout', function () { setTimeout(function () { if (S.ui.pend) { var a = document.activeElement; if (!a || !/INPUT|TEXTAREA/.test(a.tagName)) later(true); } }, 0); });
  document.addEventListener('dragover', function (e) { var d = e.target.closest && e.target.closest('[data-drop]'); if (d) { e.preventDefault(); d.classList.add('on'); } });
  document.addEventListener('dragleave', function (e) { var d = e.target.closest && e.target.closest('[data-drop]'); if (d) d.classList.remove('on'); });
  document.addEventListener('drop', function (e) {
    var d = e.target.closest && e.target.closest('[data-drop]'); if (!d) return;
    e.preventDefault(); d.classList.remove('on'); if (!S.canWrite) return;
    var f = e.dataTransfer.files[0], tp = d.dataset.drop;
    if (tp === 'banco') abrirBanco(f); else if (tp === 'cartao') abrirCartao(f); else if (tp === 'prod') abrirProd(f); else abrirImport(f);
  });

  boot();
}
