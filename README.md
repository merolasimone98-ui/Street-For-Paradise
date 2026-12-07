 # GAME: https://merolasimone98-ui.github.io/Street-For-Paradise/


# Street for Paradise

Open-world 3D in browser (Three.js r160 + Cannon-es 0.20 via CDN, nessun bundler). Compatibile con GitHub Pages.

## Avvio locale

```
python -m http.server 8080
```

Poi apri `http://localhost:8080`. I moduli ES6 non funzionano aprendo `index.html` con doppio clic.

## Account

All'apertura (dopo l'eventuale schermata «Installa app») si entra con un account: **ACCEDI** oppure **CREA ACCOUNT**. Ogni account ha il proprio salvataggio, quindi più persone possono giocare sullo stesso dispositivo ognuna con la propria vita.

- Nome utente: 4-16 caratteri (lettere, numeri, `_` e `.`), unico; nomi riservati od offensivi non sono accettati.
- Password: 8-64 caratteri con maiuscola, minuscola, numero e simbolo; le password comuni e quelle che contengono il nome utente sono rifiutate. Checklist e barra di robustezza in tempo reale, pulsante 👁 per mostrarla.
- La password non viene mai salvata: solo sale casuale e hash PBKDF2-SHA-256 (100.000 iterazioni, Web Crypto).
- Dopo 5 password sbagliate di fila l'account si blocca per 60 secondi.
- «Resta connesso» (già selezionato) ti tiene dentro anche chiudendo e riaprendo il gioco o l'app installata; dal menu principale «Cambia account / Esci» (in alto a destra) e, nelle Impostazioni, cambio password ed eliminazione dell'account.
- Il salvataggio di una versione precedente (senza account) viene collegato al primo account che entra.

Gli account vivono nel browser di questo dispositivo (non c'è un server): proteggono da un accesso casuale, ma chi controlla il dispositivo può sempre cancellare i dati del browser.

## Smartphone, tablet e app (PWA)

Aprendo https://merolasimone98-ui.github.io/Street-For-Paradise/ nel browser compare la schermata **INSTALLA APP**: «Installa app» avvia l'installazione quando il browser la offre (Chrome/Edge/Brave/Samsung Internet su Android e PC) e poi porta al gioco; se il browser non l'ha ancora offerta mostra subito i passaggi esatti per il browser in uso (su iPhone/iPad «Condividi → Aggiungi alla schermata Home» già all'apertura); «Vai al gioco nel browser» salta l'installazione per questa sessione. Aperto dall'icona installata il gioco parte subito, senza schermata.

Il gioco si installa come app (manifest + Service Worker): dal menu principale premi **⬇ INSTALLA APP** quando il browser lo permette (Chrome/Edge/Android), oppure su iPhone/iPad «Condividi → Aggiungi alla schermata Home». Il Service Worker carica sempre prima i file nuovi dalla rete, così gli aggiornamenti su GitHub Pages arrivano subito; la copia in cache serve solo senza connessione.

Su schermi touch compaiono da soli i comandi a sfioramento (su PC restano nascosti). Il gioco è pensato per il telefono in **orizzontale** (in verticale compare l'avviso «Ruota il telefono»); su smartphone e tablet parte da solo in **modalità prestazioni** (ombre leggere, risoluzione al massimo 1,5×, un po' meno traffico e pedoni lontani); ombre e qualità grafica si possono cambiare nelle Impostazioni.

| Comando touch | Azione |
| --- | --- |
| Joystick a sinistra | Cammina (spinto fino in fondo: corri) |
| ◀ ▶ (alla guida) | Sterza |
| Trascina a destra | Camera |
| SALTA · E · F | Salto · Interagisci · Sali/scendi dal veicolo |
| 🎒 · ⏸ | Inventario/Telefono (TAB) · Mappa e pausa (ESC) |
| 💬 | Chat con gli amici (solo in una stanza multiplayer) |
| GAS · FRENO | Accelera · frena/retromarcia |
| 📯 · 💡 | Clacson · abbaglianti |
| IMPENNA · STOPPIE | Solo su moto, motorini e bici |
| M− · M+ | Marcia giù/su con il cambio manuale |

## Comandi

| Tasto | Azione |
| --- | --- |
| WASD / frecce | Muoviti (alla guida: accelera, frena, sterza) |
| Shift | Corri (consuma stamina) |
| Spazio | Salta (alla guida: freno a mano) |
| Mouse / rotella | Camera / zoom |
| E | Interagisci: porte, negozi, sportelli, ATM, tavoli, letto, persone |
| F | Sali/scendi dal veicolo, forza la serratura (serve il cacciavite speciale) |
| TAB | Inventario · Portafoglio (il telefono si apre cliccando l'oggetto 📱 Telefono) |
| E / Q (cambio manuale) | Marcia su / marcia giù |
| Shift (moto/motorino) | Impennata: dosala, se esageri ti ribalti |
| Ctrl sinistro + S | Stoppie (ruota posteriore sollevata) |
| H | Clacson (tocco breve o tenuto premuto) |
| T | Abbaglianti |
| R (in auto) | Radio: cambia stazione / spegni |
| Rotella avanti (in auto) | Prima persona con abitacolo |
| ESC | Mappa · Impostazioni · Statistiche (Aura) |
| C | Scheda personaggio |
| V (tenuto premuto) | Salta la panoramica 0-18 anni |
| C (all'Autodromo) | Cambia inquadratura durante prove e gare |
| F (all'Autodromo) | Fine prove libere / ritiro dalla gara (premi due volte) |
| E (in stazione, sul treno) | Sali sul treno in imbarco · durante il viaggio: mostra il biglietto o salta il viaggio |
| T (a piedi) · Y · Invio | Multiplayer: apri la chat con gli amici della stanza (Invio invia, Esc annulla) |

## Novità

- **Account**: accesso e registrazione all'apertura del gioco, salvataggi separati per ogni account, password protette con PBKDF2, blocco dopo 5 tentativi errati, «Resta connesso», cambio password ed eliminazione dell'account; il nickname del multiplayer parte dal nome utente.
- **Un circuito diverso per ogni città**: 18 tracciati di F1 e MotoGP con curve, rettilinei e ambientazione propri. Cittadini (tra i palazzi, muri e reti: New York, Mumbai, Seul, Los Angeles), costieri (porticciolo con barche, faro e palme: Napoli, Rio, Lagos, Sydney, Istanbul), veloci (paraboliche sopraelevate e pini: Berlino, Il Cairo, Londra, Johannesburg) e tecnici (tornanti, chicane, cordoli alti e tribune extra: Tokyo, Città del Messico, Mosca, Buenos Aires, Parigi). Scheda del tracciato all'Ufficio Gare, giri in base alla lunghezza, record separati per ogni circuito.
- **Bandiera a scacchi**: a fine gara un commissario con il cappello ufficiale F1 o MotoGP sventola la bandiera sul traguardo, con l'inquadratura TV dell'arrivo.
- **Stadi più belli**: prato rigato, tribune a due anelli con scalinate e parapetti in vetro, coperture con riflettori, torri faro, cartelloni LED che scorrono, panchine e tunnel degli spogliatoi.
- **Portiere controllabile** nel calcio e nel calcetto: Q per passare al portiere (lo prendi anche da solo sui tiri avversari), SPAZIO per tuffarti (con W/S di lato), rinvio o passaggio quando hai la palla.
- **Medaglie e trofei con la città**: nell'inventario ogni premio dice dove l'hai vinto («Vinta a Napoli», «Vinto a Tokyo»).
- **Laboratorio Musicale ampliato**: sala da concerto con palco, sipario, fari, amplificatori, cabine di prova e leggii; 12 strumenti (pianoforte a coda, chitarre, basso, batteria, violino, violoncello, arpa, sassofono, tromba, flauto, fisarmonica) e musicisti che entrano, suonano 15 secondi e se ne vanno.
- **Distributori di benzina** (2 per città) con benzinaio: indicatore del carburante nell'HUD, pieno con animazione, tanica d'emergenza.
- **Grand Hotel** a più piani nelle città lontane: reception, scale, due ascensori funzionanti, suite con bagno, salotto e letto matrimoniale; scegli le notti e apri la camera impugnando la chiave.
- **Stazione** con 6 binari, biglietto fisico nell'inventario (lo ritira il capotreno), valigia da portare in viaggio e annunci che tacciono appena esci.
- **Correzioni**: niente multa passando col verde, rosso a −1 Aura (più la multa), elenchi della mappa e del taxi in ordine alfabetico, telefono in mano anche alla guida, veicolo parcheggiato fuori dall'ospedale dopo uno svenimento.
- **Multiplayer Free-Roam con Codice Stanza** (PeerJS via CDN, connessioni dirette tra browser): dal menu principale o dal menu di pausa apri **MULTIPLAYER (STANZA AMICI)**, scegli il nickname e premi **Crea Stanza** per ricevere un codice come `SFP-4821` (con **Copia Codice**), oppure scrivi il codice di un amico e premi **Unisciti**. Fino a 8 giocatori nella città di chi ha creato la stanza: ognuno entra con il proprio personaggio e i propri soldi, Aura e salvataggio. Si vedono camminata, corsa, salti, preghiera, guida di auto, moto, Vespe e bici (ruote, piega, impennate, stoppie, fari e clacson), casco, aspetto e targhetta «Nome • Aura Lv. N»; chat rapida con fumetto sopra la testa, amici sulla minimappa e sulla mappa. Ora del giorno sincronizzata con l'host; chi esce sparisce subito. Senza stanza il gioco resta in giocatore singolo come sempre.
- **Stanze pubbliche e private**: creando la stanza scegli **🌍 Stanza Pubblica** (compare nella lista e si entra anche con il codice) o **🔒 Stanza Privata** (mai nella lista, solo con il codice) e il tuo **Paese / Regione** (rilevato da lingua e fuso orario, modificabile). La sezione **Stanze Pubbliche Disponibili** mostra bandiera e paese, nome dell'host, città, giocatori (`n/8`) e il **ping** della stanza (misurato dall'host e verificato con ping/pong diretto, solo informativo: 🟢 < 60 ms, 🟡 < 120 ms, 🔴 oltre), con **⟳ Aggiorna**, filtri per paese, ricerca per host o città, «Solo stanze con posti liberi» e il pulsante **Entra**. La lista è «zero-config» e funziona su GitHub Pages senza server né chiavi: un browser fa da Coordinatore Lista tramite PeerJS (`sfp-lobby-directory-1`, con riserve 2 e 3) e, se esce, un altro subentra da solo; ogni stanza pubblica si annuncia ogni 8 secondi e quelle chiuse spariscono entro 20 secondi.
- **Autodromo F1 e MotoGP** (a nord-est della città): cordoli, tribune con pubblico, box e corsia box (limite 60 km/h), semaforo di partenza, tabellone dei tempi e paddock. All'Ufficio Gare (8-20) scegli prove libere o il Gran Premio del giorno: qualifica con un giro lanciato, gara contro 9 piloti dell'IA, penalità per il taglio delle curve, telemetria (marcia, settori, giro migliore, delta). Ai primi 3 premi in denaro, Aura, trofeo e cerimonia sul podio.
- **Difficoltà più impegnativa**: bot e piloti partono dal livello scelto e si adattano alla partita (più forti se sei in vantaggio e verso la fine, ti puniscono dopo un errore, mai impossibili).
- **Stazione internazionale** (a ovest): tabellone delle partenze, annunci, biglietteria ed emettitrici, biglietto con treno, binario, carrozza e posto. Sali con E e viaggia in Alta Velocità, EuroCity o Treno Notte (paesaggio che scorre, controllo del capotreno: senza biglietto multa e −5 Aura), oppure in aereo verso le città lontane.
- **In viaggio**: nelle altre città dormi al **Grand Hotel** e noleggi auto, moto e Vespe al piazzale della stazione (massimo 2, si paga a giorni); i tuoi veicoli restano dove li hai lasciati.
- **Street food**: furgoncini con il cibo tipico della città (cuoppo e panuozzo a Napoli, crêpes a Parigi, ramen a Tokyo…) in piazza, allo stadio, sul lungomare, all'autodromo e in stazione: mangia subito o porta via.
- **Benedizione pasquale della casa**: nella settimana di Pasqua il parroco passa a benedire la casa (9-19); se lo fai entrare recita la preghiera e lascia ulivo e crocifisso sulla parete (+5 Aura, una volta l'anno).
- **Pasticceria, Fiorista e Tabacchi** in centro: i dolci rendono più felici, i fiori si portano al cimitero, le sigarette costano € 10 e −2 Aura a pacchetto.
- **Cimitero** a est della città: posa i fiori sulla tomba di mamma e papà e recita tre «L'eterno riposo» (+5 Aura, una volta a settimana).
- **Riviera** nelle città sul mare: lungomare con palme, spiaggia con ombrelloni, pontile e mare fino all'orizzonte.
- **Napoli**: Cappella Sansevero con il Cristo Velato e la preghiera «Anima di Cristo» a voce, e il quartiere con il murales di Maradona.
- **Preghiere davanti alle statue**: davanti alla Madonna si recita l'Ave Maria, davanti al Crocifisso il Padre Nostro (+3 Aura, fino a 2 volte al giorno ciascuna), in città e in chiesa.
- **Confessione**: davanti al confessionale reciti l'Atto di dolore, con testo a schermo e voce (+3 Aura, una volta al giorno).
- **Inferno a 0 Aura**: 30 secondi tra le fiamme senza poter fare nulla, poi ti salva il Santo o la Santa del tuo livello oppure, al primo livello, Gesù con un brano del Vangelo sempre diverso.
- **99 Santi e Sante**: uno per livello, con immagine, storia semplice da ascoltare con voce femminile e un messaggio di pace (app «Livelli» del telefono).
- **Cittadella dello Sport** (a sud della città): **Stadio da calcio** con il nome reale dello stadio della tua città (es. Stadio Diego Armando Maradona a Napoli) e **Centro Polisportivo** con nuoto, tennis, calcetto, basket, pallavolo e scherma.
- **Tornei** settimanali (uno sport al giorno) e domenicali (tutti gli sport) contro bot Facile/Media/Difficile: premi in denaro e Aura (+5 / +3 / +1) ai primi 3, premiazione sul podio con medaglie. Fuori dai tornei: allenamento libero.
- **Nuoto** in 10 corsie (premi SPAZIO velocemente), **basket** con gara di tiro, **tennis**, **pallavolo**, **scherma** e **calcio/calcetto** giocabili, con ingresso in campo in stile TV e le maglie delle squadre della città.
- **Scuola di Danza** (balletto di 15 s, +1 Aura, max 3 a settimana) e **Laboratorio Musicale** (strumento a noleggio € 50, lezione di 10 s, +1 Aura, max 3 a settimana e 1 al giorno).
- **Taxi giallo**: chiamalo dal telefono (app Taxi), sali con F, scegli la destinazione e viaggia sul sedile posteriore in prima persona; E salta il viaggio, F scende. Corsa da € 10 a € 200 in base alla distanza.
- **Carro attrezzi**: dopo un incidente con ricovero il tuo veicolo va all'officina; lo ritiri riparato per € 1.000-3.000.
- **Chiesa**: cassetta delle offerte (+1 Aura, max 5 al giorno) e chiesa piena la domenica e nei giorni di festa.
- **Polizia** più tenace: con il giocatore a piedi gli agenti scendono, ti inseguono, ti ammanettano e ti portano in prigione.
- **99 Santi**: ogni Livello Aura ha il suo santo con immagine (da Wikipedia, con ripiego grafico) nell'app Livelli.
- **Lingua** italiano / inglese dal pulsante con la bandiera in alto a destra nel menu (anche nelle Impostazioni): tutto il gioco si traduce subito.
- **Crediti** nel menu principale, sotto Impostazioni.
- **Impostazioni di guida**: cambio automatico o manuale, tachimetro in km/h o mph.
- **Felicità**: barra sopra la minimappa.
- **Garage di casa** (G sulla mappa, accanto alla porta di casa): i veicoli comprati arrivano qui; entra a piedi (E) o guidando piano verso la serranda, fai tuning (vernice, cerchi, vetri, assetto, neon, motore, freni) ed esci guidando oltre la serranda.
- **Piazza del Monumento** a nord della città con il monumento tipico della tua città (solido, raggiungibile in auto o in taxi), semafori in centro e cartelli nei quartieri.
- **Ospedale**: barella fino al letto, visita del medico e conto da pagare all'accettazione prima di uscire. Senza soldi: polizia, una notte in prigione, −10 Aura e multa di € 900 (i contanti possono andare in debito). Con Aura a zero paghi € 1.000 al giorno.
- **Chiesa**: fedeli nei banchi, Messa solo seduto (E sul banco), preghiera in ginocchio davanti all'altare, candele votive accese nella zona candele (+1 Aura). Donazioni ai senzatetto: 0,1 Aura per ogni euro.
- **Barbiere** (✂ sulla mappa): taglio, colore e barba.
- **Spacciatori** nascosti nei vicoli dei quartieri poveri: le sostanze danno forti allucinazioni. Non metterti alla guida…
- **Inventario e telefono senza fermarti**: con TAB aperto continui a camminare; cliccando il telefono l'inventario si chiude e il telefono resta in basso a sinistra mentre cammini o guidi.
- **Nuovi mezzi**: Vespa Primavera 125cc, Vespa Special 125cc a marce e Kawasaki Ninja H2R (oltre 340 km/h). Prestazioni in base alla cilindrata; tuning motore stage 1, 2 e 3 nel garage di casa.
- **Negozio di caschi** (K sulla mappa): integrale, adventure, motocross, modulare e jet. Dall'inventario scegli "Usa in moto": lo indossi in sella e dimezza i danni nelle cadute.
- **Porta interna casa ↔ garage**, case più arredate e più economiche.
- **Officina** con 4 postazioni e minigioco dei bulloni semplificato (tieni premuto, lascia nel verde).
- **Traffico** con conducenti sempre visibili, più pedoni, nomi degli abitanti tipici della nazione.
- **Chiese e cattedrali** più belle: portale con colonne, vetrate, alberi e aiuole fuori; dentro affreschi sul soffitto, crocifisso al centro dell'altare e statua della Madonna a destra.
- **Madonna e crocifisso in città** (M e ✝ sulla mappa): prega davanti con E, +1 Aura ogni volta.
- **Domenica**: in chiesa o cattedrale recita Padre Nostro e Ave Maria (testo a schermo e voce), +10 Aura.
- **Venerdì Santo**: alle 18 processione con il prete, il crocifisso e 50 fedeli dalla Piazza del Monumento alla Cattedrale; alla fine preghi con loro, +10 Aura.
- **Fontane** in piazza e nel parco (≈ sulla mappa).
- **Semaforo rosso**: multa di € 500 e −3 Aura. **Furti**: −10 Aura.
- **Menu**: tasto SHOP (schermata di esempio) e lingue Italiano, English, Deutsch, Русский.

## Cosa c'è in città

Casa con garage, Ospedale, Minimarket, Concessionario, Armeria, Boutique, 2 Farmacie, Banca con ATM, Trattoria, Pizzeria,
Chiesa, Stazione di Polizia, Locale, Officina, case in vendita (interni diversi), Piazza del Monumento, bancomat sui marciapiedi,
Scuola di Danza, Laboratorio Musicale, Cittadella dello Sport (Stadio e Centro Polisportivo), Autodromo, Stazione internazionale con autonoleggio,
furgoncini dello street food, pedoni, senzatetto e veicoli parcheggiati. Nelle città lontane da casa: Grand Hotel.

## Struttura

Vedi `CLAUDE.md` per l'elenco completo dei moduli in `/src`.

Il salvataggio è in `localStorage`, uno per account (chiave `sfp_save_<nome utente>`): automatico ogni 30 s, in pausa e alla chiusura della pagina.
Gli account sono in `sfp_accounts_v1` (solo hash e sale), la sessione «Resta connesso» in `sfp_active_session` (resta anche chiudendo il browser o l'app: si entra subito nel menu finché non premi «Cambia account / Esci»). Gli aggiornamenti del sito e il Service Worker non toccano mai questi dati.
Le impostazioni grafiche sono in `sfp_settings_v1`; il nickname del multiplayer in `sfp_mp_v1`; tipo di stanza e paese preferiti in `sfp_lobby_v1`.
Da ospite di una stanza multiplayer il salvataggio resta ancorato al punto della tua città in cui eri prima di entrare. Da ospite puoi usare biglietteria e treni, albergo, autonoleggio, negozi, banca, ristoranti, officina, ospedale e lavori, ed entrare nella casa dell'amico, sempre con i tuoi soldi; restano dell'host solo il suo garage e l'acquisto di case. Partendo in treno da ospite lasci la stanza; uscendo dalla città dell'amico i noleggi si restituiscono e un biglietto non usato si rimborsa.

## Modelli 3D personalizzati (opzionale)

Tutto il gioco funziona senza file esterni. Per usare un modello `.glb` al posto di un veicolo generato:

1. Metti il file in `assets/models/` (es. `assets/models/berlina.glb`). Formati compressi DRACO, Meshopt e KTX2 sono supportati.
2. Aggiungilo in `assets/models/manifest.json`:

```json
{
  "vehicles": {
    "berlina": { "file": "berlina.glb", "rotateY": 0, "paint": ["Paint"], "wheels": "model" }
  }
}
```

- **chiave**: nome del modello (`bici`, `mtb`, `motorino`, `scooter125`, `moto_naked`, `moto_sport`, `utilitaria`, `berlina`, `suv`, `sportiva`, `polizia`) oppure il tipo (`car`, `car_small`, `suv`, `sport`, `moto`, `scooter`, `bike`) per tutti i modelli di quel tipo.
- **rotateY**: gradi per girare il modello finché il muso guarda in avanti (prova 0, 90, 180 o 270).
- **paint**: nomi dei materiali della carrozzeria; prendono il colore scelto nel concessionario.
- **wheels**: `"model"` usa le ruote del file (nodi con *Wheel* o *Ruota* nel nome), `"procedural"` tiene quelle del gioco.

Il modello viene scalato da solo alla lunghezza del veicolo (anche se esportato in centimetri) e appoggiato a terra.
Se un file manca o è rotto, in console compare un avviso e resta il veicolo generato. Il file `manifest.json` deve esistere sempre, anche vuoto.
Usa solo modelli con licenza libera (es. CC0).
