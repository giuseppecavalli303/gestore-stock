// Compleanni dei clienti di Giuseppe per Google Calendar.
// La data di nascita si ricava dal codice fiscale del cliente (le ditte non ce l'hanno e restano fuori).
// Dati da un'esportazione CROSS (F8, Prop.d'acq. esistente = Si, firmato e concluso, venditore Giuseppe) con le colonne
// "CL della prop.d'acq." Cognome, Nome, Intest.riga1, Agg.al nome, Contatto 1 e 2, codice fiscale, piu' Data prop.d'acq.,
// Targa e Descrizione modello. Il file va copiato in agente/cross-compleanni.txt (escluso dal repo, come tutti i cross-*.txt).
// Escono in agente/rapporti/ (non pubblicata) e nel Drive privato di Giuseppe:
//   "Compleanni clienti.ics"  da importare in Google Calendar (calendar.google.com > Impostazioni > Importa)
//   "Compleanni clienti.pdf"  l'elenco mese per mese
// Ogni evento ha un UID fisso: reimportando il file aggiornato non si creano doppioni.
// I clienti in agente/clienti-esclusi.json non escono, come nella lista serale.
// Clienti nuovi: --nuovi scrive anche "Compleanni nuovi.ics" con i soli compleanni non ancora nel calendario
// (memoria in agente/compleanni-in-calendario.json, locale); dopo l'importazione --segna li segna come fatti.
// Un'esportazione nuova con la colonna del codice fiscale in c:\cross2\temp\export.txt viene presa da sola.
// La lista serale (clienti-venduti.js --mio) usa compleanniPerNome() per scrivere il compleanno accanto al cliente.
// Uso: node agente/compleanni-clienti.js [--nuovi] [--segna] [--drive "G:\Il mio Drive\lavoro\Clienti venduti"]

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chiaveNome } = require('./clienti-venduti.js');
const { stampaPdf } = require('./stampa-pdf.js');

const DIR = __dirname;
const FILE = path.join(DIR, 'cross-compleanni.txt');
const MEMORIA = path.join(DIR, 'compleanni-in-calendario.json');

// prende l'ultima esportazione di CROSS se e' quella dei compleanni (ha il codice fiscale) ed e' piu' nuova
function prendiEsportazione() {
  const src = 'c:/cross2/temp/export.txt';
  try {
    if (fs.statSync(src).mtimeMs <= (fs.existsSync(FILE) ? fs.statSync(FILE).mtimeMs : 0)) return false;
    const h = fs.readFileSync(src, 'utf8').split(/\r?\n/, 1)[0];
    if (!h.includes("CL della prop.d'acq. - codice fiscale") || !h.includes("Data prop.d'acq.")) return false;
    fs.copyFileSync(src, FILE);
    return true;
  } catch (e) { return false; }
}
const OUT = path.join(DIR, 'rapporti');
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// codice fiscale -> { anno, mese, giorno } (omocodia: le cifre possono essere sostituite da lettere)
function nascita(cf) {
  cf = (cf || '').toUpperCase().trim();
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(cf)) return null;
  const num = s => Number([...s].map(c => (/\d/.test(c) ? c : 'LMNPQRSTUV'.indexOf(c))).join(''));
  const yy = num(cf.slice(6, 8));
  const mese = 'ABCDEHLMPRST'.indexOf(cf[8]) + 1;
  let giorno = num(cf.slice(9, 11));
  if (giorno > 40) giorno -= 40;
  const oggi = new Date().getFullYear();
  const anno = 2000 + yy > oggi - 16 ? 1900 + yy : 2000 + yy; // i clienti sono maggiorenni
  if (giorno < 1 || giorno > new Date(anno, mese, 0).getDate()) return null;
  return { anno, mese, giorno };
}

const TITOLO = /^(Signora|Signorina|Signori|Signor|Sig\.ra|Sig\.na|Sigg\.|Sig\.?|Sgr\.|Ditta|Spett\.le|Spett\.|Gentile|Gent\.(?:mo|ma|mi)?|Egregio|Egr\.|Dottoressa|Dottore|Dottor|Dott\.ssa|Dott\.?|Dr\.|Ingegnere|Ing\.?|Avvocato|Avv\.?|Architetto|Arch\.|Geometra|Geom\.?|Ragioniere|Rag\.|Professoressa|Professore|Prof\.ssa|Prof\.?|Cav\.|Comm\.|On\.|Frau|Herr|Firma|Mr\.?|Mrs\.?)\s+/i;
const maiuscole = s => s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

function leggi() {
  if (!fs.existsSync(FILE)) throw new Error('manca agente/cross-compleanni.txt: rifare l\'esportazione da CROSS');
  const buf = fs.readFileSync(FILE);
  let testo = buf.toString('utf8');
  if (testo.includes('\uFFFD')) testo = buf.toString('latin1');
  const L = testo.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const h = L[0].split(';');
  const col = n => h.indexOf("CL della prop.d'acq. - " + n);
  const c = { cog: col('Cognome'), nom: col('Nome'), int: col('Intest.riga1'), agg: col('Agg.al nome'), c1: col('Contatto 1'), c2: col('Contatto 2'), cf: col('codice fiscale'), data: h.indexOf("Data prop.d'acq."), targa: h.indexOf('Targa'), mod: h.indexOf('Descrizione modello') };
  if ([c.cf, c.int, c.data].some(i => i < 0)) throw new Error('cross-compleanni.txt: mancano colonne (codice fiscale, Intest.riga1, Data prop.d\'acq.)');
  const f = (r, i) => (i >= 0 ? (r[i] || '').trim() : '');
  return L.slice(1).map(l => l.split(';')).map(r => {
    let nome = [f(r, c.nom), f(r, c.cog)].filter(Boolean).join(' ');
    if (!nome) { nome = f(r, c.int); while (TITOLO.test(nome)) nome = nome.replace(TITOLO, '').trim(); }
    const dt = f(r, c.data).match(/(\d{2})\.(\d{2})\.(\d{4})/) || f(r, c.data).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return {
      nome: maiuscole(nome.replace(/\s+/g, ' ')), chiave: chiaveNome(f(r, c.int).replace(TITOLO, '') || nome), cf: f(r, c.cf).toUpperCase(),
      contatti: [f(r, c.c1), f(r, c.c2)].filter(Boolean), targa: f(r, c.targa),
      modello: f(r, c.mod).replace(/\s+/g, ' '), data: dt ? `${dt[3]}-${dt[2]}-${dt[1]}` : '',
    };
  });
}

function clienti() {
  const ESCLUSI = path.join(DIR, 'clienti-esclusi.json');
  const no = new Set(fs.existsSync(ESCLUSI) ? JSON.parse(fs.readFileSync(ESCLUSI, 'utf8')).nomi.map(chiaveNome) : []);
  const per = new Map();
  let ditte = 0, esclusi = 0;
  for (const v of leggi()) {
    const n = nascita(v.cf);
    if (!n) { ditte++; continue; }
    if (no.has(v.chiave) || no.has(chiaveNome(v.nome))) { esclusi++; continue; }
    const p = per.get(v.cf) || { ...n, cf: v.cf, nome: v.nome, tel: new Set(), mail: new Set(), auto: [] };
    for (const x of v.contatti) x.includes('@') ? !/valentinoautomobili/i.test(x) && p.mail.add(x.toLowerCase()) : /\d{6}/.test(x.replace(/\D/g, '')) && p.tel.add(x);
    p.auto.push(v);
    per.set(v.cf, p);
  }
  const lista = [...per.values()].sort((a, b) => a.mese - b.mese || a.giorno - b.giorno || a.nome.localeCompare(b.nome));
  return { lista, ditte, esclusi };
}

// --- calendario (.ics) ---
const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
function piega(riga) { // righe al massimo di 75 byte
  const out = [];
  let cur = '';
  for (const ch of riga) {
    if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const dataIt = iso => (iso ? iso.split('-').reverse().join('/') : '');

function ics(lista) {
  const anno = new Date().getFullYear();
  const oggi = new Date().toISOString().slice(0, 10);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const pad = n => String(n).padStart(2, '0');
  const R = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gestore stock//Compleanni clienti//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Compleanni clienti', 'X-WR-TIMEZONE:Europe/Rome'];
  for (const p of lista) {
    // prima ricorrenza da quest'anno (o dal prossimo se e' gia' passata); 29 febbraio: l'ultimo giorno di febbraio
    let a = `${anno}-${pad(p.mese)}-${pad(p.giorno)}` < oggi ? anno + 1 : anno;
    const b29 = p.mese === 2 && p.giorno === 29;
    const g = b29 ? new Date(a, 2, 0).getDate() : p.giorno;
    const fine = new Date(Date.UTC(a, p.mese - 1, g + 1)).toISOString().slice(0, 10).replace(/-/g, '');
    const desc = [
      p.tel.size ? 'Telefono: ' + [...p.tel].join(', ') : '',
      p.mail.size ? 'Mail: ' + [...p.mail].join(', ') : '',
      `Nato il ${pad(p.giorno)}/${pad(p.mese)}/${p.anno}`,
      ...p.auto.sort((x, y) => x.data.localeCompare(y.data)).map(v => `Auto: ${v.modello}${v.targa ? ' (' + v.targa + ')' : ''}${v.data ? ', del ' + dataIt(v.data) : ''}`),
    ].filter(Boolean).join('\n');
    R.push('BEGIN:VEVENT',
      'UID:' + crypto.createHash('sha1').update(p.cf).digest('hex').slice(0, 20) + '@compleanni-clienti',
      'DTSTAMP:' + stamp,
      `DTSTART;VALUE=DATE:${a}${pad(p.mese)}${pad(g)}`, 'DTEND;VALUE=DATE:' + fine,
      b29 ? 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1' : 'RRULE:FREQ=YEARLY',
      'SUMMARY:' + esc('Compleanno ' + p.nome), 'DESCRIPTION:' + esc(desc),
      'TRANSP:TRANSPARENT', 'CATEGORIES:Compleanni clienti',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc('Compleanno ' + p.nome), 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT');
  }
  R.push('END:VCALENDAR');
  return R.map(piega).join('\r\n') + '\r\n';
}

// --- elenco PDF ---
function html(lista, ditte, esclusi) {
  const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let corpo = '';
  for (let m = 1; m <= 12; m++) {
    const del = lista.filter(p => p.mese === m);
    if (!del.length) continue;
    corpo += `<h2>${maiuscole(MESI[m - 1])} <span>${del.length}</span></h2><table>` + del.map(p =>
      `<tr><td class="g">${p.giorno}</td><td class="n">${e(p.nome)}</td><td class="t">${e([...p.tel].join(', '))}</td><td class="a">${e(p.auto.map(v => v.modello.split(' ').slice(0, 3).join(' ')).join(', '))}</td></tr>`).join('') + '</table>';
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 14mm 12mm; } body { font: 10px/1.35 Arial, sans-serif; color: #1a1a1a; }
    h1 { font-size: 18px; margin: 0 0 2px; } .sub { color: #666; margin-bottom: 10px; }
    h2 { font-size: 13px; margin: 14px 0 4px; border-bottom: 1.5px solid #1a3a6b; color: #1a3a6b; break-after: avoid; }
    h2 span { color: #888; font-weight: normal; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; } tr { break-inside: avoid; } td { padding: 2.5px 4px; border-bottom: 1px solid #eee; vertical-align: top; }
    td.g { width: 22px; text-align: right; font-weight: bold; } td.n { width: 32%; } td.t { width: 24%; } td.a { color: #555; }
  </style></head><body><h1>Compleanni dei clienti</h1>
  <div class="sub">${lista.length} clienti con data di nascita (dal codice fiscale in CROSS), vendite dal 05/2022. Senza data: ${ditte} (ditte o codice fiscale mancante)${esclusi ? `; tolti dalla lista: ${esclusi}` : ''}. Aggiornato al ${new Date().toLocaleDateString('it-IT')}.</div>
  ${corpo}</body></html>`;
}

// nome del cliente (chiave di clienti-venduti.js) -> { giorno, mese, anno }; vuoto se manca l'esportazione
function compleanniPerNome() {
  const m = new Map();
  if (!fs.existsSync(FILE)) return m;
  for (const v of leggi()) {
    const n = nascita(v.cf);
    if (!n) continue;
    for (const k of [v.chiave, chiaveNome(v.nome)]) if (k && !m.has(k)) m.set(k, n);
  }
  return m;
}

const memoria = () => new Set(fs.existsSync(MEMORIA) ? JSON.parse(fs.readFileSync(MEMORIA, 'utf8')).cf : []);
const salvaMemoria = cf => fs.writeFileSync(MEMORIA, JSON.stringify({ nota: 'codici fiscali dei clienti già nel calendario Compleanni clienti (riservato, non va nel repo)', aggiornato: new Date().toISOString().slice(0, 10), cf: [...cf].sort() }, null, 1));

async function main() {
  if (prendiEsportazione()) console.log('Presa la nuova esportazione dei compleanni da CROSS');
  const { lista, ditte, esclusi } = clienti();
  if (process.argv.includes('--segna')) {
    const gia = memoria();
    const nuovi = lista.filter(p => !gia.has(p.cf));
    lista.forEach(p => gia.add(p.cf));
    salvaMemoria(gia);
    console.log(`${nuovi.length} compleanni segnati come gia' nel calendario`);
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  const fIcs = path.join(OUT, 'Compleanni clienti.ics');
  const fPdf = path.join(OUT, 'Compleanni clienti.pdf');
  fs.writeFileSync(fIcs, ics(lista));
  const fNuovi = path.join(OUT, 'Compleanni nuovi.ics');
  let nuovi = [];
  if (process.argv.includes('--nuovi')) {
    const gia = memoria();
    nuovi = lista.filter(p => !gia.has(p.cf));
    if (nuovi.length) fs.writeFileSync(fNuovi, ics(nuovi)); else if (fs.existsSync(fNuovi)) fs.unlinkSync(fNuovi);
    console.log(`COMPLEANNI NUOVI: ${nuovi.length}${nuovi.length ? ' (da importare: ' + fNuovi + ')' : ''}`);
  }
  const tmp = path.join(OUT, 'compleanni-tmp.html');
  fs.writeFileSync(tmp, html(lista, ditte, esclusi));
  await stampaPdf(tmp, fPdf);
  fs.unlinkSync(tmp);
  console.log(`${lista.length} compleanni (righe senza data: ${ditte}, escluse: ${esclusi})`);
  console.log(fIcs + '\n' + fPdf);
  const iDrive = process.argv.indexOf('--drive');
  if (iDrive > 0) {
    const dest = process.argv[iDrive + 1];
    fs.mkdirSync(dest, { recursive: true });
    for (const f of [fIcs, fPdf]) fs.copyFileSync(f, path.join(dest, path.basename(f)));
    console.log('copiati in ' + dest);
  }
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
const senzaTitoli = s => { s = String(s || '').replace(/^\d+\s+/, '').trim(); while (TITOLO.test(s)) s = s.replace(TITOLO, '').trim(); return s; };
module.exports = { nascita, compleanniPerNome, prendiEsportazione, senzaTitoli };
