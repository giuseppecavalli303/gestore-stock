// Archivio dei preventivi e contratti Volkswagen Bank (Piu' Credito / Progetto Valore) scaricati da Giuseppe:
// dai PDF "Contratto_<numero>.pdf" raccoglie i dati del finanziamento (piano finanziario, TAN, TAEG, durata, rata,
// Valore Futuro Garantito, anticipo, spese, servizi) e dell'auto (modello, codice modello, alimentazione, cilindrata,
// kW, immatricolazione, km). Dei clienti non prende nulla.
// Il risultato resta sul PC (agente/finanziamenti-vwfs.json e agente/rapporti/, in .gitignore): sono pratiche vere.
// Uso: node agente/contratti-vwfs.js ["C:\Users\...\Downloads\Documents"] [--txt <cartella di .txt gia' estratti>]
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DIR = __dirname;
const ORIGINE = 'C:/Users/Venditore32/Downloads/Documents';
const PDFTOTEXT = ['C:/Program Files/Git/ucrt64/bin/pdftotext.exe', 'C:/msys64/ucrt64/bin/pdftotext.exe'].find(f => fs.existsSync(f)) || 'pdftotext';

const num = s => (s == null || s === '') ? null : Number(String(s).replace(/\./g, '').replace(',', '.'));
const N = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})'; // importo all'italiana, es. 18.529,56
const iso = s => s ? s.split('/').reverse().join('-') : null;
const trova = (t, re, f = x => x) => { const m = t.match(re); return m ? f(m[1].trim()) : null; };
// valore scritto accanto all'etichetta: parole separate da uno spazio solo (due o piu' spazi = altra colonna)
const campo = (t, etichetta) => trova(t, new RegExp(etichetta + ' +((?:[^\\s|]+ ?)+)'));
// marca dal telaio (prime tre lettere = costruttore)
const WMI = { WVW: 'VOLKSWAGEN', WVG: 'VOLKSWAGEN', WV1: 'VW VEICOLI COMMERCIALI', WV2: 'VW VEICOLI COMMERCIALI', WV3: 'VW VEICOLI COMMERCIALI',
  WAU: 'AUDI', WUA: 'AUDI', WA1: 'AUDI', TRU: 'AUDI', TMB: 'SKODA', VSS: 'SEAT/CUPRA', ZFA: 'FIAT', WBA: 'BMW', WMW: 'MINI', WDD: 'MERCEDES',
  W1K: 'MERCEDES', VF1: 'RENAULT', VF3: 'PEUGEOT', VR3: 'PEUGEOT', VF7: 'CITROEN', SAL: 'LAND ROVER', ZAR: 'ALFA ROMEO', JTD: 'TOYOTA',
  SB1: 'TOYOTA', NMT: 'TOYOTA', VNK: 'TOYOTA', KNA: 'KIA', KMH: 'HYUNDAI', TMA: 'HYUNDAI', MAL: 'HYUNDAI', W0L: 'OPEL', W0V: 'OPEL',
  WF0: 'FORD', UU1: 'DACIA', WP0: 'PORSCHE', WP1: 'PORSCHE', YV1: 'VOLVO', JMZ: 'MAZDA', LSJ: 'MG', SJN: 'NISSAN', VSK: 'NISSAN', JN1: 'NISSAN' };

// marca dal nome del modello, per i preventivi senza telaio
const MODELLI = [
  ['VOLKSWAGEN', /^(Golf|Polo|T[- ]?Roc|T[- ]?Cross|Tiguan|Taigo|Passat|Arteon|Touran|Touareg|Up|ID\.?\s?\d|ID\.|Sharan|Scirocco|Beetle|Maggiolino|Sportsvan|Caddy|Multivan|Transporter|California|Amarok|Crafter|Tayron)/i],
  ['AUDI', /^(A\d|Q\d|S\d|RS\s?\d|TT|e-tron)/i], ['SKODA', /^(Octavia|Fabia|Kamiq|Karoq|Kodiaq|Scala|Superb|Enyaq|Elroq)/i],
  ['SEAT/CUPRA', /^(Ibiza|Leon|Arona|Ateca|Tarraco|Formentor|Born|Cupra)/i], ['FIAT', /^(500|600|Panda|Pandina|Tipo|Punto|Doblo|Fiat)/i],
  ['AUDI', /^Audi/i], ['LANCIA', /^Ypsilon/i], ['JEEP', /^(Renegade|Avenger|Compass)/i], ['ALFA ROMEO', /^(Tonale|Junior|Giulia|Stelvio)/i],
  ['CITROEN', /^(C\d|C-\d)/i], ['PEUGEOT', /^(\d0\d{1,2})\b/], ['BMW', /^(\d{3}[di]|X\d|i\d)/i], ['TOYOTA', /^(C-HR|Yaris|Aygo|Corolla|RAV4)/i],
  ['KIA', /^(Stonic|Picanto|Rio|Sportage|Niro|Ceed|XCeed)/i], ['SUZUKI', /^(Swift|Ignis|Vitara|S-Cross)/i], ['SMART', /^Fortwo/i],
  ['RENAULT', /^(Captur|Clio|Austral|Megane|Arkana|Twingo)/i], ['NISSAN', /^(Juke|Qashqai|Micra)/i], ['OPEL', /^(Corsa|Mokka|Astra)/i],
  ['FORD', /^(Fiesta|Focus|Puma|Kuga)/i], ['MERCEDES', /^(A|B|C|GLA) \d{3}/],
];
const marcaDalModello = m => { if (!m) return null; const x = MODELLI.find(([, re]) => re.test(m.trim())); return x ? x[0] : null; };

function leggiTesto(pdf) {
  return execFileSync(PDFTOTEXT, ['-layout', '-enc', 'UTF-8', pdf, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
}

function analizza(testo, file) {
  // il simbolo dell'euro e gli spazi speciali si tolgono: le regole sotto cercano solo i numeri
  const t = testo.normalize('NFKC').replace(/\r/g, '').replace(/€/g, ' ').replace(/[   ]/g, ' ').replace(/�/g, ' ');
  const pagine = t.split('\f');
  const r = { file, numero: trova(file, /Contratto_(\d+)/) };
  // documento di base (SECCI) o contratto firmato
  const secci = pagine.find(p => /INFORMAZIONI EUROPEE DI BASE SUL CREDITO/.test(p) && /Durata del Contratto/.test(p)) || '';
  const allegato = pagine.find(p => /Piano finanziario utilizzato/.test(p)) || '';
  const pv = pagine.find(p => /PROGETTO VALORE/.test(p) && /V\.F\.G\./.test(p)) || '';
  const prospetto = pagine.find(p => /PROSPETTO FINANZIARIO/.test(p)) || '';
  r.tipo = prospetto ? 'contratto firmato' : /PREVENTIVO PI. CREDITO/.test(pagine[0]) ? 'preventivo' : secci ? 'informativa (preventivo)' : 'altro';
  r.data = iso(trova((secci || pagine[0]).slice(0, 1500), /(\d\d\/\d\d\/20\d\d)/)) || iso(trova(allegato, /in data[_ ]*([\d_\/ ]+20[_\d ]+)/, s => s.replace(/[_ ]/g, '')));
  // finanziamento
  r.piano = trova(allegato, /Piano finanziario utilizzato:\s*([A-Z0-9]+)/);
  const sopra = secci.split(/Esempio rappresentativo/)[0]; // sotto c'e' l'esempio di legge, con numeri inventati
  // nell'informativa la "durata" conta le rate normali (35): con il VFG il contratto dura un mese in piu' (36)
  r.durata = num(trova(sopra, /Durata del Contratto:[\s\S]{0,500}?(\d+)\s+mesi\./));
  r.vfg = num(trova(sopra, new RegExp('soluzione pari a\\s*' + N)));
  if (r.durata && r.vfg) r.durata += 1;
  r.rata = num(trova(secci, new RegExp('Importo rata:\\s*' + N)));
  r.vfg ??= num(trova(pv, new RegExp('V\\.F\\.G\\.\\s*\\|?\\s*' + N)));
  r.credito = num(trova(sopra, new RegExp('degli importi messi[\\s\\S]{0,200}?' + N)));
  r.prezzo = num(trova(sopra, new RegExp('Prezzo totale dell.acquisto del bene/servizio:\\s*' + N)));
  r.anticipo = num(trova(sopra, new RegExp('(?:Anticipo|anticipo versato al Fornitore del bene/servizio):\\s*' + N)));
  r.tan = num(trova(secci, /(\d{1,2},\d{2,3})\s*%\s*fisso/));
  r.taeg = num(trova(secci, /Globale \(TAEG\):\s*\|?\s*(\d{1,2},\d{1,3})\s*%/));
  r.istruttoria = num(trova(secci, new RegExp('Spese di istruttoria:\\s*(?:\\(\\*\\))?\\s*\\|?\\s*' + N)));
  r.bollo = num(trova(secci, new RegExp('Bollo/Imposta sostitutiva:\\s*\\|?\\s*' + N)));
  r.incassoRata = num(trova(secci, /SDD\s*:\s*(\d+,\d{2})/));
  r.totaleDovuto = num(trova(secci, new RegExp('connessi al credito\\.[\\s\\S]{0,900}?\\n\\s*' + N + '\\s*\\n')));
  r.kmInclusi = num(trova(pv, /inclusi\s+(\d+)/)) ?? num(trova(t, /KM Massimi totali:\s*(\d+)/));
  // contratto firmato: il prospetto ha gli stessi dati con altre etichette
  if (prospetto) {
    const m = prospetto.match(new RegExp('N\\.\\s*(\\d+)\\s*\\|?\\s*rate di\\s*' + N + '(?:\\s*\\|?\\s*pi. una rata di\\s*' + N + ')?'));
    if (m) { r.durata ??= Number(m[1]) + (m[3] ? 1 : 0); r.rata ??= num(m[2]); r.vfg ??= num(m[3]); }
    r.tan ??= num(trova(prospetto, /\(TAN\)\s*([\d.,]+)\s*\|?\s*%/, s => s.replace('.', ',')));
    r.taeg ??= num(trova(prospetto, /\(TAEG\)\s*([\d.,]+)\s*\|?\s*%/, s => s.replace('.', ',')));
    r.prezzo ??= num(trova(prospetto, new RegExp('Prezzo del veicolo\\s*\\|?\\s*' + N)));
    r.anticipo ??= num(trova(prospetto, new RegExp('B Anticipo[^|\\n]*\\|?\\s*' + N)));
    r.credito ??= num(trova(prospetto, new RegExp('Importo Finanziato\\s*' + N)));
  }
  // servizi (assicurazioni, manutenzione, garanzie) con il loro importo
  const serv = [];
  const blocco = (allegato.split(/SERVIZI FINANZIATI:/)[1] || '').split(/NOTE:/)[0];
  const righeServ = blocco.split('\n');
  righeServ.forEach((riga, i) => {
    const m = riga.match(/-\s?((?=[A-Z0-9]*\d)[A-Z0-9]{4,6}) - (.*)$/);
    if (!m) return;
    const parti = m[2].split(/\s{2,}/).map(s => s.trim()).filter(Boolean);
    const nome = parti[0].replace(/^(?:[A-Z0-9]{4,6} - )?\d+ - \d+ - /, '');
    const importo = parti.slice(1).reverse().find(s => /^\d{1,3}(?:\.\d{3})*,\d{2}$/.test(s));
    const dopo = (righeServ[i + 1] || '') + ' ' + (righeServ[i + 2] || '');
    serv.push({ codice: m[1], nome, mesi: num(trova(m[2], /(\d+) mesi/)), importo: num(importo), omaggio: /OMAGGIO/.test(m[2] + dopo), obbligatorio: /OBBLIGATORIO/.test(dopo) });
  });
  r.servizi = serv;
  r.servizioObbligatorio = /OBBLIGATORIO/.test(blocco);
  // auto
  r.telaio = trova(allegato, /Telaio\s+([A-HJ-NPR-Z0-9]{17})/);
  if (/^1{10}/.test(r.telaio || '')) r.telaio = null; // preventivo senza un'auto precisa (telaio 1111...)
  r.modello = campo(allegato, 'Modello') || trova(pv, /puoi avere\s*\n\s*(?:VOLKSWAGEN\s+)?(\S+(?: \S+)*)/);
  r.marca = (r.telaio && WMI[r.telaio.slice(0, 3)]) || marcaDalModello(r.modello) || trova(pv, /puoi avere\s*\n\s*([A-Z][A-Z-]+)\s/) || trova(t, /MARCA\s+([A-Z][A-Z-]+(?: [A-Z-]+)*)/);
  r.codiceModello = trova(allegato, /Modello [^\n]*\n\s*((?=[A-Z0-9]*\d)[A-Z0-9]{5,7})\b/);
  r.destinazione = campo(allegato, 'Destinazione');
  r.cilindrata = num(trova(allegato, /Cilindrata\s+(\d+)/));
  r.kw = num(trova(allegato, /\bKW\s+(\d+)/));
  r.immatricolazione = iso(trova(allegato, /Data immatricolazione\s+(\d\d\/\d\d\/\d{4})/));
  r.km = num(trova(allegato, /KM percorsi\s+(\d+)/));
  r.targa = trova(allegato, /Targa\s+([A-Z]{2}\d{3}[A-Z]{2})/);
  r.classeRischio = trova(allegato, /Classe di rischio:\s*([A-Z0-9]+)/);
  // calcoli
  if (r.vfg && r.prezzo) r.vfgPerc = +(100 * r.vfg / r.prezzo).toFixed(1);
  if (r.anticipo != null && r.prezzo) r.anticipoPerc = +(100 * r.anticipo / r.prezzo).toFixed(1);
  if (r.immatricolazione && r.data) r.etaMesi = Math.round((new Date(r.data) - new Date(r.immatricolazione)) / (30.44 * 864e5));
  r.usato = r.destinazione ? /Usat/i.test(r.destinazione) : (r.km > 100 ? true : null);
  return r;
}

function raccogli(cartella, cartellaTxt) {
  const files = fs.readdirSync(cartella).filter(f => /^Contratto_\d+.*\.pdf$/i.test(f)).sort();
  const righe = [];
  for (const f of files) {
    let testo;
    const txt = cartellaTxt && path.join(cartellaTxt, f + '.txt');
    try { testo = txt && fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8') : leggiTesto(path.join(cartella, f)); }
    catch (e) { righe.push({ file: f, errore: e.message.split('\n')[0] }); continue; }
    righe.push(analizza(testo, f));
  }
  // stesso contratto in piu' copie (_2, _3): se i numeri sono uguali se ne tiene una
  const visti = new Set();
  return righe.filter(r => {
    if (r.errore) return true;
    const k = [r.numero, r.durata, r.rata, r.anticipo, r.vfg, r.tan].join('|');
    if (visti.has(k)) return false;
    visti.add(k); return true;
  });
}

// ---------- rapporto PDF ed Excel ----------
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const eur = n => n == null ? '' : n.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const pc = (n, d = 2) => n == null ? '' : n.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
const it = s => s ? s.split('-').reverse().join('/') : '';
const mese = s => s ? s.slice(5, 7) + '/' + s.slice(0, 4) : '';
const mediana = a => { const b = a.filter(x => x != null).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const tan2 = t => Math.round(t * 100) / 100; // 10,991 e 10,989 sono lo stesso 10,99 arrotondato dal sistema
const gruppi = (a, k) => a.reduce((m, x) => { const v = typeof k === 'function' ? k(x) : x[k]; (m[v] = m[v] || []).push(x); return m; }, {});
const fasciaEta = m => m == null ? '?' : m < 12 ? 'meno di 1 anno' : m < 24 ? '1-2 anni' : m < 36 ? '2-3 anni' : m < 48 ? '3-4 anni' : m < 60 ? '4-5 anni' : 'oltre 5 anni';
const FASCE = ['meno di 1 anno', '1-2 anni', '2-3 anni', '3-4 anni', '4-5 anni', 'oltre 5 anni'];
const modelloBreve = m => (m || '').replace(/^(VOLKSWAGEN|Audi|Fiat|Cupra)\s+/i, '').replace(/^T\s+(Roc|Cross)/i, 'T-$1').split(/\s+/).slice(0, 1).join(' ').replace(/^T[- ]?roc$/i, 'T-Roc').replace(/^T[- ]?cross$/i, 'T-Cross');

function html(righe, origine) {
  const r = righe.filter(x => x.tan && x.durata);
  const date = r.map(x => x.data).filter(Boolean).sort();
  // 1. piani finanziari: TAN nel tempo
  const piani = Object.entries(gruppi(r, 'piano')).sort((a, b) => b[1].length - a[1].length).map(([piano, a]) => {
    a.sort((x, y) => (x.data || '').localeCompare(y.data || ''));
    const periodi = [];
    for (const x of a) {
      const t = tan2(x.tan), u = periodi[periodi.length - 1];
      if (u && u.tan === t) { u.al = x.data || u.al; u.n++; } else periodi.push({ tan: t, dal: x.data, al: x.data, n: 1, taeg: [] });
      periodi[periodi.length - 1].taeg.push(x.taeg);
    }
    const ultimo = periodi[periodi.length - 1];
    const durate = Object.entries(gruppi(a, 'durata')).sort((x, y) => x[0] - y[0]).map(([d, b]) => `${d} (${b.length})`).join(', ');
    const marche = Object.entries(gruppi(a, x => x.marca || '?')).sort((x, y) => y[1].length - x[1].length).slice(0, 3).map(([m, b]) => `${m} ${b.length}`).join(', ');
    const eta = a.map(x => x.etaMesi).filter(x => x != null);
    const dateP = a.map(x => x.data).filter(Boolean).sort();
    return { piano, n: a.length, dal: dateP[0], periodi, ultimo, durate, marche, conVfg: a.filter(x => x.vfg).length, etaMin: Math.min(...eta), etaMax: Math.max(...eta), anticipo: mediana(a.map(x => x.anticipoPerc)) };
  });
  const righePiani = piani.map(p => `<tr><td><b>${esc(p.piano)}</b></td><td class="num">${p.n}</td><td class="num"><b>${pc(p.ultimo.tan)}</b></td><td class="num">${pc(mediana(p.ultimo.taeg))}</td><td>${mese(p.ultimo.al)}</td>
    <td class="pic">${p.periodi.length > 1 ? p.periodi.map(x => `${pc(x.tan)} ${mese(x.dal)}–${mese(x.al)} (${x.n})`).join('<br>') : `${mese(p.dal)}–${mese(p.ultimo.al)}`}</td>
    <td class="pic">${esc(p.durate)}</td><td class="num">${p.conVfg === p.n ? 'sì' : p.conVfg ? `${p.conVfg} su ${p.n}` : 'no'}</td><td class="pic">${esc(p.marche)}</td><td class="num">${isFinite(p.etaMin) ? `${Math.floor(p.etaMin / 12)}–${Math.floor(p.etaMax / 12)}` : ''}</td><td class="num">${pc(p.anticipo, 0)}</td></tr>`).join('');
  // 2. VFG in percentuale del prezzo, per durata ed eta' dell'auto
  const conV = r.filter(x => x.vfgPerc && x.vfgPerc < 100);
  const durateV = [...new Set(conV.map(x => x.durata))].sort((a, b) => a - b).filter(d => conV.filter(x => x.durata === d).length >= 3);
  const cella = a => a.length ? `<b>${pc(mediana(a.map(x => x.vfgPerc)), 0)}</b> <span class="n">${a.length}</span>` : '';
  const rigaVfg = durateV.map(d => `<tr><td><b>${d} mesi</b></td>${FASCE.map(f => `<td class="num">${cella(conV.filter(x => x.durata === d && fasciaEta(x.etaMesi) === f))}</td>`).join('')}<td class="num">${cella(conV.filter(x => x.durata === d))}</td></tr>`).join('');
  // 3. VFG per modello a 36 mesi
  const perModello = Object.entries(gruppi(conV.filter(x => x.durata === 36), x => `${x.marca || ''}|${modelloBreve(x.modello)}`)).filter(([, a]) => a.length >= 3).sort((a, b) => b[1].length - a[1].length);
  const rigaModelli = perModello.map(([k, a]) => { const [marca, mod] = k.split('|'); const v = a.map(x => x.vfgPerc); return `<tr><td>${esc(marca)}</td><td><b>${esc(mod)}</b></td><td class="num">${a.length}</td><td class="num"><b>${pc(mediana(v), 0)}</b></td><td class="num">${pc(Math.min(...v), 0)} – ${pc(Math.max(...v), 0)}</td><td class="num">${(mediana(a.map(x => x.etaMesi)) / 12).toFixed(1).replace('.', ',')}</td><td class="num">${eur(mediana(a.map(x => x.km)))}</td><td class="num">${eur(mediana(a.map(x => x.prezzo)))}</td></tr>`; }).join('');
  // 4. codici modello
  const codici = Object.entries(gruppi(righe.filter(x => x.codiceModello), x => `${x.codiceModello}|${(x.modello || '').trim()}`)).map(([k, a]) => { const [c, m] = k.split('|'); const v = a.find(x => x.telaio) || {}; /* cilindrata e kW solo da un'auto vera: nei preventivi senza telaio sono valori di prova */ return { c, m, n: a.length, marca: a[0].marca, kw: v.kw, cil: v.cilindrata, alim: (a.map(x => (x.destinazione || '').replace(/^Auto Usate -\s*/, '')).find(Boolean) || '') }; })
    .sort((a, b) => (a.marca || '').localeCompare(b.marca || '') || a.m.localeCompare(b.m, 'it'));
  const rigaCodici = codici.map(x => `<tr><td>${esc(x.marca)}</td><td>${esc(x.m)}</td><td><b>${esc(x.c)}</b></td><td>${esc(x.alim)}</td><td class="num">${x.cil || ''}</td><td class="num">${x.kw || ''}</td><td class="num">${x.n}</td></tr>`).join('');
  // 5. servizi
  const serv = Object.entries(gruppi(r.flatMap(x => x.servizi || []), s => s.codice)).map(([c, a]) => ({ c, nome: a[0].nome, n: a.length, imp: mediana(a.map(s => s.importo)), mesi: [...new Set(a.map(s => s.mesi).filter(Boolean))].sort((x, y) => x - y).join(', '), obb: a.filter(s => s.obbligatorio).length, om: a.filter(s => s.omaggio).length }))
    .sort((a, b) => b.n - a.n);
  const rigaServ = serv.map(s => `<tr><td><b>${esc(s.c)}</b></td><td>${esc(s.nome)}</td><td class="num">${s.n}</td><td class="num">${s.imp ? eur(s.imp) + ' €' : ''}</td><td class="num">${esc(s.mesi)}</td><td class="num">${s.obb ? s.obb : ''}</td><td class="num">${s.om ? s.om : ''}</td></tr>`).join('');

  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Finanziamenti Volkswagen Bank</title><style>
  @page { size: A4 landscape; }
  body { font: 10px/1.35 Arial, sans-serif; color: #1a1a1a; }
  h1 { font-size: 18px; margin: 0 0 2px; color: #001e50; } h2 { font-size: 13px; color: #001e50; margin: 18px 0 4px; page-break-after: avoid; }
  .sub { color: #555; margin-bottom: 8px; } p.nota { color: #555; margin: 2px 0 6px; max-width: 1000px; }
  table { border-collapse: collapse; width: 100%; } th { background: #001e50; color: #fff; text-align: left; padding: 4px 5px; font-weight: 600; }
  td { padding: 3px 5px; border-bottom: 1px solid #e3e6ea; vertical-align: top; } tr { page-break-inside: avoid; }
  .num { text-align: right; white-space: nowrap; } .pic { font-size: 9px; color: #333; } .n { color: #888; font-size: 8.5px; }
  .pagina { page-break-before: always; }
  </style></head><body>
  <h1>Finanziamenti Volkswagen Bank: tassi, VFG e codici modello</h1>
  <div class="sub">Dai preventivi e contratti scaricati (${esc(origine)}): ${r.length} finanziamenti diversi, dal ${it(date[0])} al ${it(date[date.length - 1])}. Senza dati dei clienti. Documento interno, solo per uso personale.</div>
  <h2>1. Tassi per piano finanziario</h2>
  <p class="nota">Il piano finanziario è il codice scritto nell'allegato del preventivo ("Piano finanziario utilizzato"). Ogni piano ha sempre avuto lo stesso TAN in tutti i preventivi: il codice del piano corrisponde al tasso. Prima di proporre un finanziamento il tasso va comunque controllato sul simulatore, perché i piani cambiano. Età auto in anni all'inizio del finanziamento.</p>
  <table><thead><tr><th>Piano</th><th class="num">Preventivi</th><th class="num">TAN ultimo</th><th class="num">TAEG tipico</th><th>Ultimo visto</th><th>Visto da – a</th><th>Durate (mesi)</th><th class="num">Con VFG</th><th>Marche</th><th class="num">Età auto</th><th class="num">Anticipo tipico</th></tr></thead><tbody>${righePiani}</tbody></table>
  <h2 class="pagina">2. Valore Futuro Garantito in percentuale del prezzo</h2>
  <p class="nota">Valore tipico (mediana) del VFG diviso il prezzo dell'auto, per durata del finanziamento ed età dell'auto. Il numero piccolo è quanti preventivi ci sono dietro: con pochi preventivi il valore è solo indicativo.</p>
  <table><thead><tr><th>Durata</th>${FASCE.map(f => `<th class="num">${f}</th>`).join('')}<th class="num">Tutte</th></tr></thead><tbody>${rigaVfg}</tbody></table>
  <h2>3. VFG per modello (36 mesi)</h2>
  <p class="nota">Modelli con almeno 3 preventivi a 36 mesi. Età in anni, km e prezzo tipici dei preventivi.</p>
  <table><thead><tr><th>Marca</th><th>Modello</th><th class="num">Preventivi</th><th class="num">VFG tipico</th><th class="num">Da – a</th><th class="num">Età</th><th class="num">Km</th><th class="num">Prezzo</th></tr></thead><tbody>${rigaModelli}</tbody></table>
  <h2 class="pagina">4. Codici modello</h2>
  <p class="nota">Il codice modello di Volkswagen Bank (riga sotto il modello, nell'allegato del preventivo), con alimentazione, cilindrata e kW. Nei preventivi più vecchi il codice non c'è.</p>
  <table><thead><tr><th>Marca</th><th>Modello</th><th>Codice</th><th>Alimentazione</th><th class="num">Cilindrata</th><th class="num">kW</th><th class="num">Preventivi</th></tr></thead><tbody>${rigaCodici}</tbody></table>
  <h2 class="pagina">5. Servizi abbinati</h2>
  <p class="nota">Assicurazioni, manutenzione e garanzie messe nei preventivi. Importo tipico quando è scritto; "obbligatorio" e "omaggio" contano le volte in cui il preventivo lo indica.</p>
  <table><thead><tr><th>Codice</th><th>Servizio</th><th class="num">Volte</th><th class="num">Importo tipico</th><th class="num">Mesi</th><th class="num">Obbligatorio</th><th class="num">Omaggio</th></tr></thead><tbody>${rigaServ}</tbody></table>
  </body></html>`;
}

function excelHtml(righe) {
  const col = [['Data', x => it(x.data)], ['Numero', x => x.numero], ['Tipo', x => x.tipo], ['Piano', x => x.piano], ['Marca', x => x.marca], ['Modello', x => x.modello], ['Codice modello', x => x.codiceModello],
    ['Alimentazione', x => (x.destinazione || '').replace(/^Auto Usate -\s*/, '')], ['Cilindrata', x => x.cilindrata], ['kW', x => x.kw], ['Immatricolazione', x => it(x.immatricolazione)], ['Età (mesi)', x => x.etaMesi],
    ['Km', x => x.km], ['Targa', x => x.targa], ['Telaio', x => x.telaio], ['Prezzo', x => x.prezzo], ['Anticipo', x => x.anticipo], ['Anticipo %', x => x.anticipoPerc], ['Importo finanziato', x => x.credito],
    ['Mesi', x => x.durata], ['Rata', x => x.rata], ['VFG', x => x.vfg], ['VFG %', x => x.vfgPerc], ['Km inclusi', x => x.kmInclusi], ['TAN', x => x.tan], ['TAEG', x => x.taeg], ['Istruttoria', x => x.istruttoria],
    ['Bollo', x => x.bollo], ['Incasso rata', x => x.incassoRata], ['Totale dovuto', x => x.totaleDovuto], ['Servizi', x => (x.servizi || []).map(s => `${s.codice} ${s.nome}${s.importo ? ' ' + s.importo : ''}`).join('; ')], ['File', x => x.file]];
  const cellaX = v => typeof v === 'number' ? `<td x:num>${v}</td>` : `<td style="mso-number-format:'\\@'">${esc(v)}</td>`;
  return `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table><tr>${col.map(c => `<th>${esc(c[0])}</th>`).join('')}</tr>${righe.filter(x => !x.errore).sort((a, b) => (b.data || '').localeCompare(a.data || '')).map(x => `<tr>${col.map(c => cellaX(c[1](x) ?? '')).join('')}</tr>`).join('')}</table></body></html>`;
}

function salvaXlsx(htmlFile, xlsx) {
  const q = s => s.replace(/'/g, "''");
  const ps = `$e=New-Object -ComObject Excel.Application;$e.DisplayAlerts=$false;$e.Visible=$false;try{$w=$e.Workbooks.Open('${q(htmlFile)}');$s=$w.Worksheets.Item(1);$s.Name='Finanziamenti';$s.UsedRange.Columns.AutoFit()|Out-Null;$s.UsedRange.AutoFilter()|Out-Null;$w.SaveAs('${q(xlsx)}',51);$w.Close($false)}finally{$e.Quit();[void][Runtime.InteropServices.Marshal]::ReleaseComObject($e)}`;
  const f = path.join(DIR, 'rapporti', '_excel-vwfs.ps1');
  fs.writeFileSync(f, '\ufeff' + ps);
  try { execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f], { stdio: 'inherit' }); } finally { fs.unlinkSync(f); }
}

module.exports = { analizza, raccogli, leggiTesto, html };

if (require.main === module) (async () => {
  const args = process.argv.slice(2);
  const iTxt = args.indexOf('--txt');
  const cartellaTxt = iTxt >= 0 ? args.splice(iTxt, 2)[1] : null;
  const cartella = args[0] || ORIGINE;
  const righe = raccogli(cartella, cartellaTxt);
  const out = path.join(DIR, 'finanziamenti-vwfs.json');
  fs.writeFileSync(out, JSON.stringify({ creato: new Date().toISOString(), origine: cartella, righe }, null, 1));
  const ok = righe.filter(r => r.tan && r.durata);
  console.log(`${righe.length} documenti diversi, ${ok.length} con tasso e durata -> ${out}`);
  const dir = path.join(DIR, 'rapporti');
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, 'Finanziamenti VW Bank');
  fs.writeFileSync(base + '.html', html(righe, cartella));
  await require('./stampa-pdf').stampaPdf(base + '.html', base + '.pdf');
  fs.unlinkSync(base + '.html');
  fs.writeFileSync(base + '-excel.html', excelHtml(righe));
  try { salvaXlsx(base + '-excel.html', base + '.xlsx'); } finally { fs.unlinkSync(base + '-excel.html'); }
  console.log(base + '.pdf\n' + base + '.xlsx');
})().catch(e => { console.error(e.message); process.exit(1); });
