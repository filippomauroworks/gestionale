/* ---------- Archivio dei lavori ----------
   Legge lo Sheet Archivio (scheda "Lavori") ogni volta che si apre la sezione: a sinistra i lavori
   (Nome progetto, Anno, Spazio occupato (GB), Hard disk, Aperto, Cliente), a destra la tabella degli
   hard disk (Hard disk, Capienza (GB)). Il foglio non si tocca. Lo spazio occupato di ogni disco lo
   calcola l'app sommando i lavori; lo spazio libero reale lo scrive l'utente e sta in impostazioni.json
   (dischi: {FMF_1: {libero, data}}). */

import { esc } from "./util.js";
import { leggiFoglio } from "./fogli.js";
import { stato, salvaImpostazioniDopo } from "./dati.js";
import { numero, oggi, dataBreve } from "./calcoli.js";
import { gestisciErrore } from "./errori.js";

const testo = v => { const s = String(v ?? "").trim(); return /^[-–—/]$/.test(s) ? "" : s; };
const ordina = (a, b) => a.localeCompare(b, "it", {sensitivity: "base", numeric: true});
// "always": in italiano 2000 si scriverebbe senza punto, 20.000 con.
const FORMATO = new Intl.NumberFormat("it-IT", {maximumFractionDigits: 2, useGrouping: "always"});
const gb = n => Number.isFinite(n) ? FORMATO.format(n) + " GB" : "—";
const gbSegno = n => (n > 0 ? "+" : n < 0 ? "−" : "") + gb(Math.abs(n));
// Differenza tra libero reale e calcolato che si mette in evidenza: dal 2% della capienza in su.
const SOGLIA = 0.02;

/* Dalle righe del foglio ai lavori (in ordine alfabetico) e ai dischi (nell'ordine del foglio).
   Un lavoro su più dischi ("FMF_2 | FMF_5") compare sotto ognuno ma non entra nelle somme:
   non si sa quanti GB stanno su ciascun disco. */
export function leggiArchivio(righe){
  const lavori = [], dischi = [];
  for (const r of righe){
    const nome = testo(r["Nome progetto"]);
    if (nome) lavori.push({
      nome, anno: testo(r["Anno"]), gb: numero(r["Spazio occupato (GB)"]),
      dischi: testo(r["Hard disk"]).split("|").map(s => s.trim()).filter(Boolean),
      aperto: testo(r["Aperto"]), cliente: testo(r["Cliente"])
    });
    const d = testo(r["Hard disk #2"]);
    if (d) dischi.push({nome: d, capienza: numero(r["Capienza (GB)"]), nelFoglio: true});
  }
  lavori.sort((a, b) => ordina(a.nome, b.nome));
  // Un disco usato nei lavori ma assente dalla tabella compare lo stesso, senza capienza.
  for (const l of lavori) for (const d of l.dischi)
    if (!dischi.some(x => x.nome === d)) dischi.push({nome: d, capienza: NaN, nelFoglio: false});
  for (const d of dischi){
    const suoi = lavori.filter(l => l.dischi.length === 1 && l.dischi[0] === d.nome);
    d.occupato = suoi.reduce((s, l) => s + (Number.isFinite(l.gb) ? l.gb : 0), 0);
    d.lavori = suoi.length;
    d.condivisi = lavori.filter(l => l.dischi.length > 1 && l.dischi.includes(d.nome));
    d.libero = d.capienza - d.occupato;
  }
  return {lavori, dischi};
}

const A = {titolo: "", lavori: [], dischi: [], filtri: {cerca: "", disco: "", cliente: "", aperto: ""}};
const reale = nome => stato.impostazioni.dischi?.[nome];

export async function vistaArchivio(view){
  const f = stato.impostazioni.file.sheetArchivio;
  if (!f){
    view.innerHTML = `<div class="page"><div class="page-head"><div><h1>Archivio</h1><p>I lavori archiviati negli hard disk.</p></div></div>
      <p class="empty">Collega lo Sheet Archivio in Impostazioni: l’app legge la scheda “Lavori”.</p>
      <a class="btn primary" href="#impostazioni">Vai alle Impostazioni</a></div>`;
    return;
  }
  view.innerHTML = `<div class="page"><p class="loading">Leggo l’archivio…</p></div>`;
  let r;
  try { r = await leggiFoglio(f.id, "sheetArchivio"); }
  catch(e){ view.innerHTML = `<div class="page"><h1>Archivio</h1><p>${esc(e.message)}</p></div>`; gestisciErrore(e, () => vistaArchivio(view)); return; }
  if (location.hash !== "#archivio") return;   // nel frattempo si è cambiata sezione
  disegna(view, r);
}

// r = {titolo, schede, problemi}, come lo restituisce leggiFoglio.
export function disegna(view, r){
  if (r.problemi.length){
    view.innerHTML = `<div class="page"><div class="page-head"><div><h1>Archivio</h1><p>Il foglio “${esc(r.titolo)}” va sistemato.</p></div></div>
      <ul class="probl-arch">${r.problemi.map(p => `<li>${esc(p)}</li>`).join("")}</ul>
      <button class="btn" data-action="arch-aggiorna">Riprova</button></div>`;
    return;
  }
  Object.assign(A, {titolo: r.titolo}, leggiArchivio(r.schede["Lavori"]));
  // Un filtro su un disco o un cliente che non c'è più si toglie.
  if (A.filtri.disco && !A.dischi.some(d => d.nome === A.filtri.disco)) A.filtri.disco = "";
  if (A.filtri.cliente && !A.lavori.some(l => l.cliente === A.filtri.cliente)) A.filtri.cliente = "";
  view.innerHTML = pagina();
  aggiornaLista();
}

/* ---------- Pagina ---------- */
function rigaDisco(d){
  const re = reale(d.nome), diff = re ? re.libero - d.libero : NaN;
  return `<div class="disco${A.filtri.disco === d.nome ? " sel" : ""}" data-disco-riga="${esc(d.nome)}">
    <button class="disco-nome" data-action="arch-disco" data-disco="${esc(d.nome)}" title="Mostra i lavori di ${esc(d.nome)}">${esc(d.nome)}<small>${d.lavori} ${d.lavori === 1 ? "lavoro" : "lavori"}${d.condivisi.length ? ` + ${d.condivisi.length} su più dischi` : ""}</small></button>
    <span data-l="Capienza">${gb(d.capienza)}</span>
    <span data-l="Occupato">${gb(d.occupato)}</span>
    <span data-l="Libero calcolato" class="${d.libero < 0 ? "neg" : ""}">${Number.isFinite(d.libero) ? gbSegno(d.libero).replace(/^\+/, "") : "—"}</span>
    <label data-l="Libero reale" class="disco-reale"><input class="inp num" inputmode="decimal" data-arch-libero="${esc(d.nome)}" value="${re ? esc(String(re.libero).replace(".", ",")) : ""}" placeholder="GB" aria-label="Spazio libero reale su ${esc(d.nome)}, in GB"><small>${re ? "agg. " + dataBreve(re.data) : "da scrivere"}</small></label>
    <span data-l="Differenza" data-diff="${esc(d.nome)}">${diffHTML(d, diff)}</span>
  </div>`;
}
function diffHTML(d, diff){
  if (!Number.isFinite(diff) || !Number.isFinite(d.libero)) return `<span class="muted">—</span>`;
  const forte = Number.isFinite(d.capienza) && Math.abs(diff) >= d.capienza * SOGLIA;
  return `<span class="${forte ? "neg" : ""}" title="Libero reale meno libero calcolato">${gbSegno(diff)}</span>`;
}

function avvisi(){
  const l = [];
  const condivisi = A.lavori.filter(x => x.dischi.length > 1);
  for (const x of condivisi) l.push(`“${x.nome}” è su ${x.dischi.join(" e ")}: non è contato nello spazio occupato. Nel foglio dividilo in una riga per disco, ognuna con i suoi GB.`);
  for (const x of A.lavori.filter(x => !Number.isFinite(x.gb))) l.push(`“${x.nome}”: lo spazio occupato non è un numero, non è contato.`);
  for (const x of A.lavori.filter(x => !x.dischi.length)) l.push(`“${x.nome}”: manca l’hard disk.`);
  for (const d of A.dischi.filter(d => !d.nelFoglio)) l.push(`${d.nome} è nei lavori ma non nella tabella degli hard disk: manca la capienza.`);
  for (const d of A.dischi.filter(d => d.nelFoglio && !Number.isFinite(d.capienza))) l.push(`${d.nome}: la capienza non è un numero.`);
  return l;
}

const opzioni = (valori, scelto, tutti) => `<option value="">${tutti}</option>` +
  valori.map(v => `<option value="${esc(v)}" ${v === scelto ? "selected" : ""}>${esc(v)}</option>`).join("");
const ORDINE_APERTO = ["Sì", "Gestione", "No"];

function pagina(){
  const F = A.filtri, av = avvisi();
  const clienti = [...new Set(A.lavori.map(l => l.cliente).filter(Boolean))].sort(ordina);
  const aperti = [...new Set(A.lavori.map(l => l.aperto).filter(Boolean))]
    .sort((a, b) => ((ORDINE_APERTO.indexOf(a) + 1) || 99) - ((ORDINE_APERTO.indexOf(b) + 1) || 99) || ordina(a, b));
  return `<div class="page arch">
    <div class="page-head"><div><h1>Archivio</h1><p>${A.lavori.length} lavori dal foglio “${esc(A.titolo)}”, in ordine alfabetico.</p></div>
      <div class="actions"><button class="btn" data-action="arch-aggiorna">Aggiorna</button></div></div>

    <h2>Hard disk</h2>
    <p class="muted arch-nota">Il libero calcolato è la capienza meno la somma dei lavori del foglio. Il libero reale lo scrivi tu, guardando il disco: resta salvato nei dati dell’app.</p>
    <div class="dischi">
      <div class="disco disco-testa" aria-hidden="true"><span>Disco</span><span>Capienza</span><span>Occupato</span><span>Libero calcolato</span><span>Libero reale</span><span>Differenza</span></div>
      ${A.dischi.map(rigaDisco).join("")}
    </div>
    ${av.length ? `<ul class="arch-avvisi">${av.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}

    <h2 class="section-gap" id="archLavori">Lavori</h2>
    <div class="arch-filtri">
      <input class="search" type="search" placeholder="Cerca un progetto o un cliente" data-arch-filtro="cerca" value="${esc(F.cerca)}" aria-label="Cerca">
      <select class="inp" data-arch-filtro="disco" aria-label="Hard disk">${opzioni(A.dischi.map(d => d.nome), F.disco, "Tutti gli hard disk")}</select>
      <select class="inp" data-arch-filtro="cliente" aria-label="Cliente">${opzioni(clienti, F.cliente, "Tutti i clienti")}</select>
      <select class="inp" data-arch-filtro="aperto" aria-label="Aperto">${opzioni(aperti, F.aperto, "Aperto: tutti")}</select>
    </div>
    <div class="toolbar"><span class="muted" id="archConto" style="font-size:14px"></span><button class="btn small" data-action="arch-togli" id="archTogli">Togli i filtri</button></div>
    <div class="lavoro lavoro-testa" aria-hidden="true"><span>Progetto</span><span>Anno</span><span>Spazio</span><span>Hard disk</span><span>Aperto</span></div>
    <div id="archLista"></div>
  </div>`;
}

function filtrati(){
  const F = A.filtri, q = F.cerca.trim().toLowerCase();
  return A.lavori.filter(l =>
    (!F.disco || l.dischi.includes(F.disco)) &&
    (!F.cliente || l.cliente === F.cliente) &&
    (!F.aperto || l.aperto === F.aperto) &&
    (!q || (l.nome + " " + l.cliente + " " + l.anno).toLowerCase().includes(q)));
}

function aggiornaLista(){
  const el = document.getElementById("archLista");
  if (!el) return;
  const l = filtrati(), F = A.filtri;
  const tot = l.reduce((s, x) => s + (x.dischi.length === 1 && Number.isFinite(x.gb) ? x.gb : 0), 0);
  el.innerHTML = l.length ? l.map(x => `<div class="lavoro">
      <div class="lavoro-nome"><strong>${esc(x.nome)}</strong><span>${esc(x.cliente || "Senza cliente")}</span></div>
      <span class="lavoro-anno" data-l="Anno">${esc(x.anno) || "—"}</span>
      <span class="lavoro-gb" data-l="Spazio">${gb(x.gb)}</span>
      <span class="lavoro-disco" data-l="Hard disk">${esc(x.dischi.join(" · ")) || "—"}</span>
      <span data-l="Aperto">${x.aperto ? `<span class="aperto aperto-${esc(x.aperto.toLowerCase().replace(/[^a-zì]/g, ""))}">${esc(x.aperto)}</span>` : "—"}</span>
    </div>`).join("") : `<p class="empty">Nessun lavoro con questi filtri.</p>`;
  document.getElementById("archConto").textContent = `${l.length} ${l.length === 1 ? "lavoro" : "lavori"} · ${gb(tot)}`;
  document.getElementById("archTogli").hidden = !(F.cerca || F.disco || F.cliente || F.aperto);
  document.querySelectorAll("[data-disco-riga]").forEach(r => r.classList.toggle("sel", r.dataset.discoRiga === F.disco));
}

/* ---------- Eventi ---------- */
export function click(act, el){
  if (act === "arch-aggiorna"){ vistaArchivio(document.getElementById("view")); return true; }
  if (act === "arch-disco"){
    const d = el.dataset.disco;
    A.filtri.disco = A.filtri.disco === d ? "" : d;
    const s = document.querySelector('[data-arch-filtro="disco"]'); if (s) s.value = A.filtri.disco;
    aggiornaLista();
    if (A.filtri.disco) document.getElementById("archLavori")?.scrollIntoView({behavior: "smooth", block: "start"});
    return true;
  }
  if (act === "arch-togli"){
    A.filtri = {cerca: "", disco: "", cliente: "", aperto: ""};
    document.querySelectorAll("[data-arch-filtro]").forEach(x => { x.value = ""; });
    aggiornaLista();
    return true;
  }
  return false;
}

export function input(el){
  if (el.dataset.archFiltro){ A.filtri[el.dataset.archFiltro] = el.value; aggiornaLista(); return true; }
  const nome = el.dataset.archLibero;
  if (nome === undefined) return false;
  const s = el.value.trim(), n = numero(s), dischi = stato.impostazioni.dischi ??= {};
  const ok = s === "" || (Number.isFinite(n) && n >= 0);
  el.classList.toggle("bad", !ok);
  if (!ok) return true;
  if (s === "") delete dischi[nome]; else dischi[nome] = {libero: n, data: oggi()};
  const d = A.dischi.find(x => x.nome === nome), riga = el.closest(".disco");
  if (d && riga){
    riga.querySelector("[data-diff]").innerHTML = diffHTML(d, s === "" ? NaN : n - d.libero);
    riga.querySelector(".disco-reale small").textContent = s === "" ? "da scrivere" : "agg. " + dataBreve(oggi());
  }
  salvaImpostazioniDopo(e => gestisciErrore(e));
  return true;
}

export const change = el => !!el.dataset.archFiltro && input(el);
