/* ---------- Drive v3: funzioni di base ----------
   Con lo scope drive.file le ricerche trovano solo i file scelti con il Picker
   e quelli creati dall'app. */

import { api } from "./google.js";

const D = "https://www.googleapis.com/drive/v3/files";
const U = "https://www.googleapis.com/upload/drive/v3/files";
export const MIME_CARTELLA = "application/vnd.google-apps.folder";

// Le stringhe nelle query di Drive vanno tra apici, con \ e ' protetti.
const q = s => "'" + String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";

export async function cerca(query, campi = "id,name,mimeType,createdTime"){
  const p = new URLSearchParams({q: query + " and trashed = false", fields: `files(${campi})`, orderBy: "createdTime", pageSize: "100", spaces: "drive"});
  const r = await api(`${D}?${p}`);
  return r.files;
}

export const cercaPerNome = (nome, {parent, mime} = {}) =>
  cerca(`name = ${q(nome)}` + (parent ? ` and ${q(parent)} in parents` : "") + (mime ? ` and mimeType = ${q(mime)}` : ""));

export const info = (id, campi = "id,name,mimeType,trashed") =>
  api(`${D}/${encodeURIComponent(id)}?fields=${campi}`);

export function creaCartella(nome, parent){
  return api(`${D}?fields=id,name`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({name: nome, mimeType: MIME_CARTELLA, parents: parent ? [parent] : undefined})
  });
}

export async function leggiJSON(id){
  const r = await api(`${D}/${encodeURIComponent(id)}?alt=media`, {raw: true});
  return r.json();
}

// Caricamento multipart: metadati e contenuto in una sola richiesta.
export function creaJSON(nome, parent, dati){
  const b = "fm" + Math.random().toString(36).slice(2);
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({name: nome, parents: [parent], mimeType: "application/json"}) +
    `\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(dati, null, 2) + `\r\n--${b}--`;
  return api(`${U}?uploadType=multipart&fields=id,name`, {
    method: "POST",
    headers: {"Content-Type": `multipart/related; boundary=${b}`},
    body
  });
}

export function copia(id, nome, parent){
  return api(`${D}/${encodeURIComponent(id)}/copy?fields=id,name,webViewLink`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({name: nome, parents: [parent]})
  });
}

/* ---------- File protetti ----------
   I file master (fogli, template, cartelle d'archivio, cartella e JSON dell'app) non si cestinano,
   non si spostano e non si rinominano mai; fogli e template non si sovrascrivono. Gli ID arrivano
   dalle Impostazioni (dati.js li passa qui dopo l'accesso): nel codice non ci sono ID. */
let master = () => new Set(), datiApp = () => new Set();
export function impostaProtetti(m, d){ master = m; datiApp = d; }
const protetto = id => master().has(id) || datiApp().has(id);
export class FileProtetto extends Error {}

// Prima di toccare un file: non dev'essere protetto e deve stare nella cartella prevista.
async function controlla(id, cartella){
  if (!id || protetto(id)) throw new FileProtetto("File protetto: l’app non lo cestina né lo sposta.");
  const m = await api(`${D}/${encodeURIComponent(id)}?fields=id,parents`);
  if (!cartella || !(m.parents || []).includes(cartella)) throw new FileProtetto("Il file non è nella cartella prevista: l’app non lo tocca.");
}

/* Sposta nel cestino (recuperabile per 30 giorni) un file creato dall'app, solo se sta nella cartella
   prevista e non è un file master. Si usa solo per le prove vecchie e per la copia rimasta a metà. */
export async function cestinaControllato(id, cartella){
  await controlla(id, cartella);
  return api(`${D}/${encodeURIComponent(id)}?fields=id`, {
    method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({trashed: true})
  });
}

// Sposta un file dell'app da una cartella a un'altra, con un nome nuovo (es. il listino precedente in "Archivio").
export async function archivia(id, da, a, nome){
  await controlla(id, da);
  return api(`${D}/${encodeURIComponent(id)}?addParents=${encodeURIComponent(a)}&removeParents=${encodeURIComponent(da)}&fields=id,name`, {
    method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({name: nome})
  });
}

export async function esportaPdf(id){
  const r = await api(`${D}/${encodeURIComponent(id)}/export?mimeType=application/pdf`, {raw: true});
  return r.blob();
}

// Carica un file binario (es. il PDF) con i suoi metadati.
export function caricaFile(nome, parent, blob, mime){
  const b = "fm" + Math.random().toString(36).slice(2);
  const body = new Blob([
    `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` + JSON.stringify({name: nome, parents: [parent], mimeType: mime}) +
    `\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`, blob, `\r\n--${b}--`]);
  return api(`${U}?uploadType=multipart&fields=id,name,webViewLink`, {
    method: "POST",
    headers: {"Content-Type": `multipart/related; boundary=${b}`},
    body
  });
}

export function aggiornaJSON(id, dati){
  // Si riscrivono solo i JSON dell'app (impostazioni, registro, dati dei documenti), mai un file master.
  if (master().has(id)) return Promise.reject(new FileProtetto("File protetto: l’app non lo sovrascrive."));
  return api(`${U}/${encodeURIComponent(id)}?uploadType=media&fields=id`, {
    method: "PATCH",
    headers: {"Content-Type": "application/json; charset=UTF-8"},
    body: JSON.stringify(dati, null, 2)
  });
}
