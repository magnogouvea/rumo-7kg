const DIAS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const st = { aba: 'treino', iso: hojeLocal(), dia: null, peso: null, feitos: {} };

/* ---------- configuração (fica só neste aparelho) ---------- */
function lerCfg(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
function gravarCfg(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
const cfg = { api: lerCfg('rumo_api'), token: lerCfg('rumo_token') };
// textos que mudam de pessoa para pessoa (aba App_Config da planilha)
let conf = {};
async function carregarConfig() {
  try { conf = (await chamar('getConfig')) || {}; } catch (e) { conf = {}; }
  if (conf.Titulo) document.title = conf.Titulo;
}

/* ---------- utilitários ---------- */
async function chamar(action, payload) {
  if (!cfg.api || !cfg.token) { trocarAba('ajustes'); throw new Error('Configure a API e a chave.'); }
  let resp;
  try {
    // corpo em texto simples: evita o "preflight" de CORS que o Apps Script não responde
    resp = await fetch(cfg.api, { method: 'POST', body: JSON.stringify(Object.assign({ token: cfg.token, action }, payload || {})) });
  } catch (e) { throw new Error('Sem conexão com a API.'); }
  let j;
  try { j = await resp.json(); } catch (e) { throw new Error('Resposta inválida da API (confira o link).'); }
  if (!j.ok) throw new Error(j.error || 'Erro na API.');
  return j.data;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function hojeLocal() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function somaDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}
function br(iso) { const [y, m, d] = iso.split('-'); return d + '/' + m; }
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.style.display = 'block';
  setTimeout(() => t.style.display = 'none', 4000);
}
function chave(ex, s) { return ex + '|' + s; }

/* ---------- navegação ---------- */
function trocarAba(aba) {
  st.aba = aba;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('ativo', b.dataset.aba === aba));
  window.scrollTo(0, 0);
  if (aba === 'ajustes') return renderAjustes();
  if (aba === 'peso') carregarPeso(); else if (!st.dia || st.dia.iso !== st.iso) carregarDia(); else render();
}
function mudarDia(n) { st.iso = n === 0 ? hojeLocal() : somaDias(st.iso, n); carregarDia(); }

async function carregarDia() {
  document.getElementById('app').classList.add('carregando');
  try {
    st.dia = await chamar('getDia', { iso: st.iso });
    st.feitos = {};
    st.dia.feitos.forEach(f => st.feitos[chave(f.Exercicio, f.Serie)] = f);
    render();
  } catch (e) { toast('Erro ao carregar: ' + e.message); }
  document.getElementById('app').classList.remove('carregando');
}

function topoData() {
  const hoje = st.iso === hojeLocal();
  return `<div class="topo">
    <button class="btn-nav" onclick="mudarDia(-1)">‹</button>
    <div class="data">${DIAS[st.dia.dia]}, ${br(st.iso)}${hoje ? ' · hoje' : ''}</div>
    ${hoje ? '' : '<button class="btn-hoje" onclick="mudarDia(0)">Hoje</button>'}
    <button class="btn-nav" onclick="mudarDia(1)">›</button>
  </div>`;
}

function render() {
  if (st.aba === 'treino') renderTreino();
  else if (st.aba === 'cardapio') renderCardapio();
}


/* ---------- estimativa de calorias ----------
   Estimativa, não medida: usa o MET do exercício (Compêndio de Atividades Físicas),
   o peso corporal, o tempo de cada série (≈4 s por repetição), o descanso e um
   pequeno extra pelo trabalho de levantar a carga. Erro típico: ±30%. */
function pesoCorporal() {
  const v = parseFloat(String(lerCfg('rumo_peso')).replace(',', '.'));
  return v > 30 ? v : 75;
}
async function atualizarPesoCorporal() {
  try {
    const p = await chamar('getPeso');
    const ult = (p.semanas || []).filter(x => x.peso !== '' && x.peso != null).pop();
    const kg = ult ? parseFloat(String(ult.peso).replace(',', '.')) : NaN;
    if (kg > 30) { gravarCfg('rumo_peso', String(kg)); if (st.aba === 'treino' && st.dia) renderTreino(); }
  } catch (e) {}
}
function num(t) {
  const n = String(t || '').replace(',', '.').match(/\d+(\.\d+)?/g);
  if (!n) return NaN;
  return n.slice(0, 2).map(Number).reduce((a, b) => a + b, 0) / Math.min(n.length, 2);
}
function metCardio(nome) {
  const n = nome.toLowerCase();
  if (/hiit|tiro/.test(n)) return 7;
  if (/escada/.test(n)) return 8;
  if (/remo|el[ií]ptico/.test(n)) return 6.5;
  if (/bike|bicicleta/.test(n)) return 6.8;
  if (/inclinad/.test(n)) return 6;
  if (/cont[ií]nuo|corrida/.test(n)) return 6.5;
  if (/caminhada/.test(n)) return 3.8;
  return 5;
}
function ehCardio(e) {
  return /cardio|caminhada|bike|esteira|el[ií]ptico|remo\b|escada/i.test(e.Exercicio) && /min|tiro/i.test(e.Reps);
}
// kcal de UMA série feita (f = registro com Carga e Reps)
function kcalSerie(e, f) {
  const kg = pesoCorporal();
  if (ehCardio(e)) {
    let min = num(e.Reps);
    if (/tiro/i.test(e.Reps)) min = min * 2; // 30 s forte + 90 s leve
    return (metCardio(e.Exercicio) * kg * (min || 15)) / 60;
  }
  const reps = num(f && f.Reps) || num(e.Reps) || 10;
  const seg = /\bs\b|seg|min/.test(String(e.Reps)) ? (/min/.test(e.Reps) ? num(e.Reps) * 60 : num(e.Reps)) * (/cada/.test(e.Reps) ? 2 : 1)
                                                   : reps * 4 * (/cada|por perna|por lado/.test(e.Reps) ? 2 : 1);
  const met = e.Series > 1 ? 6 : 3;            // musculação vigorosa / mobilidade e core
  let kcal = met * kg * seg / 3600;
  const carga = num(f && f.Carga);
  if (carga > 0) kcal += carga * reps * 0.5 * 9.81 / 4184 / 0.25; // trabalho mecânico, 25% de eficiência
  kcal += 1.8 * kg * (Number(e.Descanso) || 0) / 3600;            // descanso entre séries
  return kcal;
}
function kcalExercicio(e) {
  let t = 0;
  for (let s = 1; s <= e.Series; s++) { const f = st.feitos[chave(e.Exercicio, s)]; if (f) t += kcalSerie(e, f); }
  return t;
}
// atualiza só os números (sem redesenhar a tela, para não perder o campo que está sendo digitado)
function atualizarKcal(id) {
  const idx = Number(String(id).match(/^e(\d+)s/)[1]);
  const e = st.dia.exercicios[idx];
  const el = document.getElementById('kc' + idx);
  if (el && e) { const k = kcalExercicio(e); el.textContent = k ? '🔥 ≈ ' + Math.round(k) + ' kcal' : ''; }
  const tot = document.getElementById('kcalTotal');
  if (tot) tot.firstChild.textContent = '🔥 ≈ ' + Math.round(kcalDia()) + ' kcal gastas no treino ';
}
function kcalDia() {
  const d = st.dia;
  return d.exercicios.reduce((a, e) => a + kcalExercicio(e), 0) + d.mobilidade.reduce((a, m) => a + kcalExercicio(m), 0);
}

/* ---------- aba Treino ---------- */
function renderTreino() {
  const d = st.dia;
  let total = 0, feitas = 0;
  d.exercicios.forEach(e => { total += e.Series; for (let s = 1; s <= e.Series; s++) if (st.feitos[chave(e.Exercicio, s)]) feitas++; });
  const mobFeitos = d.mobilidade.filter(m => st.feitos[chave(m.Exercicio, 1)]).length;

  let h = topoData();
  h += `<h1>${esc(d.treino)}</h1>
        <span class="badge">${d.fase === 'Dezembro' ? 'Fase dezembro' : 'Fase atual'}</span>
        ${conf.DicaTreino ? `<div class="sub" style="margin-top:8px">${esc(conf.DicaTreino)}</div>` : ''}`;
  if (total) h += `<div class="barra"><div style="width:${Math.round(feitas / total * 100)}%"></div></div>
        <div class="sub">${feitas} de ${total} séries feitas</div>`;
  const kTot = Math.round(kcalDia());
  h += `<div class="kcal-total" id="kcalTotal">🔥 ≈ ${kTot} kcal gastas no treino <span>(estimativa para ${String(pesoCorporal()).replace('.', ',')} kg)</span></div>`;

  h += `<div class="card" style="margin-top:16px"><details>
          <summary><span class="nome">🧘 Mobilidade diária</span><span class="sub">${mobFeitos}/${d.mobilidade.length}</span></summary>
          <div style="margin-top:8px">${d.mobilidade.map(m => itemSimples(m, 'Mobilidade diária')).join('')}</div>
        </details></div>`;

  if (!d.exercicios.length) {
    h += `<div class="vazio">🛌 Dia de descanso.<br>Aproveite para fazer a mobilidade e se recuperar.</div>`;
  }
  d.exercicios.forEach((e, idx) => { h += cardExercicio(e, idx); });
  document.getElementById('app').innerHTML = h;
}

// Link do vídeo: usa a coluna "Video" da planilha, se houver; senão abre a busca no YouTube.
function linkVideo(e) {
  const nome = String(e.Exercicio).replace(/^Diástase \d+:\s*/, '').replace(/^Cardio:\s*/, '');
  const url = /^https?:\/\//.test(e.Video || '') ? e.Video
    : 'https://www.youtube.com/results?search_query=' + encodeURIComponent('como fazer ' + nome + ' execução correta');
  return `<a class="video" href="${esc(url)}" target="_blank" rel="noopener">▶ Ver como faz</a>`;
}

function itemSimples(m, treino) {
  const on = !!st.feitos[chave(m.Exercicio, 1)];
  return `<div class="item">
      <div class="txt"><div>${esc(m.Exercicio)}</div><div class="meta">${esc(m.Reps)}</div>${linkVideo(m)}</div>
      <button class="check ${on ? 'on' : ''}" onclick='marcar(${JSON.stringify(m.Exercicio)}, 1, ${JSON.stringify(treino)}, 0, false, this)'>✓</button>
    </div>`;
}

function cardExercicio(e, idx) {
  const comCarga = e.Series > 1;
  let completo = true;
  let series = '';
  for (let s = 1; s <= e.Series; s++) {
    const f = st.feitos[chave(e.Exercicio, s)];
    if (!f) completo = false;
    const id = 'e' + idx + 's' + s;
    series += `<div class="serie">
      <span class="n">Série ${s}</span>
      ${comCarga ? `<input id="${id}c" inputmode="decimal" placeholder="kg" value="${esc(f ? f.Carga : '')}" onchange='atualizar(${JSON.stringify(e.Exercicio)}, ${s}, ${JSON.stringify(e.Treino)}, "${id}")'>
                    <input id="${id}r" inputmode="numeric" placeholder="reps" value="${esc(f ? f.Reps : '')}" onchange='atualizar(${JSON.stringify(e.Exercicio)}, ${s}, ${JSON.stringify(e.Treino)}, "${id}")'>`
                 : '<span style="flex:1"></span>'}
      <button class="check ${f ? 'on' : ''}" onclick='marcar(${JSON.stringify(e.Exercicio)}, ${s}, ${JSON.stringify(e.Treino)}, ${e.Descanso}, ${comCarga}, this, "${id}")'>✓</button>
    </div>`;
  }
  const u = st.dia.ultima[e.Exercicio];
  return `<div class="card ${completo ? 'ok' : ''}">
    <div class="nome">${esc(e.Exercicio)}</div>
    <div class="meta">${e.Series} × ${esc(e.Reps)}${e.Descanso ? ' · descanso ' + fmtSeg(e.Descanso) : ''}</div>
    ${e.Obs ? `<div class="obs">${esc(e.Obs)}</div>` : ''}
    ${linkVideo(e)}
    ${(() => { const k = kcalExercicio(e); return `<span class="kcal" id="kc${idx}">${k ? '🔥 ≈ ' + Math.round(k) + ' kcal' : ''}</span>`; })()}
    ${u ? `<div class="ult">Última vez (${br(u.data)}): ${esc(u.carga)} kg${u.reps ? ' × ' + esc(u.reps) : ''}</div>` : ''}
    ${series}
  </div>`;
}

async function marcar(exercicio, serie, treino, descanso, comCarga, btn, id) {
  desbloquearSom();
  const k = chave(exercicio, serie);
  const feito = !st.feitos[k];
  const carga = comCarga ? document.getElementById(id + 'c').value.trim() : '';
  const reps = comCarga ? document.getElementById(id + 'r').value.trim() : '';
  if (feito) st.feitos[k] = { Exercicio: exercicio, Serie: String(serie), Carga: carga, Reps: reps };
  else delete st.feitos[k];
  btn.classList.toggle('on', feito);
  if (feito && descanso > 0) iniciarTimer(descanso);
  const y = window.scrollY; renderTreino(); window.scrollTo(0, y);
  try {
    await chamar('salvarSerie', { serie: { iso: st.iso, treino, exercicio, serie, carga, reps, feito } });
  } catch (e) {
    toast('Não salvou: ' + e.message);
    if (feito) delete st.feitos[k]; else st.feitos[k] = { Exercicio: exercicio, Serie: String(serie) };
    renderTreino();
  }
}

// Se a série já está marcada e você corrige kg ou reps depois, salva de novo.
async function atualizar(exercicio, serie, treino, id) {
  const k = chave(exercicio, serie);
  if (!st.feitos[k]) return;
  const carga = document.getElementById(id + 'c').value.trim();
  const reps = document.getElementById(id + 'r').value.trim();
  st.feitos[k].Carga = carga; st.feitos[k].Reps = reps;
  atualizarKcal(id);
  try { await chamar('salvarSerie', { serie: { iso: st.iso, treino, exercicio, serie, carga, reps, feito: true } }); }
  catch (e) { toast('Não salvou: ' + e.message); }
}

/* ---------- timer de descanso ---------- */
let timerFim = 0, timerId = null, audio = null;
function fmtSeg(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function iniciarTimer(seg) {
  timerFim = Date.now() + seg * 1000;
  const t = document.getElementById('timer');
  t.classList.remove('fim'); t.style.display = 'flex';
  clearInterval(timerId); timerId = setInterval(tick, 250); tick();
}
function somarTimer(s) { timerFim = Math.max(Date.now(), timerFim) + s * 1000; document.getElementById('timer').classList.remove('fim'); clearInterval(timerId); timerId = setInterval(tick, 250); }
function pararTimer() { clearInterval(timerId); document.getElementById('timer').style.display = 'none'; }
function tick() {
  const r = (timerFim - Date.now()) / 1000;
  document.getElementById('tempo').textContent = r > 0 ? fmtSeg(r) : 'Bora! 💪';
  if (r <= 0) {
    clearInterval(timerId);
    document.getElementById('timer').classList.add('fim');
    apitar(); if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
    setTimeout(pararTimer, 6000);
  }
}
function desbloquearSom() {
  try { if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) {}
}
function apitar() {
  if (!audio) return;
  [0, 0.35, 0.7].forEach(t => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.25, audio.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.25);
    o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.26);
  });
}

/* ---------- aba Cardápio ---------- */
function renderCardapio() {
  let h = topoData() + `<h1>Cardápio</h1><div class="sub">${esc(conf.MetaCardapio || 'Meta: ~2.400–2.500 kcal e 160 g de proteína')}</div><div style="height:12px"></div>`;
  st.dia.cardapio.forEach(c => {
    h += `<div class="card refeicao"><div class="hora">${esc(c.Horario)}</div>
          <div class="tit">${esc(c.Refeicao)}</div><div class="desc">${esc(c.Descricao)}</div></div>`;
  });
  document.getElementById('app').innerHTML = h;
}

/* ---------- aba Peso ---------- */
async function carregarPeso() {
  document.getElementById('app').innerHTML = '<div class="vazio">Carregando…</div>';
  try { st.peso = await chamar('getPeso'); renderPeso(); }
  catch (e) { toast('Erro ao carregar: ' + e.message); }
}

function renderPeso() {
  const p = st.peso;
  const r = Object.fromEntries(p.resumo.map(x => [x.rotulo, x.valor]));
  const cards = [
    ['Peso atual', r['Peso atual (kg)'], 'kg'], ['Meta', r['Meta (kg)'], 'kg'],
    ['Já perdeu', r['Total perdido (kg)'], 'kg'], ['Falta', r['Falta para a meta (kg)'], 'kg'],
    ['Média/semana', r['Média por semana (kg)'], 'kg'], ['Ritmo', valorPor(p.resumo, 'Ritmo'), '']
  ];
  let h = `<h1 style="margin-top:14px">${esc(conf.Titulo || 'Peso')}</h1><div class="sub">Pese-se toda segunda, em jejum.</div>
    <div class="grade" style="margin-top:14px">${cards.map(c => `<div class="card"><div class="r">${c[0]}</div>
      <div class="v" style="${c[0] === 'Ritmo' ? 'font-size:18px' : ''}">${esc(c[1] || '—')}${c[1] && c[2] ? ' <span class="r">' + c[2] + '</span>' : ''}</div></div>`).join('')}</div>
    <h2>Evolução</h2><div class="card">${grafico(p.semanas, r['Meta (kg)'])}</div>
    <h2>Registrar</h2>
    <div class="card">
      <label for="pesoIn">Peso (kg)</label><input id="pesoIn" class="campo" inputmode="decimal" placeholder="ex.: 88,6">
      <label for="cintIn">Cintura (cm) — opcional</label><input id="cintIn" class="campo" inputmode="decimal" placeholder="ex.: 94">
      <button class="btn-prim" onclick="salvarPeso()">Salvar na semana de ${br(segundaDe(hojeLocal()))}</button>
    </div>`;
  document.getElementById('app').innerHTML = h;
}

function valorPor(resumo, prefixo) {
  const x = resumo.find(i => String(i.rotulo).startsWith(prefixo));
  return x ? x.valor : '';
}

function segundaDe(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return somaDias(iso, -((wd + 6) % 7));
}

function grafico(semanas, metaTxt) {
  const pts = semanas.filter(s => s.peso);
  if (!pts.length) return '<div class="vazio">Sem pesagens ainda.</div>';
  const meta = parseFloat(String(metaTxt || '').replace(',', '.'));
  const vals = pts.map(s => s.peso).concat(isNaN(meta) ? [] : [meta]);
  const min = Math.floor(Math.min(...vals) - 0.5), max = Math.ceil(Math.max(...vals) + 0.5);
  const W = 600, H = 240, L = 40, R = 14, T = 14, B = 28;
  const x = i => L + (W - L - R) * (i / Math.max(1, semanas.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%">`;
  for (let v = min; v <= max; v++) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#2c2f34"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  if (!isNaN(meta)) s += `<line x1="${L}" x2="${W - R}" y1="${y(meta)}" y2="${y(meta)}" stroke="#34c759" stroke-dasharray="6 5"/><text x="${W - R}" y="${y(meta) - 6}" text-anchor="end" style="fill:#34c759">meta ${String(meta).replace('.', ',')}</text>`;
  const coords = semanas.map((w, i) => w.peso ? [x(i), y(w.peso), w] : null).filter(Boolean);
  s += `<polyline fill="none" stroke="#f2f3f5" stroke-width="3" points="${coords.map(c => c[0] + ',' + c[1]).join(' ')}"/>`;
  coords.forEach(c => s += `<circle cx="${c[0]}" cy="${c[1]}" r="5" fill="#f2f3f5"/>`);
  [0, Math.floor((semanas.length - 1) / 2), semanas.length - 1].forEach(i => { if (semanas[i] && semanas[i].data) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${br(semanas[i].data)}</text>`; });
  return s + '</svg>';
}

async function salvarPeso() {
  const peso = document.getElementById('pesoIn').value.trim().replace(',', '.');
  const cint = document.getElementById('cintIn').value.trim().replace(',', '.');
  if (!peso && !cint) return toast('Digite o peso ou a cintura.');
  if (peso && (isNaN(peso) || peso < 40 || peso > 200)) return toast('Peso inválido.');
  document.getElementById('app').classList.add('carregando');
  try { st.peso = await chamar('registrarPeso', { iso: hojeLocal(), peso, cintura: cint }); gravarCfg('rumo_peso', String(peso).replace(',', '.')); renderPeso(); }
  catch (e) { toast(e.message); }
  document.getElementById('app').classList.remove('carregando');
}

/* ---------- aba Ajustes ---------- */
function renderAjustes() {
  document.getElementById('app').innerHTML = `<div class="config">
    <h1 style="margin-top:14px">Ajustes</h1>
    <p>O link da API e a chave ficam salvos só neste aparelho.</p>
    <div class="card">
      <label for="apiIn">Link da API (Apps Script, termina em /exec)</label>
      <input id="apiIn" class="campo" style="font-size:15px" autocapitalize="off" autocorrect="off" value="${esc(cfg.api)}" placeholder="https://script.google.com/macros/s/.../exec">
      <label for="tokIn">Chave</label>
      <input id="tokIn" class="campo" type="password" autocapitalize="off" autocorrect="off" value="${esc(cfg.token)}">
      <button class="btn-prim" onclick="salvarAjustes()">Salvar e testar</button>
      <div id="cfgMsg"></div>
    </div></div>`;
}
async function salvarAjustes() {
  cfg.api = document.getElementById('apiIn').value.trim();
  cfg.token = document.getElementById('tokIn').value.trim();
  gravarCfg('rumo_api', cfg.api); gravarCfg('rumo_token', cfg.token);
  const msg = document.getElementById('cfgMsg');
  msg.className = ''; msg.textContent = 'Testando…';
  try {
    await chamar('getPeso');
    await carregarConfig();
    msg.className = 'ok-msg'; msg.textContent = 'Conectado! ✓';
    st.dia = null;
    setTimeout(() => trocarAba('treino'), 800);
  } catch (e) { msg.className = ''; msg.textContent = ''; toast(e.message); }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (cfg.api && cfg.token) { carregarConfig().then(carregarDia); atualizarPesoCorporal(); } else trocarAba('ajustes');
