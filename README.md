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
| 📯 · 💡 · 👁 | Clacson · fari (spenti, anabbaglianti, abbaglianti) · prima persona |
| GAS + FRENO insieme | Sgommata |
| ⬅ · ⚠ · ➡ (alla guida) | Freccia sinistra · quattro frecce · freccia destra (bici e monopattini: solo ⬅ ➡) |
| IMPENNA · STOPPIE | Solo su moto, motorini e bici |
| M− · M+ | Marcia giù/su con il cambio manuale |
| 🗂️ (in auto) | Vano nel cruscotto con il certificato di assicurazione e la targa da montare |
| Pulsanti della barra (al controllo dei documenti) | Porgi il documento · apri il cruscotto · «Non ce l'ho» |
| ○ · − · + · ✕ (fotocamera del telefono) | Scatta · zoom · torna all'annuncio |
| MIRA · SPARA (pistola in mano) | Mira (tocca di nuovo per smettere) · spara |
| Tieni premuto lo schermo (intro) | Salta il filmato della nascita e la panoramica 0-18 anni |

## Comandi

| Tasto | Azione |
| --- | --- |
| WASD / frecce | Muoviti (alla guida: accelera, frena, sterza) |
| Shift | Corri (consuma stamina) |
| Spazio | Salta (alla guida: freno a mano) |
| Mouse / rotella | Camera / zoom |
| E | Interagisci: porte, negozi, sportelli, ATM, tavoli, letto, persone |
| F | Sali/scendi dal veicolo, forza la serratura (serve il cacciavite speciale) · seconda azione quando c'è (es. riprendere la valigia che E apre) |
| TAB | Inventario: 📱 Telefono, 👛 Portafoglio e 🧳 Valigia si aprono cliccando l'oggetto |
| E / Q (cambio manuale) | Marcia su / marcia giù |
| Shift (moto/motorino) | Impennata: dosala, se esageri ti ribalti |
| Shift sinistro (auto e quad) | Freno a mano: blocca le ruote posteriori, in curva parte la derapata |
| Ctrl sinistro + S | Stoppie (ruota posteriore sollevata) |
| H | Clacson (tocco breve o tenuto premuto) |
| T | Fari: spenti → anabbaglianti → abbaglianti |
| V (alla guida) | Prima persona, e di nuovo la visuale di prima |
| W + S (auto, moto, scooter, quad) | Sgommata: lascia la S e riparti più svelto |
| Z · X · C (alla guida) | Freccia sinistra · quattro frecce · freccia destra (si spengono da sole dopo la svolta) |
| R (in auto) | Radio: cambia stazione / spegni |
| O (in auto) | Apri il vano nel cruscotto: riponi, leggi o prendi il certificato di assicurazione e la targa |
| E · O · N (al controllo dei documenti) | Porgi il documento · apri il cruscotto · «Non ce l'ho» |
| Clic o Spazio · rotella · F (fotocamera del telefono) | Scatta · zoom · torna all'annuncio |
| Rotella avanti | Prima persona (alla guida anche con V) |
| ESC | Mappa (zoom, ricerca dei luoghi, navigatore) · Impostazioni · Statistiche (Aura) · Pausa con l'elenco completo dei comandi |
| C (a piedi) | Scheda personaggio |
| V (tenuto premuto) | Salta il viaggio dall'universo e la panoramica 0-18 anni |
| C (all'Autodromo) | Cambia inquadratura durante prove e gare |
| F (all'Autodromo) | Fine prove libere / ritiro dalla gara (premi due volte) |
| E (in stazione, sul treno) | Sali sul treno in imbarco · durante il viaggio: mostra il biglietto o salta il viaggio |
| T (a piedi) · Y · Invio | Multiplayer: apri la chat con gli amici della stanza (Invio invia, Esc annulla) |
| A-À · W-P · Z-. (all'organo della chiesa) | Tasti bianchi · tasti neri · pedaliera |
| E tenuto premuto (seduto al PC dell'aula) | Accendi il computer · poi E usa il PC, F ti alza (non durante il test) |
| 1-4 / A-D · ◀ ▶ · Invio (in QUIZ TEC) | Scegli la risposta · domanda precedente/successiva · avanti e consegna · Esc ti allontana dallo schermo |

## Novità

- **Infrazioni davanti agli agenti**: se Polizia o Carabinieri ti vedono correre troppo, sorpassare in modo pericoloso, andare contromano, sgommare, frenare di colpo, bloccare chi hai dietro, stare attaccato a chi precede, passare con il rosso, girare senza targa o di notte a fari spenti, accendono subito lampeggianti e sirena. Hai 10 secondi per fermarti: se ti fermi c'è il controllo con la multa giusta per quello che hai fatto, se non ti fermi scattano le stelle e l'inseguimento.
- **Targhe vere**: un veicolo nuovo esce dal concessionario senza targa. La fai all'Agenzia Assicurativa (circa € 60 le auto, € 35 moto e scooter, secondo la città), te la danno subito: la tieni nell'inventario o nel cruscotto, e in officina il meccanico la monta (circa € 15). Solo allora si vede sul veicolo. Senza targa semafori e autovelox non possono multarti, ma gli agenti sì; se stai davvero andando a farla puoi spiegarlo, ti credono e ti lasciano andare.
- **Autovelox e divieto di sosta**: colonnine con preavviso e flash (limite 50 in città), tratti con cartelli di divieto e cordolo giallo e nero. Se lasci il veicolo dove non si può e una pattuglia passa davvero di lì, un agente scende, scrive e lascia un bigliettino rosa sotto il tergicristallo, o sul manubrio di moto e bici. Se torni in tempo e lo sposti, niente multa.
- **Poste Italiane**: nuovo ufficio con tre sportelli, distributore dei numeri e totem. Leggi le multe, scegli quali pagare, in contanti o con la carta, e ricevi la ricevuta timbrata. Entro 5 giorni paghi il 30% in meno, dopo 15 l'importo aumenta. Nel telefono la nuova app «Poste» le elenca e ti porta all'ufficio.
- **Fari, prima persona e sgommata**: T passa da fari spenti ad anabbaglianti ad abbaglianti, con un fascio che parte dai fanali veri e una spia accanto al tachimetro. V porta subito in prima persona su auto, moto e bici, e di nuovo alla visuale di prima. W + S insieme fa sgommare auto, moto, scooter e quad, con fumo leggero e una ripartenza un po' più svelta.
- **Clacson degli altri**: se tagli la strada, ostacoli o commetti un'infrazione davanti a un automobilista, protesta con il clacson.
- **Dopo un arresto** il veicolo che stavi usando ti aspetta parcheggiato fuori dalla stazione di Polizia.

- **Tedesco e russo completi**: tradotti circa 1.200 testi che prima comparivano in inglese (negozi, banca, tuning, officina, Messa e confessione, racconto dell'infanzia, Paradiso, passanti, tornei), e i dialoghi con i passanti si traducono frase per frase.

- **PassaMano, vendi il tuo usato dal telefono**: nuova app del telefono. Scegli un tuo veicolo, gli cammini attorno e lo fotografi davvero con la fotocamera del telefono (fino a 3 foto), decidi il prezzo e pubblichi l'annuncio con modello, chilometri, condizioni e targa. Dopo un po' un acquirente ti scrive: arriva la notifica, chattate, trattate il prezzo e fissate un orario. All'ora stabilita arriva a piedi al tuo garage, controlla il veicolo, firma con te il passaggio di proprietà, paga (in contanti, o con un bonifico sopra i € 5.000 se hai il conto) e se ne va guidandolo. Se lo fai aspettare troppo se ne va; se gli hai scritto «nessun danno» e non è vero, perdi 2 Aura.
- **Compravendita tra amici**: in una stanza multiplayer la stessa app mostra gli annunci degli amici. Gli scrivi, vi accordate su prezzo e orario e vi trovate davanti al garage: due firme sullo stesso atto, poi soldi e chiavi cambiano mano. Se la connessione cade a metà, i soldi tornano a chi comprava e il veicolo resta a chi vendeva.
- **Pattuglie e posti di blocco**: poche auto di Polizia e Carabinieri, con livree diverse e lampeggianti a LED che di sera brillano, girano nel traffico; cinque posti di blocco presidiano i punti strategici della città e cambiano ogni due ore. L'auto è accostata a bordo strada, fuori dalla corsia e dal marciapiede, e l'agente in piedi alza la paletta mentre arrivi (una volta su quattro; le pattuglie di passaggio una su dieci): accosti nella piazzola, viene al finestrino e chiede carta d'identità e patente (E, dal portafoglio) e l'assicurazione (O, dal cruscotto). Ogni documento che manca ha la sua multa: € 42 per la patente o il certificato non mostrati, € 105 per la carta d'identità (€ 52 se è scaduta), € 866 se il veicolo non è assicurato. Senza la patente giusta: sequestro del veicolo, € 2.000, −10 Aura e una notte in carcere. Con un veicolo rubato vieni arrestato. Bici e monopattini non vengono fermati.
- **Se non ti fermi**: parte l'inseguimento. Le volanti ti stanno dietro, si fanno largo nel traffico e una prova a bloccarti davanti. Se ti prendono: 3 giorni in prigione e € 5.000 di multa.
- **Città più piene**: molte più auto e persone per strada, fino a circa 60 mezzi e 240 passanti su un PC potente (prima 13 e 52), con numeri più bassi sul telefono. Da vicino sono completi, più lontano versioni leggere disegnate tutte insieme. La quantità segue il preset grafico o la tua scelta in «Traffico e passanti», e se il dispositivo rallenta si riduce da sola. Le auto accostano quando sentono una sirena e superano chi è fermo sulla corsia.
- **Dettagli**: l'orologio del telefono cammina mentre lo guardi; ESC apre la mappa anche quando il mouse è libero; le persone tengono il telefono davanti agli occhi; la processione del Venerdì Santo entra in Cattedrale e libera la strada; motore fisico più leggero e memoria liberata a ogni viaggio.
- **Aeroporto in ogni città** (✈️ sulla mappa, a sud-ovest): aerostazione su tre piani in cui entri a piedi, senza caricamenti, con scale, scale mobili e ascensori che funzionano. Al piano terra check-in, biglietteria, tabacchi, Caffè Partenze e arrivi; al primo profumeria, caseificio, market dei prodotti tipici della città, controlli e uscite d'imbarco; al secondo il Ristorante Orizzonte e la terrazza con i binocoli. Dalle grandi vetrate guardi gli aerei atterrare, rullare e decollare secondo il tabellone, di giorno e di notte. Fuori: taxi, autonoleggio con i veicoli esposti, parcheggio e navetta.
- **Voli per tutte le città**: compri il biglietto (Economy o Business), fai il check-in al banco o al totem, passi i controlli (gli oggetti vietati restano in custodia fino al ritorno) e sali a bordo dal pontile. Durante il volo vedi decollo, nuvole, servizio di bordo e atterraggio; E salta la scena. App «Voli» nel telefono. Per alcuni Paesi serve il passaporto.
- **Stazione rinnovata**: via i guardrail; davanti all'ingresso un piazzale in pietra con più parcheggi, posteggio dei taxi (sali con F senza telefonare), autonoleggio con i veicoli esposti, fermata dell'autobus, orari luminosi, panchine, pensiline, cestini e lampioni a luce calda.
- **Monumenti da visitare**: in 18 città il Duomo, la basilica o la moschea di Piazza del Monumento si visita davvero. Compri il biglietto al padiglione (gratis la domenica, nelle feste e nelle moschee) ed entri in un interno a grandezza vera con navate, vetrate, altari, mosaici e luce del sole che cambia con l'ora. Tolti gli alberi davanti agli ingressi; di notte facciate e fianchi sono illuminati.
- **Organo a canne**: nelle grandi chiese chiedi il permesso al sacerdote, siediti alla consolle e suona con la tastiera o con le dita sul telefono. Registri veri, otto brani da ascoltare o da imparare con «Segui le note». Gli amici nella stessa chiesa ti sentono.
- **Comune** (a nord-ovest, nel nuovo Centro Civico): palazzo moderno con atrio, sala del consiglio e sala dei matrimoni. Prendi il numero, aspetti la chiamata e allo sportello fai o rinnovi carta d'identità, tessera sanitaria, passaporto e certificati. I documenti hanno una scadenza.
- **Agenzia Assicurativa**: assicuri ogni tuo veicolo a motore, con un prezzo che dipende da tipo, valore e classe di merito (RC oppure Kasko, che paga anche i danni). Ricevi un certificato di carta: in auto premi **O** per aprire il cruscotto, riporlo e mostrarlo all'agente. Ai posti di blocco, senza assicurazione, hai tre giorni per metterti in regola; poi € 866 di multa e −3 Aura.
- **Tombe dei nonni**: al cimitero, accanto a mamma e papà, ci sono nonna e nonno. Fiori e tre «L'eterno riposo» danno +5 Aura una volta a settimana per ognuna delle due tombe.
- **Limite all'Aura della carità**: i doni alle persone (soldi, oggetti, cibo, veicoli) danno al massimo 5 Aura al giorno; altrettanto offerte e candele in chiesa, insieme. Oltre il limite un gesto buono porta comunque Felicità.
- **Chiese e verde**: cattedrale e chiese di quartiere ricostruite anche fuori (facciata scolpita, campanile, abside, portale che si apre di giorno); alberi, siepi, aiuole e cipressi con foglie e fiori veri attorno alle grandi strutture.
- **Movimenti naturali**: camminata, corsa, scatto, frenata e cambi di direzione muovono insieme bacino, busto, spalle, braccia, gambe e testa. La testa del personaggio si gira piano verso dove guardi con la telecamera, entro angoli naturali. La mano destra è la mano principale: attrezzi, armi, cibo, chiavi e documenti stanno lì, con dita vere che si chiudono attorno all'oggetto.
- **Mangiare davvero**: ogni cibo e bevanda che consumi parte con il gesto completo: la mano destra lo prende, lo porta alla bocca, un morso alla volta (il morso resta visibile) o un sorso alla volta. Modelli rifatti in proporzioni reali per tutto l'inventario, il bar e lo street food. Puoi mangiare anche camminando o seduto; in auto i cibi a due mani solo da fermo. Anche compresse, vitamine e sciroppo si mandano giù con il loro gesto, e la salute risale subito dopo.
- **Portafoglio**: è un oggetto dell'inventario che si apre tra le mani. Tiri fuori le banconote (e le dai a una persona con E) oppure carta d'identità, tessera sanitaria, patente e carta di credito, con la tua foto e i tuoi dati; le giri per vedere il retro. Le stesse tessere si vedono alla reception dei saloni, ai posti di blocco e alla Motorizzazione.
- **Valigia che si apre**: 30 litri per i tuoi oggetti. La apri dall'inventario o dove l'hai posata, metti e togli le cose una alla volta o a pile, «Metti tutto» e «Svuota» quando vuoi; quello che c'è dentro viaggia con te e resta salvato.
- **Cassetti in casa e in hotel**: una cassettiera con tre cassetti in ogni casa tua e nella suite del Grand Hotel, per riporre e riprendere qualsiasi oggetto. Al check-out o quando riparti le cose lasciate in camera tornano con te.
- **Case in visita**: quando visiti una casa in vendita non puoi più prendere la valigia, né aprire armadio e cassetti: diventano tuoi quando compri la casa.
- **Investimenti**: in auto la persona investita cade davvero e poi si rialza, e tu e la macchina non subite danni. In moto, scooter e bici cadete tutti e due e vi fate male. Ogni persona investita costa 5 Aura (2 in bici o in monopattino). Con un mezzo a motore chi ti ha visto chiama la polizia (1 stella); se non c'era nessuno, chiama la vittima appena si rialza, a meno che tu non ti fermi a soccorrerla con E.
- **Freno a mano**: SHIFT sinistro in auto e in quad (pulsante «FRENO A MANO» sul telefono) blocca le ruote posteriori: derapata controllata, stridio delle gomme e fumo leggero, con un rilascio graduale.
- **Barella dell'ospedale**: modello nuovo e paziente sempre centrato e dentro la barella, qualunque sia la sua altezza.
- **Strumenti, armi e telefonate**: ai 12 strumenti del Laboratorio Musicale le mani suonano davvero (dita sulla tastiera, plettro, archetto, bacchette); la pistola si punta a due mani; la torcia illumina la strada di notte; i testimoni telefonano con il telefono all'orecchio.
- **Stanze da 20 giocatori**: una stanza multiplayer ora accoglie fino a 20 amici. L'host inoltra le posizioni a pacchetti e più di rado a chi è lontano o in un altro edificio, così anche con 20 persone il gioco resta fluido.
- **Attività insieme, ognuno al suo posto**: al ristorante ogni tavolo ha 4 posti distinti; sulle panchine, ai PC dell'aula del quiz, dal barbiere, alla Motorizzazione, in chiesa, al confessionale, a letto, alla lezione di danza e agli strumenti del Laboratorio Musicale ognuno prende un posto libero e nessuno finisce addosso a un altro.
- **Offri tu la cena**: al ristorante, quando arriva il conto, scegli «Paga solo il tuo ordine» oppure «🍷 Offri a tutto il tavolo». Gli amici seduti con te ricevono l'avviso «… ti ha offerto il pasto!» e ti ringraziano; se uno aveva già pagato, la sua quota ti torna indietro.
- **Taxi condiviso**: chi chiama il taxi sceglie la destinazione; fino a 2 amici salgono con F accanto al taxi fermo (uno davanti, uno dietro) e viaggiano con te in prima persona. All'arrivo scendete tutti; con il taxi fermo si può scendere anche prima. Paga chi ha chiamato.
- **Sfide tra amici**: al Centro Polisportivo, dalla segreteria, «⚔️ Sfida un amico» a nuoto (50 m stile libero), basket (15 tiri allo stesso canestro) o tennis (a 5 punti, ognuno dal suo lato della rete). L'amico accetta entro 30 secondi, il risultato è uguale per tutti e due e il testa a testa (vinte, pari, perse) resta nel salvataggio. Anche ad allenarsi insieme ognuno ha la sua corsia e il suo canestro.
- **Panchine**: in Piazza del Monumento, nei parchi, sul lungomare e in stazione ti siedi con E sul posto libero (da solo o accanto agli amici). In stazione, da seduto, E ti dice quando parte il tuo treno o quali sono le prossime partenze; F per alzarti.
- **Stamina nel calcio e nel calcetto**: una barra in basso a sinistra; lo scatto e le azioni intense la consumano, camminando e da fermo si ricarica piano. Quando sei stanco corri più piano e tiri meno preciso, e sotto il 15% non scatti finché non riprendi fiato.
- **Premiazioni da stadio**: in ogni premiazione (tornei della Cittadella e Gran Premio) una folla di tifosi applaude, salta e sventola bandiere e sciarpe «CAMPIONI» nei colori della squadra, con cori e fischi. Torri di luci e fasci luminosi illuminano il podio, coppa e medaglie in metallo vero riflettono le luci e il campione alza la coppa sopra la testa tra i coriandoli.
- **New Game: quanto è rara la tua nascita**: nella scheda della nascita, in alto, la percentuale di probabilità della tua fascia di partenza (da Popolare, la più comune, fino a Élite, sotto il 3%), la rarità (Comune, Rara, Rarissima, Leggendaria) e il riassunto «città · famiglia · soldi appena esci di casa». «ACCETTA E NASCI QUI» per nascere lì, «PASSA AVANTI» per una nuova estrazione.
- **Qualità grafica Basso / Medio / Ultra**: nelle Impostazioni il nuovo gruppo «Grafica» sceglie un preset (Automatico lo decide dal tuo dispositivo, più prudente su telefono e tablet) o le singole voci: risoluzione, ombre (fino a 4096 e più lontane in Ultra), bloom con post-processing cinematografico (fari, lampioni e insegne che brillano di sera), riflessi delle carrozzerie, dettagli dei materiali e quantità di traffico e passanti. «Mostra FPS» accende un contatore in alto per vedere subito quanto pesa ogni scelta.
- **Mappa con zoom e navigatore**: nella mappa (ESC) ingrandisci con + e −, con la rotellina o con due dita sul telefono, e trascini per spostarti. Tocca un simbolo, un amico o un punto qualsiasi: compare la distanza su strada e «📍 Avvia navigatore». Frecce rosa scorrono sull'asfalto verso la meta, il percorso compare sulla minimappa e il riquadro GPS indica la prossima svolta (anche alle rotatorie) e quanta strada manca; se sbagli strada il percorso si ricalcola, all'arrivo il navigatore si spegne da solo.
- **Ricerca in tutti gli elenchi**: un campo «Cerca…» sopra gli elenchi di negozi, concessionari, banca, inventario, app del telefono e luoghi della mappa. Scrivi e la lista si filtra mentre digiti (maiuscole e accenti non contano); Esc cancella la ricerca.
- **Cambia account con Indietro**: «Cambia account / Esci» apre la schermata di accesso con il tasto «← Indietro» (anche Esc): torni al menu con lo stesso account senza rifare l'accesso.
- **Testimoni**: ogni reato toglie Aura come prima, ma la polizia arriva solo se qualcuno ti vede. Un passante o un automobilista che ti nota (di notte si vede meno lontano, i palazzi coprono, spari e antifurti fanno girare tutti) prende il telefono e chiama il 112: in alto compare «Un testimone chiama la polizia» con la barra della chiamata. Se nessuno ti ha visto: «Nessun testimone». Se è la polizia a vederti, le stelle arrivano subito.
- **Telefono come esperienza dedicata**: su smartphone e tablet tieni premuto lo schermo per saltare il filmato della nascita (anche il viaggio dall'universo) e la panoramica 0-18 anni. Nelle Impostazioni, solo sul telefono, la sensibilità di movimento (joystick) e della visuale; con la pistola in mano compaiono MIRA e SPARA.
- **Stile nuovo e comandi solo quando servono**: interfaccia più curata (HUD in vetro scuro, tasti bianchi, barre arrotondate, colori del tramonto). Sparita la riga fissa dei comandi in basso: quando inizi a camminare, sali su un mezzo, impugni la pistola, sei ricercato o accendi il navigatore compaiono per qualche secondo solo i comandi di quel momento (tasti o pulsanti touch). L'elenco completo è in Pausa › «Comandi»; i suggerimenti si spengono nelle Impostazioni.
- **Multiplayer, ognuno a casa sua**: tu e i tuoi amici non avete più lo stesso nome, anche se nascete nella stessa città (e nella stanza due nickname uguali diventano «Nome 2»). Chi nasce nella città dell'host ha la sua casa, con la sua porta sulla mappa, e ognuno riparte da dove si trovava nel proprio salvataggio: se tu fai *New Game* e un amico *Continua*, tu sei a casa tua e lui a casa sua.
- **Passeggero**: in multiplayer premi F vicino al mezzo di un amico quasi fermo e sali come passeggero: dietro al pilota su moto, scooter e quad, accanto al guidatore o sul divanetto posteriore in auto (fino a 3 passeggeri). F per scendere quando il mezzo rallenta; se la moto cade, cadi anche tu.
- **Niente pausa in multigiocatore**: con una stanza aperta il tempo non si ferma mai; l'ESC apre la mappa e il menu, con l'avviso «Multigiocatore: il gioco non si ferma».
- **Chiesa con gli amici**: ognuno si siede in un posto diverso del banco, senza sovrapporsi.
- **Grand Hotel**: a fine soggiorno (o quando vuoi) riconsegni la chiave alla reception con il check-out e ti rimborsano le notti non godute. Le finestre della hall si vedono da entrambi i lati: da dentro vedi la strada e gli amici che passano, da fuori vedi la hall e chi c'è dentro.
- **Posare la valigia**: si posa anche dall'inventario («Posa la valigia») quando sei a casa tua, e in albergo la lasci sul portavaligie della camera; resta dove l'hai lasciata anche uscendo e rientrando nel gioco e torna con te al check-out o quando riparti.
- **Armadio di casa**: i vestiti non stanno più nell'inventario ma nell'armadio di casa (in ogni casa, anche quelle comprate): aprilo con E per scegliere cosa indossare. Alla boutique ciò che compri lo indossi subito e poi lo ritrovi nell'armadio.
- **Si parte in bicicletta**: nella prima partita nel garage di casa ti aspetta una bici. I veicoli non si comprano più dal telefono: l'app Garage ti indica i rivenditori.
- **Rivenditori a più piani**: Concessionario Auto (3 piani), Moto & Vespe (3 piani) e Bici & Monopattini (2 piani), con facciate a vetri, scale vere e ascensore con pulsantiere a ogni piano. Avvicinati a un mezzo esposto e premi [E]: scheda con targa, motore e potenza, velocità massima, accelerazione, cambio, massa, autonomia, prezzo, colori e patente richiesta. Prima di comprare passi dalla reception, dove controllano carta d'identità e patente. Nel salone delle auto c'è anche il banco del ritiro dell'usato.
- **Motorizzazione ed esami**: prenoti l'esame allo sportello pagando la tariffa e scegliendo il giorno (chiusa la domenica e nei festivi), poi torni quel giorno per la teoria (vero/falso: AM 10 domande con massimo 3 errori, poi via via più difficile) e per la prova pratica nel piazzale: slalom tra i birilli, inversione, corridoio e STOP nel riquadro. AM con Vespa Special 50 a marce o Vespa 50 automatica (codice 78), A1 con Vespa Special 125 a marce, A2 con naked 650, A con sportiva 1000 (serve la A2), B1 con quad 125, B con utilitaria 3 porte. Se tocchi un birillo l'esame finisce e riprenoti dal giorno dopo, pagando metà se la teoria è ancora valida.
- **Frecce**: Z sinistra, X quattro frecce, C destra, con il ticchettio e la spia sul cruscotto; in bici e in monopattino si segnala con il braccio. Anche il traffico mette la freccia prima di svoltare.
- **Multe e carro attrezzi**: passare con il rosso costa € 100 (mai in bici o in monopattino). Con il mezzo in panne chiami il «Carro attrezzi» dal telefono: preventivo, il carro arriva lungo le strade, l'operatore inclina il pianale, tira su il veicolo con il verricello e lo porta in officina, dove paghi la riparazione e lo ritiri. I veicoli rubati non si possono mettere in garage né salvare come tuoi.
- **Quiz di Tecnologia Musicale**: nel Laboratorio Musicale il professore ti viene incontro e ti invita a un quiz con i suoi studenti. Se accetti segui la classe nell'aula computer (grande e luminosa, 18 PC numerati, 17 studenti, cattedra, finestre che cambiano con il giorno e la notte, sedie scorrevoli blu ciano), ti siedi al PC che ti assegna, tieni premuto E per accenderlo e apri QUIZ TEC: nome e cognome, 10 domande, 25 minuti con consegna automatica allo scadere. Poi si torna tutti al laboratorio e al banchetto il professore controlla il nome e ti dà la correzione con il voto: da 7 in su +5 Aura e € 500. Si può ripetere dal giorno di gioco successivo; se rifiuti, puoi parlargli più tardi.
- **Abitacolo vero**: le auto hanno interni scuri (plancia, sedili, pannelli porta, montanti rivestiti, cielo), il sedile si regola su chi guida e la testa resta sotto il tetto; in prima persona si vedono volante, mani, leva del cambio, pedali, radio e quadro strumenti con velocità, giri, marcia e contachilometri. Lo stesso posto di guida vale per traffico, taxi e amici in multiplayer.
- **Ruote e passaruota**: carrozzeria ridisegnata attorno alle ruote con sospensioni che inclinano la scocca; nessuna compenetrazione nemmeno con sterzo a fondo e assetto ribassato.
- **Armi e mirino**: la pistola si impugna dritta e la canna segue la mira; mirino a quattro tacche che si allarga muovendosi e sparando, con X rossa quando colpisci. Caschi più dettagliati per ogni tipo.
- **Piega in moto**: tenendo la sterzata si arriva alla piega massima in circa 1,2 secondi.
- **Rotatorie, prestigio e tombe illustri**: cinque rotatorie in centro con un'opera sull'isola, prezzi secondo il prestigio di ogni capitale, «Viale degli Illustri» nei cimiteri. Corretto l'ingresso della stazione (le gambe non affondano più nel pavimento).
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
- **Cimitero** a est della città: posa i fiori sulle tombe di famiglia e recita tre «L'eterno riposo» (+5 Aura, una volta a settimana per tomba).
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
- **Chiesa**: cassetta delle offerte (+1 Aura; insieme alle candele al massimo 5 al giorno) e chiesa piena la domenica e nei giorni di festa.
- **Polizia** più tenace: con il giocatore a piedi gli agenti scendono, ti inseguono, ti ammanettano e ti portano in prigione.
- **99 Santi**: ogni Livello Aura ha il suo santo con immagine (da Wikipedia, con ripiego grafico) nell'app Livelli.
- **Lingua** italiano / inglese / tedesco / russo dal pulsante con la bandiera in alto a destra nel menu (anche nelle Impostazioni): tutto il gioco si traduce subito.
- **Crediti** nel menu principale, sotto Impostazioni.
- **Impostazioni di guida**: cambio automatico o manuale, tachimetro in km/h o mph.
- **Felicità**: barra sopra la minimappa.
- **Garage di casa** (G sulla mappa, accanto alla porta di casa): i veicoli comprati arrivano qui; entra a piedi (E) o guidando piano verso la serranda, fai tuning (vernice, cerchi, vetri, assetto, neon, motore, freni) ed esci guidando oltre la serranda.
- **Piazza del Monumento** a nord della città con il monumento tipico della tua città (solido, raggiungibile in auto o in taxi), semafori in centro e cartelli nei quartieri.
- **Ospedale**: barella fino al letto, visita del medico e conto da pagare all'accettazione prima di uscire. Senza soldi: polizia, una notte in prigione, −10 Aura e multa di € 900 (i contanti possono andare in debito). Con Aura a zero paghi € 1.000 al giorno.
- **Chiesa**: fedeli nei banchi, Messa solo seduto (E sul banco), preghiera in ginocchio davanti all'altare, candele votive accese nella zona candele (+1 Aura). Donazioni ai senzatetto: 0,1 Aura per ogni euro, al massimo 5 al giorno.
- **Barbiere** (✂ sulla mappa): taglio, colore e barba.
- **Spacciatori** nascosti nei vicoli dei quartieri poveri: le sostanze danno forti allucinazioni. Non metterti alla guida…
- **Inventario e telefono senza fermarti**: con TAB aperto continui a camminare; cliccando il telefono l'inventario si chiude e il telefono resta in basso a sinistra mentre cammini o guidi.
- **Nuovi mezzi**: Vespa Primavera 125cc, Vespa Special 125cc a marce e Kawasaki Ninja H2R (oltre 340 km/h). Prestazioni in base alla cilindrata; tuning motore stage 1, 2 e 3 nel garage di casa.
- **Negozio di caschi** (K sulla mappa): integrale, adventure, motocross, modulare e jet. Dall'inventario scegli "Usa in moto": lo indossi in sella e dimezza i danni nelle cadute.
- **Porta interna casa ↔ garage**, case più arredate e più economiche.
- **Officina** con 4 postazioni e minigioco dei bulloni semplificato (tieni premuto, lascia nel verde).
- **Traffico** con conducenti sempre visibili, più pedoni, nomi degli abitanti tipici della nazione.
- **Chiese e cattedrali** più belle: portale con colonne, vetrate, alberi e aiuole fuori; dentro affreschi sul soffitto, crocifisso al centro dell'altare e statua della Madonna a destra.
- **Madonna e crocifisso in città** (M e ✝ sulla mappa): prega davanti con E (+3 Aura, fino a 2 volte al giorno ciascuna).
- **Domenica**: in chiesa o cattedrale recita Padre Nostro e Ave Maria (testo a schermo e voce), +10 Aura.
- **Venerdì Santo**: alle 18 processione con il prete, il crocifisso e 50 fedeli dalla Piazza del Monumento alla Cattedrale; alla fine preghi con loro, +10 Aura.
- **Fontane** in piazza e nel parco (≈ sulla mappa).
- **Semaforo rosso**: multa di € 100 e −1 Aura. **Furti**: −10 Aura.
- **Menu**: tasto SHOP (schermata di esempio) e lingue Italiano, English, Deutsch, Русский.

## Cosa c'è in città

Casa con garage, Ospedale, Minimarket, Concessionario, Armeria, Boutique, 2 Farmacie, Banca con ATM, Trattoria, Pizzeria,
Chiesa, Stazione di Polizia, Locale, Officina, case in vendita (interni diversi), Piazza del Monumento, bancomat sui marciapiedi,
Scuola di Danza, Laboratorio Musicale, Cittadella dello Sport (Stadio e Centro Polisportivo), Autodromo, Stazione internazionale e Aeroporto con autonoleggio,
Municipio e Agenzia Assicurativa (Centro Civico), Poste Italiane, Cimitero, monumenti da visitare in 18 città, autovelox e zone con divieto di sosta,
furgoncini dello street food, traffico, passanti, senzatetto, veicoli parcheggiati, pattuglie e posti di blocco di Polizia e Carabinieri. Nelle città lontane da casa: Grand Hotel.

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

- **chiave**: nome del modello (`bici`, `mtb`, `motorino`, `scooter125`, `moto_naked`, `moto_sport`, `utilitaria`, `berlina`, `suv`, `sportiva`, `polizia`, `carabinieri`) oppure il tipo (`car`, `car_small`, `suv`, `sport`, `moto`, `scooter`, `bike`) per tutti i modelli di quel tipo.
- **rotateY**: gradi per girare il modello finché il muso guarda in avanti (prova 0, 90, 180 o 270).
- **paint**: nomi dei materiali della carrozzeria; prendono il colore scelto nel concessionario.
- **wheels**: `"model"` usa le ruote del file (nodi con *Wheel* o *Ruota* nel nome), `"procedural"` tiene quelle del gioco.
- **head**, **tail**, **blink**: nomi dei materiali di fari, stop e frecce (`[sinistra, destra]`): si accendono come quelli degli altri veicoli.

Già incluso: `coupe_sportiva.glb`, la carrozzeria di tutte le Coupé sportive (tue, nel traffico, in sosta e in salone), da «CAR Model» di Ignition Labs (CC-BY, modificato: vedi `LICENSE`).


Il modello viene scalato da solo alla lunghezza del veicolo (anche se esportato in centimetri) e appoggiato a terra.
Nel traffico il tuo modello si vede da vicino; i mezzi lontani e le auto in sosta lungo i marciapiedi restano nella versione generata, più leggera.
Se un file manca o è rotto, in console compare un avviso e resta il veicolo generato. Il file `manifest.json` deve esistere sempre, anche vuoto.
Usa solo modelli con licenza libera (es. CC0, oppure CC-BY citando l'autore in `LICENSE`) e senza marchi reali.
