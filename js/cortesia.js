/* ---------- Copie di cortesia ----------
   Dal PDF di Fiscozen: pdf.js estrae il testo, l'app riconosce numero, data,
   destinatario, righe, rivalsa, bollo, totale, modalità di pagamento e note, riportati esattamente come nel PDF
   (CLAUDE.md, 5.4). La schermata di verifica mostra i dati letti e li lascia correggere, senza controlli
   sul contenuto: il PDF di Fiscozen è giusto per definizione. */

import { $, esc, toast, modal, closeModal } from "./util.js";
import { stato } from "./dati.js";
import { clienti } from "./anagrafiche.js";
import { prossimaVersione, registra, documenti, trova } from "./registro.js";
import { cartellaCliente, generaDocumento } from "./genera.js";
import { nomeCortesia, nomeCartellaCliente } from "./nomi.js";
import { rigaDocumento, linkDoc } from "./elenco.js";
import { gestisciErrore, CollegamentoMancante } from "./errori.js";
import { selezione, avanzamento } from "./procedura.js";
import { centesimi, eur, cifraCampo } from "./calcoli.js";
import { caricaPdfjs } from "./impagina.js";


let C = null;        // clienti e conti dal foglio
let D = null;        // dati letti e corretti nella verifica

/* ---------- Lettura del PDF ---------- */

/* Testo del PDF riga per riga: i pezzi con la stessa altezza formano una riga,
   ordinati da sinistra; dove c'è uno spazio largo si mette " | " (colonne).
   Ogni riga tiene anche il testo della metà sinistra e di quella destra della pagina:
   Fiscozen mette l'emittente a sinistra e il destinatario a destra, sulle stesse righe. */
export async function testoPdf(file){
  const lib = await caricaPdfjs();
  const pdf = await lib.getDocument({data: new Uint8Array(await file.arrayBuffer())}).promise;
  const righe = [];
  for (let n = 1; n <= pdf.numPages; n++){
    const pag = await pdf.getPage(n), meta = pag.getViewport({scale: 1}).width / 2;
    const t = await pag.getTextContent();
    const pezzi = t.items.filter(i => i.str.trim()).map(i => ({s: i.str, x: i.transform[4], y: i.transform[5], w: i.width}));
    pezzi.sort((a, b) => b.y - a.y || a.x - b.x);
    const gruppi = [];
    for (const p of pezzi){
      const g = gruppi[gruppi.length - 1];
      if (g && Math.abs(g.y - p.y) < 3) g.pezzi.push(p); else gruppi.push({y: p.y, pezzi: [p]});
    }
    const unisci = lista => {
      let s = "", fine = null;
      for (const p of lista){
        if (fine !== null) s += p.x - fine > 18 ? " | " : (p.x - fine > 1.5 ? " " : "");
        s += p.s; fine = p.x + p.w;
      }
      return s.replace(/\s+/g, " ").trim();
    };
    for (const g of gruppi){
      g.pezzi.sort((a, b) => a.x - b.x);
      righe.push({t: unisci(g.pezzi), sx: unisci(g.pezzi.filter(p => p.x < meta)), dx: unisci(g.pezzi.filter(p => p.x >= meta)), y: g.y, pag: n});
    }
  }
  return righe.filter(r => r.t);
}

const IMPORTO = /(?:€\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2})(?:\s*€)?/;
const importoIn = s => { const m = s.match(new RegExp(IMPORTO.source + "\\s*$")); return m ? m[1] : null; };
const dataIso = s => { const m = s.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : ""; };

/* Riconoscimento dei campi, tarato sulle copie di cortesia di Fiscozen:
   "Fattura # 25/2026  22/06/2026" in alto, emittente a sinistra e "Destinatario:" a destra,
   righe tra "Descrizione | Importo" e "Totale:", pagamento a sinistra e "Note" a destra.
   Rivalsa e bollo si leggono se ci sono; quello che non si trova resta vuoto. */
export function leggiFattura(righe){
  const T = righe.map(r => r.t), tutto = T.join("\n");
  // La copia riporta esattamente il contenuto del PDF: quello che manca resta vuoto, niente si aggiunge.
  const D = {righe: [], dest: ["", "", "", ""], note: "", pagamento: "", riv: "", bollo: "", totale: "", num: "", data: "", piva: "", cf: ""};
  // Numero e data: nella riga "Fattura"
  const rf = T.find(r => /^fattura\b/i.test(r)) || "";
  let m = rf.match(/(\d+)\s*\/\s*(\d{4})(?![\/\d])/) || tutto.match(/fattura[\s|#:n°.]*(\d+)\s*\/\s*(\d{4})/i);
  if (m) D.num = `${+m[1]}/${m[2]}`;
  m = rf.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/) || tutto.match(/(?:data(?:\s+(?:fattura|documento|emissione))?|del)\s*:?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i);
  if (m) D.data = dataIso(m[1]);
  // Totali: dall'ultima riga che li nomina
  const ultimaCon = re => { for (let i = T.length - 1; i >= 0; i--) if (re.test(T[i])){ const v = importoIn(T[i]) || (T[i + 1] && importoIn(T[i + 1])); if (v) return v; } return ""; };
  D.riv = ultimaCon(/rivalsa|contributo\s+(?:integrativo|previdenziale)|inps/i);
  D.bollo = ultimaCon(/marca da bollo|bollo\s*:|^bollo\b/i);
  D.totale = ultimaCon(/^totale\b|totale\s+(?:documento|fattura|da pagare|dovuto)|netto a pagare/i);
  // Destinatario: colonna destra, da "Destinatario:" fino a "Descrizione"
  const iDest = righe.findIndex(r => /destinatario/i.test(r.dx || r.t));
  if (iDest >= 0){
    const blocco = [];
    for (let i = iDest; i < righe.length; i++){
      if (/^descrizione\b/i.test(righe[i].t)) break;
      const r = (righe[i].dx || "").replace(/^destinatario\s*:?\s*/i, "").trim();
      if (r) blocco.push(r);
    }
    const ids = blocco.slice(1).filter(x => /^(p\.?\s*iva|c\.?\s*f\.?|codice fiscale)/i.test(x));
    // Codice destinatario (SDI) e PEC non vanno nella copia di cortesia.
    const indirizzo = blocco.slice(1).filter(x => !ids.includes(x) && !/^(codice\s+(destinatario|sdi)|sdi\b|pec\b)/i.test(x));
    // Righe come nel PDF, senza togliere i due punti né aggiungere virgole: ogni a capo resta un a capo.
    // Stesso ordine del PDF: nome, indirizzo, poi P.IVA e C.F.
    D.dest = [blocco[0] || "", indirizzo.join("\n"), ids.join("\n"), ""];
    for (const x of ids){
      const v = x.replace(/^.*?:\s*/, "").replace(/\s/g, "").toUpperCase().replace(/^IT(?=\d{11}$)/, "");
      if (/iva/i.test(x)) D.piva = v; else D.cf = v;
    }
  }
  // Righe: tra "Descrizione" e la prima riga dei totali, quelle che finiscono con un importo
  const iDesc = T.findIndex(r => /^descrizione\b/i.test(r));
  const iTot = T.findIndex((r, i) => i > iDesc && /^(imponibile|totale|rivalsa|marca da bollo|bollo|contributo)/i.test(r));
  if (iDesc >= 0){
    for (let i = iDesc + 1; i < (iTot > 0 ? iTot : T.length); i++){
      const imp = importoIn(T[i]);
      const testo = T[i].replace(new RegExp(IMPORTO.source + "\\s*$"), "").split(" | ").filter(x => x.trim()).join(" ").trim();
      if (imp && testo) D.righe.push({desc: testo, imp});
      else if (!imp && testo && D.righe.length) D.righe[D.righe.length - 1].desc += " " + testo;
    }
  }
  // Modalità di pagamento: colonna sinistra sotto il titolo, riga per riga, così com'è (es. "Bonifico",
  // "Intestato a: …", "IBAN: …", "Da saldare entro il …"; per i contanti solo quello che c'è).
  const iPag = righe.findIndex(r => /^modalit[àa] di pagamento$/i.test(r.sx));
  if (iPag >= 0) D.pagamento = righe.slice(iPag + 1).filter(r => r.pag === righe[iPag].pag).map(r => r.sx).filter(Boolean).join("\n");
  // Note: colonna destra sotto "Note". Le righe spezzate dall'impaginazione si riuniscono con uno spazio;
  // uno stacco più largo tra due righe è un paragrafo nuovo (a capo). Nessun punto o testo aggiunto.
  const iNote = righe.findIndex(r => /^note$/i.test(r.dx));
  if (iNote >= 0){
    const nr = righe.slice(iNote + 1).filter(r => r.dx && r.pag === righe[iNote].pag);
    const stacchi = nr.slice(1).map((r, i) => nr[i].y - r.y), passo = Math.min(...stacchi.filter(x => x > 0), Infinity);
    D.note = nr.reduce((s, r, i) => !i ? r.dx : s + (stacchi[i - 1] > passo * 1.3 ? "\n" : " ") + r.dx, "");
  }
  return D;
}

/* ---------- Sezione Copie di cortesia ---------- */
export function vistaSezione(){
  const docs = documenti("CDC").slice().sort((x, y) => {
    const [nx, ax] = x.codice.split("/").map(Number), [ny, ay] = y.codice.split("/").map(Number);
    return ay - ax || ny - nx;
  });
  return `<div class="page">
    <div class="page-head"><div><h1>Copie di cortesia</h1><p>Generate dal PDF di Fiscozen, senza valenza fiscale. Salvate in Archivio copie di cortesia, una cartella per cliente.</p></div>
      <div class="actions"><button class="btn primary" data-action="cdc-carica">Carica PDF Fiscozen</button></div></div>
    <div class="toolbar"><input class="search" type="search" placeholder="Cerca per cliente o numero" data-filter aria-label="Cerca"><span class="muted" style="font-size:14px">${docs.length} ${docs.length === 1 ? "copia" : "copie"}</span></div>
    <div id="docs">${docs.length ? docs.map(d => rigaDocumento(d, {extra: `<button class="btn small" data-action="cdc-versione" data-codice="${esc(d.codice)}">Nuova versione</button>`})).join("")
      : `<p class="empty">Nessuna copia. Inizia da “Carica PDF Fiscozen”.</p>`}</div>
  </div>`;
}

function scegliPdf(versione){
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "application/pdf,.pdf";
  inp.onchange = () => { const f = inp.files[0]; if (f) apri(f, versione); };
  inp.click();
}

export async function apri(file, versione){
  const passo = avanzamento("Leggo il PDF");
  try {
    passo("Estraggo il testo");
    const [righe] = await Promise.all([testoPdf(file), clienti().then(x => { C = x; })]);
    if (!righe.length) throw new Error("Nel PDF non c’è testo leggibile: è forse una scansione? Serve il PDF scaricato da Fiscozen.");
    passo("Riconosco i campi");
    const l = leggiFattura(righe);
    // Cliente dalla P.IVA o dal C.F.
    const pulisci = s => String(s || "").replace(/\s/g, "").toUpperCase().replace(/^IT/, "");
    const cli = C.clienti.find(c => (l.piva && pulisci(c.piva) === l.piva) || (l.cf && pulisci(c.cf) === l.cf));
    D = Object.assign(l, {file: file.name, testo: righe.map(r => r.t), ver: versione || null, cli: cli?.id || "", riconosciuto: !!cli});
    if (!D.righe.length) D.righe = [{desc: "", imp: ""}];
    closeModal();
    if (location.hash === "#cortesia-verifica") window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = "cortesia-verifica";
  } catch(e){ closeModal(); gestisciErrore(e); }
}

/* ---------- Verifica ---------- */
const codiceDi = num => String(num || "").replace(/\s/g, "");
// Versione esistente a cui agganciarsi: quella scelta con "Nuova versione", o lo stesso numero già in archivio.
const bersaglio = () => D.ver ? trova(D.ver, "CDC") : trova(codiceDi(D.num), "CDC");

export function vistaVerifica(){
  if (!D || !C){ location.replace("#cortesia"); return ""; }
  const campo = (k, l, extra = "") => `<label class="f"><span>${l}</span><input class="inp" data-cd="${k}" value="${esc(D[k])}" ${extra}></label>`;
  const L4 = stato.impostazioni.etichetta4;
  return `<div class="page" style="max-width:760px">
    <a class="wiz-back" href="#cortesia">‹ Copie di cortesia</a>
    <div class="page-head" style="margin-top:8px"><div><h1>${D.ver ? `Nuova versione della ${esc(D.ver)}` : "Verifica i dati"}</h1><p>Letti da <span class="fname">${esc(D.file)}</span> e riportati così come sono: un campo vuoto nel PDF resta vuoto nella copia.</p></div></div>
    <h3 class="grp">Fattura</h3>
    <div class="row2">${campo("num", "Numero", `placeholder="38/2026" style="max-width:140px"`)}<label class="f"><span>Data</span><input class="inp" type="date" data-cd="data" value="${esc(D.data)}" style="max-width:200px"></label></div>
    <h3 class="grp">Destinatario</h3>
    <label class="f"><span>Cliente (per la cartella e il nome del file)</span>${selezione(`data-cd="cli" style="max-width:420px"`, [["", "Scegli dal foglio Clienti"], ...C.clienti.map(x => [x.id, `${x.nome} (${x.id})`])], D.cli)}
      <div class="cnt">${D.riconosciuto ? "Riconosciuto dalla partita IVA o dal codice fiscale nel foglio Clienti." : `Non riconosciuto${D.piva ? ` (P.IVA letta: ${esc(D.piva)})` : D.cf ? ` (C.F. letto: ${esc(D.cf)})` : ""}: sceglilo a mano.`}</div></label>
    ${[0, 1, 2, 3].map(i => `<label class="f"><span>${["Nome", "Indirizzo, come nel PDF", "P.IVA e C.F., come nel PDF", "Riga in più (facoltativa)"][i]}</span>${i === 1 || i === 2 ? `<textarea class="inp" data-cdest="${i}" rows="2" style="max-width:600px">${esc(D.dest[i])}</textarea>` : `<input class="inp" data-cdest="${i}" value="${esc(D.dest[i])}" style="max-width:600px">`}</label>`).join("")}
    <button class="btn small" data-action="cdc-destcli" ${D.cli ? "" : "disabled"}>Usa i dati del foglio Clienti</button>
    <h3 class="grp">Righe</h3>
    ${D.righe.map((r, i) => `<div class="cd-row"><input class="inp" data-cdr="${i}" data-k="desc" value="${esc(r.desc)}" aria-label="Descrizione riga ${i + 1}" placeholder="Descrizione"><input class="inp" inputmode="decimal" data-cdr="${i}" data-k="imp" value="${esc(r.imp)}" aria-label="Importo riga ${i + 1}" placeholder="0,00"><button class="btn small" data-action="cdc-rigadel" data-i="${i}">Togli</button></div>`).join("")}
    <button class="btn small" data-action="cdc-rigaadd" style="margin-top:4px">Aggiungi riga</button>
    <h3 class="grp">Totali</h3>
    <div class="row2">${campo("riv", esc(L4) + " (€)", `inputmode="decimal" style="max-width:140px"`)}${campo("bollo", "Bollo (€)", `inputmode="decimal" style="max-width:140px"`)}${campo("totale", "Totale fattura (€)", `inputmode="decimal" style="max-width:140px"`)}</div>
    <h3 class="grp">Modalità di pagamento</h3>
    <label class="f"><span>Come nel PDF, una riga per riga (vuoto se nel PDF non c’è)</span><textarea class="inp" data-cd="pagamento">${esc(D.pagamento)}</textarea></label>
    <h3 class="grp">Note</h3>
    <label class="f"><span>Come nel PDF, un paragrafo per riga (vuoto se nel PDF non ci sono)</span><textarea class="inp" data-cd="note">${esc(D.note)}</textarea></label>
    <div id="cdcOut">${uscitaHTML()}</div>
    <details style="margin-top:16px"><summary class="muted" style="cursor:pointer;font-size:13px">Testo letto dal PDF</summary><pre style="white-space:pre-wrap;font-size:12px;background:var(--surface);padding:10px;border-radius:6px;max-height:300px;overflow:auto">${esc(D.testo.join("\n"))}</pre></details>
    <div class="err" id="err" role="alert"></div>
    <div class="wiz-foot" style="max-width:none"><a class="btn" href="#cortesia">Annulla</a><button class="btn primary" data-action="cdc-genera">Genera copia di cortesia</button></div>
  </div>`;
}

function uscitaHTML(){
  const c = C.clienti.find(x => x.id === D.cli), tg = bersaglio();
  const v = tg ? Math.max(...tg.versioni.map(x => x.v)) + 1 : 1, num = tg ? tg.codice : codiceDi(D.num);
  const cartella = stato.impostazioni.file.archivioCortesia?.name || "Archivio copie di cortesia";
  const nome = num && c ? nomeCortesia({numero: num, cliente: c.nome, versione: v}) : "";
  return `${D.ver && codiceDi(D.num) !== D.ver ? `<div class="note warn">Il numero letto (${esc(D.num)}) è diverso da quello della copia scelta (${esc(D.ver)}). Verrà comunque salvata come V${String(v).padStart(2, "0")} della ${esc(D.ver)}.</div>` : ""}
    ${!D.ver && tg ? `<div class="note">In archivio c’è già la copia della fattura ${esc(num)}: questa diventa la V${String(v).padStart(2, "0")}.</div>` : ""}
    <div class="out">
      <p><strong>Cartella</strong><br>${esc(cartella)} / ${c ? esc(nomeCartellaCliente(c)) : "<span class=\"muted\">scegli il cliente</span>"}</p>
      <p><strong>File</strong><br>${nome ? `<span class="fname">${esc(nome)}</span> <span class="muted">(Google Doc)</span><br><span class="fname">${esc(nome)}.pdf</span>` : `<span class="muted">Servono numero e cliente.</span>`}</p>
      ${v > 1 ? `<p class="muted">Le versioni precedenti restano in archivio.</p>` : ""}
    </div>`;
}

export function aggiorna(){ dalVivo(); }

function dalVivo(){
  const o = $("#cdcOut"); if (o) o.innerHTML = uscitaHTML();
}
const ridisegna = () => { const y = window.scrollY; $("#view").innerHTML = vistaVerifica(); dalVivo(); window.scrollTo(0, y); };

/* Nessun controllo sul contenuto: il PDF di Fiscozen è giusto per definizione. Servono solo il numero e il
   cliente, perché danno il nome al file e la cartella in cui salvarlo. */
function valida(){
  if (!/^\d+\/\d{4}$/.test(codiceDi(D.num))) return "Manca il numero della fattura (es. 38/2026): serve per il nome del file.";
  if (!D.cli) return "Scegli il cliente: serve per la cartella e il nome del file.";
  return "";
}

const dataFattura = iso => { const [a, m, g] = iso.split("-"); return `${g}/${m}/${a}`; };
function datiTemplate(){
  const [n, a] = codiceDi(D.num).split("/");
  const imp = v => String(v ?? "").trim() === "" ? "" : eur(centesimi(v));
  return {NUMERO: `${n} / ${a}`, DATA: D.data ? dataFattura(D.data) : "", ETICHETTA_4: stato.impostazioni.etichetta4,
    DEST_NOME: D.dest[0].trim(), DEST_RIGA1: D.dest[1].trim(), DEST_RIGA2: D.dest[2].trim(), DEST_RIGA3: D.dest[3].trim(),
    RIGA: D.righe.filter(r => r.desc.trim() || String(r.imp).trim()).map(r => ({DESCRIZIONE: r.desc.trim(), IMPORTO: imp(r.imp)})),
    RIVALSA: centesimi(D.riv) > 0 ? imp(D.riv) : "", BOLLO: centesimi(D.bollo) > 0 ? imp(D.bollo) : "", TOTALE: imp(D.totale),
    // Righe e paragrafi come nel PDF: ogni a capo diventa un paragrafo del documento.
    PAGAMENTO: D.pagamento.trim(), NOTE: D.note.trim(),
    // Campi del vecchio template: vuoti, così non resta nessun segnaposto se il template non è ancora aggiornato.
    INTESTATARIO: "", IBAN: "", FRASE_SCADENZA: ""};
}

async function genera(){
  const m = valida();
  if (m){ $("#err").textContent = m; return; }
  const f = stato.impostazioni.file;
  try {
    if (!f.archivioCortesia) throw new CollegamentoMancante("Archivio copie di cortesia");
    if (!f.tplCdc) throw new CollegamentoMancante("Template CDC — Copia di cortesia");
    const passo = avanzamento("Genero la copia di cortesia");
    passo("Controllo le versioni");
    const tg = bersaglio(), codice = tg ? tg.codice : codiceDi(D.num);
    const v = await prossimaVersione(codice, "CDC");
    const c = C.clienti.find(x => x.id === D.cli);
    passo("Preparo la cartella del cliente");
    const cartella = await cartellaCliente(f.archivioCortesia.id, c);
    const nome = nomeCortesia({numero: codice, cliente: c.nome, versione: v});
    const r = await generaDocumento({template: f.tplCdc.id, cartella: cartella.id, nome, dati: datiTemplate()}, passo);
    passo("Aggiorno il registro");
    const dati = JSON.parse(JSON.stringify(D));
    delete dati.testo;
    // Nell'elenco il "titolo" di una copia è l'importo della fattura.
    await registra({codice, tipo: "CDC", cliente: c, titolo: eur(centesimi(D.totale)), v, nome, doc: r.doc.id, pdf: r.pdf.id, dati});
    D = null;
    location.hash = "cortesia";
    modal(`Copia della fattura ${codice}${v > 1 ? ` V${String(v).padStart(2, "0")}` : ""} generata`,
      `<p class="fname">${esc(nome)}</p>${r.rimasti.length ? `<div class="note warn">Nel documento sono rimasti questi segnaposto: ${esc(r.rimasti.join(", "))}. Controlla il template.</div>` : ""}
       <div class="actions" style="justify-content:flex-start;margin-top:12px"><a class="btn" href="${linkDoc(r.doc.id)}" target="_blank" rel="noopener">Apri il Doc</a>
       <button class="btn" data-action="scarica-pdf" data-id="${esc(r.pdf.id)}" data-nome="${esc(nome)}">Scarica il PDF</button></div>`,
      [{label: "Fatto", primary: true}]);
  } catch(e){ closeModal(); gestisciErrore(e, genera); }
}

/* ---------- Eventi ---------- */
export function click(act, el){
  if (act === "cdc-carica"){ scegliPdf(null); return true; }
  if (act === "cdc-versione"){ scegliPdf(el.dataset.codice); return true; }
  if (!act.startsWith("cdc-") || !D) return false;
  if (act === "cdc-rigaadd"){ D.righe.push({desc: "", imp: ""}); ridisegna(); }
  else if (act === "cdc-rigadel"){ D.righe.splice(+el.dataset.i, 1); if (!D.righe.length) D.righe.push({desc: "", imp: ""}); ridisegna(); }
  else if (act === "cdc-destcli"){
    const c = C.clienti.find(x => x.id === D.cli); if (!c) return true;
    const unisci = (l, sep = " · ") => l.map(x => String(x ?? "").trim()).filter(Boolean).join(sep);
    const luogo = unisci([c.cap, c.comune], " ") + (c.provincia ? ` (${c.provincia})` : "");
    D.dest = [c.nome, unisci([c.indirizzo, luogo.trim()], "\n"), c.tipo === "Privato" ? unisci([c.cf && "C.F.: " + c.cf]) : unisci([c.piva && "P.IVA: " + c.piva, c.cf && c.cf !== c.piva && "C.F.: " + c.cf], "\n"), ""];
    ridisegna();
  }
  else if (act === "cdc-genera") genera();
  else return false;
  return true;
}
export function input(el){
  if (!D) return false;
  if (el.dataset.cdr !== undefined){ D.righe[+el.dataset.cdr][el.dataset.k] = el.value; }
  else if (el.dataset.cdest !== undefined){ D.dest[+el.dataset.cdest] = el.value; }
  else if (el.dataset.cd !== undefined && el.tagName !== "SELECT"){ D[el.dataset.cd] = el.value; }
  else return false;
  $("#err") && ($("#err").textContent = "");
  dalVivo();
  return true;
}
export function change(el){
  if (!D || el.dataset.cd !== "cli") return false;
  D.cli = el.value; ridisegna();
  return true;
}
