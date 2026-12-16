# Gestionale Filippo Mauro — specifica di sviluppo

Questo file è la fonte di verità del progetto. Claude Code lo legge a ogni sessione: va aggiornato ogni volta che una decisione cambia.

**Utente**: Filippo Mauro, videomaker e camera operator freelance a Torino, regime forfettario (ATECO 74.20.19), Gestione Separata INPS, imposta sostitutiva al 5%, fatture con Fiscozen. Parla italiano: interfaccia, testi e commenti al codice in italiano. Vuole risposte dirette e franche e soluzioni concrete; se una sua idea non regge, va detto.

**Riferimenti nella cartella**

| File | Ruolo |
|---|---|
| `prototipo.html` | Prototipo cliccabile completo, con dati d'esempio. È il riferimento per interfaccia, comportamento, testi e calcoli. Dove questa specifica è sintetica, vale il prototipo. |
| `template/` | Gli 8 template dei documenti in .docx, da convertire in Google Docs, più `Guida ai template.md` con tutti i segnaposto e le regole del motore dei template. |
| `logo-scuro.png`, `logo-chiaro.png` | Logo FM per modalità chiara e scura. |

---

## 1. Architettura

- **Web app statica (PWA)** ospitata su **GitHub Pages**, installabile su Mac, Windows, iPhone e Android. Nessun server.
- **JavaScript senza build** (moduli ES, niente framework, niente bundler): l'utente deve poter chiedere modifiche e vederle online in un minuto. Librerie solo da CDN con versione fissata (pdf.js per leggere i PDF di Fiscozen).
- **Google**: Google Identity Services (token client), Picker, API REST di Drive v3, Sheets v4, Docs v1.
- **Scope**: solo `https://www.googleapis.com/auth/drive.file`. L'app vede solo i file scelti con il Picker e quelli che crea lei.
- **Configurazione pubblica** in `config.js`: ID client OAuth, chiave API (limitata al Picker e al dominio), numero del progetto Cloud (appId del Picker). Sono valori pubblici per natura.
- **Il repository è pubblico**: nel codice non vanno mai ID di file Drive, IBAN, prezzi o dati dei clienti. Prezzi e dati stanno nei fogli; gli ID dei file nelle impostazioni (vedi sotto).
- **Font**: EB Garamond (titoli e cifre) e DM Sans (testo) da Google Fonts.
- **Repository**: `github.com/filippomauroworks/gestionale`, pubblicato con GitHub Pages da `main`, cartella radice. I `.docx` dei template restano fuori (`.gitignore`): contengono P.IVA, C.F. e indirizzo, e vivono su Drive. Pagina della privacy: `privacy.html`.
- **File**: `index.html`, `css/app.css`, `config.js`; in `js/`: `app.js` (guscio, viste, Impostazioni), `google.js` (accesso, Picker, `api()`), `drive.js` (Drive v3 di base), `dati.js` (cartella dati, impostazioni, registro), `fogli.js` (schemi e lettura dei fogli), `util.js`.
- **Moduli per le sezioni**: `calcoli.js` (centesimi, formati, Fiscozen, sconto noleggio, date), `anagrafiche.js` (clienti, conti, attrezzatura, servizi e kit già normalizzati; un "-" da solo in una cella vale vuoto), `registro.js` (codici, versioni, JSON dei dati), `elenco.js` (righe dell'elenco, scarica PDF), `procedura.js` (pezzi comuni delle procedure guidate), `errori.js`, `liste.js` (sezione Attrezzatura), `archivio.js` (sezione Archivio).
- **Prova in locale**: `python3 -m http.server 8000` dalla cartella del progetto. `http://localhost:8000` deve essere tra le origini JavaScript autorizzate del client OAuth e tra i referrer della chiave API.

### Dove stanno i dati dell'app

- **Impostazioni e registro**: in una cartella Drive creata dall'app, "Gestionale FM — dati", con `impostazioni.json` (ID dei file scelti, etichetta del 4%, maggiorazione, data listino, tema) e `registro.json` (indice di tutti i documenti: codice, tipo, cliente, titolo, versioni con data e ID di Doc e PDF, stato del preventivo). Essendo file creati dall'app, si ritrovano da ogni dispositivo cercandoli per nome.
- **Dati compilati di ogni documento**: un JSON per documento nella stessa cartella (`2026-016_PRV.json`), con i dati di ogni versione. Servono per riaprire e modificare.
- **Bozze**: salvate automaticamente in `localStorage` del dispositivo (una per tipo di procedura), con "Riprendi" in Home.

### Attenzione a `drive.file`

L'app non vede le sottocartelle che l'utente ha creato a mano. Le cartelle cliente devono crearle l'app. Se ne esistono già di manuali con lo stesso nome, l'app ne crea comunque di sue: va detto all'utente al primo avvio.

---

## 2. Fogli Google

L'app legge le colonne **per nome di intestazione**, mai per posizione. Salta le righe vuote. Le righe non si cancellano mai: `Attivo = No` le nasconde. Gli ID li assegna l'utente a mano, copiandoli dalla colonna "Prossimo ID" del foglio categorie.

### Sheet Clienti

- **Foglio Clienti**: ID (`CLI-001`), Tipo (Azienda/Privato), Ragione sociale / Nome, Referente, P.IVA, C.F., Codice SDI, PEC, Indirizzo, CAP, Comune, Provincia, Nazione, Telefono, Email, Note.
- **Foglio Conti**: banca, intestatario, IBAN. Nel contratto si sceglie il conto.

### Sheet Attrezzatura (chiamato anche Listino)

- **Attrezzatura**: ID, Nome, Categoria, Quantità, Prezzo lavoro giornata, Prezzo lavoro mezza giornata, Prezzo noleggio giornata, Noleggiabile, Attivo, Note interne. Prezzi per singolo pezzo e per giornata. La mezza giornata vale solo per i lavori fatti da lui; il noleggio a terzi è sempre a giornata.
- **Categorie attrezzatura**: Categoria, Ordine, Prefisso ID, Prossimo ID (formula). L'ordine delle categorie nelle liste è quello della colonna Ordine.
- **Servizi**: ID, Nome, Categoria (Pre-produzione, Produzione, Post-produzione), Prezzo giornata, Prezzo mezza giornata, Prezzo orario, Prezzo fisso, Unità predefinita (Giornata, Mezza giornata, Ora, Forfait, Fisso), Spesa esterna (Sì/No), Descrizione per il cliente, Nota, Nota obbligatoria (Sì/No), Nel listino (Sì/No), Attivo, Note interne.
- **Categorie servizi**: come Categorie attrezzatura (prefissi PRE, PRO, POS).
- **Kit**: Livello, Nome, Descrizione per il cliente, Soglia giornata, Prezzo giornata, Soglia mezza giornata, Prezzo mezza giornata, Attivo, Note interne. Ordinati per soglia; possono essere più di tre.
- **Attrezzatura Officina 38** (scheda facoltativa, 16 novembre 2026): Sezione, Categoria, Prodotto, Quantità. È un'eccezione: l'attrezzatura che Officina 38 gli mette a disposizione quando lavora con loro. Niente ID né prezzi; la colonna Sezione si ignora, le categorie seguono l'ordine in cui compaiono. Vale solo per il cliente il cui nome nel foglio Clienti contiene "Officina 38" (`CLIENTE_ESTERNO` in `js/anagrafiche.js`). Se la scheda manca non è un errore.

- **I miei link** (scheda facoltativa, 18 novembre 2026): Servizio, Link. Alimenta la sezione "I miei link" dell'app; una riga senza link compare spenta ("Link da aggiungere nel foglio").
- **Fasce di prezzo** (scheda facoltativa, 11 dicembre 2026): Servizio (ID del foglio Servizi), Fino a, Prezzo, Prezzo per unità oltre, Unità (es. `foto`). Una riga per fascia; "Fino a" vuoto è la fascia oltre l'ultima soglia, dove si aggiunge il prezzo per ogni unità in più (post-produzione foto: fino a 100 → 100 €, 101–200 → 180 €, 201–300 → 250 €, oltre 300 → 250 € + 0,75 € a foto oltre la 300ª). Calcolo in `prezzoFasce` e testo in `testoFasce` (`js/calcoli.js`).
- **Stand-up** (scheda facoltativa, 16 dicembre 2026), per il listino stand-up, una sola scheda: Tipo (`Configurazione` o `Extra`), Nome, Descrizione per il cliente, Mezza riprese, Mezza con montaggio, Giornata riprese, Giornata con montaggio, Prezzo extra. Le configurazioni usano le quattro colonne di prezzo, gli extra "Prezzo extra" (testo libero, es. `180 € · 300 €`; vuoto = a forfait). Tipo vuoto = configurazione. Eccezione alla regola sotto: questi prezzi sono finali, già comprensivi di rivalsa e bollo.

Tutti i prezzi nei fogli sono al netto della rivalsa del 4% e del bollo.

### Sheet Archivio ("Archiviazione lavori", 29 novembre 2026)

- **Scheda Lavori**, con due tabelle affiancate nella stessa riga d'intestazione:
  - lavori: Nome progetto, Anno (testo libero: `2024`, `2024-2026`, `2015-`), Spazio occupato (GB), Hard disk, Aperto (Sì, No, Gestione), Cliente (menu dalla scheda "Lista clienti" dello stesso file, i nomi della colonna C);
  - hard disk: Hard disk (seconda colonna con quel nome: nello schema `Hard disk #2`), Capienza (GB). Le colonne SPAZIO OCCUPATO e SPAZIO LIBERO del foglio (formule `SUMIF`) l'app non le legge: somma da sé.
- Un lavoro su più dischi si scrive `FMF_2 | FMF_5`: è una copia di sicurezza, quindi occupa tutti i suoi GB su ognuno dei dischi (deciso il 29 novembre 2026). La `SUMIF` del foglio invece non lo conta su nessuno: per quei dischi l'occupato dell'app è più alto di quello del foglio.

---

## 3. Archivio, nomi dei file e versioni

### Cartelle Drive (scelte con il Picker in Impostazioni)

| Cartella | Contenuto |
|---|---|
| Archivio preventivi | Preventivi |
| Archivio contratti | Contratti |
| Archivio liste attrezzatura | Liste ATT |
| Archivio copie di cortesia | Copie di cortesia |
| Template | I 9 template (8 più LPS, il listino stand-up), ciascuno scelto singolarmente |

In ogni archivio l'app crea una sottocartella per cliente chiamata `CLI-001 – Ragione sociale` e la ritrova tramite l'ID, così un cambio di ragione sociale non la perde. Per le liste senza cliente la sottocartella è "Lavori personali".

### Codici e nomi

- **Formato**: `CODICE_TIPO_Progetto_Cliente_FilippoMauro[_Vxx]`, per esempio `2026-016_CTR_VideocorsoADHD_GamMedical_FilippoMauro_V02`.
- **Tipi**: PRV, CTR, ATT. Numerazione unica per anno e per tutti i tipi.
- **Progetto**: titolo in CamelCase senza accenti, tagliato a 32 caratteri.
- **Cliente**: ragione sociale in CamelCase senza srl, srls, sas, spa, snc (anche con i punti, es. S.r.l.) e senza s.b., società benefit, ssdrl, ssd, asd, aps, sapa, ets, onlus, odv; le parole tutte maiuscole diventano "Parola" (`SALA GIOCHI S.r.l.` → `SalaGiochi`, `GAM Medical srls` → `GamMedical`); `Personale` se manca. Il titolo invece resta com'è scritto (`ADHD` resta `ADHD`).
- **Stesso codice**: una lista ATT o un contratto creati da un preventivo prendono lo stesso codice del preventivo. Il tipo distingue i documenti. Un contratto nato da zero prende un codice nuovo.
- **Preventivo**: uno solo, senza suffisso: i prezzi di ogni servizio e, per l'attrezzatura, solo la riga del kit con la nota scritta a mano. Usa il template "PRV — Preventivo dettagliato" (il nome del Doc è rimasto quello). Il riepilogativo senza prezzi e il dettagliato con la lista attrezzatura (`_Dettaglio`) sono stati tolti il 26 ottobre 2026; i vecchi file `_Dettaglio` restano su Drive e "Carica PDF" li riconosce ancora.
- **Copie di cortesia**: `FT-2026-038_CDC_Cliente_FilippoMauro[_Vxx]`, usando il numero di fattura di Fiscozen.

### Versioni

- Il file senza suffisso è la V01.
- Ogni salvataggio dopo una modifica crea la versione successiva: numero più alto in archivio + 1, non quello del file aperto + 1.
- Non si sovrascrive mai nulla. Doc e PDF hanno sempre la stessa versione. Il codice non cambia mai.

### Riapertura

- Dall'elenco con "Modifica", oppure caricando il PDF: l'app legge codice e tipo dal nome del file.
- Se il PDF appartiene a un'altra sezione, propone di andarci. Se il codice non è in archivio, lo dice.
- Se si apre una versione vecchia, avvisa che ne esiste una più recente.
- Copie di cortesia: "Nuova versione" su una copia in archivio, poi si carica il PDF corretto. Viene letto da zero e salvato come versione successiva. Se il numero letto è diverso, avvisa ma salva comunque come versione della copia scelta. Un PDF con un numero di fattura già in archivio diventa sempre la versione successiva.

**Come funziona** (`js/riapertura.js`): "Modifica" c'è su ogni riga e su ogni versione dell'elenco (liste, preventivi, contratti). Riapre la procedura con i dati salvati di quella versione, compresi titolo e cliente di allora, con tutti i passi già visitati e l'avviso in alto; il tasto finale diventa "Salva nuova versione". Il codice resta, la versione è il numero più alto in archivio + 1. Un preventivo riaperto conserva lo stato; la lista ATT generata insieme prende la sua versione successiva. "Carica PDF" accetta anche i nomi con " (1)" dei file scaricati due volte. Le copie di cortesia non hanno "Modifica": si usa "Nuova versione" e si carica il PDF corretto.

### Generazione dei documenti

L'app copia il template nella cartella del cliente, sostituisce i segnaposto (motore descritto nella Guida ai template), poi esporta il PDF con Drive (`files.export`) e lo carica nella stessa cartella. Doc e PDF sono identici e si scaricano con due tasti.

---

## 4. Interfaccia

Come nel prototipo.

- **Navigazione**: barra laterale su desktop, barra in basso su mobile. Voci: Home, Attrezzatura, Listini prezzi, Preventivi, Contratti, Copie di cortesia; I miei link e Impostazioni a parte (sul telefono sono icone in alto a destra). Sul telefono la barra in basso non ha Home: ci si torna toccando il logo in alto (16 dicembre 2026).
- **Preventivo ↔ lista ATT ↔ contratto** (16 dicembre 2026): negli elenchi ogni documento ha un tasto per gli altri due tipi con lo stesso codice che esistono ("Preventivo", "Lista ATT", "Contratto"); aprono l'altra sezione con il codice già nella ricerca (`vai-doc` in `js/app.js`, tasto in `rigaDocumento`).
  - Un contratto nato da zero si collega a posteriori con "Collega preventivo": l'app propone i preventivi dello stesso cliente (per ID), quelli già collegati a un altro contratto non si scelgono. Nel registro il contratto prende `prv: <codice del preventivo>` e vale come se avesse quel codice (`abbinato` e `collegaPreventivo` in `js/registro.js`); "Scollega" lo toglie, dopo una conferma. Un preventivo con un contratto collegato così non mostra "Crea contratto".
- **Avvisi in Home chiudibili** (16 dicembre 2026): le card delle bozze in sospeso hanno una X che, dopo una conferma, scarta la bozza (`scartaBozza` in liste, preventivi, contratti); l'avviso "Collegamenti da completare" si chiude e torna solo se cambia il numero dei collegati (`fm-avviso-collegamenti` in localStorage).
- **Archivio** (`js/archivio.js`): rilegge lo Sheet Archivio a ogni apertura (tasto "Aggiorna"). In cima la tabella degli hard disk: capienza, occupato (somma dei lavori), libero calcolato, libero reale scritto a mano (in `impostazioni.json`, `dischi: {FMF_1: {libero, data}}`, mai nel foglio) e differenza, in rosso dal 2% della capienza. Sotto i lavori in ordine alfabetico, con ricerca e filtri per hard disk, cliente e Aperto; toccando un disco si filtra. Su desktop è nella barra laterale, sul telefono è un'icona in alto accanto a I miei link e Impostazioni.
- **I miei link** (`js/link.js`): un tasto per profilo, dalla scheda "I miei link" del listino; il tasto copia il link negli appunti, come "Copia per Trello".
- **Telefoni** (sotto i 760 px): il testo delle schermate non si seleziona (`user-select: none`), perché lo scorrimento con un dito lo selezionava; campi, menu e copia per Trello restano selezionabili.
- **Tema** (16 dicembre 2026): tasto sole/luna nella barra laterale ("Modalità chiara"/"Modalità scura") e, sul telefono, in alto tra I miei link e Impostazioni. Mostra il tema a cui si passa (in chiaro la luna e "Modalità scura", in scuro il sole e "Modalità chiara"), salvandolo come la scelta in Impostazioni (dove resta anche "Automatico"). Impostazioni ha l'icona a ingranaggio: quella a raggi sembrava un sole.
- **Stile**: EB Garamond per titoli e cifre, DM Sans per il testo, ambra `#854F0B`, filetti sabbia, modalità chiara e scura. Logo: versione scura in modalità chiara, chiara in modalità scura.
- **Home**: card "Riprendi" per ogni bozza in sospeso, quattro tasti rapidi, ultimi documenti.
- **Ogni sezione** ha un elenco dei documenti con ricerca, versioni espandibili, tasti Modifica, Doc e PDF, "Carica PDF" e "Nuovo".
  - I preventivi hanno lo stato (Bozza, Inviato, Accettato, Rifiutato) e, se accettati, il tasto "Crea contratto".
  - Le liste hanno il tasto "Trello".
- **Procedure guidate**:
  - barra dei passi cliccabile solo sui passi già visitati, un passo alla volta, Indietro/Avanti;
  - validazione che blocca l'avanzamento con un messaggio chiaro;
  - riepilogo finale con cartella e nomi dei file;
  - pannello laterale live (a destra su desktop, a scomparsa dal basso su mobile).
- **Listini prezzi** (`js/listini.js`, pagina `#listino`, 11 dicembre 2026; voce a parte del menu dal 16 dicembre 2026, prima era "Scarica un listino" dentro Attrezzatura): si sceglie il tipo e, voce per voce o per gruppo, cosa includere.
  - Nella pagina dei servizi solo giornata e mezza giornata: il prezzo orario non va nel listino (11 dicembre 2026; resta nel preventivo). Un servizio senza giornata né mezza è "su preventivo".
  - Tipi: listino completo (servizi e kit, poi noleggio), listino servizi (servizi e kit), listino noleggio, listino attrezzatura (prezzi di utilizzo: Prezzo lavoro giornata e mezza giornata; mezza mancante = trattino, 0 = "incluso"), lista attrezzatura senza prezzi, listino stand-up (template LPS, `ListinoStandup_FilippoMauro_<data listino>`: configurazioni ed extra dalla scheda Stand-up, prezzi finali scritti come nel LIS, mancante = cella vuota).
  - Le spunte partono dal foglio: servizi con Nel listino = Sì, kit attivi, articoli Noleggiabile = Sì (noleggio), articoli con un prezzo di lavoro (utilizzo), tutti (inventario). Le scelte diverse dal foglio stanno in `impostazioni.json` (`listini: {tipo: {"S:PRO-001": false, "A:CAM-002": true, "K:Base": false}}`); "Torna al foglio" le cancella.
  - Nomi: `Listino_`, `ListinoServizi_`, `ListinoNoleggio_`, `ListinoAttrezzatura_` + `FilippoMauro_<data listino>`, `Inventario_FilippoMauro_<oggi>`.
  - Voci scritte a mano (11 dicembre 2026), per esempio attrezzatura non sua: nel listino noleggio (anche nella parte noleggio del completo) e nel listino attrezzatura, "Aggiungi a mano" sotto ogni categoria o in un'altra categoria scritta a mano ("Altro" se vuota). Nome e prezzo al giorno (noleggio) o prezzi a giornata e mezza (attrezzatura; mezza vuota = trattino, 0 = incluso). Stanno in `impostazioni.json`, `listiniManuali: {noleggio: [...], utilizzo: [...]}`, mai nel foglio, con la spunta `M:<id>` come le altre voci. Non passano al preventivo, che ha già il suo "Aggiungi a mano".
  - Ordine delle voci (12 dicembre 2026): dentro ogni categoria le voci, del foglio e a mano, si trascinano con la maniglia ⠿ (mouse e dito). L'ordine va nel PDF e resta in `impostazioni.json`, `listiniOrdine: {famiglia: {categoria: [chiavi]}}`, con famiglia `servizi` (servizi e kit), `noleggio` (condivisa da completo e listino noleggio), `utilizzo` o `inventario`. Le voci nuove del foglio finiscono in fondo alla categoria. "Torna al foglio" ripristina anche l'ordine.
  - Senza kit spuntati (12 dicembre 2026) l'app toglie dal listino tutta la parte dei kit, titolo e testo compresi, prima di compilare (`togliKit` in `js/impagina.js`, chiamata da `generaDocumento` con l'opzione `prima`). Nessuna modifica al template.
- **Impostazioni**:
  - Picker per Sheet Clienti, Sheet Attrezzatura, Sheet Archivio, le 4 cartelle archivio e i 9 template;
  - etichetta del 4% ("Rivalsa INPS 4%");
  - maggiorazione sulle spese (26%);
  - data "Listino valido dal";
  - tema (automatico, chiaro, scuro).

---

## 5. Procedure

### 5.1 Preventivo (10 passi)

1. **Cliente.**
2. **Progetto**:
   - titolo obbligatorio, con anteprima del nome nel file e indicatore dei 32 caratteri;
   - breve descrizione per il cliente;
   - date di ripresa, facoltative: giorni singoli e intervalli ("dal … al …"), anche mescolati; i giorni si contano uno per uno (dal 20 al 23 = 4);
   - luogo, facoltativo;
   - data del preventivo (oggi, modificabile; riaprendo con "Modifica" riparte da oggi, così la validità vale dalla nuova versione);
   - validità in giorni (30).
3. **Pre-produzione**, 4. **Produzione**, 7. **Post-produzione**: le voci del foglio Servizi della fase, più le voci libere. Ogni voce ha:
   - **Unità**: Giornata, Mezza giornata, Ora e Forfait sono sempre selezionabili; Fisso solo se Prezzo fisso ha un valore (anche 0). Il prezzo si precompila dal listino e si modifica; se manca, si scrive a mano.
   - **Campi**: quantità, risorse (persone) e prezzo; per Fisso solo quantità e prezzo; per Forfait solo l'importo.
   - **Giornate con una mezza**: a Giornata la quantità può finire in ,5 (1,5 · 2,5…). Le giornate intere costano il prezzo di giornata, la mezza il prezzo di mezza giornata (campo "Prezzo mezza", precompilato dal listino): 1,5 = 300 + 180. Nel preventivo: "2 giornate e 1 mezza giornata", prezzo "300,00 € / 180,00 €". Altri decimali a Giornata non sono ammessi.
   - **A fasce** (11 dicembre 2026): unità dei servizi con righe nella scheda "Fasce di prezzo", proposta per prima. Si scrive il numero di unità (es. foto) e il prezzo viene dalla fascia; "Prezzo a mano" lo sostituisce. Nel preventivo la quantità è `250 foto` e il prezzo `a fasce`, oppure per esteso oltre l'ultima fascia (`250,00 € + 0,75 € × 50`).
   - **Pagamento**, selettore a tre posizioni: Nel totale / Inclusa (0 €, scritto "Inclusa") / A consuntivo (fuori dal totale, con stima facoltativa).
   - **Prezzo scontato** (spunta, 19 novembre 2026, solo per le voci nel totale): campo "Nuovo importo", vuoto = 0 €. Conta il nuovo importo; nel PDF la colonna Importo mostra l'importo pieno barrato e sotto il nuovo. Nei dati si scrive `~~600,00 €~~` + a capo (`\u000b`) + `500,00 €`; dopo la compilazione `barraTesto` (`js/impagina.js`) barra il testo tra i segni e li toglie. Si somma allo sconto generale del passo Totale. La riga del kit non ce l'ha.
   - **Spesa esterna**: casella che parte attiva se il foglio dice Sì. Al posto di unità e prezzo chiede il costo IVA inclusa, mostra costo × (1 + maggiorazione) e una "Cifra a preventivo" facoltativa per arrotondare. Se la cifra è sotto il calcolato lo segnala in rosso.
   - **Note**: se Nota obbligatoria = No, il testo di Nota si precompila come nota a piè di pagina modificabile; se = Sì, è il suggerimento di un campo che blocca l'avanzamento finché non è compilato. Le Note interne si mostrano solo a lui.
   - Le voci a giornata di Produzione partono dal numero di date di ripresa.
5. **Attrezzatura**:
   - **Lista**: livello calcolato dal valore.
   - **Livello a mano**: uno dei kit del foglio, oppure "Kit scritto a mano" con nome (come lo vede il cliente) e prezzo a giornata o a mezza, × giorni.
   - **Nessuna**.
   - Durata (giornata intera o mezza) e giorni, che partono dal numero di date.
   - **Noleggio esterno**: righe con cosa, da quale rental e prezzo IVA esclusa.
     - "Lo pago io": prezzo × 1,22 × (1 + maggiorazione), con cifra arrotondabile; entra nel totale.
     - "Lo paga il cliente": fuori dal totale, scritto "200,00 € + IVA, a parte".
6. **Lista** (solo se si è scelta la lista):
   - articoli per categoria con quantità;
   - sotto ogni categoria, "Aggiungi a mano": articolo fuori dal foglio con nome, prezzo lavoro (a giornata o a mezza, come la lista) e quantità; conta nel valore del materiale come gli altri;
   - riquadro con valore del materiale, livello calcolato, prezzo nel preventivo e differenza rispetto al valore a pezzi;
   - livello forzabile a mano, anche con "Kit scritto a mano" (nome e prezzo come nel passo Attrezzatura; gli articoli restano nella lista); scelta "Come kit / A pezzi";
   - "Importa da una lista ATT" in archivio;
   - interruttore "Genera anche la lista ATT".
8. **Condizioni**, tutte facoltative e spente: acconto (%), revisioni incluse, tempi di consegna (giorni lavorativi), note generali, "Accettazione con firma" (in fondo la clausola di accettazione e gli spazi per luogo, data e firme del cliente e di Filippo: il preventivo firmato vale come accordo di inizio lavori). Con l'accettazione attiva compaiono due opzioni, come nel Punto 5 del contratto: "Scadenza del pagamento" (alla firma del preventivo, il giorno delle riprese, alla consegna, entro una data, a giorni dalla fattura; con l'acconto diventa la scadenza del saldo) e "Dati per il bonifico" (conto dal foglio Conti). Finiscono tra le condizioni: `Saldo alla consegna del lavoro.`, `Bonifico intestato a …, IBAN ….`
9. **Totale**:
   - sconto facoltativo in euro (interruttore "Sconto", 19 novembre 2026): si toglie dal totale calcolato (rivalsa e bollo compresi) e l'arrotondamento si applica dopo, sul totale scontato. Nel preventivo è la riga `Sconto −50,00 €`, in grassetto ambra tra "Marca da bollo" e "Arrotondamento" (`{{SCONTO?}}`); nell'app è evidenziato allo stesso modo. Campo "Motivo" facoltativo: nel preventivo va in piccolo, in ambra, sotto la riga dello sconto (`{{SCONTO_MOTIVO?}}`);
   - cifra finale desiderata, oppure "Nessun arrotondamento";
   - arrotondamento con segno, in su o in giù, e avviso oltre il 15%;
   - compenso per Fiscozen;
   - sezione "Spese a consuntivo": per ogni voce, "Fattura diretta al cliente" oppure "Anticipo io, +26%". Nel secondo caso la stima nel preventivo include la maggiorazione.
10. **Riepilogo**: anteprima del preventivo con quantità e importi e note numerate, cartella e nomi dei file.

Nel passo Attrezzatura c'è anche "Cosa include, per il cliente" (es. `1 camera, ottiche fisse, kit luci`), che va sotto la voce del kit.

In fondo al preventivo: tabella a due colonne con CONDIZIONI a sinistra e totali a destra, poi le note a piè di pagina numerate a tutta larghezza e, se attiva, l'accettazione con le firme (vedi la Guida ai template).

Impaginazione (`js/impagina.js`, 10 novembre 2026):
- il titolo "NOTE" e le note hanno nel template "mantieni con il successivo": se non stanno nella pagina vanno tutti insieme alla successiva; dopo la compilazione l'ultima nota si stacca da ciò che segue;
- l'accettazione finisce in fondo all'ultima pagina: dopo la compilazione l'app esporta il PDF, misura con pdf.js lo spazio libero sotto le firme, mette prima di "ACCETTAZIONE" una riga vuota e ne regola l'interlinea finché il blocco tocca il fondo senza passare alla pagina dopo (fino a 6 tentativi). Lo spazio sopra un paragrafo non basta: in cima a una pagina Google lo ignora. Il piè di pagina si riconosce come la riga più bassa della pagina (nel PDF "filippomauro.com" arriva spezzato dalla legatura "fi"). `generaDocumento` accetta un `ritocco` che può restituire il PDF già esportato.

Il pannello laterale mostra i totali per fase, attrezzatura, noleggi, totale servizi, rivalsa, bollo, arrotondamento, totale, voci fuori dal totale e compenso Fiscozen.

### 5.2 Lista attrezzatura

1. **Tipo**: per un lavoro (checklist per lui) oppure noleggio a terzi. Per un lavoro si può partire da un preventivo: riprende cliente, titolo, date, luogo, articoli e noleggi esterni, e usa lo stesso codice.
2. **Dati**:
   - lavoro: titolo obbligatorio, cliente facoltativo ("Lavoro personale"), date, luogo, note;
   - noleggio: chi noleggia (obbligatorio), titolo ("Noleggio attrezzatura"), ritiro, riconsegna e giorni. I giorni sono la differenza tra le date a 24 ore (dal 2 al 7 = 5), minimo 1, modificabili.
3. **Articoli**:
   - ricerca; quantità massima pari a quella in inventario, con blocco se superata;
   - nel noleggio solo articoli Noleggiabile = Sì, con prezzo o "incluso" se è 0;
   - per un lavoro anche il noleggio esterno (articolo, fornitore, quantità, chi paga).
   - sotto ogni categoria, "Aggiungi a mano": un articolo che non è nel foglio, con nome, quantità e (nel noleggio) prezzo al giorno. Si comporta come gli altri, senza massimo d'inventario.
4. **Totale** (solo noleggio):
   - subtotale = Σ prezzo × quantità × giorni;
   - sconto: fino a 3 giorni nessuno, 4–5 giorni 15%, 6–10 giorni 20%, oltre 10 giorni 25%;
   - rivalsa 4% sempre, bollo, arrotondamento e compenso Fiscozen come nel preventivo.
5. **Riepilogo**, con **Copia per Trello**:
   - un articolo per riga, senza categorie, nell'ordine delle categorie;
   - `4× Nome` se la quantità è più di 1, solo `Nome` se è 1;
   - noleggi esterni come `Nome (noleggio Fornitore)`.

   Il PDF della lista lavoro è per lui, con caselle vuote; quello del noleggio va a chi noleggia, con prezzi e totale.

**Attrezzatura del cliente** (16 novembre 2026): nella lista per un lavoro, se il cliente scelto è Officina 38 e la scheda "Attrezzatura Officina 38" ha righe, il passo Dati chiede da quale lista compilare: **La loro** (predefinita), **La mia**, **Entrambe** (prima la sua, poi la loro, con i titoli "La tua attrezzatura" / "Attrezzatura di …"). Sotto c'è l'interruttore "PDF senza le mie informazioni" (acceso di default): si usa il solito template della lista lavoro e, dopo la compilazione, l'app toglie dalla tabella in cima logo, nome e qualifica (`togliIntestazione` in `js/impagina.js`); restano titolo, numero, cliente, date e luogo, allineati a sinistra. Nessun template a parte. Con "Entrambe" nel PDF le categorie del cliente diventano `Lenti · Officina 38`. Sotto le categorie del cliente non c'è "Aggiungi a mano". Cambiando cliente o lista, gli articoli che non si vedono più vengono tolti. Le liste salvate prima di questa modifica si riaprono con "La mia". I loro articoli non passano al preventivo con "Importa da una lista ATT" (non hanno prezzo).

**Scelte fatte nello sviluppo (punto 3)**

- Articoli scritti a mano (`js/manuali.js`): stanno solo nel documento (`manuali` nella bozza e nel JSON, id `MAN-1`, `MAN-2`…, più la voce in `items`), mai nel foglio. Passano dal preventivo alla lista ATT e viceversa con "Importa da una lista ATT".
- Il cliente si sceglie da un menu a tendina (con 15+ clienti l'elenco a pulsanti del prototipo era troppo lungo); nel noleggio è obbligatorio.
- "Partire da un preventivo" arriva con il punto 4, quando esistono i preventivi.
- Trello dall'elenco: le righe si salvano nel JSON della lista alla generazione, così restano uguali anche se il foglio cambia.
- Listini e inventario si generano nella cartella "Listini e inventario" dentro i dati dell'app e si scaricano in PDF (nomi e scelta delle voci: sezione 4). Rigenerare lo stesso listino archivia il precedente (sezione 9).
- Nel listino il noleggio e l'attrezzatura con i prezzi di utilizzo partono su una pagina nuova: l'interruzione di pagina dei marcatori `{{#NOLEGGIO}}` e `{{#UTILIZZO}}` passa al titolo, tranne quando prima (saltando i paragrafi vuoti) c'è un blocco tolto.

### 5.3 Contratto (9 passi)

1. **Cliente**: per le aziende serve il nome del firmatario; per i privati si applica il foro del consumatore.
2. **Lavoro**: titolo, oggetto, fasi (scritte a mano, ordinabili), date (giorni singoli e intervalli, come nel preventivo) e luogo.
3. **Tempi**: consegna (giorni lavorativi dalle riprese o dal materiale) e modifiche incluse, entrambe facoltative.
4. **Materiale**: girato grezzo escluso (attivo di default), consegna in 24 ore, materiale dal cliente entro N giorni.
5. **Compenso**: totale pagato dal cliente, comprensivo di rivalsa e bollo, scritto anche in lettere.
   - Unica soluzione (alla firma, alle riprese, alla consegna, entro una data, a giorni dalla fattura) oppure più soluzioni, da 2 a 6, in percentuale o in euro.
   - "A giorni dalla fattura" (anche nel preventivo): metodo da un elenco (bonifico bancario, bonifico istantaneo, PayPal, carta di credito o debito, contanti; `METODI` in `js/procedura.js`) e giorni scritti a mano → "tramite PayPal a trenta (30) giorni dalla data della fattura" (nel preventivo in breve: "tramite PayPal a 30 gg data fattura"). La frase sul conto (`{{FRASE_CONTO}}`) si adatta: tutta con bonifico, in parte, oppure assente se nessuna soluzione è con bonifico.
   - Controllo che la somma torni e tasto "Assegna il resto all'ultima".
   - Conto per il bonifico dal foglio Conti.
6. **Spese**: tre campi in minuscolo, separati da virgole. Compongono il Punto 6:
   - comprese nel compenso;
   - a consuntivo, fatturate dai fornitori al cliente;
   - a consuntivo, anticipate da lui e rimborsate. Rimanda al preventivo, senza indicare la percentuale.
   Se sono tutti vuoti, il contratto dice che non ci sono spese a carico del cliente.
7. **Licenza**: non esclusiva o esclusiva, usi consentiti, portfolio, citazione dell'autore, musiche di repertorio con libreria.
8. **Foro**: Torino, Torino o sede del cliente, luogo della prestazione; per i privati sempre il consumatore.
9. **Riepilogo.**

**Scelte fatte nello sviluppo (punto 4)**

- Il cliente si sceglie da un menu a tendina, come nelle liste.
- Le categorie del foglio Servizi diventano le fasi così: "Pre-…" → Pre-produzione, "Post-…" → Post-produzione, il resto → Produzione.
- Livello del kit e livello a mano si identificano con il nome del kit (colonna Nome del foglio Kit). I kit senza prezzo per l'unità scelta (giornata o mezza) non si propongono.
- Nel preventivo, in Produzione: prima le voci, poi l'attrezzatura (kit), poi i noleggi esterni.
- Il prezzo di una voce può essere 0 (es. Fisso a 0); l'importo di un Forfait no.
- La lista ATT nata dal preventivo usa il template della lista lavoro e lo stesso codice; i noleggi esterni del preventivo diventano righe di noleggio con chi paga.
- Lo stato del preventivo sta nel registro (`stato`). Le versioni vecchie possono avere `docDett`/`pdfDett`/`nomeDett` del dettagliato tolto: si ignorano.
- Se la generazione si interrompe a metà, la copia del template già creata va nel cestino.
- Motore: nelle righe ripetute, un paragrafo fatto solo di segnaposto che restano vuoti non si scrive (es. la descrizione mancante); paragrafi facoltativi vuoti consecutivi si tolgono insieme.

**Dal preventivo**: con "Crea contratto" su un preventivo accettato si apre la stessa procedura, passo per passo e con gli stessi controlli, con i campi precompilati e un avviso in alto. Si precompilano:

- cliente, titolo, descrizione come oggetto, date (giorni e intervalli) e luogo;
- consegna e revisioni;
- totale al cliente;
- acconto come pagamento in due soluzioni (acconto alla firma, resto alla consegna o alla scadenza scelta nel preventivo);
- scadenza del pagamento e conto, se nel preventivo erano attivi con l'accettazione con firma;
- spese, divise per tipo.

Le fasi restano vuote.

**Scelte fatte nello sviluppo (punto 5)**

- Il cliente si sceglie da un menu a tendina; per le aziende il firmatario parte dalla colonna Referente.
- Almeno una fase è obbligatoria (il Punto 2 dice "si articola nelle seguenti fasi").
- Musiche di repertorio: due campi, Libreria e Piano facoltativo → "dalla libreria Artlist (piano Pro)".
- Soluzioni in percentuale: l'ultima prende il resto in centesimi, così la somma torna sempre al totale.
- Dal preventivo il contratto prende lo stesso codice; se un contratto con quel codice esiste già, diventa la versione successiva. Le spese si uniscono con "e" prima dell'ultima ("alloggio e noleggio di attrezzatura").
- **Testi da far verificare** (non erano nella guida né nel prototipo, li ha proposti Claude): licenza esclusiva ("Per la durata della licenza il Videomaker non concede a terzi l'uso delle opere negli stessi ambiti."), foro "Torino o sede del cliente", foro "luogo della prestazione", e le relative righe del Punto 11 nell'approvazione specifica. Stanno in `js/contratti.js` (fraseLicenza, fraseForo, foroBreve).

### 5.4 Copia di cortesia

1. "Carica PDF Fiscozen": pdf.js estrae il testo e l'app riconosce numero e data, destinatario, righe, rivalsa, bollo, totale, intestatario, IBAN, scadenza e note.
2. Il cliente si riconosce dalla P.IVA o dal C.F. nel foglio Clienti.
3. Schermata di verifica: tutto modificabile, **senza controlli sul contenuto** (27 novembre 2026). Il PDF di Fiscozen è giusto per definizione: la copia riporta esattamente quello che c'è, con la formattazione del template; un campo che nel PDF manca resta vuoto (es. niente IBAN per una fattura pagata in contanti) e non si aggiunge niente (niente nota standard, niente punti tra i paragrafi, "Bonifico" resta "Bonifico"). Servono solo il numero e il cliente, perché danno nome e cartella al file.
4. Modalità di pagamento: le righe della colonna sinistra sotto "Modalità di pagamento", una per una (`{{PAGAMENTO}}`). Note: le righe sotto "Note", riunite se spezzate dall'impaginazione e a capo dove nel PDF c'è uno stacco più largo (`{{NOTE}}`). Ogni a capo diventa un paragrafo del documento.

Nel template, modalità di pagamento e note stanno nel piè di pagina, sopra il numero di pagina, per finire in fondo alla pagina (1 novembre 2026); niente linea né dicitura a piè di pagina. Nella colonna della modalità di pagamento, sotto il titolo, c'è solo `{{PAGAMENTO}}` (al posto delle vecchie righe fisse "Bonifico bancario", "Intestato a: {{INTESTATARIO}}", "IBAN: {{IBAN}}", `{{FRASE_SCADENZA?}}`).

**Com'è fatto il PDF di Fiscozen** (tarato su tre fatture vere, in `esempi-fiscozen/`, esclusa da git perché contiene dati dei clienti): in alto "Fattura # 25/2026" con la data; emittente nella metà sinistra e "Destinatario:" nella metà destra, sulle stesse righe (per questo `testoPdf` tiene separate le due metà); righe tra "Descrizione | Importo" e "Totale:"; "Modalità di pagamento" a sinistra (Intestato a, IBAN, Da saldare entro il) e "Note" a destra. Nelle fatture viste non ci sono righe di rivalsa né di bollo: i campi restano vuoti e il controllo è righe = totale. Il riquadro "Testo letto dal PDF" nella verifica mostra cosa ha letto l'app, per capire subito se un PDF diverso non torna.

---

## 6. Regole di calcolo

Tutti i calcoli si fanno in **centesimi interi**.

- **Rivalsa**: rivalsa = arrotonda(servizi × 0,04).
- **Bollo**: 2,00 € solo se servizi + rivalsa > 77,47 €.
- **Totale calcolato**: servizi + rivalsa + bollo.
- **Sconto** (facoltativo): totale scontato = totale calcolato − sconto.
- **Arrotondamento**: totale scontato (o calcolato, senza sconto) − cifra desiderata. Positivo è un ribasso, negativo un rialzo.
- **Compenso Fiscozen**: cercare il compenso C in centesimi tale che C + arrotonda(C × 0,04) + bollo(C) = totale desiderato. Se nessun C torna, proporre i due totali raggiungibili più vicini.
- **Kit**:
  - il valore è Σ prezzo lavoro × quantità, a giornata o a mezza giornata; per la mezza, i pezzi senza prezzo di mezza contano a prezzo intero;
  - il livello è il primo con valore ≤ soglia;
  - oltre la soglia del livello più alto si sceglie tra "livello più alto + eccedenza a prezzo pieno" e "prezzo a mano";
  - il prezzo di attrezzatura è prezzo del livello × giorni.
- **Maggiorazione** (Impostazioni, default 26%): è il pareggio con imposta al 5% e contributi INPS al 26% circa sul 78%, tenendo conto che la rivalsa del 4% si aggiunge una sola volta sul totale. Con l'imposta al 15% diventa circa 35%.
  - Si applica a spese esterne, noleggi esterni pagati da lui e voci a consuntivo rifatturate.
  - Il cliente la vede solo sulle voci a consuntivo rifatturate, dove è dichiarata.
- **Noleggi da rental**: sempre IVA esclusa. Lui non può addebitare IVA (forfettario): "+ IVA" compare solo quando fattura il rental direttamente al cliente.
- **Voci "Inclusa" e "A consuntivo"**: non entrano nel totale.

---

## 7. Template e motore dei segnaposto

Vedi `template/Guida ai template.md`: elenco completo dei segnaposto per documento e regole.

- `{{NOME}}`: sostituzione semplice.
- `{{NOME?}}`: facoltativo; se vuoto, si elimina il paragrafo o la riga di tabella che lo contiene.
- `{{ELENCO.CAMPO}}`: riga ripetuta, anche su due livelli (FASE/VOCE, CAT/ART).
- `{{#BLOCCO}}…{{/BLOCCO}}`: blocco che c'è o non c'è.
- `FRASE_…` e `DICITURA_…`: frasi composte dall'app (testi esatti nella guida e nel prototipo).

Il motore va scritto una volta sola come modulo generico, sopra l'API di Google Docs (lettura della struttura, `insertTableRow`, `deleteContentRange`, `replaceAllText`), e va provato su tutti gli 8 template.

**Come è fatto** (`js/motore.js`): lavora a fasi (blocchi, righe di tabella ripetute, paragrafi ripetuti, facoltativi, sostituzioni semplici) e rilegge il documento tra una fase e l'altra. Regole scoperte provando sui template veri:

- Una riga di tabella si ripete se contiene un solo elenco e nessun segnaposto semplice; altrimenti gli elenchi al suo interno sono paragrafi ripetuti (es. NOTA e CONDIZIONE nella cella delle note).
- Le righe di gruppo si creano accanto alla riga modello del gruppo; le righe figlie sotto il loro gruppo, poi rese uguali alla riga modello figlia (celle unite, stile delle celle). Il bordo superiore non si riscrive: è condiviso con la riga sopra.
- Google elenca una cella per colonna anche nelle celle unite (le coperte hanno span 1): la colonna è la posizione nella riga.
- Lo stile di paragrafo va applicato prima di quello del testo: cambiare lo stile con nome azzera la formattazione del testo.
- Tabulazioni: i `.docx` avevano il carattere tab scritto come testo (`\t` dentro `<w:t>`) invece di `<w:tab/>`, e la conversione di Google l'ha scartato tenendo però gli arresti di tabulazione. Il 25 ottobre 2026 i 28 tab mancanti sono stati reinseriti via API nei Documenti Google (copia di sicurezza in "Gestionale FM — dati / Backup template"). Se un template si riconverte dal `.docx`, il problema torna. Gli arresti di tabulazione non si impostano via API, ma le righe copiate dal motore li conservano.
- In Impostazioni, "Prova i template" genera 11 prove (7 template collegati e 4 varianti, tra cui il preventivo con note e accettazione e quello senza) nella cartella "Prove template" dei dati dell'app e segnala segnaposto rimasti e link mancanti.

**Link**: nei template logo e nome hanno il link a `https://filippomauro.com`. Va verificato che sopravviva nel PDF esportato da Google.

---

## 8. Ordine di sviluppo

Ogni sezione si prova su `http://localhost:8000` con i fogli veri, poi si pubblica.

1. **Configurazione Google**: login, Picker, Impostazioni, `impostazioni.json` e `registro.json`, lettura dei fogli con controllo delle intestazioni (messaggio chiaro se manca una colonna).
2. **Motore dei template e generazione** Doc + PDF in una cartella cliente.
3. **Liste attrezzatura**, con copia per Trello, inventario e listini.
4. **Preventivi.**
5. **Contratti**, compreso "Crea contratto" dal preventivo.
6. **Copie di cortesia**, con la lettura del PDF di Fiscozen.
7. **Riapertura e versioni** su tutte le sezioni.
8. **PWA**: manifest, icone dal logo, service worker per la parte statica.

**PWA (fatto)**: `manifest.webmanifest`, icone in `icone/` generate da `icone/logo.svg` (il logo FM ricostruito in vettoriale dal PNG 200×200; scuro su sabbia `#FAF6EF`, versione maskable con più margine), `icone/favicon.svg` chiaro/scuro, `sw.js` con strategia "prima la rete" (sempre aggiornato online, copia offline; Google e CDN esclusi). **Se si aggiunge un file JS, va aggiunto all'elenco `FILE` in `sw.js`.**

### Prove prima di dichiarare finita una sezione

- Totali confrontati a mano su almeno 3 casi: con e senza bollo, con arrotondamento in su e in giù, con voci a consuntivo.
- Compenso Fiscozen che torna al centesimo.
- Nomi dei file e versioni (V01 senza suffisso, V02 creata riaprendo la V01 quando esiste già una V02 → diventa V03).
- Documento generato aperto e controllato in Google Docs e in PDF.

---

## 9. Come lavorare con l'utente

- Prima di cambiare comportamento o struttura, spiega cosa farai in due righe e aspetta l'ok. Per correzioni ovvie procedi.
- Dopo ogni modifica: prova in locale, poi commit con un messaggio in italiano chiaro e push su `main` (GitHub Pages pubblica da solo).
- Aggiorna questo file quando cambia una decisione.
- Non toccare i fogli Google dell'utente: l'app li legge soltanto.

### Regole su Google Drive (26 novembre 2026)

- Claude non accede mai a Google Drive, Docs o Sheets di Filippo, con nessuno strumento (connettori, MCP, script, chiamate API, nemmeno dall'app aperta nel browser), e non chiede mai di fare il login a Google: per sviluppare basta il codice.
- Le prove su Drive le fa Filippo dall'app. Se serve vedere un template o uno Sheet, si chiede a lui di scaricarlo o di mandare uno screenshot. Le modifiche ai template le fa lui, con istruzioni precise.
- Claude non cestina, elimina, sposta né rinomina file su Drive per nessun motivo, nemmeno file di prova o doppioni.
- Lo scope in `config.js` resta `https://www.googleapis.com/auth/drive.file`.
- Nell'app non si aggiungono funzioni che cestinano o eliminano file, se non per i file creati dall'app stessa e solo dopo averlo chiesto a Filippo. Quelle che ci sono (decise il 26 novembre 2026), tutte in `js/drive.js`:
  - `cestinaControllato(id, cartella)`: cestina solo se il file non è un master e sta nella cartella prevista. La usano solo le prove precedenti in "Prove template" (`provaTemplate` in `js/app.js`) e la copia rimasta a metà quando una generazione si interrompe (`js/genera.js`, cartella di destinazione).
  - `archivia(id, da, a, nome)`: listini e inventario rigenerati non vanno mai nel cestino; la versione precedente si rinomina con `_archiviato_AAAA-MM-GG_HH-MM` e si sposta nella sottocartella "Archivio" di "Listini e inventario" (`js/liste.js`).
  - `aggiornaJSON` rifiuta gli ID dei file master: si riscrivono solo i JSON dell'app.
  - Non c'è più una funzione `cestina` libera: chi deve cestinare passa da `cestinaControllato`.

### File master protetti

Né l'app né Claude possono mai cestinarli, rinominarli, spostarli o sovrascriverli, nemmeno durante i test: per testare si lavora su una copia.

| File | Ruolo | Dove trovarne l'ID |
|---|---|---|
| Sheet Attrezzatura, cioè il listino prezzi ("Listino prezzi") | Database di attrezzatura, servizi, kit, Officina 38, I miei link | Impostazioni → Sheet Attrezzatura |
| Sheet Clienti ("Lista clienti") | Database di clienti e conti | Impostazioni → Sheet Clienti |
| Ogni altro foglio collegato in Impostazioni | Database | Impostazioni |
| Gli 8 template e le 4 cartelle d'archivio | Modelli e archivi | Impostazioni |
| Cartella "Gestionale FM — dati", `impostazioni.json`, `registro.json` | Dati dell'app (l'app riscrive i due JSON a ogni salvataggio: è normale) | Drive |

Gli ID non vanno in questo file, che sta nel repository pubblico: sono in `CLAUDE.local.md` (escluso da git, letto da Claude Code in questa cartella). Nell'app la protezione usa gli ID collegati in Impostazioni (`impostaProtetti` in `js/dati.js`), senza ID scritti nel codice.
