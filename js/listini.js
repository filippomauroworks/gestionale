/* ---------- Listini e inventario ----------
   Dalla sezione Attrezzatura, "Scarica un listino" apre questa schermata: si sceglie il tipo
   (completo, solo servizi, noleggio, attrezzatura con i prezzi di utilizzo, inventario) e, voce per voce,
   cosa includere. Si parte da quello che dice il foglio (Nel listino, Noleggiabile, un prezzo di lavoro);
   le scelte diverse dal foglio restano in impostazioni.json (listini: {tipo: {chiave: true/false}}),
   così le voci nuove del foglio seguono il foglio. Il PDF si genera con il template LIS (INV per
   l'inventario) nella cartella "Listini e inventario" dei dati dell'app. */

import { $, esc, toast, modal, closeModal } from "./util.js";
import { stato, salvaImpostazioniDopo } from "./dati.js";
import { listino, ricarica } from "./anagrafiche.js";
import { generaDocumento } from "./genera.js";
import { cercaPerNome, creaCartella, archivia, MIME_CARTELLA } from "./drive.js";
import { scaricaPdf } from "./elenco.js";
import { gestisciErrore, CollegamentoMancante } from "./errori.js";
import { opzione, avanzamento } from "./procedura.js";
import { eur, qta, oggi, dataLunga, testoFasce } from "./calcoli.js";

const TIPI = [
  {k: "completo", titolo: "Listino completo", nota: "Servizi e kit, poi l’attrezzatura a noleggio", file: "Listino"},
  {k: "servizi", titolo: "Listino servizi", nota: "Servizi e kit attrezzatura con operatore", file: "ListinoServizi"},
  {k: "noleggio", titolo: "Listino noleggio", nota: "Attrezzatura a noleggio, prezzo al giorno", file: "ListinoNoleggio"},
  {k: "utilizzo", titolo: "Listino attrezzatura", nota: "Attrezzatura con i prezzi di utilizzo, giornata e mezza giornata", file: "ListinoAttrezzatura"},
  {k: "inventario", titolo: "Lista attrezzatura", nota: "Tutta l’attrezzatura, senza prezzi", file: "Inventario"}
];
const P = {tipo: "completo", L: null};

const prezzoO = c => c === null ? "—" : eur(c);
const serviziDi = (l, cat) => l.servizi.filter(s => s.attivo && s.cat === cat);
const articoliDi = (l, cat, filtro) => l.articoli.filter(a => a.attivo && a.cat === cat && filtro(a));
function prezziServizio(s){
  const p = [s.giornata !== null && `${eur(s.giornata)}/giorno`, s.mezza !== null && `${eur(s.mezza)}/mezza`, s.ora !== null && `${eur(s.ora)}/ora`].filter(Boolean);
  if (s.fasce) p.push("a fasce");
  return p.join(" · ") || "su preventivo";
}

/* Gruppi di voci di un tipo di listino: [{sezione, titolo, voci: [{k, nome, det, def}]}].
   def è quello che dice il foglio. */
function gruppi(tipo, l){
  const out = [];
  if (tipo === "completo" || tipo === "servizi"){
    for (const cat of l.categorieServizi){
      const voci = serviziDi(l, cat).map(s => ({k: "S:" + s.id, nome: s.nome, det: prezziServizio(s), def: s.nelListino}));
      if (voci.length) out.push({sezione: "Servizi", titolo: cat, voci});
    }
    const kit = l.kit.filter(k => k.attivo).map(k => ({k: "K:" + k.nome, nome: "Kit " + k.nome, det: [k.prezzo !== null && `${eur(k.prezzo)}/giorno`, k.prezzoMezza !== null && `${eur(k.prezzoMezza)}/mezza`].filter(Boolean).join(" · "), def: true}));
    if (kit.length) out.push({sezione: "Servizi", titolo: "Kit attrezzatura con operatore", voci: kit});
  }
  if (tipo === "completo" || tipo === "noleggio")
    for (const cat of l.categorie){
      const voci = articoliDi(l, cat, a => a.noleggiabile).map(a => ({k: "A:" + a.id, nome: a.nome, det: a.noleggio > 0 ? `${eur(a.noleggio)}/giorno` : "incluso", def: true}));
      if (voci.length) out.push({sezione: "Noleggio", titolo: cat, voci});
    }
  if (tipo === "utilizzo")
    for (const cat of l.categorie){
      const voci = articoliDi(l, cat, () => true).map(a => ({k: "A:" + a.id, nome: a.nome,
        det: a.lavoro === null ? "senza prezzo di lavoro" : [`${a.lavoro > 0 ? eur(a.lavoro) : "incluso"}/giorno`, a.lavoroMezza !== null && `${a.lavoroMezza > 0 ? eur(a.lavoroMezza) : "incluso"}/mezza`].filter(Boolean).join(" · "),
        def: a.lavoro !== null}));
      if (voci.length) out.push({sezione: "Attrezzatura", titolo: cat, voci});
    }
  if (tipo === "inventario")
    for (const cat of l.categorie){
      const voci = articoliDi(l, cat, () => true).map(a => ({k: "A:" + a.id, nome: a.nome, det: "× " + a.q, def: true}));
      if (voci.length) out.push({sezione: "Attrezzatura", titolo: cat, voci});
    }
  return out;
}

const scelte = tipo => stato.impostazioni.listini?.[tipo] || {};
const incluso = (tipo, v) => scelte(tipo)[v.k] ?? v.def;
function imposta(tipo, v, on){
  const s = (stato.impostazioni.listini ??= {})[tipo] ??= {};
  if (on === v.def) delete s[v.k]; else s[v.k] = on;
}

/* ---------- Schermata ---------- */
export async function vistaListini(view){
  view.innerHTML = `<div class="page"><p class="loading">Leggo il foglio Attrezzatura…</p></div>`;
  try { ricarica(); P.L = await listino(); }
  catch(e){ view.innerHTML = `<div class="page"><a class="wiz-back" href="#attrezzatura">← Attrezzatura</a><h1>Listini</h1><p>${esc(e.message)}</p></div>`; gestisciErrore(e, () => vistaListini(view)); return; }
  if (location.hash !== "#listino") return;
  disegna(view);
}

// Per le prove in locale: la schermata con un listino già letto.
export function disegnaCon(view, L){ P.L = L; disegna(view); return {gruppi: t => gruppi(t, L), dati: (t, dal) => datiListino(t, L, dal), inventario: () => datiInventario(L)}; }

function disegna(view = $("#view")){
  const dal = stato.impostazioni.listinoDal, G = gruppi(P.tipo, P.L);
  let sezione = "";
  const corpo = G.map((g, gi) => {
    const n = g.voci.filter(v => incluso(P.tipo, v)).length;
    const testa = g.sezione !== sezione && P.tipo === "completo" ? `<h2 class="section-gap">${esc(g.sezione)}</h2>` : "";
    sezione = g.sezione;
    return `${testa}<div class="lst-gruppo">
      <label class="lst-testa"><input type="checkbox" data-lgruppo="${gi}" ${n === g.voci.length ? "checked" : ""} ${n && n < g.voci.length ? "data-mezzo" : ""}><strong>${esc(g.titolo)}</strong><span class="muted" data-lconta="${gi}">${n} di ${g.voci.length}</span></label>
      ${g.voci.map((v, vi) => `<label class="lst-voce"><input type="checkbox" data-lvoce="${gi}:${vi}" ${incluso(P.tipo, v) ? "checked" : ""}><span>${esc(v.nome)}</span><small>${esc(v.det)}</small></label>`).join("")}
    </div>`;
  }).join("");
  view.innerHTML = `<div class="page lst">
    <a class="wiz-back" href="#attrezzatura">← Attrezzatura</a>
    <div class="page-head"><div><h1>Scarica un listino</h1><p>${P.tipo === "inventario" ? "Lista di oggi, senza prezzi." : dal ? "Listino valido dal " + dataLunga(dal) + "." : "Data del listino da impostare in Impostazioni."}</p></div></div>
    <div class="lst-tipi">${TIPI.map(t => opzione("data-ltipo", "tipo", t.k, P.tipo, t.titolo, t.nota)).join("")}</div>
    <p class="muted lst-nota">Le spunte partono dal foglio${P.tipo === "completo" || P.tipo === "servizi" ? " (servizi con Nel listino = Sì)" : P.tipo === "utilizzo" ? " (articoli con un prezzo di lavoro)" : ""}. Quello che cambi resta salvato per questo tipo di listino. <button class="btn small" data-action="lst-ripristina">Torna al foglio</button></p>
    ${corpo || `<p class="empty">Nessuna voce nel foglio per questo listino.</p>`}
    <div class="wiz-foot lst-foot"><span class="muted" id="lstConto"></span><button class="btn primary" data-action="lst-scarica">Scarica PDF</button></div>
  </div>`;
  view.querySelectorAll("[data-mezzo]").forEach(x => { x.indeterminate = true; });
  conta();
}

function conta(){
  const G = gruppi(P.tipo, P.L), n = G.reduce((s, g) => s + g.voci.filter(v => incluso(P.tipo, v)).length, 0);
  const el = $("#lstConto"); if (el) el.textContent = `${n} ${n === 1 ? "voce inclusa" : "voci incluse"}`;
  G.forEach((g, gi) => {
    const k = g.voci.filter(v => incluso(P.tipo, v)).length, box = document.querySelector(`[data-lgruppo="${gi}"]`);
    if (!box) return;
    box.checked = k === g.voci.length; box.indeterminate = k > 0 && k < g.voci.length;
    document.querySelector(`[data-lconta="${gi}"]`).textContent = `${k} di ${g.voci.length}`;
  });
}

/* ---------- Dati per i template ---------- */
function datiListino(tipo, l, dal){
  const G = gruppi(tipo, l), si = k => G.some(g => g.voci.some(v => v.k === k && incluso(tipo, v)));
  const fasi = l.categorieServizi.map(cat => ({NOME: cat, SERV: serviziDi(l, cat).filter(s => si("S:" + s.id)).map(s => {
    const nessuno = s.giornata === null && s.mezza === null && s.ora === null;
    return {NOME: s.nome, DESCRIZIONE: s.descrizione || "", FASCE: s.fasce ? testoFasce(s.fasce).join(" · ") : "",
      GIORNATA: nessuno ? (s.fasce ? "a fasce" : "su preventivo") : prezzoO(s.giornata), MEZZA: prezzoO(s.mezza), ORA: prezzoO(s.ora)};
  })})).filter(f => f.SERV.length);
  const kit = l.kit.filter(k => k.attivo && si("K:" + k.nome)).map(k => ({NOME: k.nome, DESCRIZIONE: k.descrizione || "", GIORNATA: prezzoO(k.prezzo), MEZZA: prezzoO(k.prezzoMezza)}));
  const cat = tipo === "completo" || tipo === "noleggio" ? l.categorie.map(c => ({NOME: c, ART: articoliDi(l, c, a => a.noleggiabile && si("A:" + a.id))
    .map(a => ({NOME: a.nome, PREZZO: a.noleggio > 0 ? eur(a.noleggio) : "incluso"}))})).filter(c => c.ART.length) : [];
  // Prezzi di utilizzo: 0 è "incluso", la mezza giornata mancante è un trattino.
  const uso = c => c === null ? "—" : c > 0 ? eur(c) : "incluso";
  const ucat = tipo === "utilizzo" ? l.categorie.map(c => ({NOME: c, UART: articoliDi(l, c, a => si("A:" + a.id))
    .map(a => ({NOME: a.nome, GIORNATA: uso(a.lavoro), MEZZA: uso(a.lavoroMezza)}))})).filter(c => c.UART.length) : [];
  return {DATA_LISTINO: dataLunga(dal), SERVIZI: (tipo === "completo" || tipo === "servizi") && (fasi.length || kit.length) ? true : "",
    NOLEGGIO: cat.length ? true : "", UTILIZZO: ucat.length ? true : "", FASE: fasi, KIT: kit, CAT: cat, UCAT: ucat};
}

function datiInventario(l){
  const G = gruppi("inventario", l), si = k => G.some(g => g.voci.some(v => v.k === k && incluso("inventario", v)));
  const cat = l.categorie.map(c => {
    const art = articoliDi(l, c, a => si("A:" + a.id));
    return {NOME: c, CONTEGGIO: String(art.reduce((s, a) => s + a.q, 0)), ART: art.map(a => ({QTA: String(a.q), NOME: a.nome}))};
  }).filter(c => c.ART.length);
  return {DATA: dataLunga(oggi()), CAT: cat, N_ARTICOLI: String(cat.reduce((s, c) => s + Number(c.CONTEGGIO), 0))};
}

async function scarica(){
  const tipo = P.tipo, T = TIPI.find(t => t.k === tipo), f = stato.impostazioni.file, dal = stato.impostazioni.listinoDal;
  const inv = tipo === "inventario";
  try {
    const tpl = inv ? f.tplInv : f.tplLis;
    if (!tpl) throw new CollegamentoMancante(inv ? "Template INV — Lista attrezzatura completa" : "Template LIS — Listino prezzi");
    if (!inv && !dal){ modal("Manca la data del listino", "<p>Imposta “Listino valido dal” in Impostazioni: compare in testa al listino.</p>", [{label: "Chiudi"}, {label: "Vai alle Impostazioni", primary: true, fn: () => { location.hash = "impostazioni"; }}]); return; }
    const passo = avanzamento(inv ? "Genero la lista completa" : "Genero il listino");
    passo("Leggo il foglio Attrezzatura");
    ricarica();
    const l = P.L = await listino();
    const dati = inv ? datiInventario(l) : datiListino(tipo, l, dal);
    if (inv ? !dati.CAT.length : !(dati.SERVIZI || dati.NOLEGGIO || dati.UTILIZZO)){ closeModal(); toast("Nessuna voce inclusa: spunta almeno una voce."); return; }
    const nome = `${T.file}_FilippoMauro_${inv ? oggi() : dal}`;
    passo("Preparo la cartella");
    const cart = (await cercaPerNome("Listini e inventario", {parent: stato.cartella, mime: MIME_CARTELLA}))[0] || await creaCartella("Listini e inventario", stato.cartella);
    // Lo stesso listino rigenerato prende il posto del precedente, che non va nel cestino: si rinomina
    // con la data di oggi e si sposta nella sottocartella "Archivio".
    const vecchi = [...await cercaPerNome(nome, {parent: cart.id}), ...await cercaPerNome(nome + ".pdf", {parent: cart.id})];
    if (vecchi.length){
      passo("Archivio la versione precedente");
      const arch = (await cercaPerNome("Archivio", {parent: cart.id, mime: MIME_CARTELLA}))[0] || await creaCartella("Archivio", cart.id);
      const quando = new Date().toLocaleString("sv-SE").slice(0, 16).replace(" ", "_").replace(":", "-");
      for (const v of vecchi) await archivia(v.id, cart.id, arch.id, v.name.replace(/(\.pdf)?$/, `_archiviato_${quando}$1`));
    }
    const r = await generaDocumento({template: tpl.id, cartella: cart.id, nome, dati}, passo);
    passo("Scarico il PDF");
    await scaricaPdf(r.pdf.id, nome);
    closeModal();
    toast(r.rimasti.length ? `Scaricato, ma restano segnaposto: ${r.rimasti.join(", ")}` : "PDF scaricato. Una copia resta in “Listini e inventario”.");
  } catch(e){ closeModal(); gestisciErrore(e, scarica); }
}

/* ---------- Eventi ---------- */
export function click(act){
  if (act === "lst-scarica"){ scarica(); return true; }
  if (act === "lst-ripristina"){ if (stato.impostazioni.listini) delete stato.impostazioni.listini[P.tipo]; salvaImpostazioniDopo(e => gestisciErrore(e)); disegna(); return true; }
  return false;
}

export function change(el){
  if (el.dataset.ltipo !== undefined){ P.tipo = el.value; disegna(); return true; }
  const G = P.L && gruppi(P.tipo, P.L);
  if (el.dataset.lvoce !== undefined){
    const [gi, vi] = el.dataset.lvoce.split(":").map(Number);
    imposta(P.tipo, G[gi].voci[vi], el.checked);
  } else if (el.dataset.lgruppo !== undefined){
    const g = G[+el.dataset.lgruppo];
    g.voci.forEach((v, vi) => { imposta(P.tipo, v, el.checked); const x = document.querySelector(`[data-lvoce="${el.dataset.lgruppo}:${vi}"]`); if (x) x.checked = el.checked; });
  } else return false;
  conta();
  salvaImpostazioniDopo(e => gestisciErrore(e));
  return true;
}
