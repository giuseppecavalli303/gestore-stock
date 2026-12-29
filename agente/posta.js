// Prepara le mail che l'agente spedisce da Outlook: riepilogo del giorno, avvisi delle ricerche salvate,
// conferme di iscrizione e allarmi. Scrive tutto in agente/posta-da-inviare.json; l'invio lo fa aggiorna-stock.ps1.
// Uso: node agente/posta.js riepilogo | avvisi | richieste | promo | prezzi | allarme <mancante|errore> [testo]
const fs = require('fs'), path = require('path');

const root = path.join(__dirname, '..');
const qui = f => path.join(__dirname, f), dati = f => path.join(root, 'data', f);
const APP = 'https://giuseppecavalli303.github.io/gestore-stock/';
// le mail sono per i venditori: i link aprono l'app nella vista completa, non in modalita' cliente
const APPV = APP + '?vista=venditore';
const IO = 'giuseppe.cavalli@valentinoautomobili.it';
const DOMINIO = '@valentinoautomobili.it';
const FOTO = 'https://cdn.dealerk.it/dealer/datafiles/vehicle/images/200/';

const src = f => fs.readFileSync(path.join(root, 'sorgenti', f), 'utf8');
const { buildVocab, parseQuery, matchQuery, deacc, sitoDiverso, totaleIncoerente } = new Function(src('norm.js') + '\n' + src('query.js') + '\nreturn { buildVocab, parseQuery, matchQuery, deacc, sitoDiverso, totaleIncoerente };')();

const leggi = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return def; } };
const N = n => Math.round(n || 0).toLocaleString('it-IT', { useGrouping: 'always' });
const eur = n => (n ? N(n) + ' €' : 'prezzo non inserito');
const dIt = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const imm = c => (c.imm ? c.imm.slice(5, 7) + '/' + c.imm.slice(0, 4) : '');
const etichetta = c => (c.free ? 'Libera' : c.booked && c.st < 2 ? 'Prenotata' : c.stato);

const coda = leggi(qui('posta-da-inviare.json'), []);
const accoda = (to, subject, corpo) => { if (to && /@/.test(to)) coda.push({ to, subject, html: pagina(subject, corpo) }); };
const salvaCoda = () => fs.writeFileSync(qui('posta-da-inviare.json'), JSON.stringify(coda, null, 1));

/* ---------- impaginazione mail (stili in linea: i client di posta ignorano i fogli di stile) ---------- */
function pagina(titolo, corpo) {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#eef2f7">
<div style="max-width:640px;margin:0 auto;padding:18px 14px;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#0c1a2b;font-size:14px;line-height:1.45">
<div style="font-size:12px;color:#5b6b80;margin-bottom:6px">Gestore stock usato · Valentino Automobili</div>
<h1 style="font-size:20px;margin:0 0 14px">${esc(titolo)}</h1>${corpo}
<p style="margin-top:22px;font-size:12px;color:#5b6b80">Messaggio automatico preparato dall'agente dello stock. <a href="${APPV}" style="color:#0a5cf5">Apri lo stock</a></p>
</div></body></html>`;
}
const sezione = (titolo, righe) => (righe.length ? `<h2 style="font-size:15px;margin:20px 0 8px">${esc(titolo)}</h2><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${righe.join('')}</table>` : '');
function rigaAuto(c, extra) {
  const foto = c.web && c.web.foto && c.web.foto[0] ? `<img src="${FOTO + c.web.foto[0]}" width="84" style="border-radius:8px;display:block" alt="">` : '';
  const link = c.web && c.web.url ? ` · <a href="${c.web.url}" style="color:#0a5cf5">annuncio</a>` : '';
  return `<tr><td style="padding:8px 10px 8px 0;border-bottom:1px solid #dde3ea;width:84px;vertical-align:top">${foto}</td>
<td style="padding:8px 0;border-bottom:1px solid #dde3ea;vertical-align:top"><b>${esc(c.brand)} ${esc(c.family)}</b> <span style="color:#5b6b80">${esc(c.targa)}</span><br>
<span style="color:#44556a;font-size:13px">${esc(c.modello)}</span><br>
<span style="font-size:13px">${esc(imm(c))} · ${N(c.km)} km · ${esc(c.fuel)} · ${esc(c.cambio)} · <b>${eur(c.prezzo)}</b> · ${esc(etichetta(c))} · ${esc(c.ubic)}</span>
${extra ? `<br><span style="font-size:13px;color:#a85f00">${extra}</span>` : ''}<br>
<a href="${APPV}#${encodeURIComponent(c.targa)}" style="color:#0a5cf5;font-size:13px">apri nello stock</a>${link}</td></tr>`;
}

function destinatari() {
  const f = qui('destinatari.txt');
  if (!fs.existsSync(f)) return [IO];
  const l = fs.readFileSync(f, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#') && /@/.test(s));
  return l.length ? l : [IO];
}

function caricaStock() {
  const cur = leggi(dati('stock.json'), null), prev = leggi(dati('prev.json'), null), sto = leggi(dati('storico.json'), null);
  if (!cur) throw new Error('data/stock.json mancante');
  cur.cars.forEach(c => { c._h = deacc([c.targa, c.brand, c.family, c.modello, c.colore, c.ubic, c.vend, c.acq, c.note, c.section, c.stato, c.antic].join(' ').toLowerCase()); });
  const pm = prev ? new Map(prev.cars.map(c => [c.targa, c])) : null;
  return { cur, prev, pm, sto };
}

/* ---------- riepilogo del giorno ---------- */
function riepilogo() {
  const { cur, prev, pm } = caricaStock();
  const day = cur.meta.day, cs = cur.cars;
  // le tre sezioni chieste da Giuseppe per i venditori
  // pronta da vendere = libera, con prezzo e pubblicata (annuncio sul sito o AutoScout)
  const pronta = c => c && c.free && c.prezzo > 0 && (!!c.web || !!c.as);
  // 1. nuovi arrivi: diventate pronte da vendere dall'ultima stampa (anche se entrate prima ma prezzate/pubblicate solo ora)
  const nuovi = cs.filter(c => pronta(c) && !(pm && pronta(pm.get(c.targa)))).sort((a, b) => (a.giorni ?? 0) - (b.giorni ?? 0));
  // 2. abbassamenti di prezzo sulle auto libere
  const ribassi = pm ? cs.filter(c => { const p = pm.get(c.targa); return c.free && p && p.prezzo > 0 && c.prezzo > 0 && c.prezzo < p.prezzo; }).map(c => [c, pm.get(c.targa).prezzo]).sort((a, b) => (a[0].prezzo - a[1]) - (b[0].prezzo - b[1])) : [];
  // 3. stock anziano: libere con prezzo ferme da almeno 90 giorni, le piu' vecchie prima
  const anziane = cs.filter(c => c.free && c.prezzo > 0 && (c.giorni ?? 0) >= 90).sort((a, b) => b.giorni - a.giorni);
  // 4. le proposte approvate da Giuseppe
  const prenotate = pm ? cs.filter(c => c.booked && !(pm.get(c.targa) || {}).booked) : [];
  const nascoste = cs.filter(c => c.free && (c.giorni ?? 0) >= 90 && !(c.web && c.web.foto && c.web.foto.length)).sort((a, b) => b.giorni - a.giorni);
  const arrivo = cs.filter(c => c.st === 7 && !(pm && (pm.get(c.targa) || {}).st === 7));
  const MOSTRA = 15;
  const tutte = (n, q) => (n > MOSTRA ? `<p style="font-size:13px"><a href="${APPV}&q=${encodeURIComponent(q)}" style="color:#0a5cf5">Vedi tutte le ${N(n)} nello stock</a></p>` : '');
  const ora = cur.meta.printDate ? cur.meta.printDate.slice(11) : '';
  const box = (v, l) => `<td style="padding:10px 12px;background:#ffffff;border-radius:10px;text-align:left"><div style="font-size:20px;font-weight:700">${v}</div><div style="font-size:12px;color:#5b6b80">${l}</div></td>`;
  let corpo = `<p style="margin:0 0 12px;color:#44556a">Stampa del ${dIt(day)} ore ${ora}${prev ? `, confronto con quella del ${dIt(prev.meta.day)}` : ''}.</p>
<table role="presentation" cellpadding="0" cellspacing="6" style="width:100%"><tr>${box(N(nuovi.length), 'nuove pronte da vendere')}${box(N(ribassi.length), 'prezzi abbassati')}${box(N(anziane.length), 'libere da 90+ giorni')}</tr></table>`;
  corpo += sezione(`1. Nuovi arrivi pronti da vendere (${nuovi.length})`, nuovi.map(c => rigaAuto(c)));
  if (!nuovi.length) corpo += `<p style="font-size:13px;color:#5b6b80">Nessuna auto nuova con prezzo e annuncio da ieri.</p>`;
  corpo += sezione(`2. Prezzi abbassati (${ribassi.length})`, ribassi.map(([c, era]) => rigaAuto(c, `era ${eur(era)}, ribassata di ${eur(era - c.prezzo)}`)));
  if (!ribassi.length) corpo += `<p style="font-size:13px;color:#5b6b80">Nessun ribasso da ieri.</p>`;
  corpo += sezione(`3. Da spingere: libere in stock da più tempo (${anziane.length})`, anziane.slice(0, MOSTRA).map(c => rigaAuto(c, `${c.giorni} giorni in stock`)));
  corpo += tutte(anziane.length, 'libere da più di 90 giorni');
  corpo += sezione(`4. Prenotate dall'ultima stampa (${prenotate.length})`, prenotate.slice(0, MOSTRA).map(c => rigaAuto(c, c.vend ? 'venditore: ' + esc(c.vend) : '')));
  corpo += sezione(`5. Nuove in arrivo (${arrivo.length})`, arrivo.slice(0, MOSTRA).map(c => rigaAuto(c, 'in arrivo: si può già proporre')));
  corpo += tutte(arrivo.length, 'in arrivo');
  const titolo = `Stock usato ${dIt(day).slice(0, 5)}: ${nuovi.length} nuove pronte, ${ribassi.length} ribassi, ${prenotate.length} prenotate, ${arrivo.length} in arrivo`;
  // solo nella copia di Giuseppe: le auto ferme che online non vede nessuno
  const soloIo = sezione(`Solo per te: ferme da 90+ giorni senza annuncio o foto sul sito (${nascoste.length})`, nascoste.slice(0, MOSTRA).map(c => rigaAuto(c, `${c.giorni} giorni in stock: nessuno la vede online`)))
    + tutte(nascoste.length, 'libere da più di 90 giorni senza annuncio');
  for (const to of destinatari()) accoda(to, titolo, to.toLowerCase() === IO ? corpo + soloIo : corpo);
}

/* ---------- ricerche salvate ---------- */
const registro = () => leggi(qui('ricerche.json'), { ricerche: [], gestite: [] });
const salvaRegistro = r => fs.writeFileSync(qui('ricerche.json'), JSON.stringify(r, null, 1));

function richieste() {
  const letto = leggi(qui('richieste.json'), []), req = Array.isArray(letto) ? letto : [letto], reg = registro();
  const { cur } = caricaStock();
  const vocab = buildVocab(cur.cars);
  for (const r of req) {
    if (reg.gestite.includes(r.id)) continue;
    reg.gestite.push(r.id);
    const email = String(r.email || '').toLowerCase();
    if (!email.endsWith(DOMINIO)) continue;                       // solo colleghi
    const ogg = String(r.oggetto || '').replace(/^\s*((r|re|i|fw|fwd|inoltra)\s*:\s*)+/i, '');
    const stop = /^\s*stop\s+avviso/i.test(ogg);
    let testo = ogg.replace(/^\s*(stop\s+)?avviso\s+stock\s*:?\s*/i, '').trim();
    if (!testo && !stop) testo = String(r.corpo || '').split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
    if (stop) {
      const prima = reg.ricerche.length;
      reg.ricerche = reg.ricerche.filter(x => x.email !== email || (testo && deacc(x.query) !== deacc(testo)));
      accoda(email, 'Avviso stock fermato', `<p>Ho fermato ${prima - reg.ricerche.length === 1 ? "l'avviso" : `${prima - reg.ricerche.length} avvisi`} a tuo nome. Per attivarne uno nuovo scrivi a ${IO} con oggetto <b>AVVISO STOCK: la tua ricerca</b>.</p>`);
      continue;
    }
    const Q = parseQuery(testo, vocab);
    // valida se contiene almeno un filtro riconosciuto, oppure parole che oggi trovano qualche auto
    const valida = Q.chips.length > Q.terms.length || (Q.terms.length && cur.cars.some(c => matchQuery(c, Q)));
    if (!testo || !valida) {
      accoda(email, 'Avviso stock: ricerca non capita', `<p>Non ho capito cosa cercare. Scrivi a ${IO} con oggetto, ad esempio:</p><p><b>AVVISO STOCK: golf diesel automatica sotto 25000</b></p><p>Puoi usare modello, alimentazione, cambio, colore, prezzo, chilometri, anno e ubicazione, come nella ricerca dello stock.</p>`);
      continue;
    }
    if (!reg.ricerche.some(x => x.email === email && deacc(x.query) === deacc(testo))) reg.ricerche.push({ email, nome: r.nome || '', query: testo, dal: new Date().toISOString().slice(0, 10) });
    const oggi = cur.cars.filter(c => !c.booked && matchQuery(c, Q));
    accoda(email, `Avviso stock attivo: ${testo}`, `<p>Ti scrivo quando entra in stock un'auto che corrisponde a:</p><p><b>${Q.chips.map(esc).join(' · ')}</b></p>
<p>Oggi ce ne sono già ${oggi.length} non prenotate: <a href="${APPV}&q=${encodeURIComponent(testo)}" style="color:#0a5cf5">vedile nello stock</a>.</p>
<p style="color:#5b6b80;font-size:13px">Per fermare l'avviso scrivi a ${IO} con oggetto <b>STOP AVVISO</b>.</p>`);
  }
  salvaRegistro(reg);
}

function avvisi() {
  const { cur, pm } = caricaStock();
  if (!pm) return;
  const reg = registro(), vocab = buildVocab(cur.cars);
  const nuovi = cur.cars.filter(c => !pm.has(c.targa) && !c.booked);
  for (const r of reg.ricerche) {
    const Q = parseQuery(r.query, vocab);
    const trovate = nuovi.filter(c => matchQuery(c, Q));
    if (!trovate.length) continue;
    accoda(r.email, `${trovate.length === 1 ? "È entrata un'auto" : `Sono entrate ${trovate.length} auto`} per la tua ricerca: ${r.query}`,
      `<p>Nuovi ingressi del ${dIt(cur.meta.day)} che corrispondono a <b>${esc(r.query)}</b>:</p>` + sezione('', trovate.map(c => rigaAuto(c))) +
      `<p style="color:#5b6b80;font-size:13px">Per fermare l'avviso scrivi a ${IO} con oggetto <b>STOP AVVISO</b>.</p>`);
  }
}

/* ---------- allarmi a te ---------- */
/* ---------- OFFERTA DELLA SETTIMANA: situazione per la proprieta' ----------
   Parte da sola ogni mattina con la stampa nuova. Dal 29/12/2026 (richiesta di Sfregola tramite Giuseppe) segue le auto
   che sul sito hanno "OFFERTA DELLA SETTIMANA" nella descrizione (non scontabili) al posto della vecchia PROMO - NO SCONTO.
   Ogni auto e' ricordata dal primo giorno in cui la vedo in offerta (agente/offerta-settimana.json), cosi' resta in elenco
   anche quando, prenotata, sparisce dal sito o esce dallo stock.
   Lo sconto e' il confronto tra il prezzo in stampa e quello del giorno in cui l'auto e' entrata in offerta:
   il prezzo del contratto non e' nella stampa, quindi uno sconto fatto solo a contratto qui non si vede. */
// destinatari della mail: nel file agente/promo-destinatari.txt (resta sul PC, il progetto e' pubblico), uno per riga
const PROMO_A = (() => { try { const l = fs.readFileSync(qui('promo-destinatari.txt'), 'utf8').split(/\r?\n/).map(x => x.trim()).filter(x => /^[^@\s#]+@[^@\s]+$/.test(x)); if (l.length) return l.join('; '); } catch (e) {} return 'matteo.sfregola@valentinoautomobili.it'; })();
function promo() {
  const { cur } = caricaStock();
  const day = cur.meta.day;
  const memF = qui('offerta-settimana.json'), mem = leggi(memF, {});
  const presenti = new Map(cur.cars.map(c => [c.targa, c]));
  const venduta = c => !c.free && (c.booked || c.st >= 1);
  const info = c => ({ auto: `${c.brand} ${c.family}`, modello: c.modello, ubic: c.ubic || c.ingresso || '', prezzo: c.prezzo });
  // auto in offerta oggi: nuove in memoria con il prezzo di oggi come riferimento
  for (const c of cur.cars) {
    if (!(c.web && c.web.settimana)) continue;
    const m = mem[c.targa] || (mem[c.targa] = { dal: day, rif: c.prezzo });
    Object.assign(m, info(c), { visto: day });
  }
  for (const [t, m] of Object.entries(mem)) {
    const c = presenti.get(t);
    if (!c) { if (m.venduta) m.stato = 'Consegnata'; else delete mem[t]; continue; }   // uscita senza prenotazione vista: non la conto
    if (venduta(c)) {
      if (!m.venduta) m.venduta = day;
      Object.assign(m, info(c), { vend: c.vend || m.vend || '', pren: c.dataPren || m.pren || '', stato: etichetta(c) });
    } else {
      delete m.venduta; delete m.vend; delete m.pren; delete m.stato;          // libera (o prenotazione annullata)
      if (m.visto !== day) delete mem[t];                                       // non e' piu' in offerta sul sito
      else Object.assign(m, info(c));
    }
  }
  fs.writeFileSync(memF, JSON.stringify(mem, null, 1));
  const tutte = Object.entries(mem);
  if (!tutte.length) { console.log('Offerta della settimana: nessuna auto sul sito.'); return; }
  const vendute = tutte.filter(([, m]) => m.venduta).sort((a, b) => ((a[1].pren || a[1].venduta) < (b[1].pren || b[1].venduta) ? -1 : 1));
  const libere = tutte.filter(([, m]) => !m.venduta).sort((a, b) => (a[1].dal < b[1].dal ? -1 : a[1].dal > b[1].dal ? 1 : a[0] < b[0] ? -1 : 1));
  coda.push({ to: PROMO_A, subject: `Offerta della settimana | Situazione al ${dIt(day)}`, html: mailPromo(vendute, libere, day) });
  console.log(`Offerta della settimana: ${vendute.length} vendute, ${libere.length} libere.`);
}

/* Mail per la proprieta': impaginazione sobria e compatibile con Outlook (solo tabelle, colori pieni, niente immagini esterne). */
function mailPromo(vendute, libere, day) {
  const F = 'font-family:Segoe UI,Calibri,Arial,sans-serif;';
  const BLU = '#0b2545', GRIGIO = '#5b6675', RIGA = '#e3e7ed', CHIARO = '#f4f6f9';
  const lungo = iso => new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const scontato = m => m.rif && m.prezzo && m.prezzo < m.rif;
  const somma = l => l.reduce((s, [, m]) => s + (m.prezzo || 0), 0);
  const totale = vendute.length + libere.length;
  const nuove = vendute.filter(([, m]) => m.venduta === day).length, sconti = vendute.filter(([, m]) => scontato(m)).length;
  const pct = totale ? Math.round((vendute.length / totale) * 100) : 0;
  const kpi = (val, lab) => `<td width="25%" align="center" bgcolor="${CHIARO}" style="${F}padding:14px 6px;border:4px solid #ffffff">
<div style="font-size:22px;font-weight:bold;color:${BLU}">${val}</div><div style="font-size:11px;color:${GRIGIO};text-transform:uppercase;letter-spacing:.5px;padding-top:2px">${lab}</div></td>`;
  const th = (s, al) => `<td align="${al || 'left'}" bgcolor="${BLU}" style="${F}padding:8px 10px;font-size:11px;font-weight:bold;color:#ffffff;text-transform:uppercase;letter-spacing:.4px">${s}</td>`;
  const td = (s, al, extra) => `<td align="${al || 'left'}" valign="top" style="${F}padding:9px 10px;font-size:13px;color:#1d2733;border-bottom:1px solid ${RIGA};${extra || ''}">${s}</td>`;
  const titolo = s => `<tr><td style="${F}padding:18px 24px 6px;font-size:15px;font-weight:bold;color:${BLU}">${s}</td></tr>`;
  const vettura = (t, m, nuova) => `<b>${esc(m.auto)}</b>${nuova ? ` &nbsp;<span style="font-size:10px;font-weight:bold;color:#0a7a3d">NUOVA</span>` : ''}<br><span style="font-size:11px;color:${GRIGIO}">${esc(t)} · ${esc(m.modello)}</span>`;
  const piede = (n, tot, col) => `<tr><td colspan="${col}" style="${F}padding:10px;font-size:13px;font-weight:bold;color:${BLU};border-top:2px solid ${BLU}">Totale ${n} vetture</td>
<td align="right" style="${F}padding:10px;font-size:13px;font-weight:bold;color:${BLU};border-top:2px solid ${BLU};white-space:nowrap">${eur(tot)}</td>`;
  const tabV = vendute.map(([t, m], i) => `<tr${i % 2 ? ` bgcolor="${CHIARO}"` : ''}>
${td(esc(dIt(m.pren || m.venduta).slice(0, 5)), 'left', 'white-space:nowrap')}
${td(vettura(t, m, m.venduta === day))}
${td(esc(m.vend || 'n.d.'))}
${td(esc(m.stato || ''), 'left', `font-size:12px;color:${GRIGIO}`)}
${td(eur(m.prezzo), 'right', 'white-space:nowrap')}
${td(scontato(m) ? `<b style="color:#b42318">−${eur(m.rif - m.prezzo)}</b>` : m.rif ? '<span style="color:#0a7a3d">Nessuno</span>' : 'n.d.', 'center', 'white-space:nowrap')}</tr>`).join('');
  const tabL = libere.map(([t, m], i) => `<tr${i % 2 ? ` bgcolor="${CHIARO}"` : ''}>
${td(vettura(t, m, m.dal === day))}
${td(esc(m.ubic || ''))}
${td(esc(dIt(m.dal)), 'left', 'white-space:nowrap')}
${td(eur(m.prezzo), 'right', 'white-space:nowrap')}</tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="680" cellpadding="0" cellspacing="0" style="max-width:680px;width:100%;border:1px solid ${RIGA}">
<tr><td bgcolor="${BLU}" style="${F}padding:20px 24px">
<div style="font-size:11px;color:#a9b8cc;letter-spacing:2px;text-transform:uppercase">Valentino Automobili · Vendite Usato</div>
<div style="font-size:21px;font-weight:bold;color:#ffffff;padding-top:4px">Offerta della settimana · Situazione</div>
<div style="font-size:13px;color:#d5deea;padding-top:2px">Aggiornamento di ${lungo(day)}</div></td></tr>
<tr><td style="${F}padding:22px 24px 6px;font-size:14px;color:#1d2733;line-height:1.5">
Buongiorno,<br>di seguito la situazione delle vetture pubblicate sul sito come <b>OFFERTA DELLA SETTIMANA</b> (non scontabili), sulla base della stampa stock di questa mattina.</td></tr>
<tr><td style="padding:10px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${kpi(`${vendute.length}<span style="font-size:13px;color:${GRIGIO};font-weight:normal"> / ${totale}</span>`, `Vendute (${pct}%)`)}${kpi(nuove, 'Nuove da ieri')}${kpi(libere.length, 'Ancora libere')}${kpi(sconti, 'Sconti rilevati')}
</tr></table></td></tr>
${titolo('Vendute')}
<tr><td style="padding:0 24px 4px">${vendute.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
<tr>${th('Data')}${th('Vettura')}${th('Venditore')}${th('Stato')}${th('Prezzo', 'right')}${th('Sconto', 'center')}</tr>${tabV}
${piede(vendute.length, somma(vendute), 4)}<td style="border-top:2px solid ${BLU}"></td></tr></table>`
    : `<p style="${F}font-size:14px;color:${GRIGIO};margin:4px 0">Al momento nessuna vettura in offerta risulta prenotata.</p>`}</td></tr>
${titolo('Ancora libere')}
<tr><td style="padding:0 24px 4px">${libere.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
<tr>${th('Vettura')}${th('Ubicazione')}${th('In offerta dal')}${th('Prezzo', 'right')}</tr>${tabL}
${piede(libere.length, somma(libere), 3)}</tr></table>`
    : `<p style="${F}font-size:14px;color:${GRIGIO};margin:4px 0">Tutte le vetture in offerta risultano prenotate.</p>`}</td></tr>
<tr><td style="${F}padding:10px 24px 0;font-size:11px;color:${GRIGIO};line-height:1.5">
Prezzi, ubicazioni e venditori come da stampa stock del ${dIt(day)}; prezzi comprensivi di passaggio. Lo sconto è la differenza tra il prezzo in stampa e il prezzo del giorno in cui la vettura è entrata in offerta (rilevazione dal 29/12/2026). Le prenotazioni registrate dopo l'emissione della stampa saranno riportate nell'aggiornamento successivo.</td></tr>
<tr><td style="${F}padding:20px 24px 24px;font-size:14px;color:#1d2733;line-height:1.5">
Cordiali saluti,<br><b>Giuseppe Cavalli</b><br><span style="font-size:12px;color:${GRIGIO}">Vendite Usato · Valentino Automobili</span></td></tr>
</table></td></tr></table></body></html>`;
}

function allarme(tipo, testo) {
  if (tipo === 'mancante') accoda(IO, 'Stock usato: la stampa di oggi non è ancora arrivata', `<p>Alle ${new Date().toTimeString().slice(0, 5)} non ho ancora trovato in Outlook la mail con <b>stock_auto_usato….pdf</b> di oggi da Muschitiello o Quartieri.</p><p>Il sito mostra ancora la stampa precedente. Continuo a controllare ogni 10 minuti fino alle 20.</p>`);
  else accoda(IO, "Stock usato: l'agente ha un problema", `<p>L'ultimo controllo si è fermato con questo messaggio:</p><pre style="white-space:pre-wrap;background:#fff;padding:10px;border-radius:8px">${esc(testo || 'errore sconosciuto')}</pre><p>Il sito mostra l'ultima stampa pubblicata correttamente. Il registro completo è in agente\\agente.log.</p>`);
}

/* ---------- controllo prezzi del mattino: solo a Giuseppe, solo se c'e' qualcosa da sistemare ---------- */
function prezzi() {
  const { cur } = caricaStock(), day = cur.meta.day;
  const P = new Set((leggi(dati('promo.json'), {}).targhe) || []);
  const inStock = cur.cars.filter(c => c.st !== 9);
  const tot = inStock.filter(c => totaleIncoerente(c)).sort((a, b) => Math.abs(totaleIncoerente(b).diff) - Math.abs(totaleIncoerente(a).diff));
  const sito = inStock.filter(c => !c.booked && sitoDiverso(c)), sitoVero = sito.filter(c => !sitoDiverso(c).passaggio), sitoPass = sito.length - sitoVero.length;
  const senza = cur.cars.filter(c => c.free && !c.prezzo).sort((a, b) => (b.giorni || 0) - (a.giorni || 0));
  const td = (t, r) => `<td style="padding:6px 8px;border-bottom:1px solid #dde3ea;font-size:13px;${r ? 'text-align:right;white-space:nowrap' : ''}">${t}</td>`;
  const th = (t, r) => `<th style="padding:6px 8px;border-bottom:2px solid #0c1a2b;font-size:12px;color:#5b6b80;text-align:${r ? 'right' : 'left'}">${t}</th>`;
  const tab = (testa, righe) => `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;background:#fff"><tr>${testa}</tr>${righe.join('')}</table>`;
  const auto = c => `<a href="${APPV}#${encodeURIComponent(c.targa)}" style="color:#0a5cf5">${esc(c.targa)}</a> · ${esc(c.brand)} ${esc(c.family)}${P.has(c.targa) ? ' <b>(Black Friday)</b>' : ''}<br><span style="color:#5b6b80">${esc(etichetta(c))}</span>`;
  const h2 = (t, n, spiega) => `<h2 style="font-size:15px;margin:22px 0 4px">${t} · ${n}</h2><p style="margin:0 0 8px;color:#44556a;font-size:13px">${spiega}</p>`;
  let corpo = '';
  if (tot.length) corpo += h2('Totale che non torna', tot.length, 'Nel gestionale il prezzo totale è diverso da prezzo veicolo + passaggio. L’app mostra il totale, il sito il prezzo del veicolo: uno dei due è sbagliato. Sulle auto Black Friday il prezzo barrato resta nascosto finché non si corregge.') +
    tab(th('Auto') + th('Veicolo', 1) + th('Passaggio', 1) + th('Dovrebbe essere', 1) + th('Totale in stampa', 1), tot.map(c => `<tr>${td(auto(c))}${td(N(c.prezzoV) + ' €', 1)}${td(N(c.pp) + ' €', 1)}${td('<b>' + N(totaleIncoerente(c).atteso) + ' €</b>', 1)}${td('<b style="color:#b3261e">' + N(c.prezzo) + ' €</b>', 1)}</tr>`));
  if (sitoVero.length) corpo += h2('Prezzo sul sito diverso dal gestionale', sitoVero.length, 'Auto non prenotate con un prezzo sul sito che non coincide con il prezzo del veicolo nel gestionale.') +
    tab(th('Auto') + th('Gestionale', 1) + th('Sito', 1) + th('Differenza', 1), sitoVero.map(c => { const d = sitoDiverso(c); return `<tr>${td(auto(c))}${td(N(d.gest) + ' €', 1)}${td(N(d.sito) + ' €', 1)}${td('<b>' + (d.diff > 0 ? '+' : '−') + N(Math.abs(d.diff)) + ' €</b>', 1)}</tr>`; }));
  if (sitoPass) corpo += `<p style="margin:14px 0 0;font-size:13px;color:#44556a">Altre ${sitoPass} auto hanno sul sito il prezzo con il passaggio incluso al posto del prezzo del veicolo: non è un prezzo sbagliato, solo esposto in modo diverso.</p>`;
  if (senza.length) corpo += h2('Auto libere senza prezzo', senza.length, 'In vendita nel gestionale ma senza prezzo inserito. Le più vecchie in alto.') +
    `<p style="margin:0;font-size:13px;line-height:1.7">${senza.slice(0, 40).map(c => `<a href="${APPV}#${encodeURIComponent(c.targa)}" style="color:#0a5cf5">${esc(c.targa)}</a> ${esc(c.brand)} ${esc(c.family)} (${c.giorni ?? '?'} gg)`).join(' · ')}${senza.length > 40 ? ` · e altre ${senza.length - 40}` : ''}</p>`;
  if (!corpo) { console.log('Prezzi: tutto in ordine.'); return; }
  const titolo = `Prezzi da verificare ${dIt(day)}: ${tot.length} totali che non tornano, ${sitoVero.length} diversi dal sito`;
  coda.push({ to: IO, subject: titolo, html: pagina(titolo, `<p style="margin:0">Controllo automatico dei prezzi sulla stampa di stamattina. Le correzioni vanno fatte nel gestionale.</p>${corpo}`) });
  console.log(`Prezzi: ${tot.length} totali che non tornano, ${sitoVero.length} diversi dal sito, ${senza.length} libere senza prezzo.`);
}

const [cmd, ...arg] = process.argv.slice(2);
try {
  for (const c of [cmd, ...arg]) {
    if (c === 'riepilogo') riepilogo();
    else if (c === 'avvisi') avvisi();
    else if (c === 'richieste') richieste();
    else if (c === 'promo') promo();
    else if (c === 'prezzi') prezzi();
  }
  if (cmd === 'allarme') allarme(arg[0], arg.slice(1).join(' '));
  salvaCoda();
  console.log(`Mail pronte: ${coda.length}.`);
} catch (e) { console.error('Posta non preparata: ' + e.message); process.exit(1); }
