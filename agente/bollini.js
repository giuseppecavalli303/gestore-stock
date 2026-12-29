// Bollino "OFFERTA DELLA SETTIMANA" stampato sulla prima foto dell'annuncio (in alto a destra, scritta rossa su fondo bianco).
// Il sito non lo riporta nei dati: lo riconosco dal rosso in quell'angolo della foto. Misurato il 29/12/2026:
// con il bollino circa l'8% dei punti e' rosso pieno, con il solo bollino tondo "IVA esposta" circa il 2%, senza bollini 0.
// Ogni foto si misura una volta sola: memoria in agente/bollini-cache.json (nome del file della foto -> percentuale di rosso).
// Uso da codice: await bollini(annunci)  -> imposta a.settimana = true sulle auto con il bollino.
const fs = require('fs'), path = require('path');
const puppeteer = require('puppeteer-core');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const CACHE = path.join(__dirname, 'bollini-cache.json');
const SOGLIA = 5;                 // % di rosso nell'angolo oltre cui c'e' il bollino

const nome = u => String(u || '').split('/').pop();

async function misura(pagina, buf) {
  const src = 'data:image/jpeg;base64,' + buf.toString('base64');
  return pagina.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas');
    c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const x0 = Math.floor(W * 0.70), h = Math.floor(H * 0.35), d = g.getImageData(x0, 0, W - x0, h).data;
    let rossi = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] < 90 && d[i + 2] < 90) rossi++;
    return Math.round((rossi / (d.length / 4)) * 1000) / 10;
  }, src);
}

async function bollini(annunci) {
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch (e) {}
  const da = annunci.filter(a => a.copertina && cache[nome(a.copertina)] == null);
  let errori = 0;
  if (da.length) {
    const b = await puppeteer.launch({ executablePath: CHROME, headless: true });
    try {
      const p = await b.newPage();
      for (const a of da) {
        try {
          const r = await fetch(a.copertina, { headers: { 'User-Agent': 'Mozilla/5.0 (Gestore stock Valentino)' } });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          cache[nome(a.copertina)] = await misura(p, Buffer.from(await r.arrayBuffer()));
        } catch (e) { errori++; }
      }
    } finally { await b.close(); }
  }
  const attive = new Set(annunci.map(a => nome(a.copertina)));
  for (const k of Object.keys(cache)) if (!attive.has(k)) delete cache[k];
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  for (const a of annunci) if ((cache[nome(a.copertina)] || 0) >= SOGLIA) a.settimana = true;   // oppure gia' scritto nella descrizione
  console.log(`Offerta della settimana: ${annunci.filter(a => a.settimana).length} auto (foto misurate ora: ${da.length - errori}${errori ? `, non lette: ${errori}` : ''}).`);
}

module.exports = { bollini, SOGLIA };
