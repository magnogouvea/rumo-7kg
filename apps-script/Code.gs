/**
 * Rumo aos -7 kg — API (Google Apps Script)
 *
 * O app (GitHub Pages) chama esta API com POST (corpo em texto JSON).
 * Toda chamada precisa da chave guardada em:
 *   Configurações do projeto → Propriedades do script → TOKEN
 * Para usar com outra planilha (ex.: outra pessoa), crie também a propriedade
 *   PLANILHA_ID com o ID da planilha dela.
 * A chave NUNCA vai para o repositório.
 *
 * Abas usadas na planilha:
 *   App_Treinos   -> Fase, Dia, Treino, Ordem, Exercicio, Series, Reps, Descanso, Obs
 *   App_Cardapio  -> Dia, Horario, Refeicao, Descricao
 *   App_Log       -> Data, Treino, Exercicio, Serie, Carga, Reps
 *   Acompanhamento-> peso semanal (A: Semana, B: Data, C: Peso, D: Cintura; resumo em I2:J8)
 */

// A planilha pode vir da propriedade PLANILHA_ID (uma API por pessoa); se não houver, usa esta.
const PLANILHA_PADRAO = '1-ko6ih-iAZoI_7sZbAwsQ8JyMqdgkqHfHnjpRWdH3Bw';
const INICIO_DEZEMBRO = '2026-12-07'; // a partir desta data usa a fase "Dezembro", se a planilha tiver essa fase

/* ---------- entrada da API ---------- */

function doGet() {
  return json_({ ok: true, app: 'Rumo aos -7 kg', info: 'Use POST com a chave.' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token) throw new Error('TOKEN não configurado no Apps Script.');
    if (req.token !== token) return json_({ ok: false, error: 'Chave inválida.' });

    let data;
    switch (req.action) {
      case 'getConfig':     data = getConfig_(); break;
      case 'getDia':        data = getDia_(req.iso); break;
      case 'salvarSerie':   data = salvarSerie_(req.serie); break;
      case 'getPeso':       data = getPeso_(); break;
      case 'registrarPeso': data = registrarPeso_(req.iso, req.peso, req.cintura); break;
      default: throw new Error('Ação desconhecida: ' + req.action);
    }
    return json_({ ok: true, data: data });
  } catch (err) {
    return json_({ ok: false, error: err.message });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- utilitários ---------- */

let SS_ = null, TZ_ = null;
function ss_() {
  if (SS_) return SS_;
  const id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID') || PLANILHA_PADRAO;
  return (SS_ = SpreadsheetApp.openById(id));
}
function tz_() { return TZ_ || (TZ_ = ss_().getSpreadsheetTimeZone()); }
function hojeISO_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function dataDeISO_(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12); }
function isoDe_(data) { return Utilities.formatDate(data, tz_(), 'yyyy-MM-dd'); }
function diaSemana_(iso) { const wd = dataDeISO_(iso).getDay(); return wd === 0 ? 7 : wd; } // 1=seg ... 7=dom
function validaISO_(iso) {
  if (!iso) return hojeISO_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('Data inválida.');
  return iso;
}

function linhas_(aba) {
  const sh = ss_().getSheetByName(aba);
  if (!sh) throw new Error('Aba "' + aba + '" não encontrada.');
  const v = sh.getDataRange().getDisplayValues();
  const cab = v.shift();
  return v.filter(r => r.join('') !== '').map(r => Object.fromEntries(cab.map((c, i) => [c, r[i]])));
}

/* ---------- ações ---------- */

function getDia_(iso) {
  iso = validaISO_(iso);
  const dia = diaSemana_(iso);
  const todos = linhas_('App_Treinos').map(t => Object.assign({}, t, {
    Ordem: Number(t.Ordem) || 0, Series: Number(t.Series) || 1, Descanso: Number(t.Descanso) || 0
  }));
  const temDezembro = todos.some(t => t.Fase === 'Dezembro');
  const fase = temDezembro && iso >= INICIO_DEZEMBRO ? 'Dezembro' : 'Atual';
  const porOrdem = (a, b) => a.Ordem - b.Ordem;
  const exercicios = todos.filter(t => t.Fase === fase && Number(t.Dia) === dia).sort(porOrdem);
  const mobilidade = todos.filter(t => t.Fase === 'Mobilidade').sort(porOrdem);

  const cardapio = linhas_('App_Cardapio')
    .filter(c => c.Dia === '*' || Number(c.Dia) === dia || (c.Dia === 'Treino' && dia <= 6))
    .sort((a, b) => a.Horario.localeCompare(b.Horario));

  const log = linhas_('App_Log');
  const feitos = log.filter(l => l.Data === iso);
  const ultima = {};
  log.filter(l => l.Data < iso && l.Carga !== '').forEach(l => {
    const u = ultima[l.Exercicio], serie = Number(l.Serie);
    if (!u || l.Data > u.data || (l.Data === u.data && serie > u.serie)) {
      ultima[l.Exercicio] = { data: l.Data, serie: serie, carga: l.Carga, reps: l.Reps };
    }
  });

  return {
    iso, dia, fase,
    treino: exercicios.length ? exercicios[0].Treino : 'Descanso',
    exercicios, mobilidade, cardapio, feitos, ultima
  };
}

/** Textos da aba App_Config (Chave | Valor). Sem a aba, volta vazio. */
function getConfig_() {
  const sh = ss_().getSheetByName('App_Config');
  if (!sh) return {};
  const conf = {};
  sh.getDataRange().getDisplayValues().slice(1).forEach(r => { if (r[0]) conf[r[0]] = r[1]; });
  return conf;
}

/** r = { iso, treino, exercicio, serie, carga, reps, feito } */
function salvarSerie_(r) {
  if (!r || !r.exercicio) throw new Error('Série inválida.');
  r.iso = validaISO_(r.iso);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = ss_().getSheetByName('App_Log');
    const v = sh.getDataRange().getDisplayValues();
    let linha = -1;
    for (let i = 1; i < v.length; i++) {
      if (v[i][0] === r.iso && v[i][2] === r.exercicio && v[i][3] === String(r.serie)) { linha = i + 1; break; }
    }
    if (!r.feito) { if (linha > 0) sh.deleteRow(linha); return true; }
    const valores = [[r.iso, r.treino || '', r.exercicio, String(r.serie), String(r.carga || ''), String(r.reps || '')]];
    if (linha > 0) sh.getRange(linha, 1, 1, 6).setValues(valores);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 6).setValues(valores);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function getPeso_() {
  const sh = ss_().getSheetByName('Acompanhamento');
  const semanas = sh.getRange('A2:D15').getValues().map(r => ({
    semana: r[0],
    data: r[1] instanceof Date ? isoDe_(r[1]) : '',
    peso: r[2] === '' ? null : Number(r[2]),
    cintura: r[3] === '' ? null : Number(r[3])
  }));
  const resumo = sh.getRange('I2:J8').getDisplayValues().map(r => ({ rotulo: r[0], valor: r[1] }));
  return { semanas, resumo, hoje: hojeISO_() };
}

/** Grava na linha da semana (segunda-feira) da data. */
function registrarPeso_(iso, peso, cintura) {
  iso = validaISO_(iso);
  const p = peso === '' || peso == null ? null : Number(peso);
  const c = cintura === '' || cintura == null ? null : Number(cintura);
  if (p !== null && (isNaN(p) || p < 40 || p > 200)) throw new Error('Peso inválido.');
  if (c !== null && (isNaN(c) || c < 40 || c > 200)) throw new Error('Cintura inválida.');
  const segunda = isoDe_(new Date(dataDeISO_(iso).getTime() - (diaSemana_(iso) - 1) * 86400000));
  const sh = ss_().getSheetByName('Acompanhamento');
  const i = sh.getRange('B2:B15').getValues().findIndex(r => r[0] instanceof Date && isoDe_(r[0]) === segunda);
  if (i < 0) throw new Error('Essa semana não está na planilha (vai de 23/11/2026 a 22/02/2027).');
  if (p !== null) sh.getRange(i + 2, 3).setValue(p);
  if (c !== null) sh.getRange(i + 2, 4).setValue(c);
  return getPeso_();
}

/** Rode uma vez pelo editor para testar a leitura da planilha (não precisa de chave). */
function testar() {
  Logger.log(JSON.stringify(getDia_()).slice(0, 500));
}
