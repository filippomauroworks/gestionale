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
import { togliKit } from "./impagina.js";
import { eur, qta, oggi, dataLunga, testoFasce, centesimi } from "./calcoli.js";

const TIPI = [
  {k: "completo", titolo: "Listino completo", nota: "Servizi e kit, poi l’attrezzatura a noleggio", file: "Listino"},
  {k: "servizi", titolo: "Listino servizi", nota: "Servizi e kit attrezzatura con operatore", file: "ListinoServizi"},
  {k: "noleggio", titolo: "Listino noleggio", nota: "Attrezzatura a noleggio, prezzo al giorno", file: "ListinoNoleggio"},
  {k: "utilizzo", titolo: "Listino attrezzatura", nota: "Attrezzatura con i prezzi di utilizzo, giornata e mezza giornata", file: "ListinoAttrezzatura"},
  {k: "standup", titolo: "Listino stand-up", nota: "Riprese di spettacoli stand-up: configurazioni ed extra, prezzi finali", file: "ListinoStandup"},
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
      const voci = serviziDi(l, cat).map(s => ({k: "S:" + s.id, s, nome: s.nome, det: prezziServizio(s), def: s.nelListino}));
      if (voci.length) out.push({sezione: "Servizi", titolo: cat, voci});
    }
    const kit = l.kit.filter(k => k.attivo).map(k => ({k: "K:" + k.nome, kit: k, nome: "Kit " + k.nome, det: [k.prezzo !== null && `${eur(k.prezzo)}/giorno`, k.prezzoMezza !== null && `${eur(k.prezzoMezza)}/mezza`].filter(Boolean).join(" · "), def: true}));
    if (kit.length) out.push({sezione: "Servizi", titolo: "Kit attrezzatura con operatore", voci: kit, kit: true});
  }
  // Attrezzatura: gli articoli del foglio e, sotto ogni categoria, quelli scritti a mano (voci di chi
  // non è sua, per esempio). art e uart sono le righe per il template.
  const lista = listaManuali(tipo);
  if (lista){
    const man = manuali(lista), extra = [...new Set(man.map(m => catManuale(m)).filter(c => !l.categorie.includes(c)))];
    for (const cat of [...l.categorie, ...extra]){
      const foglio = lista === "noleggio"
        ? articoliDi(l, cat, a => a.noleggiabile).map(a => ({k: "A:" + a.id, nome: a.nome, det: a.noleggio > 0 ? `${eur(a.noleggio)}/giorno` : "incluso", def: true,
            art: {NOME: a.nome, PREZZO: a.noleggio > 0 ? eur(a.noleggio) : "incluso"}}))
        : articoliDi(l, cat, () => true).map(a => ({k: "A:" + a.id, nome: a.nome,
            det: a.lavoro === null ? "senza prezzo di lavoro" : [`${a.lavoro > 0 ? eur(a.lavoro) : "incluso"}/giorno`, a.lavoroMezza !== null && `${a.lavoroMezza > 0 ? eur(a.lavoroMezza) : "incluso"}/mezza`].filter(Boolean).join(" · "),
            def: a.lavoro !== null, uart: {NOME: a.nome, GIORNATA: uso(a.lavoro), MEZZA: uso(a.lavoroMezza)}}));
      const aMano = man.filter(m => catManuale(m) === cat).map(m => ({k: "M:" + m.id, man: m, nome: m.nome.trim(), def: true,
        art: {NOME: m.nome.trim(), PREZZO: uso(prezzoMan(m.prezzo))}, uart: {NOME: m.nome.trim(), GIORNATA: uso(prezzoMan(m.giornata)), MEZZA: uso(prezzoMan(m.mezza))}}));
      if (foglio.length || aMano.length) out.push({sezione: lista === "noleggio" ? "Noleggio" : "Attrezzatura", titolo: cat, voci: [...foglio, ...aMano], aMano: lista, altra: extra.includes(cat)});
    }
  }
  if (tipo === "inventario")
    for (const cat of l.categorie){
      const voci = articoliDi(l, cat, () => true).map(a => ({k: "A:" + a.id, a, nome: a.nome, det: "× " + a.q, def: true}));
      if (voci.length) out.push({sezione: "Attrezzatura", titolo: cat, voci});
    }
  // Stand-up: dalle schede "Stand-up" e "Stand-up extra" del listino. Prezzi finali, mancante = cella vuota.
  if (tipo === "standup"){
    const su = (l.standup || []).map(c => ({k: "U:" + c.nome, c, nome: c.nome, def: true,
      det: [prezzoSu(c.mezzaRiprese), prezzoSu(c.mezzaMontaggio), prezzoSu(c.giornataRiprese), prezzoSu(c.giornataMontaggio)].map(p => p || "—").join(" · ")}));
    const sux = (l.standupExtra || []).map(x => ({k: "X:" + x.nome, x, nome: x.nome, det: prezzoExtra(x.prezzo) || "a forfait", def: true}));
    if (su.length) out.push({sezione: "Stand-up", titolo: "Configurazioni", voci: su});
    if (sux.length) out.push({sezione: "Stand-up", titolo: "Extra", voci: sux});
  }
  for (const g of out){ g.fam = famiglia(tipo, g); g.voci = ordina(g.fam, g.titolo, g.voci); }
  return out;
}

/* ---------- Ordine delle voci ----------
   Dentro ogni categoria le voci si riordinano trascinandole (per esempio una voce scritta a mano accanto
   a una simile del foglio). L'ordine resta in impostazioni.json, listiniOrdine: {famiglia: {categoria: [chiavi]}};
   la famiglia è "servizi" per servizi e kit, altrimenti quella delle voci a mano (noleggio, utilizzo) o il tipo
   (inventario): il completo e il listino noleggio condividono l'ordine. Le voci che nell'ordine salvato non
   ci sono (nuove nel foglio) vanno in fondo alla categoria, nell'ordine del foglio. */
const famiglia = (tipo, g) => g.sezione === "Servizi" ? "servizi" : listaManuali(tipo) || tipo;
const prezzoSu = c => c === null || Number.isNaN(c) ? "" : eur(c);
// Prezzo di un extra: un numero si scrive come gli altri prezzi, il testo resta com'è.
const prezzoExtra = v => typeof v === "number" ? eur(Math.round(v * 100)) : String(v ?? "").trim();
function datiStandup(l, dal){
  const G = gruppi("standup", l), scelti = t => G.find(g => g.titolo === t)?.voci.filter(v => incluso("standup", v)) || [];
  const SU = scelti("Configurazioni").map(({c}) => ({NOME: c.nome, DESCRIZIONE: c.descrizione,
    MEZZA_RIPRESE: prezzoSu(c.mezzaRiprese), MEZZA_MONTAGGIO: prezzoSu(c.mezzaMontaggio),
    GIORNATA_RIPRESE: prezzoSu(c.giornataRiprese), GIORNATA_MONTAGGIO: prezzoSu(c.giornataMontaggio)}));
  const SUX = scelti("Extra").map(({x}) => ({NOME: x.nome, DESCRIZIONE: x.descrizione, PREZZO: prezzoExtra(x.prezzo)}));
  return {DATA_LISTINO: dataLunga(dal), STANDUP: SU.length ? true : "", SU, SUX};
}
function ordina(fam, titolo, voci){
  const o = stato.impostazioni.listiniOrdine?.[fam]?.[titolo];
  if (!o?.length) return voci;
  const pos = new Map(o.map((k, i) => [k, i]));
  return voci.map((v, i) => [v, pos.has(v.k) ? pos.get(v.k) : o.length + i]).sort((x, y) => x[1] - y[1]).map(x => x[0]);
}

// Trascinamento con la maniglia ⠿, con il mouse e con il dito (pointer events: il drag and drop di HTML
// sul telefono non funziona). La riga si sposta tra le altre della stessa categoria; al rilascio si salva.
// Si ascolta la finestra e non la maniglia: spostare la riga nella pagina fa perdere alla maniglia la presa
// del puntatore, e con lei i movimenti successivi e il rilascio (la voce avanzava di un posto e non si salvava).
function trascina(e){
  const h = e.target.closest?.("[data-lsposta]"); if (!h || e.button > 0) return;
  e.preventDefault();
  const riga = h.closest(".lst-riga"), gruppo = riga.parentElement;
  riga.classList.add("trascino");
  let scorri = 0, ultimaY = e.clientY;
  const sposta = y => {
    const altre = [...gruppo.querySelectorAll(":scope > .lst-riga")].filter(r => r !== riga);
    const dopo = altre.find(r => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
    if (dopo){ if (riga.nextElementSibling !== dopo) gruppo.insertBefore(riga, dopo); }
    else if (altre.length && altre.at(-1).nextElementSibling !== riga) altre.at(-1).after(riga);
  };
  // Vicino ai bordi dello schermo la pagina scorre da sola, per portare una voce lontano.
  const giro = () => {
    const v = ultimaY < 80 ? -12 : ultimaY > innerHeight - 150 ? 12 : 0;
    if (v){ scrollBy(0, v); sposta(ultimaY); }
    scorri = requestAnimationFrame(giro);
  };
  scorri = requestAnimationFrame(giro);
  const muovi = ev => { if (ev.pointerId !== e.pointerId) return; ev.preventDefault(); ultimaY = ev.clientY; sposta(ev.clientY); };
  const fine = ev => {
    if (ev.pointerId !== e.pointerId) return;
    cancelAnimationFrame(scorri);
    removeEventListener("pointermove", muovi); removeEventListener("pointerup", fine); removeEventListener("pointercancel", fine);
    riga.classList.remove("trascino");
    const chiavi = [...gruppo.querySelectorAll(":scope > .lst-riga")].map(r => r.dataset.lk);
    ((stato.impostazioni.listiniOrdine ??= {})[gruppo.dataset.lfam] ??= {})[gruppo.dataset.ltit] = chiavi;
    salvaImpostazioniDopo(err => gestisciErrore(err));
    disegna();
  };
  addEventListener("pointermove", muovi, {passive: false}); addEventListener("pointerup", fine); addEventListener("pointercancel", fine);
}

/* ---------- Voci scritte a mano ----------
   Nel listino noleggio (anche nella parte noleggio del completo) e nel listino attrezzatura si possono
   aggiungere voci che non sono nel foglio. Restano nei dati dell'app, mai nel foglio:
   listiniManuali: {noleggio: [{id, cat, nome, prezzo}], utilizzo: [{id, cat, nome, giornata, mezza}]}. */
const listaManuali = tipo => tipo === "utilizzo" ? "utilizzo" : tipo === "completo" || tipo === "noleggio" ? "noleggio" : null;
const manuali = lista => stato.impostazioni.listiniManuali?.[lista] || [];
const catManuale = m => m.cat.trim() || "Altro";
const prezzoMan = v => String(v ?? "").trim() === "" ? null : centesimi(v);   // null = non scritto
// Prezzi di utilizzo e delle voci a mano: 0 è "incluso", quello mancante è un trattino.
const uso = c => c === null || Number.isNaN(c) ? "—" : c > 0 ? eur(c) : "incluso";
function nuovaManuale(lista, cat){
  const l = (stato.impostazioni.listiniManuali ??= {})[lista] ??= [];
  const id = "MAN-" + (Math.max(0, ...l.map(m => parseInt(m.id.slice(4), 10) || 0)) + 1);
  l.push({id, cat, nome: "", prezzo: "", giornata: "", mezza: ""});
  return id;
}
function erroreManuali(tipo, G){
  for (const g of G) for (const v of g.voci){
    if (!v.man || !incluso(tipo, v)) continue;
    const m = v.man, nome = m.nome.trim();
    if (!nome) return `Voce aggiunta a mano in ${g.titolo}: scrivi il nome, oppure toglila.`;
    if (g.aMano === "noleggio" && !(prezzoMan(m.prezzo) >= 0)) return `${nome}: scrivi il prezzo al giorno (0 = incluso).`;
    if (g.aMano === "utilizzo" && !(prezzoMan(m.giornata) >= 0)) return `${nome}: scrivi il prezzo a giornata (0 = incluso).`;
    if (g.aMano === "utilizzo" && String(m.mezza).trim() && !(prezzoMan(m.mezza) >= 0)) return `${nome}: il prezzo a mezza giornata non è valido.`;
  }
  return "";
}
function rigaManuale(g, gi, v, vi){
  const m = v.man, campo = (k, ph, cls = "inp num") => `<input class="${cls}" inputmode="decimal" data-lman="${esc(m.id)}" data-k="${k}" value="${esc(m[k])}" placeholder="${ph}" aria-label="${ph}">`;
  return `<div class="lst-voce lst-man"><input type="checkbox" data-lvoce="${gi}:${vi}" ${incluso(P.tipo, v) ? "checked" : ""} aria-label="Includi ${esc(m.nome || "voce a mano")}">
    <div class="lst-campi">
      <input class="inp" data-lman="${esc(m.id)}" data-k="nome" value="${esc(m.nome)}" placeholder="Nome della voce" aria-label="Nome della voce">
      ${g.altra ? `<input class="inp" data-lman="${esc(m.id)}" data-k="cat" value="${esc(m.cat)}" placeholder="Categoria" aria-label="Categoria">` : ""}
      ${g.aMano === "noleggio" ? campo("prezzo", "€ al giorno") : campo("giornata", "€ giornata") + campo("mezza", "€ mezza")}
      <button class="btn small man-x" data-action="lst-mantogli" data-id="${esc(m.id)}" aria-label="Togli ${esc(m.nome || "voce a mano")}" title="Togli">×</button>
    </div></div>`;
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
export function disegnaCon(view, L){ P.L = L; disegna(view); return {gruppi: t => gruppi(t, L), dati: (t, dal) => t === "standup" ? datiStandup(L, dal) : datiListino(t, L, dal), inventario: () => datiInventario(L)}; }

function disegna(view = $("#view")){
  const dal = stato.impostazioni.listinoDal, G = gruppi(P.tipo, P.L);
  let sezione = "";
  const corpo = G.map((g, gi) => {
    const n = g.voci.filter(v => incluso(P.tipo, v)).length;
    const testa = g.sezione !== sezione && P.tipo === "completo" ? `<h2 class="section-gap">${esc(g.sezione)}</h2>` : "";
    sezione = g.sezione;
    const riga = (v, html) => `<div class="lst-riga" data-lk="${esc(v.k)}"><span class="lst-h" data-lsposta title="Trascina per spostare" aria-hidden="true">⠿</span>${html}</div>`;
    return `${testa}<div class="lst-gruppo" data-lfam="${esc(g.fam)}" data-ltit="${esc(g.titolo)}">
      <label class="lst-testa"><input type="checkbox" data-lgruppo="${gi}" ${n === g.voci.length ? "checked" : ""} ${n && n < g.voci.length ? "data-mezzo" : ""}><strong>${esc(g.titolo)}</strong><span class="muted" data-lconta="${gi}">${n} di ${g.voci.length}</span></label>
      ${g.voci.map((v, vi) => riga(v, v.man ? rigaManuale(g, gi, v, vi) : `<label class="lst-voce"><input type="checkbox" data-lvoce="${gi}:${vi}" ${incluso(P.tipo, v) ? "checked" : ""}><span>${esc(v.nome)}</span><small>${esc(v.det)}</small></label>`)).join("")}
      ${g.aMano ? `<div class="man-add"><button class="btn small" data-action="lst-manadd" data-cat="${esc(g.titolo)}">Aggiungi a mano in ${esc(g.titolo)}</button></div>` : ""}
    </div>`;
  }).join("");
  view.innerHTML = `<div class="page lst">
    <a class="wiz-back" href="#attrezzatura">← Attrezzatura</a>
    <div class="page-head"><div><h1>Scarica un listino</h1><p>${P.tipo === "inventario" ? "Lista di oggi, senza prezzi." : dal ? "Listino valido dal " + dataLunga(dal) + "." : "Data del listino da impostare in Impostazioni."}</p></div></div>
    <div class="lst-tipi">${TIPI.map(t => opzione("data-ltipo", "tipo", t.k, P.tipo, t.titolo, t.nota)).join("")}</div>
    <p class="muted lst-nota">Le spunte e l’ordine partono dal foglio${P.tipo === "completo" || P.tipo === "servizi" ? " (servizi con Nel listino = Sì)" : P.tipo === "utilizzo" ? " (articoli con un prezzo di lavoro)" : ""}. Trascina ⠿ per cambiare l’ordine dentro una categoria. Quello che cambi resta salvato. <button class="btn small" data-action="lst-ripristina">Torna al foglio</button></p>
    ${corpo || `<p class="empty">${P.tipo === "standup" ? "Nel foglio Listino prezzi mancano le schede “Stand-up” e “Stand-up extra”, oppure sono vuote." : "Nessuna voce nel foglio per questo listino."}</p>`}
    ${listaManuali(P.tipo) ? `<div class="man-add lst-altra"><button class="btn small" data-action="lst-manadd" data-cat="">Aggiungi a mano in un’altra categoria</button><span class="muted">Le voci aggiunte a mano restano nei dati dell’app, non nel foglio.</span></div>` : ""}
    <p class="err" id="lstErr" role="alert"></p>
    <div class="wiz-foot lst-foot"><span class="muted" id="lstConto"></span><button class="btn primary" data-action="lst-scarica">Scarica PDF</button></div>
  </div>`;
  view.querySelectorAll("[data-mezzo]").forEach(x => { x.indeterminate = true; });
  if (!P.ascolto){ document.addEventListener("pointerdown", trascina); P.ascolto = true; }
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
  const G = gruppi(tipo, l);
  const scelti = g => g.voci.filter(v => incluso(tipo, v));
  const fasi = G.filter(g => g.sezione === "Servizi" && !g.kit).map(g => ({NOME: g.titolo, SERV: scelti(g).map(({s}) => {
    // Il prezzo orario nel listino non va (11 dicembre 2026): ORA resta vuoto per i template vecchi.
    const nessuno = s.giornata === null && s.mezza === null;
    return {NOME: s.nome, DESCRIZIONE: s.descrizione || "", FASCE: s.fasce ? testoFasce(s.fasce).join(" · ") : "",
      GIORNATA: nessuno ? (s.fasce ? "a fasce" : "su preventivo") : prezzoO(s.giornata), MEZZA: prezzoO(s.mezza), ORA: ""};
  })})).filter(f => f.SERV.length);
  const kit = G.filter(g => g.kit).flatMap(scelti).map(({kit: k}) => ({NOME: k.nome, DESCRIZIONE: k.descrizione || "", GIORNATA: prezzoO(k.prezzo), MEZZA: prezzoO(k.prezzoMezza)}));
  const att = G.filter(g => g.sezione !== "Servizi").map(g => ({NOME: g.titolo, voci: scelti(g)})).filter(g => g.voci.length);
  const cat = listaManuali(tipo) === "noleggio" ? att.map(g => ({NOME: g.NOME, ART: g.voci.map(v => v.art)})) : [];
  const ucat = tipo === "utilizzo" ? att.map(g => ({NOME: g.NOME, UART: g.voci.map(v => v.uart)})) : [];
  return {DATA_LISTINO: dataLunga(dal), SERVIZI: (tipo === "completo" || tipo === "servizi") && (fasi.length || kit.length) ? true : "",
    KITS: kit.length ? true : "", NOLEGGIO: cat.length ? true : "", UTILIZZO: ucat.length ? true : "", FASE: fasi, KIT: kit, CAT: cat, UCAT: ucat};
}

function datiInventario(l){
  const cat = gruppi("inventario", l).map(g => {
    const art = g.voci.filter(v => incluso("inventario", v)).map(v => v.a);
    return {NOME: g.titolo, CONTEGGIO: String(art.reduce((s, a) => s + a.q, 0)), ART: art.map(a => ({QTA: String(a.q), NOME: a.nome}))};
  }).filter(c => c.ART.length);
  return {DATA: dataLunga(oggi()), CAT: cat, N_ARTICOLI: String(cat.reduce((s, c) => s + Number(c.CONTEGGIO), 0))};
}

async function scarica(){
  const tipo = P.tipo, T = TIPI.find(t => t.k === tipo), f = stato.impostazioni.file, dal = stato.impostazioni.listinoDal;
  const inv = tipo === "inventario";
  try {
    const su = tipo === "standup";
    const tpl = inv ? f.tplInv : su ? f.tplLps : f.tplLis;
    if (!tpl) throw new CollegamentoMancante(inv ? "Template INV — Lista attrezzatura completa" : su ? "Template LPS — Listino stand-up" : "Template LIS — Listino prezzi");
    if (!inv && !dal){ modal("Manca la data del listino", "<p>Imposta “Listino valido dal” in Impostazioni: compare in testa al listino.</p>", [{label: "Chiudi"}, {label: "Vai alle Impostazioni", primary: true, fn: () => { location.hash = "impostazioni"; }}]); return; }
    const errMan = erroreManuali(tipo, gruppi(tipo, P.L));
    if (errMan){ $("#lstErr").textContent = errMan; return; }
    $("#lstErr").textContent = "";
    const passo = avanzamento(inv ? "Genero la lista completa" : "Genero il listino");
    passo("Leggo il foglio Attrezzatura");
    ricarica();
    const l = P.L = await listino();
    const dati = inv ? datiInventario(l) : su ? datiStandup(l, dal) : datiListino(tipo, l, dal);
    if (inv ? !dati.CAT.length : su ? !dati.SU.length : !(dati.SERVIZI || dati.NOLEGGIO || dati.UTILIZZO)){ closeModal(); toast("Nessuna voce inclusa: spunta almeno una voce."); return; }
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
    const r = await generaDocumento({template: tpl.id, cartella: cart.id, nome, dati, prima: dati.SERVIZI && !dati.KIT?.length ? togliKit : null}, passo);
    passo("Scarico il PDF");
    await scaricaPdf(r.pdf.id, nome);
    closeModal();
    toast(r.rimasti.length ? `Scaricato, ma restano segnaposto: ${r.rimasti.join(", ")}` : "PDF scaricato. Una copia resta in “Listini e inventario”.");
  } catch(e){ closeModal(); gestisciErrore(e, scarica); }
}

/* ---------- Eventi ---------- */
export function click(act, el){
  if (act === "lst-scarica"){ scarica(); return true; }
  if (act === "lst-manadd"){
    const id = nuovaManuale(listaManuali(P.tipo), el.dataset.cat);
    salvaImpostazioniDopo(e => gestisciErrore(e)); disegna();
    document.querySelector(`[data-lman="${CSS.escape(id)}"][data-k="${el.dataset.cat ? "nome" : "cat"}"]`)?.focus();
    return true;
  }
  if (act === "lst-mantogli"){
    const lista = listaManuali(P.tipo), l = stato.impostazioni.listiniManuali?.[lista] || [];
    const i = l.findIndex(m => m.id === el.dataset.id);
    if (i >= 0) l.splice(i, 1);
    for (const t of Object.values(stato.impostazioni.listini || {})) delete t["M:" + el.dataset.id];
    salvaImpostazioniDopo(e => gestisciErrore(e)); disegna();
    return true;
  }
  if (act === "lst-ripristina"){
    if (stato.impostazioni.listini) delete stato.impostazioni.listini[P.tipo];
    const O = stato.impostazioni.listiniOrdine;
    if (O) for (const f of new Set(gruppi(P.tipo, P.L).map(g => g.fam))) delete O[f];
    salvaImpostazioniDopo(e => gestisciErrore(e)); disegna(); return true; }
  return false;
}

const manualeDi = el => manuali(listaManuali(P.tipo)).find(m => m.id === el.dataset.lman);
export function input(el){
  if (el.dataset.lman === undefined || el.dataset.k === "cat") return false;
  const m = manualeDi(el); if (!m) return true;
  m[el.dataset.k] = el.value;
  salvaImpostazioniDopo(e => gestisciErrore(e));
  return true;
}

export function change(el){
  // La categoria si applica quando si esce dal campo: la voce passa sotto il suo gruppo.
  if (el.dataset.lman !== undefined){
    if (el.dataset.k === "cat"){ const m = manualeDi(el); if (m){ m.cat = el.value; salvaImpostazioniDopo(e => gestisciErrore(e)); disegna(); } }
    return true;
  }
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
