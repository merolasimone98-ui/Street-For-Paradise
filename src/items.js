// Cataloghi di gioco: oggetti, vestiti, veicoli, menù di ristoranti e negozi.
// Prezzi in Euro allineati ai listini reali (2026): cibo, cure, oggetti, veicoli e case. I valori qui sono quelli di
// Napoli: applyCityPrices (in fondo) li adegua al prestigio della città in cui ti trovi.
import { priceMult } from './birthdata.js';
import { localItems } from './localgoods.js';

/* ---------- Oggetti generici (inventario) ---------- */
export const ITEMS = {
  // Telefono: sempre in tasca, si apre solo cliccandolo nell'inventario [TAB]
  telefono: { name: 'Telefono', cat: 'varie', price: 0, icon: '📱', desc: 'Cliccalo per aprirlo: contatti, mappa, garage, wallet e app.', phone: true },
  // Viaggi: chiave della camera d'albergo e biglietto del treno (non si regalano)
  chiave_hotel: { name: 'Chiave della camera', cat: 'varie', price: 0, icon: '🔑', hold: 'hotelkey', noGift: true, desc: 'Chiave d\'ottone del Grand Hotel: impugnala per aprire la porta della tua camera. Si riconsegna al check-out.' },
  biglietto_treno: { name: 'Biglietto del treno', cat: 'documenti', price: 0, icon: '🎫', hold: 'ticket', noGift: true, desc: 'Biglietto Street Rail con treno, binario, carrozza e posto. Il capotreno lo ritira durante il controllo a bordo.' },
  biglietto_aereo: { name: 'Biglietto aereo', cat: 'documenti', price: 0, icon: '🎫', hold: 'boarding', noGift: true, desc: 'Biglietto per un volo di linea: al check-in dell\'aeroporto lo cambi con la carta d\'imbarco.' },
  carta_imbarco: { name: 'Carta d\'imbarco', cat: 'documenti', price: 0, icon: '🛫', hold: 'boarding', noGift: true, desc: 'Apre i tornelli dei controlli di sicurezza e il pontile della tua uscita.' },
  valigia: { name: 'Valigia', cat: 'varie', price: 0, icon: '🧳', luggage: true, noGift: true, desc: 'Bagaglio a mano da 30 litri: aprila e mettici dentro i tuoi oggetti. La porti nella mano sinistra e sul treno la sistemi sulla cappelliera; si lascia a casa o sul portavaligie della camera d\'albergo.' },
  // Cibo e bevande
  panino: { name: 'Panino', cat: 'cibo', price: 7, heal: 12, icon: '🥪', desc: 'Prosciutto e formaggio.' },
  pizza_trancio: { name: 'Trancio di pizza', cat: 'cibo', price: 5, heal: 10, icon: '🍕', desc: 'Margherita, appena sfornata.' },
  mela: { name: 'Mela', cat: 'cibo', price: 1, heal: 4, icon: '🍎', desc: 'Frutta fresca.' },
  barretta: { name: 'Barretta energetica', cat: 'cibo', price: 3, heal: 6, stamina: 40, icon: '🍫', desc: 'Ricarica la stamina.' },
  acqua: { name: 'Bottiglia d\'acqua', cat: 'cibo', price: 1, heal: 3, stamina: 25, icon: '💧', desc: 'Mezzo litro.' },
  caffe: { name: 'Caffè', cat: 'cibo', price: 2, heal: 2, stamina: 35, icon: '☕', desc: 'Espresso.' },
  pasto_pronto: { name: 'Pasto pronto', cat: 'cibo', price: 12, heal: 22, icon: '🍱', desc: 'Pasta al forno da asporto.' },
  // Medicinali (ripristinano la salute in 3 secondi)
  cerotti: { name: 'Cerotti', cat: 'medicinali', price: 6, heal: 10, icon: '🩹', desc: 'Per piccole ferite.' },
  paracetamolo: { name: 'Paracetamolo', cat: 'medicinali', price: 9, heal: 25, icon: '💊', desc: 'Antidolorifico e antifebbrile.' },
  ibuprofene: { name: 'Ibuprofene', cat: 'medicinali', price: 11, heal: 35, icon: '💊', desc: 'Antinfiammatorio.' },
  sciroppo: { name: 'Sciroppo per la tosse', cat: 'medicinali', price: 12, heal: 15, icon: '🧴', desc: 'Calma la tosse.' },
  vitamine: { name: 'Vitamine', cat: 'medicinali', price: 18, heal: 20, stamina: 50, icon: '🟠', desc: 'Integratore multivitaminico.' },
  kit_pronto_soccorso: { name: 'Kit di pronto soccorso', cat: 'medicinali', price: 65, heal: 100, icon: '🧰', desc: 'Ripristina completamente la salute.' },
  // Armi e attrezzi (armeria)
  cacciavite: { name: 'Cacciavite speciale', cat: 'attrezzi', price: 650, hold: 'screwdriver', icon: '🪛', desc: 'Forza le serrature dei veicoli che non sono tuoi.' },
  torcia: { name: 'Torcia tattica', cat: 'attrezzi', price: 85, hold: 'flashlight', icon: '🔦', desc: 'Illumina la strada di notte.' },
  coltello: { name: 'Coltello da caccia', cat: 'armi', price: 160, hold: 'knife', icon: '🔪', desc: 'Lama in acciaio inox.' },
  mazza: { name: 'Mazza da baseball', cat: 'armi', price: 110, hold: 'bat', icon: '🏏', desc: 'Legno di frassino.' },
  pistola: { name: 'Pistola 9mm', cat: 'armi', price: 3200, hold: 'pistol', icon: '🔫', desc: 'Richiede porto d\'armi. Solo per difesa.' },
  fondina: { name: 'Fondina', cat: 'armi', price: 95, icon: '🧷', desc: 'Accessorio per la pistola.' },
  motosega: { name: 'Motosega', cat: 'attrezzi', price: 520, hold: 'chainsaw', icon: '🪚', desc: 'Impugnala e tieni premuto il tasto sinistro per accenderla.' },
  // Varie (minimarket)
  sacco_a_pelo: { name: 'Sacco a pelo', cat: 'varie', price: 80, icon: '🛌', desc: 'Caldo anche d\'inverno.' },
  tenda: { name: 'Tenda da campeggio', cat: 'varie', price: 190, icon: '⛺', desc: 'Due posti, montaggio rapido.' },
  coperta: { name: 'Coperta', cat: 'varie', price: 30, icon: '🧣', desc: 'Lana pesante.' },
  candela: { name: 'Candela votiva', cat: 'varie', price: 2, icon: '🕯️', desc: 'Da accendere in chiesa.' },
  // Pasticceria: i dolci rendono felici (happy = Felicità in più)
  sfogliatella: { name: 'Sfogliatella', cat: 'cibo', price: 3, heal: 6, happy: 5, icon: '🥐', desc: 'Riccia, con ricotta e canditi, ancora calda.' },
  baba: { name: 'Babà al rum', cat: 'cibo', price: 3, heal: 6, happy: 5, icon: '🧁', desc: 'Soffice e bagnato al punto giusto.' },
  cannolo: { name: 'Cannolo siciliano', cat: 'cibo', price: 3, heal: 7, happy: 5, icon: '🥖', desc: 'Cialda croccante e crema di ricotta.' },
  cornetto: { name: 'Cornetto alla crema', cat: 'cibo', price: 2, heal: 5, stamina: 15, happy: 3, icon: '🥐', desc: 'Per una colazione come si deve.' },
  zeppola: { name: 'Zeppola di San Giuseppe', cat: 'cibo', price: 3, heal: 6, happy: 5, icon: '🍩', desc: 'Crema pasticcera e amarena.' },
  bigne: { name: 'Bignè al cioccolato', cat: 'cibo', price: 2, heal: 4, happy: 4, icon: '🍮', desc: 'Piccolo, goloso, irresistibile.' },
  tiramisu: { name: 'Tiramisù', cat: 'cibo', price: 5, heal: 9, happy: 7, icon: '🍰', desc: 'Mascarpone, savoiardi e caffè.' },
  pastiera: { name: 'Fetta di pastiera', cat: 'cibo', price: 4, heal: 8, happy: 6, icon: '🥧', desc: 'Grano, ricotta e fiori d\'arancio.' },
  torta_festa: { name: 'Torta della festa', cat: 'cibo', price: 18, heal: 20, happy: 12, icon: '🎂', desc: 'Pan di Spagna, crema e fragole: festeggia!' },
  // Fiorista: mazzi da regalare o da portare sulle tombe di mamma e papà e dei nonni
  margherite: { name: 'Mazzo di margherite', cat: 'varie', price: 10, icon: '🌼', desc: 'Semplici e luminose. Puoi portarle al cimitero.', flower: true },
  crisantemi: { name: 'Mazzo di crisantemi', cat: 'varie', price: 15, icon: '🌸', desc: 'I fiori del ricordo. Puoi portarli al cimitero.', flower: true },
  gigli: { name: 'Mazzo di gigli bianchi', cat: 'varie', price: 20, icon: '💐', desc: 'Purezza e pace. Puoi portarli al cimitero.', flower: true },
  mazzo_rose: { name: 'Mazzo di rose rosse', cat: 'varie', price: 25, icon: '🌹', desc: 'Dodici rose: amore che non finisce. Puoi portarle al cimitero.', flower: true },
  // Tabacchi
  sigarette: { name: 'Pacchetto di sigarette', cat: 'varie', price: 10, icon: '🚬', desc: 'Nuoce gravemente alla salute. Comprarle costa −2 Aura; fumarne una toglie salute.', smoke: true },
  // Caseificio
  mozzarella: { name: 'Mozzarella', cat: 'cibo', price: 4, heal: 10, icon: '⚪', happy: 3, desc: 'Fresca di giornata, nel suo latte.' },
  burrata: { name: 'Burrata', cat: 'cibo', price: 6, heal: 12, icon: '🥛', happy: 4, desc: 'Cuore di panna e stracciatella.' },
  provola: { name: 'Provola affumicata', cat: 'cibo', price: 5, heal: 11, icon: '🧀', happy: 3, desc: 'Affumicata con la paglia, come una volta.' },
  caciocavallo: { name: 'Caciocavallo', cat: 'cibo', price: 11, heal: 14, icon: '🧀', happy: 3, desc: 'Stagionato appeso alla trave.' },
  parmigiano: { name: 'Scaglia di formaggio stagionato', cat: 'cibo', price: 7, heal: 12, icon: '🧀', happy: 2, desc: 'Ventiquattro mesi in cantina: duro e saporito.' },
  // Profumeria (treat = Felicità una volta al giorno, senza consumarli)
  profumo_fiori: { name: 'Profumo Fiori di Paradiso', cat: 'varie', price: 68, icon: '🌸', treat: 3, verb: 'Usa', desc: 'Rosa, gelsomino e vaniglia. Uno spruzzo al giorno mette di buon umore.' },
  profumo_agrumi: { name: 'Colonia Agrumi di Costa', cat: 'varie', price: 54, icon: '🍋', treat: 3, verb: 'Usa', desc: 'Limone, bergamotto e sale marino. Uno spruzzo al giorno mette di buon umore.' },
  profumo_legni: { name: 'Profumo Legni d\'Oriente', cat: 'varie', price: 82, icon: '🪵', treat: 4, verb: 'Usa', desc: 'Cedro, ambra e spezie. Uno spruzzo al giorno mette di buon umore.' },
  crema_mani: { name: 'Crema mani', cat: 'varie', price: 16, icon: '🧴', treat: 2, verb: 'Usa', desc: 'Karitè e mandorla: mani morbide tutto il giorno.' },
  rossetto: { name: 'Rossetto', cat: 'varie', price: 24, icon: '💄', treat: 2, verb: 'Usa', desc: 'Rosso intenso, finitura satinata.' },
  // Edicola
  rivista: { name: 'Rivista Paradise', cat: 'varie', price: 5, icon: '📖', treat: 2, verb: 'Leggi', desc: 'Viaggi, motori e città: un articolo al giorno.' },
  mentine: { name: 'Mentine', cat: 'cibo', price: 3, heal: 1, stamina: 10, happy: 1, icon: '🍬', desc: 'Menta forte: alito fresco prima del volo.' },
  // Prodotti tipici, calamite, cartoline e miniature di ogni città (localgoods.js)
  ...localItems(),
  // Medaglie dei tornei sportivi (ricordi: non si usano né si vendono)
  // won: genere per «Vinta a …» / «Vinto a …» (città della vittoria, vedi PlayerState.addKeepsake)
  medaglia_oro: { name: "Medaglia d'oro", cat: 'varie', price: 0, icon: '🥇', desc: '1° posto in un torneo della Cittadella dello Sport.', keepsake: true, won: 'f' },
  medaglia_argento: { name: "Medaglia d'argento", cat: 'varie', price: 0, icon: '🥈', desc: '2° posto in un torneo della Cittadella dello Sport.', keepsake: true, won: 'f' },
  medaglia_bronzo: { name: 'Medaglia di bronzo', cat: 'varie', price: 0, icon: '🥉', desc: '3° posto in un torneo della Cittadella dello Sport.', keepsake: true, won: 'f' },
  // Autodromo: trofei del podio di un Gran Premio (F1 o MotoGP)
  trofeo_oro: { name: 'Trofeo del vincitore', cat: 'varie', price: 0, icon: '🏆', desc: "1° posto in un Gran Premio all'Autodromo.", keepsake: true, won: 'm' },
  trofeo_argento: { name: 'Trofeo del 2° classificato', cat: 'varie', price: 0, icon: '🏆', desc: "2° posto in un Gran Premio all'Autodromo.", keepsake: true, won: 'm' },
  trofeo_bronzo: { name: 'Trofeo del 3° classificato', cat: 'varie', price: 0, icon: '🏆', desc: "3° posto in un Gran Premio all'Autodromo.", keepsake: true, won: 'm' },
  // Distributore di benzina: tanica d'emergenza (dall'inventario si versa nel serbatoio del tuo veicolo, standogli vicino)
  tanica: { name: 'Tanica di benzina', cat: 'varie', price: 22, icon: '⛽', desc: '10 litri per le emergenze: avvicinati al tuo veicolo e versala nel serbatoio.', fuelCan: 10 },
  // Sostanze illegali (spacciatori nei vicoli). Più sono pesanti, più costano e più alterano vista e guida:
  // high = secondi di effetto · power = intensità visiva (0..1,6) · wobble = sbandamento dello sterzo (0..1)
  // · cliff = secondi di guida prima dell'allucinazione del burrone (null = solo sbandate, niente burrone)
  erba: { name: 'Erba', cat: 'illegali', price: 30, icon: '🌿', desc: 'Illegale. Colori leggermente alterati e riflessi lenti: alla guida il mezzo sbanda un po\'.', high: 70, power: 0.45, wobble: 0.22, cliff: null },
  hashish: { name: 'Hashish', cat: 'illegali', price: 55, icon: '🟫', desc: 'Illegale. Visione ondeggiante e sterzo impreciso.', high: 90, power: 0.62, wobble: 0.38, cliff: null },
  pillole: { name: 'Pillole sconosciute', cat: 'illegali', price: 90, icon: '💊', desc: 'Illegali, di provenienza ignota. Allucinazioni forti: guidando perdi il controllo dopo pochi secondi.', high: 100, power: 0.85, wobble: 0.6, cliff: 7 },
  funghi: { name: 'Funghi allucinogeni', cat: 'illegali', price: 140, icon: '🍄', desc: 'Illegali. Vortici di colori e mondo deformato: alla guida è un disastro.', high: 120, power: 1.1, wobble: 0.75, cliff: 5 },
  polvere: { name: 'Polvere bianca', cat: 'illegali', price: 220, icon: '🧂', desc: 'Illegale e pericolosissima. Visione completamente distorta e sterzo impazzito.', high: 140, power: 1.3, wobble: 0.9, cliff: 3.5 },
  acido: { name: 'Acido (francobollo)', cat: 'illegali', price: 320, icon: '🟪', desc: 'Il più pesante: il mondo si capovolge. Al volante il burrone arriva quasi subito.', high: 170, power: 1.6, wobble: 1.0, cliff: 2.5 },
  // Documenti
  // Il portafoglio (wallet.js) è sempre in tasca: dentro ci sono i contanti, i documenti e le carte (inWallet)
  portafoglio: { name: 'Portafoglio', cat: 'documenti', price: 0, icon: '👛', noGift: true, wallet: true, desc: 'In pelle, con contanti, documenti e carte. Aprilo per tirare fuori quello che ti serve.' },
  contanti: { name: 'Banconote', cat: 'documenti', price: 0, icon: '💶', hold: 'cash', noGift: true, inWallet: true, desc: 'Contanti presi dal portafoglio.' },
  tessera_sanitaria: { name: 'Tessera sanitaria', cat: 'documenti', price: 0, icon: '💚', hold: 'card:health', noGift: true, inWallet: true, desc: 'La tessera dell\'assistenza sanitaria con il tuo numero assistito.' },
  carta_credito: { name: 'Carta di credito', cat: 'documenti', price: 0, icon: '💳', hold: 'card:bank', noGift: true, inWallet: true, desc: 'Usala agli ATM con il tuo PIN.' },
  // Sempre in tasca: la reception dei concessionari la controlla prima di ogni acquisto
  carta_identita: { name: 'Carta d\'identità', cat: 'documenti', price: 0, icon: '🪪', hold: 'card:id', noGift: true, inWallet: true, desc: 'Documento d\'identità con foto. La reception dei concessionari la controlla prima di venderti un veicolo.' },
  // Certificati del Comune (townhall.js) e certificato di assicurazione dei veicoli (insurance.js)
  cert_residenza: { name: 'Certificato di residenza', cat: 'documenti', price: 0, icon: '📄', hold: 'cert:residence', noGift: true, desc: 'Rilasciato dal Comune: attesta l\'indirizzo della tua casa. All\'Agenzia Assicurativa vale lo sconto residenti.' },
  cert_famiglia: { name: 'Stato di famiglia', cat: 'documenti', price: 0, icon: '👪', hold: 'cert:family', noGift: true, desc: 'Rilasciato dal Comune: la composizione della tua famiglia anagrafica.' },
  cert_nascita: { name: 'Estratto di nascita', cat: 'documenti', price: 0, icon: '👶', hold: 'cert:birth', noGift: true, desc: 'Rilasciato dal Comune: data, ora e luogo in cui sei venuto al mondo.' },
  polizza: { name: 'Certificato di assicurazione', cat: 'documenti', price: 0, icon: '🛡️', hold: 'policy', noGift: true, desc: 'La polizza del tuo veicolo su carta. In auto premi [O] per riporla nel cruscotto; su moto e scooter tienila con te.' },
  targa: { name: 'Targa', cat: 'documenti', price: 0, icon: '🔖', hold: 'plate', noGift: true, desc: 'La targa del tuo veicolo, ancora da montare: portalo in officina e chiedi al meccanico. In auto premi [O] per riporla nel cruscotto.' },
  multa: { name: 'Multa da pagare', cat: 'documenti', price: 0, icon: '🧾', hold: 'fine', noGift: true, desc: 'Il bigliettino lasciato dagli agenti sul tuo veicolo: si paga alle Poste Italiane.' },
  biglietto_visita: { name: 'Biglietto d\'ingresso', cat: 'documenti', price: 0, icon: '🎟️', hold: 'visit', noGift: true, desc: 'Apre il portale del monumento per tutta la giornata: puoi uscire e rientrare quando vuoi.' },
  passaporto: { name: 'Passaporto', cat: 'documenti', price: 0, icon: '📕', hold: 'passport', noGift: true, desc: 'Rilasciato dal Comune: serve per volare nei Paesi in cui la carta d\'identità non basta.' },
  // Patente di guida: compare dopo il primo esame superato in Motorizzazione (categorie nella scheda)
  patente: { name: 'Patente di guida', cat: 'documenti', price: 0, icon: '🚘', hold: 'card:license', noGift: true, inWallet: true, desc: 'Rilasciata dalla Motorizzazione. Mostrala ai posti di blocco della polizia e alla reception dei concessionari.' },
};

/* ---------- Vestiti e accessori ---------- */
export const CLOTHES = {
  tshirt_bianca: { name: 'T-shirt bianca', slot: 'shirt', color: 0xeeeeea, sleeves: 'short', price: 19 },
  tshirt_grigia: { name: 'T-shirt grigia', slot: 'shirt', color: 0x7b7f86, sleeves: 'short', price: 19 },
  tshirt_nera: { name: 'T-shirt nera', slot: 'shirt', color: 0x1d1e22, sleeves: 'short', price: 22 },
  polo_blu: { name: 'Polo blu navy', slot: 'shirt', color: 0x1f2f55, sleeves: 'short', price: 45 },
  camicia_azzurra: { name: 'Camicia azzurra', slot: 'shirt', color: 0x9cc3e6, sleeves: 'long', price: 59 },
  felpa_rossa: { name: 'Felpa rossa', slot: 'shirt', color: 0x9a2224, sleeves: 'long', price: 65 },
  felpa_verde: { name: 'Felpa verde militare', slot: 'shirt', color: 0x4b5a35, sleeves: 'long', price: 65 },
  giacca_pelle: { name: 'Giacca di pelle', slot: 'shirt', color: 0x2a1c16, sleeves: 'long', price: 290 },
  completo_grigio: { name: 'Giacca elegante grigia', slot: 'shirt', color: 0x55585f, sleeves: 'long', price: 490 },
  jeans_blu: { name: 'Jeans blu', slot: 'pants', color: 0x2d3d5c, price: 55 },
  jeans_neri: { name: 'Jeans neri', slot: 'pants', color: 0x1c1d22, price: 59 },
  cargo_beige: { name: 'Pantaloni cargo beige', slot: 'pants', color: 0x9c8a66, price: 49 },
  tuta_grigia: { name: 'Pantaloni della tuta', slot: 'pants', color: 0x6c6f75, price: 39 },
  chino_verde: { name: 'Chino verde oliva', slot: 'pants', color: 0x55593e, price: 69 },
  sneakers_bianche: { name: 'Sneakers bianche', slot: 'shoes', color: 0xf0f0ee, price: 85 },
  sneakers_nere: { name: 'Sneakers nere', slot: 'shoes', color: 0x1a1a1c, price: 85 },
  stivali: { name: 'Stivali in pelle', slot: 'shoes', color: 0x4a2f1c, price: 150 },
  mocassini: { name: 'Mocassini', slot: 'shoes', color: 0x5a3a24, price: 180 },
  berretto_nero: { name: 'Berretto con visiera nero', slot: 'cap', color: 0x18191c, price: 25 },
  berretto_rosso: { name: 'Berretto con visiera rosso', slot: 'cap', color: 0xa11f22, price: 25 },
  berretto_bianco: { name: 'Berretto con visiera bianco', slot: 'cap', color: 0xe9e9e6, price: 25 },
  bracciale_oro: { name: 'Bracciale d\'oro', slot: 'bracelet', color: 0xd6a73a, metal: true, price: 890 },
  bracciale_argento: { name: 'Bracciale d\'argento', slot: 'bracelet', color: 0xc9ced3, metal: true, price: 240 },
  bracciale_pelle: { name: 'Bracciale in pelle', slot: 'bracelet', color: 0x5a3a24, price: 35 },
  anello_oro: { name: 'Anello d\'oro', slot: 'ring', color: 0xd6a73a, metal: true, price: 590 },
  anello_argento: { name: 'Anello d\'argento', slot: 'ring', color: 0xc9ced3, metal: true, price: 129 },
  occhiali_sole: { name: 'Occhiali da sole', slot: 'glasses', color: 0x111111, price: 120 },
};

export const CLOTH_SLOTS = {
  shirt: 'Maglia / giacca', pants: 'Pantaloni', shoes: 'Scarpe', cap: 'Berretto',
  bracelet: 'Bracciale', ring: 'Anello', glasses: 'Occhiali',
};

export const DEFAULT_OUTFIT = {
  shirt: 'tshirt_grigia', pants: 'jeans_blu', shoes: 'sneakers_bianche',
  cap: null, bracelet: null, ring: null, glasses: null,
};

/* ---------- Veicoli (concessionario) ---------- */
export const VEHICLE_MODELS = {
  bici: { name: 'Bicicletta urbana', kind: 'bike', price: 450, colors: [0x2b6cb0, 0x1d1d1f, 0xc53030] },
  mtb: { name: 'Mountain bike', kind: 'bike', price: 1100, colors: [0x2f855a, 0xdd6b20] },
  // Pedalata assistita: motore nel mozzo e batteria sul telaio (più spunto e più veloce, nessuna benzina)
  ebike: { name: 'Bici elettrica', kind: 'bike', style: 'ebike', sound: 'electric', electric: true, price: 1900, colors: [0x1d1d1f, 0xe9e9e6, 0x2c7a7b], spec: { maxSpeed: 9.8, accel: 5.4, mass: 105 } },
  // Monopattini: si guidano in piedi; quello classico si spinge con il piede, quello elettrico arriva a 25 km/h
  monopattino: { name: 'Monopattino', kind: 'kick', sound: 'bike', price: 180, colors: [0xc53030, 0x2b6cb0, 0x1d1d1f] },
  monopattino_el: { name: 'Monopattino elettrico', kind: 'kick', sound: 'electric', electric: true, price: 650, colors: [0x1d1d1f, 0xe9e9e6, 0x3a7d44], spec: { maxSpeed: 6.95, accel: 2.8, mass: 82 } },
  // Prestazioni coerenti con la cilindrata (cc): 50 cc ≈ 45 km/h, 125 cc ≈ 90 km/h
  motorino: { name: 'Motorino 50cc', cc: 50, kind: 'scooter', price: 2700, colors: [0xe9e9e6, 0x9b2c2c, 0x2c5282], spec: { maxSpeed: 12.5, accel: 3.8 } },
  scooter125: { name: 'Scooter 125cc', cc: 125, kind: 'scooter', price: 4500, colors: [0x1a1a1c, 0xb7b7b2], spec: { maxSpeed: 25, accel: 5.2 } },
  // Vespa: carrozzeria dedicata; le "Special" hanno il cambio a 4 marce (manuale con E/Q se attivo nelle Impostazioni)
  vespa_primavera: { name: 'Vespa Primavera 50', cc: 50, kind: 'scooter', style: 'vespa', price: 4300, colors: [0x9ed9c9, 0xf2efe6, 0x7fb7d9, 0xb3122a], spec: { maxSpeed: 12.5, accel: 3.9 } },
  vespa_special: { name: 'Vespa Special 50 a marce', cc: 50, kind: 'scooter', style: 'vespa', gears: 4, price: 5900, colors: [0xf0c84a, 0x2f855a, 0xb3122a, 0xf2efe6], spec: { maxSpeed: 13.5, accel: 4.3 } },
  // 125 cc: circa 90-95 km/h, ripresa da scooter di media cilindrata
  vespa_primavera125: { name: 'Vespa Primavera 125cc', cc: 125, kind: 'scooter', style: 'vespa', price: 5600, colors: [0x7fb7d9, 0xf2efe6, 0xb3122a, 0x1d1d1f, 0x9ed9c9], spec: { maxSpeed: 25.5, accel: 5.4, mass: 125 } },
  vespa_special125: { name: 'Vespa Special 125cc a marce', cc: 125, kind: 'scooter', style: 'vespa', gears: 4, price: 7200, colors: [0x2f855a, 0xf0c84a, 0xb3122a, 0xf2efe6], spec: { maxSpeed: 24.5, accel: 5.8, mass: 120 } },
  moto_naked: { name: 'Moto naked 650', cc: 650, kind: 'moto', price: 9400, colors: [0xc53030, 0x1a1a1c, 0xd69e2e] },
  moto_sport: { name: 'Moto sportiva 1000', cc: 1000, kind: 'moto', style: 'sport', price: 21500, colors: [0x2b6cb0, 0xe9e9e6], spec: { maxSpeed: 52, accel: 12.5 } },
  // Hypersport da pista con compressore: velocità altissima, prezzo da collezione
  ninja_h2r: { name: 'Kawasaki Ninja H2R', cc: 998, kind: 'moto', style: 'hyper', price: 62000, colors: [0x1b1d20, 0x3fbf3f], spec: { maxSpeed: 95, accel: 24, brake: 17, mass: 216, steer: 1.9 } },
  // Quadriciclo 125cc a variatore (patente B1 o B): quattro ruote, niente piega
  quad125: { name: 'Quad 125cc', cc: 125, kind: 'quad', sound: 'scooter', price: 6400, colors: [0xc53030, 0x2f855a, 0x1d1d1f, 0xd69e2e] },
  utilitaria: { name: 'Utilitaria 3 porte', cc: 1200, kind: 'car_small', price: 16900, colors: [0xe9e9e6, 0x9b2c2c, 0x2c7a7b, 0x4a5568] },
  berlina: { name: 'Berlina familiare', cc: 1600, kind: 'car', price: 33500, colors: [0x1a202c, 0x718096, 0x2a4365, 0xe2e8f0] },
  suv: { name: 'SUV 4x4', cc: 2200, kind: 'suv', price: 56000, colors: [0x1a1a1c, 0xe9e9e6, 0x4a5240] },
  sportiva: { name: 'Coupé sportiva', cc: 3800, kind: 'sport', price: 135000, colors: [0xc53030, 0xd69e2e, 0x1a1a1c] },
  // Non in vendita: volanti delle pattuglie
  polizia: { name: 'Volante della Polizia', kind: 'car', price: 0, colors: [0x1465b4], hidden: true },
  carabinieri: { name: 'Gazzella dei Carabinieri', kind: 'suv', price: 0, colors: [0x0c1d40], hidden: true },
  // Autodromo (non in vendita): monoposto e prototipo forniti dalla squadra per prove e Gran Premi.
  // spec: aderenza (damp), piega massima (maxLean) e danni ridotti (damageMul) da mezzo da corsa
  f1: {
    name: 'Monoposto F1', kind: 'sport', style: 'formula', gears: 8, sound: 'formula', price: 0, colors: [0xf0b43c], hidden: true,
    spec: { len: 5.4, wid: 1.95, h: 0.95, mass: 798, maxSpeed: 90, accel: 17, brake: 34, steer: 1.8, damp: 34, wheelR: 0.36, reverseMax: 3, damageMul: 0.35 },
  },
  motogp: {
    name: 'Prototipo MotoGP', cc: 1000, kind: 'moto', style: 'motogp', gears: 6, sound: 'motogp', price: 0, colors: [0xf0b43c], hidden: true,
    spec: { maxSpeed: 85, accel: 15.5, brake: 28, steer: 1.5, damp: 33, mass: 157, maxLean: 1.0, damageMul: 0.35 },
  },
};

/** Casco da gara dato dalla squadra all'Autodromo (non è un oggetto dell'inventario). */
export const RACE_HELMET = { name: 'Casco da gara', type: 'integrale', color: 0xf0b43c, accent: 0x14161a };

/* ---------- Prezzi dei servizi ---------- */
export const SERVICE_PRICES = {
  hospital: 380, // visita e cure complete in ospedale
  faintBill: 650, // ricovero dopo uno svenimento (massimo, secondo i contanti disponibili)
  pizzaDelivery: 18, // margherita intera a domicilio
  candle: 2, // offerta per la candela votiva
  bustedFine: 450, // multa per ogni stella al momento dell'arresto
  unpaidHospitalFine: 900, // multa se non puoi pagare le cure (va in debito)
  zeroAuraPenalty: 1000, // addebito giornaliero con Aura a zero
  fuelPerLiter: 1.89, // benzina al distributore (servito dal benzinaio), al litro
  towCall: 120, // uscita del carro attrezzi chiamato dal telefono (la riparazione si paga a parte in officina)
  plateCar: 60, // targa di un'auto all'Agenzia Assicurativa (pratica compresa)
  plateRide: 35, // targa di moto, scooter e quad
  plateMount: 15, // il meccanico la monta in officina
  seizedRelease: 350, // dissequestro di un veicolo fermato al posto di blocco (ritiro in officina con la patente)
};

/* ---------- Reati e infrazioni ---------- */
export const PENALTIES = {
  theftAura: 10, // qualsiasi furto: veicoli (auto, moto, bici), oggetti, cibo e bevande non pagati
  redLightFine: 100, // passaggio con il semaforo rosso (mai in bici o in monopattino)
  redLightAura: 1, // Aura persa passando con il rosso (oltre alla multa)
  runOverAura: 5, // passante investito con un mezzo a motore
  runOverBikeAura: 2, // passante investito in bici o in monopattino (niente polizia)
  runOverStars: 1, // stelle se un testimone, o la vittima non soccorsa, chiama la polizia
  statuePrayerAura: 3, // Ave Maria davanti alla Madonna o Padre Nostro davanti al Crocifisso (città e chiese)
  statuePrayersPerDay: 2, // per ciascuna delle due statue
  confessionAura: 3, // Atto di dolore al confessionale, una volta al giorno
  cigaretteAura: 2, // ogni pacchetto di sigarette comprato
  graveAura: 5, // fiori e tre «L'eterno riposo» su una tomba di famiglia (genitori, nonni), una volta a settimana per tomba
  animaChristiAura: 2, // «Anima di Cristo» davanti al Cristo Velato (Napoli), una volta al giorno
  blessingAura: 5, // benedizione pasquale della casa, una volta l'anno
  fareEvasionAura: 5, // sul treno senza biglietto (oltre alla multa)
  sundayPrayerAura: 10, // Padre Nostro e Ave Maria in chiesa la domenica
  processionAura: 10, // fine della processione del Venerdì Santo in cattedrale
  substanceAura: 1, // appena bevi alcol o assumi una sostanza (oltre agli effetti su vista e guida)
  offeringAura: 1, // offerta in chiesa o candela votiva (tetto giornaliero in comune: charityAuraMax)
  charityAuraMax: 5, // Aura al giorno dai doni ai senzatetto; altrettanta, a parte, da offerte e candele in chiesa
  atmRobbery: 3000, // contanti presi rompendo un bancomat
  atmRobberyAura: 10,
  // Controllo dei documenti su strada (roadcheck.js): una multa per ogni documento mancante, proporzionata al documento
  noInsuranceAura: 3, // veicolo senza assicurazione (più € 866: NO_INSURANCE_FINE di civicdata.js)
  noPaperFine: 42, // certificato di assicurazione non mostrato, o mezzo ancora nei giorni per assicurarlo
  noLicensePaperFine: 42, // hai la patente giusta, ma non la mostri
  // Infrazioni viste da un agente (roadwatch.js); la velocità va a scaglioni (speedFine)
  parkingFine: 42, parkingFineRide: 25, parkingBadFine: 87, parkingBadRide: 41, // sosta vietata (auto, due ruote) e sosta pericolosa (fines.js)
  noPlateFine: 87, // veicolo senza targa
  overtakeFine: 167, // sorpasso azzardato, contromano
  burnoutFine: 87, // sgommata in strada
  brakeFine: 42, // frenata brusca senza motivo, passaggio bloccato
  distanceFine: 42, // attaccato a chi precede
  lightsFine: 42, // di notte a fari spenti
  oldIdFine: 52, // carta d'identità scaduta
  noIdFine: 105, // carta d'identità non mostrata
  noLicenseFine: 2000, // posto di blocco senza la patente giusta (più sequestro del veicolo e una notte in carcere)
  noLicenseAura: 10,
  checkpointStars: 2, // stelle se non ti fermi al posto di blocco o all'alt di una pattuglia
  fleeFine: 5000, // se ti prendono dopo la fuga: multa…
  fleeDays: 3, // …e giorni di prigione
  marketLieAura: 2, // PassaMano: hai scritto «nessun danno» e il veicolo era rovinato
};

/* ---------- Officina: recupero del veicolo distrutto dopo un incidente con ricovero ---------- */
export const TOW_REPAIR = { min: 1000, max: 3000 };

/* ---------- Taxi giallo: tariffa da € 10 a € 200 in base alla distanza ---------- */
export const TAXI_FARE = { base: 10, perMeter: 0.18, max: 200 };

/* ---------- Salone di bellezza / barbiere ---------- */
export const BARBER = {
  styles: [['short', 'Corto classico'], ['buzz', 'Rasato'], ['curly', 'Ricci'], ['long', 'Lunghi'], ['bun', 'Raccolti (chignon)'], ['bald', 'Calvo a zero']],
  colors: [[0x1b1410, 'Nero'], [0x4a2f1d, 'Castano scuro'], [0x6b4a2b, 'Castano'], [0xa8763e, 'Ramato'], [0xd8b27a, 'Biondo'], [0x9a9a9a, 'Grigio'], [0x7a2a5a, 'Prugna'], [0x2a5aa0, 'Blu elettrico']],
  prices: { cut: 25, color: 45, beard: 15, glasses: 0 },
};

/* ---------- Spacciatori nei vicoli ---------- */
export const DEALER_STOCK = ['erba', 'hashish', 'pillole', 'funghi', 'polvere', 'acido'];

/* ---------- Menù di ristorante e pizzeria ---------- */
export const MENUS = {
  restaurant: {
    title: 'Trattoria del Porto',
    items: [
      { id: 'bruschetta', name: 'Bruschetta al pomodoro', cat: 'Antipasti', price: 8, heal: 6, color: 0xc0392b },
      { id: 'tagliere', name: 'Tagliere di salumi e formaggi', cat: 'Antipasti', price: 18, heal: 12, color: 0xd98880 },
      { id: 'carbonara', name: 'Spaghetti alla carbonara', cat: 'Primi', price: 15, heal: 22, color: 0xf4d03f },
      { id: 'lasagna', name: 'Lasagna al forno', cat: 'Primi', price: 16, heal: 25, color: 0xc0392b },
      { id: 'risotto', name: 'Risotto ai funghi porcini', cat: 'Primi', price: 19, heal: 22, color: 0xd5c4a1 },
      { id: 'bistecca', name: 'Tagliata di manzo', cat: 'Secondi', price: 32, heal: 30, color: 0x7b3f2a },
      { id: 'branzino', name: 'Branzino al forno', cat: 'Secondi', price: 28, heal: 26, color: 0xe5e7e9 },
      { id: 'cotoletta', name: 'Cotoletta con patate', cat: 'Secondi', price: 20, heal: 26, color: 0xd4a017 },
      { id: 'tiramisu', name: 'Tiramisù', cat: 'Dolci', price: 8, heal: 8, color: 0x8b6b4a },
      { id: 'pannacotta', name: 'Panna cotta ai frutti di bosco', cat: 'Dolci', price: 7, heal: 7, color: 0xf5eef8 },
      { id: 'cannolo', name: 'Cannolo siciliano', cat: 'Dolci', price: 6, heal: 6, color: 0xe6c27a },
      { id: 'acqua_tav', name: 'Acqua minerale 75cl', cat: 'Bevande', price: 4, heal: 2, color: 0xaed6f1 },
      { id: 'vino', name: 'Calice di vino rosso', cat: 'Bevande', price: 8, heal: 2, color: 0x7b241c },
      { id: 'bibita', name: 'Bibita in lattina', cat: 'Bevande', price: 4, heal: 2, color: 0xc0392b },
      { id: 'espresso', name: 'Caffè espresso', cat: 'Bevande', price: 2, heal: 1, color: 0x3e2723 },
    ],
  },
  pizzeria: {
    title: 'Pizzeria Vesuvio',
    items: [
      { id: 'frittatina', name: 'Frittatina di pasta', cat: 'Fritti', price: 5, heal: 8, color: 0xd4a017 },
      { id: 'supplì', name: 'Supplì al telefono', cat: 'Fritti', price: 3, heal: 7, color: 0xca6f1e },
      { id: 'margherita', name: 'Pizza Margherita', cat: 'Pizze', price: 9, heal: 24, color: 0xe74c3c },
      { id: 'marinara', name: 'Pizza Marinara', cat: 'Pizze', price: 7, heal: 20, color: 0xc0392b },
      { id: 'diavola', name: 'Pizza Diavola', cat: 'Pizze', price: 11, heal: 26, color: 0xb03a2e },
      { id: 'capricciosa', name: 'Pizza Capricciosa', cat: 'Pizze', price: 12, heal: 28, color: 0xdc7633 },
      { id: 'quattro_formaggi', name: 'Pizza 4 formaggi', cat: 'Pizze', price: 12, heal: 28, color: 0xf7dc6f },
      { id: 'calzone', name: 'Calzone ripieno', cat: 'Pizze', price: 11, heal: 27, color: 0xd68910 },
      { id: 'babà', name: 'Babà al rum', cat: 'Dolci', price: 6, heal: 6, color: 0xb9770e },
      { id: 'sfogliatella', name: 'Sfogliatella riccia', cat: 'Dolci', price: 4, heal: 5, color: 0xf0b27a },
      { id: 'birra', name: 'Birra alla spina', cat: 'Bevande', price: 6, heal: 2, color: 0xf4d03f },
      { id: 'cola', name: 'Cola in bottiglia', cat: 'Bevande', price: 4, heal: 2, color: 0x4a2511 },
      { id: 'acqua_pizz', name: 'Acqua naturale', cat: 'Bevande', price: 3, heal: 2, color: 0xaed6f1 },
    ],
  },
};

/* ---------- Bevande del bar "Paradise" (alcol = punti di ubriachezza) ---------- */
export const DRINKS = [
  { id: 'acqua_bar', name: 'Acqua tonica con limone', cat: 'Analcolici', price: 4, alcohol: 0, color: 'e8f4ff', stamina: 15 },
  { id: 'cola_bar', name: 'Cola con ghiaccio', cat: 'Analcolici', price: 5, alcohol: 0, color: '3a1d0c', stamina: 20 },
  { id: 'succo', name: 'Succo d\'arancia fresco', cat: 'Analcolici', price: 5, alcohol: 0, color: 'ff9a1f', stamina: 15, heal: 3 },
  { id: 'virgin_mojito', name: 'Virgin mojito', cat: 'Analcolici', price: 8, alcohol: 0, color: 'c8f0b0', stamina: 20 },
  { id: 'crodino', name: 'Aperitivo analcolico', cat: 'Analcolici', price: 5, alcohol: 0, color: 'ff6a1f', stamina: 10 },
  { id: 'birra_bar', name: 'Birra media alla spina', cat: 'Alcolici', price: 6, alcohol: 9, color: 'f2c230' },
  { id: 'vino_bar', name: 'Calice di vino rosso', cat: 'Alcolici', price: 8, alcohol: 10, color: '6d0f1c' },
  { id: 'spritz', name: 'Spritz', cat: 'Alcolici', price: 9, alcohol: 11, color: 'ff6a1f' },
  { id: 'mojito', name: 'Mojito', cat: 'Alcolici', price: 11, alcohol: 13, color: 'd9f2c4' },
  { id: 'negroni', name: 'Negroni', cat: 'Alcolici', price: 12, alcohol: 16, color: 'b3122a' },
  { id: 'whisky', name: 'Whisky on the rocks', cat: 'Alcolici', price: 13, alcohol: 18, color: 'c27a1d' },
  { id: 'vodka', name: 'Shot di vodka', cat: 'Alcolici', price: 7, alcohol: 15, color: 'f4f8ff' },
  { id: 'tequila', name: 'Shot di tequila con sale e lime', cat: 'Alcolici', price: 8, alcohol: 15, color: 'f6e7a0' },
];

/* ---------- Assortimento dei negozi ---------- */
export const SHOP_STOCK = {
  market: ['panino', 'pizza_trancio', 'mela', 'barretta', 'acqua', 'caffe', 'pasto_pronto', 'coperta', 'sacco_a_pelo', 'tenda', 'candela'],
  pharmacy: ['cerotti', 'paracetamolo', 'ibuprofene', 'sciroppo', 'vitamine', 'kit_pronto_soccorso'],
  weapons: ['cacciavite', 'torcia', 'motosega', 'coltello', 'mazza', 'pistola', 'fondina'],
  bar: ['caffe', 'acqua', 'panino', 'barretta'],
  helmets: ['casco_integrale', 'casco_adventure', 'casco_cross', 'casco_modulare', 'casco_jet'],
  pastry: ['sfogliatella', 'baba', 'cannolo', 'cornetto', 'zeppola', 'bigne', 'tiramisu', 'pastiera', 'torta_festa'],
  florist: ['margherite', 'crisantemi', 'gigli', 'mazzo_rose'],
  tobacco: ['sigarette', 'acqua', 'barretta', 'candela'],
  // Aeroporto (il market dei prodotti tipici si riempie con marketStock della città: dialogs.shop)
  airtobacco: ['rivista', 'mentine', 'sigarette', 'barretta', 'acqua', 'candela'],
  perfume: ['profumo_fiori', 'profumo_agrumi', 'profumo_legni', 'crema_mani', 'rossetto'],
  cheese: ['mozzarella', 'burrata', 'provola', 'caciocavallo', 'parmigiano'],
};

export const CATEGORY_LABELS = {
  cibo: 'Cibo e bevande', medicinali: 'Medicinali', attrezzi: 'Attrezzi', armi: 'Armi',
  varie: 'Varie', documenti: 'Documenti', vestiti: 'Vestiti e accessori', illegali: 'Sostanze illegali',
};

/* ---------- Tuning nel garage di casa ---------- */
export const TUNING = {
  paints: [0xc53030, 0xe2e8f0, 0x1a1a1c, 0x2b6cb0, 0x2f855a, 0xd69e2e, 0x6b46c1, 0xdd6b20, 0x718096, 0x0f766e, 0xf2c200, 0x7b241c],
  rims: [[null, 'Di serie'], [0xd0d4d8, 'Cromati'], [0x141414, 'Neri opachi'], [0xd6a73a, 'Oro'], [0x9a6b3a, 'Bronzo']],
  neons: [[null, 'Nessuno'], [0x2a7bff, 'Blu'], [0xff2a6d, 'Rosa'], [0x22ff88, 'Verde'], [0xffffff, 'Bianco']],
  // Prezzi base (auto da € 33.500); scalano con il valore del veicolo
  cost: { paint: 900, rims: 750, lowered: 1100, tint: 380, neon: 650, engine1: 2600, engine2: 6400, engine3: 14500, brakes: 1400 },
};

/** Elaborazioni del motore (garage di casa): moltiplicatori di velocità massima e accelerazione. */
export const ENGINE_STAGES = [
  { speed: 1.08, accel: 1.14 }, // stage 1: centralina e filtro
  { speed: 1.17, accel: 1.3 }, // stage 2: scarico e aspirazione
  { speed: 1.3, accel: 1.5 }, // stage 3: turbo/compressore maggiorato, preparazione da pista
];

/* ---------- Negozio di caschi (per moto e motorini) ---------- */
export const HELMETS = {
  casco_integrale: { name: 'Casco integrale', type: 'integrale', price: 320, color: 0x1b1d22, accent: 0xc53030, desc: 'Protezione totale con visiera: il più sicuro in moto.' },
  casco_adventure: { name: 'Casco adventure', type: 'adventure', price: 410, color: 0xe8e4da, accent: 0xdd6b20, desc: 'Frontino e visiera per strada e sterrato.' },
  casco_cross: { name: 'Casco motocross', type: 'cross', price: 260, color: 0x2b6cb0, accent: 0xf2c200, desc: 'Leggero, mentoniera allungata e frontino: da usare con gli occhiali.' },
  casco_modulare: { name: 'Casco modulare', type: 'modulare', price: 380, color: 0x4a5568, accent: 0x9aa0a6, desc: 'Mentoniera apribile: comodo in città.' },
  casco_jet: { name: 'Casco jet', type: 'jet', price: 140, color: 0xf2efe6, accent: 0x2f855a, desc: 'Aperto e leggero: perfetto per scooter e Vespa.' },
};
// I caschi sono oggetti dell'inventario (non si consumano): "Usa in moto" li mette in testa quando guidi
for (const [id, h] of Object.entries(HELMETS)) {
  ITEMS[id] = { name: h.name, cat: 'attrezzi', price: h.price, icon: '⛑️', desc: `${h.desc} Dimezza i danni nelle cadute.`, helmet: h.type };
}

export function itemInfo(id) {
  if (ITEMS[id]) return { id, ...ITEMS[id] };
  if (CLOTHES[id]) return { id, ...CLOTHES[id], cat: 'vestiti', icon: '👕' };
  return { id, name: id, cat: 'varie', price: 0, icon: '📦', desc: '' };
}

/* =====================================================================
   Prezzi secondo il prestigio della città
   ===================================================================== */
/**
 * Tutti i listini sono scritti al livello di Napoli (prestigio 45, priceMult = 1). applyCityPrices(city), chiamata dal
 * costruttore di Game prima di costruire il mondo, li porta al livello della città in cui ti trovi (priceMult di
 * birthdata.js): oggetti e cibo dei negozi, street food, vestiti, caschi, veicoli e consegna, menù di ristorante,
 * pizzeria e bar, servizi (ospedale, pizza a domicilio, candele, benzina, taxi, carro attrezzi), tuning, barbiere e i
 * prezzi registrati dagli altri moduli (registerPrices / onCityPrices). Multe, rapine, premi e paghe restano uguali
 * ovunque. I valori base restano in memoria: a ogni città si ricalcola da zero, senza accumulare arrotondamenti.
 */
export let PRICE_MULT = 1;
const BASE = new Map(); // oggetto → { chiave: valore base }
const REGISTERED = []; // [oggetto, chiavi, arrotondamento] dagli altri moduli
const HOOKS = []; // funzioni (price) => void dagli altri moduli
// Servizi con prezzo variabile; bustedFine, unpaidHospitalFine e zeroAuraPenalty sono multe e non cambiano
const SERVICE_KEYS = ['hospital', 'faintBill', 'pizzaDelivery', 'candle', 'towCall', 'seizedRelease', 'plateCar', 'plateRide', 'plateMount'];

/** Prezzo arrotondato "da listino": euro interi sotto € 100, poi a 5, 50 e 100 euro. */
export function roundPrice(v) {
  if (!(v > 0)) return v;
  if (v < 100) return Math.max(1, Math.round(v));
  if (v < 2000) return Math.round(v / 5) * 5;
  if (v < 20000) return Math.round(v / 50) * 50;
  return Math.round(v / 100) * 100;
}
const cents = (v) => Math.round(v * 100) / 100;
const mills = (v) => Math.round(v * 1000) / 1000;

/** Prezzo base (livello di Napoli) portato alla città in cui ti trovi. */
export const cityPrice = (base) => roundPrice(base * PRICE_MULT);

/** Prezzo base di un listino già adeguato (es. il valore di un veicolo per calcolare il tuning). */
export function basePrice(obj, key = 'price') {
  const b = obj && BASE.get(obj);
  return b && key in b ? b[key] : obj ? obj[key] : 0;
}

function scale(obj, keys, round = roundPrice) {
  if (!obj) return;
  let base = BASE.get(obj);
  if (!base) BASE.set(obj, (base = {}));
  for (const k of keys) {
    if (!(k in base)) {
      if (typeof obj[k] !== 'number') continue;
      base[k] = obj[k];
    }
    obj[k] = round(base[k] * PRICE_MULT);
  }
}

/** Un modulo registra un oggetto con prezzi base (chiavi indicate): si adegua subito e a ogni cambio di città. */
export function registerPrices(obj, keys, round = roundPrice) {
  REGISTERED.push([obj, keys, round]);
  scale(obj, keys, round);
}

/** Un modulo registra una funzione che riceve price(base) per i prezzi che tiene in variabili proprie. */
export function onCityPrices(fn) {
  HOOKS.push(fn);
  fn(cityPrice);
}

/** Porta tutti i listini al livello della città (oggetto città o id). Ritorna il moltiplicatore usato. */
export function applyCityPrices(city) {
  PRICE_MULT = priceMult(city);
  for (const it of Object.values(ITEMS)) scale(it, ['price']);
  for (const c of Object.values(CLOTHES)) scale(c, ['price']);
  for (const h of Object.values(HELMETS)) scale(h, ['price']);
  for (const v of Object.values(VEHICLE_MODELS)) scale(v, ['price']);
  for (const m of Object.values(MENUS)) for (const it of m.items) scale(it, ['price']);
  for (const d of DRINKS) scale(d, ['price']);
  scale(SERVICE_PRICES, SERVICE_KEYS);
  scale(SERVICE_PRICES, ['fuelPerLiter'], mills);
  scale(TAXI_FARE, ['base', 'max']);
  scale(TAXI_FARE, ['perMeter'], cents);
  scale(TOW_REPAIR, ['min', 'max']);
  scale(BARBER.prices, Object.keys(BARBER.prices));
  scale(TUNING.cost, Object.keys(TUNING.cost));
  for (const [obj, keys, round] of REGISTERED) scale(obj, keys, round);
  for (const fn of HOOKS) fn(cityPrice);
  return PRICE_MULT;
}
