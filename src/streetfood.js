// Street food: furgoncini dettagliati nei punti strategici della città (Piazza del Monumento, fuori dallo stadio,
// lungomare delle città sul mare, ingresso dell'autodromo e piazzale della stazione). Ogni furgoncino ha tendalino a
// righe, insegna luminosa, bancone in acciaio, piastra con cappa e fumo, lavagna con i prezzi e un venditore animato.
// Il menù è quello tipico della città (cuoppo e panuozzo a Napoli, crêpes a Parigi, ramen e takoyaki a Tokyo…):
// "Mangia qui" (salute, energia e Felicità subito) oppure "Da asporto" (nell'inventario).
import * as THREE from 'three';
import { makePerson, HumanAnimator } from './characters.js';
import { DetailBatch } from './vehicle.js';
import { ITEMS } from './items.js';
import { audio } from './audio.js';
import { formatMoney } from './birthdata.js';
import { tr } from './i18n.js';

/* ---------- Piatti (diventano oggetti dell'inventario con prefisso sf_) ---------- */
// heal = salute · stamina = energia · happy = Felicità in più · color = colore del cibo in mano e sulla piastra
const DISHES = {
  cuoppo: { name: 'Cuoppo di frittura', icon: '🍤', price: 6, heal: 16, stamina: 10, happy: 4, color: 'd9a441', desc: 'Cono di carta con crocchè, arancini, zeppoline e alghe fritte.' },
  panuozzo: { name: 'Panuozzo salsiccia e friarielli', icon: '🥖', price: 7, heal: 22, happy: 3, color: 'c98a4b', desc: 'Pane di pizza cotto nel forno a legna e farcito.' },
  frittatina: { name: 'Frittatina di pasta', icon: '🍝', price: 3, heal: 10, happy: 2, color: 'e0b04a', desc: 'Bucatini, besciamella e piselli, fritta e croccante.' },
  portafoglio: { name: 'Pizza a portafoglio', icon: '🍕', price: 3, heal: 12, happy: 3, color: 'd8442e', desc: 'Margherita piegata in quattro, da mangiare camminando.' },
  limonata: { name: 'Limonata fresca', icon: '🍋', price: 2, heal: 3, stamina: 25, happy: 1, color: 'f3e36b', desc: 'Limoni spremuti al momento con ghiaccio.' },
  crepe_nutella: { name: 'Crêpe alla Nutella', icon: '🥞', price: 5, heal: 10, happy: 5, color: '7a4a2a', desc: 'Sottile, calda e piegata a ventaglio.' },
  galette: { name: 'Galette prosciutto e formaggio', icon: '🥞', price: 7, heal: 18, happy: 3, color: 'b97a3c', desc: 'Crêpe salata di grano saraceno, con uovo.' },
  croque: { name: 'Croque-monsieur', icon: '🥪', price: 6, heal: 16, happy: 2, color: 'e2b25c', desc: 'Toast gratinato con prosciutto e besciamella.' },
  cafe_creme: { name: 'Café crème', icon: '☕', price: 3, heal: 2, stamina: 30, happy: 1, color: 'c8a27a', desc: 'Espresso lungo con latte montato.' },
  ramen: { name: 'Ramen tonkotsu', icon: '🍜', price: 9, heal: 26, stamina: 10, happy: 4, color: 'e8d2a0', desc: 'Brodo di maiale, noodles, uovo marinato e cipollotto.' },
  takoyaki: { name: 'Takoyaki (6 pezzi)', icon: '🐙', price: 6, heal: 14, happy: 4, color: 'b5733a', desc: 'Polpette di polpo con salsa e katsuobushi.' },
  yakitori: { name: 'Spiedini yakitori', icon: '🍢', price: 5, heal: 12, happy: 2, color: '8a4a26', desc: 'Pollo alla griglia laccato con salsa tare.' },
  taiyaki: { name: 'Taiyaki ai fagioli rossi', icon: '🐟', price: 3, heal: 6, happy: 4, color: 'c88a3e', desc: 'Dolce a forma di pesce, ripieno di anko.' },
  matcha: { name: 'Tè verde matcha', icon: '🍵', price: 2, heal: 2, stamina: 25, happy: 1, color: '8fbf5a', desc: 'Freddo e leggermente amaro.' },
  hotdog: { name: 'Hot dog con senape e cipolle', icon: '🌭', price: 4, heal: 12, happy: 3, color: 'c0502e', desc: 'Il classico dei carretti di strada.' },
  burger: { name: 'Cheeseburger', icon: '🍔', price: 8, heal: 22, happy: 4, color: '8a5a2e', desc: 'Manzo alla piastra, cheddar, insalata e salse.' },
  pretzel: { name: 'Pretzel salato', icon: '🥨', price: 3, heal: 8, happy: 2, color: 'a8642a', desc: 'Caldo, con sale grosso.' },
  fries: { name: 'Patatine fritte', icon: '🍟', price: 3, heal: 8, happy: 3, color: 'f0c34a', desc: 'Croccanti, nel cono di carta.' },
  soda: { name: 'Bibita fresca', icon: '🥤', price: 2, heal: 2, stamina: 20, happy: 1, color: 'b3122a', desc: 'Lattina ghiacciata.' },
  taco: { name: 'Tacos al pastor (3)', icon: '🌮', price: 6, heal: 16, happy: 4, color: 'd08a3a', desc: 'Maiale marinato, ananas, cipolla e coriandolo.' },
  burrito: { name: 'Burrito carne asada', icon: '🌯', price: 9, heal: 26, happy: 3, color: 'd9c49a', desc: 'Manzo, fagioli, riso e salsa piccante.' },
  horchata: { name: 'Horchata', icon: '🥛', price: 3, heal: 3, stamina: 20, happy: 2, color: 'f1e6cf', desc: 'Bevanda di riso e cannella, fresca.' },
  fishchips: { name: 'Fish and chips', icon: '🐟', price: 10, heal: 26, happy: 4, color: 'e0b45a', desc: 'Merluzzo in pastella e patatine, con aceto.' },
  sausage_roll: { name: 'Sausage roll', icon: '🥐', price: 4, heal: 10, happy: 2, color: 'd4a25a', desc: 'Salsiccia avvolta nella pasta sfoglia.' },
  jacket: { name: 'Patata al cartoccio', icon: '🥔', price: 6, heal: 16, happy: 2, color: 'b98a4e', desc: 'Con burro, formaggio e fagioli.' },
  tea: { name: 'Tè con latte', icon: '☕', price: 2, heal: 2, stamina: 20, happy: 1, color: 'c9a27a', desc: 'Tè nero caldo con un goccio di latte.' },
  currywurst: { name: 'Currywurst con patatine', icon: '🌭', price: 6, heal: 18, happy: 4, color: 'b8452a', desc: 'Salsiccia a rondelle con salsa al curry.' },
  doner: { name: 'Döner kebab', icon: '🥙', price: 7, heal: 22, happy: 4, color: 'c99a5a', desc: 'Carne allo spiedo, verdure e salsa allo yogurt.' },
  brezel: { name: 'Brezel', icon: '🥨', price: 2, heal: 7, happy: 2, color: 'a8642a', desc: 'Pane intrecciato con sale grosso.' },
  schorle: { name: 'Apfelschorle', icon: '🧃', price: 2, heal: 2, stamina: 20, happy: 1, color: 'e8c25a', desc: 'Succo di mela e acqua frizzante.' },
  bliny: { name: 'Bliny con panna acida', icon: '🥞', price: 4, heal: 12, happy: 3, color: 'e2b46a', desc: 'Frittelle sottili con smetana.' },
  pirozhki: { name: 'Pirozhki (2)', icon: '🥟', price: 3, heal: 10, happy: 2, color: 'd29a4e', desc: 'Fagottini ripieni di carne o cavolo.' },
  shashlik: { name: 'Shashlik', icon: '🍢', price: 8, heal: 22, happy: 3, color: '8a4a26', desc: 'Spiedini di carne marinata alla brace.' },
  kvas: { name: 'Kvas', icon: '🥤', price: 2, heal: 2, stamina: 20, happy: 1, color: '7a4a1e', desc: 'Bevanda fermentata di pane di segale.' },
  durum: { name: 'Dürüm kebab', icon: '🌯', price: 6, heal: 20, happy: 4, color: 'c99a5a', desc: 'Carne allo spiedo arrotolata nella piadina.' },
  simit: { name: 'Simit al sesamo', icon: '🥯', price: 2, heal: 6, happy: 2, color: 'b5733a', desc: 'Ciambella di pane croccante.' },
  balik: { name: 'Balık ekmek', icon: '🐟', price: 6, heal: 18, happy: 3, color: 'c9b48a', desc: 'Panino con sgombro alla griglia sul Bosforo.' },
  cay: { name: 'Çay (tè turco)', icon: '🍵', price: 1, heal: 1, stamina: 20, happy: 1, color: 'b3341e', desc: 'Nel classico bicchierino a tulipano.' },
  koshari: { name: 'Koshari', icon: '🍲', price: 4, heal: 22, happy: 3, color: 'b8652e', desc: 'Riso, lenticchie, pasta, ceci e cipolla fritta.' },
  falafel: { name: 'Ta\'ameya (falafel)', icon: '🧆', price: 3, heal: 10, happy: 3, color: '6f7a2e', desc: 'Polpette di fave nel pane arabo.' },
  shawarma: { name: 'Shawarma', icon: '🌯', price: 4, heal: 18, happy: 3, color: 'c99a5a', desc: 'Pollo speziato, tahina e sottaceti.' },
  karkade: { name: 'Karkadè', icon: '🌺', price: 2, heal: 2, stamina: 20, happy: 1, color: '9a1e3a', desc: 'Infuso freddo di ibisco.' },
  pastel: { name: 'Pastel de feira', icon: '🥟', price: 3, heal: 12, happy: 3, color: 'e2b45a', desc: 'Sfoglia fritta ripiena di carne o formaggio.' },
  paodequeijo: { name: 'Pão de queijo', icon: '🧀', price: 3, heal: 8, happy: 3, color: 'e8c47a', desc: 'Panini al formaggio, morbidi dentro.' },
  acai: { name: 'Coppa di açaí', icon: '🍇', price: 5, heal: 10, stamina: 20, happy: 4, color: '4a1e4a', desc: 'Con banana e granola.' },
  caldo_cana: { name: 'Succo di canna', icon: '🥤', price: 2, heal: 2, stamina: 25, happy: 1, color: 'c8d27a', desc: 'Canna da zucchero spremuta con lime.' },
  choripan: { name: 'Choripán', icon: '🌭', price: 5, heal: 18, happy: 4, color: 'a8452a', desc: 'Salsiccia alla griglia nel pane con chimichurri.' },
  empanada: { name: 'Empanadas (2)', icon: '🥟', price: 4, heal: 14, happy: 3, color: 'd4a25a', desc: 'Al forno, ripiene di carne.' },
  alfajor: { name: 'Alfajor', icon: '🍪', price: 2, heal: 5, happy: 4, color: '6a3a1e', desc: 'Biscotti con dulce de leche.' },
  mate: { name: 'Mate', icon: '🧉', price: 2, heal: 1, stamina: 30, happy: 1, color: '6f8a2e', desc: 'Infuso di yerba mate nella zucca.' },
  elote: { name: 'Elote (pannocchia)', icon: '🌽', price: 3, heal: 8, happy: 3, color: 'f0d04a', desc: 'Con maionese, formaggio, lime e peperoncino.' },
  quesadilla: { name: 'Quesadilla', icon: '🫓', price: 4, heal: 14, happy: 3, color: 'e8c47a', desc: 'Tortilla con formaggio fuso e funghi.' },
  suya: { name: 'Suya (spiedini piccanti)', icon: '🍢', price: 4, heal: 16, happy: 3, color: '8a3a1e', desc: 'Manzo speziato con arachidi e peperoncino.' },
  jollof: { name: 'Jollof rice', icon: '🍛', price: 5, heal: 22, happy: 4, color: 'c8502a', desc: 'Riso al pomodoro speziato con pollo.' },
  puffpuff: { name: 'Puff-puff', icon: '🍩', price: 2, heal: 6, happy: 4, color: 'c88a3e', desc: 'Frittelle dolci e soffici.' },
  zobo: { name: 'Zobo', icon: '🧃', price: 2, heal: 2, stamina: 20, happy: 1, color: '7a1e3a', desc: 'Bevanda di ibisco con zenzero.' },
  vadapav: { name: 'Vada pav', icon: '🍔', price: 2, heal: 10, happy: 3, color: 'd9a441', desc: 'Polpetta di patate speziate nel panino.' },
  pavbhaji: { name: 'Pav bhaji', icon: '🍛', price: 3, heal: 18, happy: 3, color: 'c8502a', desc: 'Verdure speziate al burro con panini tostati.' },
  panipuri: { name: 'Pani puri', icon: '🥟', price: 2, heal: 6, happy: 4, color: 'e2b45a', desc: 'Sfere croccanti con acqua speziata.' },
  chai: { name: 'Masala chai', icon: '☕', price: 1, heal: 1, stamina: 25, happy: 1, color: 'c89a6a', desc: 'Tè speziato con latte, bollente.' },
  tteokbokki: { name: 'Tteokbokki', icon: '🍡', price: 4, heal: 16, happy: 3, color: 'd8302a', desc: 'Gnocchetti di riso in salsa piccante.' },
  hotteok: { name: 'Hotteok', icon: '🥞', price: 2, heal: 6, happy: 4, color: 'b5733a', desc: 'Frittella ripiena di zucchero e noci.' },
  kimbap: { name: 'Kimbap', icon: '🍙', price: 4, heal: 14, happy: 2, color: '2a3a2a', desc: 'Rotolo di riso e alga con verdure.' },
  corndog: { name: 'Corn dog coreano', icon: '🌭', price: 4, heal: 10, happy: 3, color: 'e0a43a', desc: 'Würstel e mozzarella in pastella croccante.' },
  meatpie: { name: 'Meat pie', icon: '🥧', price: 6, heal: 18, happy: 3, color: 'c88a3e', desc: 'Torta salata di carne con salsa di pomodoro.' },
  snag: { name: 'Sausage sizzle', icon: '🌭', price: 4, heal: 12, happy: 3, color: 'a8452a', desc: 'Salsiccia alla griglia nel pane con cipolle.' },
  lamington: { name: 'Lamington', icon: '🍰', price: 3, heal: 6, happy: 4, color: '6a3a1e', desc: 'Pan di Spagna, cioccolato e cocco.' },
  bunnychow: { name: 'Bunny chow', icon: '🍞', price: 6, heal: 22, happy: 3, color: 'c8702a', desc: 'Pagnotta scavata e riempita di curry.' },
  boerewors: { name: 'Boerewors roll', icon: '🌭', price: 5, heal: 16, happy: 3, color: '8a3a1e', desc: 'Salsiccia a spirale nel panino con salsa.' },
  vetkoek: { name: 'Vetkoek', icon: '🥯', price: 3, heal: 10, happy: 3, color: 'c88a3e', desc: 'Pane fritto ripieno di carne macinata.' },
  rooibos: { name: 'Rooibos freddo', icon: '🧃', price: 2, heal: 2, stamina: 20, happy: 1, color: 'b3541e', desc: 'Tè rosso sudafricano con limone.' },
  // Italia
  focaccia: { name: 'Focaccia', icon: '🫓', price: 3, heal: 12, happy: 3, color: 'e0b45a', desc: 'Alta e soffice, con olio extravergine e sale grosso.' },
  piadina: { name: 'Piadina crudo e squacquerone', icon: '🫓', price: 6, heal: 18, happy: 3, color: 'e8cf9a', desc: 'Calda, piegata a metà, con rucola.' },
  lampredotto: { name: 'Panino col lampredotto', icon: '🥪', price: 5, heal: 20, happy: 3, color: '8a5a3a', desc: 'Trippa bollita nel brodo, salsa verde e un po\' di piccante.' },
  suppli: { name: 'Supplì al telefono', icon: '🍙', price: 2, heal: 9, happy: 3, color: 'd08a3a', desc: 'Riso al sugo con un cuore di mozzarella filante.' },
  maritozzo: { name: 'Maritozzo con la panna', icon: '🥯', price: 3, heal: 7, happy: 5, color: 'f2e6cf', desc: 'Brioche morbida aperta e riempita di panna montata.' },
  arancina: { name: 'Arancina al ragù', icon: '🍙', price: 3, heal: 14, happy: 3, color: 'e0a43a', desc: 'Palla di riso fritta con ragù e piselli.' },
  panelle: { name: 'Pane e panelle', icon: '🥪', price: 3, heal: 14, happy: 3, color: 'e8c86a', desc: 'Frittelle di ceci e crocchè nel pane al sesamo.' },
  cannolo: { name: 'Cannolo siciliano', icon: '🥐', price: 4, heal: 8, happy: 6, color: 'e8d8b0', desc: 'Cialda croccante e ricotta di pecora con canditi.' },
  panzerotto: { name: 'Panzerotto fritto', icon: '🥟', price: 3, heal: 14, happy: 4, color: 'e0a44a', desc: 'Mozzarella e pomodoro in una mezzaluna di pasta fritta.' },
  arrosticini: { name: 'Arrosticini (10)', icon: '🍢', price: 8, heal: 22, happy: 4, color: '8a4a26', desc: 'Spiedini di pecora cotti sulla fornacella.' },
  porchetta: { name: 'Panino con la porchetta', icon: '🥪', price: 6, heal: 22, happy: 3, color: 'c98a5a', desc: 'Maiale arrosto con finocchietto e la crosticina.' },
  tramezzino: { name: 'Tramezzino', icon: '🥪', price: 3, heal: 10, happy: 2, color: 'f0e8d0', desc: 'Pan carré morbido con tonno, uova o prosciutto.' },
  scartosso: { name: 'Scartosso de pesse', icon: '🍤', price: 8, heal: 18, happy: 4, color: 'e0b45a', desc: 'Cono di frittura di calamari, gamberi e pesciolini.' },
  bicerin: { name: 'Bicerin', icon: '☕', price: 4, heal: 4, stamina: 25, happy: 3, color: '5a3a24', desc: 'Caffè, cioccolato fondente e crema di latte a strati.' },
  strudel: { name: 'Strudel di mele', icon: '🥧', price: 4, heal: 9, happy: 5, color: 'd4a25a', desc: 'Pasta sottile ripiena di mele, uvetta e pinoli.' },
  panino_speck: { name: 'Panino con lo speck', icon: '🥪', price: 5, heal: 16, happy: 2, color: 'a8584a', desc: 'Pane di segale, speck affumicato e formaggio di malga.' },
  seadas: { name: 'Seadas al miele', icon: '🥟', price: 5, heal: 10, happy: 5, color: 'e8c47a', desc: 'Fagottino fritto di formaggio con miele amaro.' },
  granita: { name: 'Granita al limone', icon: '🍧', price: 3, heal: 3, stamina: 25, happy: 3, color: 'f3e36b', desc: 'Fresca e granulosa, con la brioche col tuppo.' },
  // Europa
  churros: { name: 'Churros con cioccolata', icon: '🥖', price: 5, heal: 10, happy: 5, color: 'b5733a', desc: 'Bastoncini fritti da intingere nella cioccolata densa.' },
  bocadillo: { name: 'Bocadillo de calamares', icon: '🥖', price: 6, heal: 18, happy: 3, color: 'e0c48a', desc: 'Panino croccante con anelli di calamaro fritti.' },
  pastel_nata: { name: 'Pastel de nata', icon: '🥧', price: 2, heal: 6, happy: 5, color: 'e8b45a', desc: 'Sfoglia croccante con crema all\'uovo bruciacchiata e cannella.' },
  bifana: { name: 'Bifana', icon: '🥪', price: 4, heal: 16, happy: 3, color: 'c98a5a', desc: 'Panino con lonza di maiale marinata nel vino e aglio.' },
  gyros: { name: 'Gyros pita', icon: '🥙', price: 4, heal: 20, happy: 4, color: 'c99a5a', desc: 'Carne allo spiedo, tzatziki, pomodoro e patatine nella pita.' },
  souvlaki: { name: 'Souvlaki (2 spiedini)', icon: '🍢', price: 5, heal: 18, happy: 3, color: '8a4a26', desc: 'Spiedini di maiale alla griglia con limone e origano.' },
  loukoumades: { name: 'Loukoumades', icon: '🍩', price: 3, heal: 6, happy: 5, color: 'd8a24a', desc: 'Frittelline dolci con miele e cannella.' },
  byrek: { name: 'Burek', icon: '🥧', price: 3, heal: 16, happy: 3, color: 'e0b45a', desc: 'Pasta fillo croccante ripiena di carne, formaggio o spinaci.' },
  cevapi: { name: 'Ćevapi', icon: '🌭', price: 6, heal: 22, happy: 4, color: '8a4a26', desc: 'Salsicciotti di carne alla brace nel pane lepinja con cipolla.' },
  ayran: { name: 'Ayran', icon: '🥛', price: 2, heal: 2, stamina: 20, happy: 1, color: 'f2f0e6', desc: 'Yogurt allungato con acqua e un pizzico di sale.' },
  langos: { name: 'Lángos', icon: '🫓', price: 4, heal: 16, happy: 4, color: 'e8c47a', desc: 'Pane fritto con panna acida, formaggio e aglio.' },
  kurtoskalacs: { name: 'Kürtőskalács (trdelník)', icon: '🥐', price: 5, heal: 8, happy: 5, color: 'c88a3e', desc: 'Dolce a camino cotto allo spiedo e ricoperto di zucchero.' },
  gulyas: { name: 'Gulyás', icon: '🍲', price: 6, heal: 24, happy: 3, color: 'a8452a', desc: 'Zuppa di manzo alla paprika con patate.' },
  bratwurst: { name: 'Bratwurst con senape', icon: '🌭', price: 5, heal: 16, happy: 3, color: 'b8653a', desc: 'Salsiccia alla griglia nel panino con senape dolce.' },
  pierogi: { name: 'Pierogi (6)', icon: '🥟', price: 5, heal: 18, happy: 3, color: 'f0e2c0', desc: 'Ravioli ripieni di patate e formaggio con cipolla dorata.' },
  draniki: { name: 'Draniki', icon: '🥔', price: 4, heal: 16, happy: 3, color: 'd8a24a', desc: 'Frittelle di patate con panna acida.' },
  gaufre: { name: 'Gaufre di Liegi', icon: '🧇', price: 4, heal: 8, happy: 5, color: 'd4a25a', desc: 'Cialda calda e caramellata con zucchero perlato.' },
  frites_mayo: { name: 'Frites con maionese', icon: '🍟', price: 4, heal: 12, happy: 4, color: 'f0c34a', desc: 'Patatine fritte due volte, nel cono con la maionese.' },
  stroopwafel: { name: 'Stroopwafel', icon: '🍪', price: 2, heal: 5, happy: 4, color: 'b5733a', desc: 'Due cialde sottili unite da sciroppo caramellato.' },
  haring: { name: 'Haring (aringa)', icon: '🐟', price: 4, heal: 12, happy: 2, color: 'c9c3b0', desc: 'Aringa cruda con cipolla e cetriolini, da mangiare per la coda.' },
  polse: { name: 'Hot dog nordico', icon: '🌭', price: 4, heal: 12, happy: 3, color: 'c0502e', desc: 'Salsiccia con cipolla croccante, remoulade e senape.' },
  kanelbulle: { name: 'Girella alla cannella', icon: '🥐', price: 3, heal: 6, happy: 5, color: 'b5733a', desc: 'Pasta dolce arrotolata con burro, cannella e cardamomo.' },
  karjalanpiirakka: { name: 'Karjalanpiirakka', icon: '🥟', price: 3, heal: 10, happy: 3, color: 'e0c48a', desc: 'Sfoglia di segale ripiena di riso, con burro all\'uovo.' },
  skyr: { name: 'Skyr con mirtilli', icon: '🥣', price: 4, heal: 8, stamina: 15, happy: 3, color: 'f2f0f6', desc: 'Latticino denso e cremoso con frutti di bosco.' },
  mici: { name: 'Mici con senape', icon: '🌭', price: 5, heal: 18, happy: 4, color: '8a4a26', desc: 'Rotolini di carne speziata alla griglia.' },
  pastizzi: { name: 'Pastizzi', icon: '🥐', price: 1, heal: 8, happy: 3, color: 'e0b45a', desc: 'Sfogliatine a rombo con ricotta o piselli.' },
  barbagiuan: { name: 'Barbagiuan', icon: '🥟', price: 4, heal: 10, happy: 3, color: 'd8a24a', desc: 'Ravioli fritti con bietole e ricotta, la specialità monegasca.' },
  raclette: { name: 'Raclette', icon: '🧀', price: 8, heal: 18, happy: 4, color: 'f0d070', desc: 'Formaggio fuso raschiato sulle patate con cetriolini.' },
};

// Ogni piatto è anche un oggetto dell'inventario (asporto): id sf_<piatto>
for (const [id, d] of Object.entries(DISHES)) {
  ITEMS[`sf_${id}`] = { name: d.name, cat: 'cibo', price: d.price, heal: d.heal, stamina: d.stamina, happy: d.happy, icon: d.icon, desc: d.desc, street: true, foodColor: d.color };
}

/** Menù per città: nome del furgoncino, insegna, colore della carrozzeria e piatti. */
export const STREET_FOOD = {
  napoli: { name: 'Friggitoria Ambulante', sign: 'CUOPPO & PANUOZZO', body: 0xc8202a, stripe: '#c8202a', dishes: ['cuoppo', 'panuozzo', 'frittatina', 'portafoglio', 'limonata'] },
  parigi: { name: 'Crêperie Mobile', sign: 'CRÊPES · GALETTES', body: 0x1f3f7a, stripe: '#1f3f7a', dishes: ['crepe_nutella', 'galette', 'croque', 'cafe_creme'] },
  tokyo: { name: 'Yatai di Tokyo', sign: 'RAMEN · TAKOYAKI', body: 0xf2efe6, stripe: '#c8202a', dishes: ['ramen', 'takoyaki', 'yakitori', 'taiyaki', 'matcha'] },
  newyork: { name: 'NYC Street Cart', sign: 'HOT DOGS · BURGERS', body: 0xf2c200, stripe: '#1f4fa0', dishes: ['hotdog', 'burger', 'pretzel', 'fries', 'soda'] },
  losangeles: { name: 'Taco Truck', sign: 'TACOS · BURRITOS', body: 0x16a39a, stripe: '#e8542a', dishes: ['taco', 'burrito', 'burger', 'horchata'] },
  londra: { name: 'The Chippy Van', sign: 'FISH & CHIPS', body: 0x1d4d33, stripe: '#1d4d33', dishes: ['fishchips', 'sausage_roll', 'jacket', 'tea'] },
  berlino: { name: 'Imbisswagen', sign: 'CURRYWURST · DÖNER', body: 0xe8b81e, stripe: '#1d1d1f', dishes: ['currywurst', 'doner', 'brezel', 'schorle'] },
  mosca: { name: 'Bliny Express', sign: 'BLINY · PIROZHKI', body: 0xb3122a, stripe: '#2a4fa0', dishes: ['bliny', 'pirozhki', 'shashlik', 'kvas'] },
  istanbul: { name: 'Kebap Arabası', sign: 'DÖNER · SIMIT', body: 0xc8202a, stripe: '#c8202a', dishes: ['durum', 'simit', 'balik', 'cay'] },
  cairo: { name: 'Koshari Cart', sign: 'KOSHARI · FALAFEL', body: 0xd9a441, stripe: '#1d5f8a', dishes: ['koshari', 'falafel', 'shawarma', 'karkade'] },
  rio: { name: 'Barraca da Praia', sign: 'PASTEL · AÇAÍ', body: 0x1f9a4a, stripe: '#f2c200', dishes: ['pastel', 'paodequeijo', 'acai', 'caldo_cana'] },
  buenosaires: { name: 'Parrilla al Paso', sign: 'CHORIPÁN · EMPANADAS', body: 0x5aa0d8, stripe: '#5aa0d8', dishes: ['choripan', 'empanada', 'alfajor', 'mate'] },
  cdmx: { name: 'Taquería Móvil', sign: 'TACOS · ELOTES', body: 0xe8542a, stripe: '#1f9a4a', dishes: ['taco', 'elote', 'quesadilla', 'horchata'] },
  lagos: { name: 'Suya Spot', sign: 'SUYA · JOLLOF', body: 0x1f8a4a, stripe: '#1f8a4a', dishes: ['suya', 'jollof', 'puffpuff', 'zobo'] },
  mumbai: { name: 'Chaat Corner', sign: 'VADA PAV · CHAI', body: 0xf08a1e, stripe: '#1f8a4a', dishes: ['vadapav', 'pavbhaji', 'panipuri', 'chai'] },
  seoul: { name: 'Pojangmacha', sign: 'TTEOKBOKKI · HOTTEOK', body: 0xd8302a, stripe: '#2a4fa0', dishes: ['tteokbokki', 'hotteok', 'kimbap', 'corndog'] },
  sydney: { name: 'Pie Cart', sign: 'MEAT PIES · SNAGS', body: 0x1f6fb3, stripe: '#f2c200', dishes: ['meatpie', 'snag', 'fishchips', 'lamington'] },
  johannesburg: { name: 'Kota Kitchen', sign: 'BUNNY CHOW · BOEREWORS', body: 0x2a7a3a, stripe: '#f2c200', dishes: ['bunnychow', 'boerewors', 'vetkoek', 'rooibos'] },
  // Capoluoghi di regione italiani
  torino: { name: 'Piola su Ruote', sign: 'BICERIN · PORCHETTA', body: 0x7a1e2e, stripe: '#c9a646', dishes: ['tramezzino', 'porchetta', 'bicerin', 'fries'] },
  aosta: { name: 'Baita Ambulante', sign: 'SPECK · RACLETTE', body: 0x6b3a24, stripe: '#2a5a2a', dishes: ['panino_speck', 'raclette', 'strudel', 'bicerin'] },
  milano: { name: 'Panzerotti Milano', sign: 'PANZEROTTI · TRAMEZZINI', body: 0x1f1f24, stripe: '#c8202a', dishes: ['panzerotto', 'tramezzino', 'fries', 'soda'] },
  trento: { name: 'Malga Mobile', sign: 'SPECK · STRUDEL', body: 0x2a5a2a, stripe: '#c8202a', dishes: ['panino_speck', 'strudel', 'bratwurst', 'schorle'] },
  venezia: { name: 'Bacaro Ambulante', sign: 'SCARTOSSO · TRAMEZZINI', body: 0x7a1e2e, stripe: '#e8c25a', dishes: ['scartosso', 'tramezzino', 'limonata'] },
  trieste: { name: 'Buffet Triestino', sign: 'PORCHETTA · STRUDEL', body: 0x1f3f7a, stripe: '#c8202a', dishes: ['porchetta', 'strudel', 'scartosso', 'cafe_creme'] },
  genova: { name: 'Sciamadda Ambulante', sign: 'FOCACCIA · FRITTURA', body: 0xc8202a, stripe: '#f2f2f2', dishes: ['focaccia', 'scartosso', 'limonata'] },
  bologna: { name: 'Piadineria Felsinea', sign: 'PIADINE · PORCHETTA', body: 0xa21c26, stripe: '#1b2a5b', dishes: ['piadina', 'porchetta', 'limonata'] },
  firenze: { name: 'Trippaio Fiorentino', sign: 'LAMPREDOTTO', body: 0x5b2a86, stripe: '#f2f2f2', dishes: ['lampredotto', 'porchetta', 'limonata'] },
  ancona: { name: 'Chiosco del Passetto', sign: 'PIADINE · FRITTURA', body: 0x1f6fb3, stripe: '#f2f2f2', dishes: ['piadina', 'scartosso', 'limonata'] },
  perugia: { name: 'Porchetteria Umbra', sign: 'PORCHETTA · PIADINE', body: 0x7a3a1e, stripe: '#c8202a', dishes: ['porchetta', 'piadina', 'limonata'] },
  roma: { name: 'Supplì & Co.', sign: 'SUPPLÌ · MARITOZZI', body: 0x8e1f2f, stripe: '#f0bc42', dishes: ['suppli', 'maritozzo', 'porchetta', 'granita'] },
  laquila: { name: 'Arrosticini d\'Abruzzo', sign: 'ARROSTICINI', body: 0x2a5a2a, stripe: '#f2f2f2', dishes: ['arrosticini', 'porchetta', 'limonata'] },
  campobasso: { name: 'Brace Molisana', sign: 'ARROSTICINI · PORCHETTA', body: 0x1f3f8f, stripe: '#c8102e', dishes: ['arrosticini', 'porchetta', 'limonata'] },
  bari: { name: 'Panzerotti Baresi', sign: 'PANZEROTTI · FOCACCIA', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['panzerotto', 'focaccia', 'granita'] },
  potenza: { name: 'Sapori Lucani', sign: 'PANZEROTTI · PORCHETTA', body: 0x1f3f8f, stripe: '#c8102e', dishes: ['panzerotto', 'porchetta', 'limonata'] },
  catanzaro: { name: 'Friggitoria Calabra', sign: 'ARANCINE · PANZEROTTI', body: 0xf2c200, stripe: '#c8102e', dishes: ['arancina', 'panzerotto', 'granita'] },
  palermo: { name: 'Friggitoria Palermitana', sign: 'ARANCINE · PANELLE', body: 0xf4a7c0, stripe: '#1d1d1f', dishes: ['arancina', 'panelle', 'cannolo', 'granita'] },
  cagliari: { name: 'Chiosco del Poetto', sign: 'SEADAS · FRITTURA', body: 0xa81c3a, stripe: '#0b2a5b', dishes: ['seadas', 'scartosso', 'limonata'] },
  // Capitali europee
  tirana: { name: 'Byrektore', sign: 'BYREK · QOFTE', body: 0xc8102e, stripe: '#1d1d1f', dishes: ['byrek', 'cevapi', 'ayran'] },
  andorra: { name: 'Bocateria Pirinenca', sign: 'BOCADILLOS · CHURROS', body: 0x1f3f8f, stripe: '#ffd200', dishes: ['bocadillo', 'churros', 'cafe_creme'] },
  vienna: { name: 'Würstelstand', sign: 'WÜRSTEL · STRUDEL', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['bratwurst', 'strudel', 'langos', 'cafe_creme'] },
  minsk: { name: 'Draniki Bar', sign: 'DRANIKI · PIROZHKI', body: 0xc8102e, stripe: '#0a7a3a', dishes: ['draniki', 'pirozhki', 'kvas'] },
  bruxelles: { name: 'Friterie Bruxelloise', sign: 'FRITES · GAUFRES', body: 0xf2c200, stripe: '#1d1d1f', dishes: ['frites_mayo', 'gaufre', 'cafe_creme'] },
  sarajevo: { name: 'Ćevabdžinica', sign: 'ĆEVAPI · BUREK', body: 0x1f3f8f, stripe: '#f2c200', dishes: ['cevapi', 'byrek', 'ayran'] },
  sofia: { name: 'Banitsa Express', sign: 'BANITSA · KEBAPCHE', body: 0x0a7a3a, stripe: '#c8102e', dishes: ['byrek', 'cevapi', 'ayran'] },
  zagabria: { name: 'Burek na Kotačima', sign: 'BUREK · ĆEVAPI', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['byrek', 'cevapi', 'strudel'] },
  nicosia: { name: 'Souvlaki Cart', sign: 'SOUVLAKI · GYROS', body: 0xf2f2f2, stripe: '#1f4fa3', dishes: ['souvlaki', 'gyros', 'loukoumades'] },
  praga: { name: 'Pouliční Kuchyně', sign: 'TRDELNÍK · KLOBÁSY', body: 0x8a1e2e, stripe: '#f2c200', dishes: ['kurtoskalacs', 'bratwurst', 'gulyas'] },
  copenaghen: { name: 'Pølsevogn', sign: 'PØLSER', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['polse', 'kanelbulle', 'soda'] },
  tallinn: { name: 'Pirukabaar', sign: 'PIRUKAD · KVASS', body: 0x1f4fa3, stripe: '#1d1d1f', dishes: ['pirozhki', 'kanelbulle', 'kvas'] },
  helsinki: { name: 'Grilli Kioski', sign: 'PIIRAKKA · MAKKARA', body: 0xf2f2f2, stripe: '#1f4fa3', dishes: ['karjalanpiirakka', 'polse', 'kanelbulle'] },
  atene: { name: 'Souvlatzidiko', sign: 'GYROS · SOUVLAKI', body: 0x1f6fb3, stripe: '#f2f2f2', dishes: ['gyros', 'souvlaki', 'loukoumades'] },
  budapest: { name: 'Lángos Büfé', sign: 'LÁNGOS · KÜRTŐS', body: 0x0a7a3a, stripe: '#c8102e', dishes: ['langos', 'kurtoskalacs', 'gulyas'] },
  reykjavik: { name: 'Pylsuvagn', sign: 'PYLSUR · SKYR', body: 0x1f4fa3, stripe: '#c8102e', dishes: ['polse', 'skyr', 'kanelbulle'] },
  dublino: { name: 'The Chipper', sign: 'FISH & CHIPS', body: 0x0a7a3a, stripe: '#f26a21', dishes: ['fishchips', 'sausage_roll', 'jacket', 'tea'] },
  riga: { name: 'Pīrāgu Busiņa', sign: 'PĪRĀGI · KVASS', body: 0x8a1e2e, stripe: '#f2f2f2', dishes: ['pirozhki', 'draniki', 'kvas'] },
  vaduz: { name: 'Grill-Stübli', sign: 'BRATWURST · RACLETTE', body: 0x1f3f8f, stripe: '#c8102e', dishes: ['bratwurst', 'raclette', 'schorle'] },
  vilnius: { name: 'Kibinų Namai', sign: 'KIBINAI · BLYNAI', body: 0xf2c200, stripe: '#0a7a3a', dishes: ['draniki', 'pirozhki', 'kvas'] },
  lussemburgo: { name: 'Fritür Lëtzebuerg', sign: 'GRILLWUERSCHT · GAUFRES', body: 0x5bb0e3, stripe: '#c8102e', dishes: ['bratwurst', 'gaufre', 'cafe_creme'] },
  lavalletta: { name: 'Pastizzeria', sign: 'PASTIZZI', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['pastizzi', 'scartosso', 'limonata'] },
  chisinau: { name: 'Plăcintărie', sign: 'MICI · PLĂCINTE', body: 0x1f3f8f, stripe: '#f2c200', dishes: ['mici', 'pirozhki', 'kvas'] },
  monaco: { name: 'Kiosque Monégasque', sign: 'BARBAGIUAN · CRÊPES', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['barbagiuan', 'crepe_nutella', 'cafe_creme'] },
  podgorica: { name: 'Roštilj Kiosk', sign: 'ĆEVAPI · BUREK', body: 0xc8102e, stripe: '#d9b24a', dishes: ['cevapi', 'byrek', 'ayran'] },
  amsterdam: { name: 'Haringhuis', sign: 'HARING · FRIETEN', body: 0xf26a21, stripe: '#1f3f8f', dishes: ['haring', 'frites_mayo', 'stroopwafel'] },
  skopje: { name: 'Burekdžilnica', sign: 'BUREK · KEBAPI', body: 0xc8102e, stripe: '#f2c200', dishes: ['byrek', 'cevapi', 'ayran'] },
  oslo: { name: 'Pølsebu', sign: 'PØLSE I LOMPE', body: 0xc8102e, stripe: '#1f3f8f', dishes: ['polse', 'kanelbulle', 'soda'] },
  varsavia: { name: 'Pierogarnia', sign: 'PIEROGI · KIEŁBASA', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['pierogi', 'bratwurst', 'kvas'] },
  lisbona: { name: 'Bifanaria', sign: 'BIFANAS · PASTÉIS', body: 0xf2c200, stripe: '#1f6fb3', dishes: ['bifana', 'pastel_nata', 'cafe_creme'] },
  bucarest: { name: 'Mici la Grătar', sign: 'MICI · COVRIGI', body: 0x1f3f8f, stripe: '#f2c200', dishes: ['mici', 'pretzel', 'soda'] },
  sanmarino: { name: 'Piadineria del Titano', sign: 'PIADINE', body: 0x6cace4, stripe: '#f2f2f2', dishes: ['piadina', 'porchetta', 'limonata'] },
  belgrado: { name: 'Roštiljnica', sign: 'PLJESKAVICA · BUREK', body: 0xc8102e, stripe: '#1f3f8f', dishes: ['cevapi', 'byrek', 'ayran'] },
  bratislava: { name: 'Lángoš Stánok', sign: 'LÁNGOŠ · TRDELNÍK', body: 0x1f3f8f, stripe: '#c8102e', dishes: ['langos', 'kurtoskalacs', 'bratwurst'] },
  lubiana: { name: 'Klobasarna', sign: 'KRANJSKA · BUREK', body: 0x0a7a3a, stripe: '#f2f2f2', dishes: ['bratwurst', 'byrek', 'strudel'] },
  madrid: { name: 'Bocatería Madrileña', sign: 'BOCADILLOS · CHURROS', body: 0xc8102e, stripe: '#f2c200', dishes: ['bocadillo', 'churros', 'horchata'] },
  stoccolma: { name: 'Korvkiosk', sign: 'KORV · KANELBULLAR', body: 0x1f4fa3, stripe: '#f2c200', dishes: ['polse', 'kanelbulle', 'soda'] },
  berna: { name: 'Grillstand', sign: 'BRATWURST · RACLETTE', body: 0xc8102e, stripe: '#f2f2f2', dishes: ['raclette', 'bratwurst', 'schorle'] },
  kiev: { name: 'Varenychna', sign: 'VARENYKY · DERUNY', body: 0x1f4fa3, stripe: '#ffd200', dishes: ['pierogi', 'draniki', 'kvas'] },
  pristina: { name: 'Byrektore', sign: 'BYREK · QEBAPA', body: 0x1f4fa3, stripe: '#f2c200', dishes: ['byrek', 'cevapi', 'ayran'] },
  vaticano: { name: 'Ristoro dei Pellegrini', sign: 'SUPPLÌ · MARITOZZI', body: 0xf2c200, stripe: '#f2f2f2', dishes: ['suppli', 'maritozzo', 'granita'] },
};
const DEFAULT_MENU = { name: 'Street Food', sign: 'HOT DOGS · BURGERS', body: 0xc8202a, stripe: '#c8202a', dishes: ['hotdog', 'burger', 'fries', 'soda'] };

export function menuForCity(cityId) {
  return STREET_FOOD[cityId] || DEFAULT_MENU;
}

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

/** Texture morbida e rotonda per le particelle di fumo. */
let smokeTex = null;
function smokeTexture() {
  if (smokeTex) return smokeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  smokeTex = new THREE.CanvasTexture(c);
  smokeTex.colorSpace = THREE.SRGBColorSpace;
  smokeTex.userData.sharedAsset = true;
  return smokeTex;
}

/**
 * Furgoncino dello street food in (x, z), con il lato del bancone rivolto verso `facing`
 * (multipli di 90°: i collider statici sono allineati agli assi). Restituisce { spot, update(t) }.
 */
export function buildFoodTruck(world, { x, z, facing = 0, cityId, place = '' }) {
  const menu = menuForCity(cityId);
  const { signTexture, makeCanvas } = world.tools;
  const group = new THREE.Group();
  const gy = world.getHeight(x, z);
  group.position.set(x, gy, z);
  group.rotation.y = facing;
  world.root.add(group);

  /* ---- Materiali ---- */
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: menu.body, roughness: 0.35, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const whiteMat = std(0xf4f2ec, { roughness: 0.45 });
  const steelMat = std(0xc9ced3, { metalness: 0.9, roughness: 0.28 });
  const darkMat = std(0x1d1e22, { roughness: 0.7 });
  const rubberMat = std(0x141414, { roughness: 0.9 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1b2630, roughness: 0.05, metalness: 0.2, ior: 1.5, reflectivity: 0.6 });
  const floorMat = std(0x3a3b3f, { roughness: 0.85 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffd58a, emissiveIntensity: 0.25, roughness: 0.4 });
  world.windowMaterials.push(glowMat); // luci del bancone e lampadine: più intense di notte
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffc45a, emissiveIntensity: 0.25 });
  world.windowMaterials.push(bulbMat);
  const grillGlow = new THREE.MeshStandardMaterial({ color: 0x2a1a12, emissive: 0xff5a1e, emissiveIntensity: 0.9, roughness: 0.6 });

  const batch = new DetailBatch();
  const box = (mat, w, h, d, px, py, pz, rx = 0, ry = 0, rz = 0) => batch.add(mat, new THREE.BoxGeometry(w, h, d), px, py, pz, rx, ry, rz);
  const cyl = (mat, rt, rb, h, seg, px, py, pz, rx = 0, ry = 0, rz = 0) => batch.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), px, py, pz, rx, ry, rz);

  /* ---- Cassone (zona cucina): pareti, pavimento e tetto ---- */
  const X0 = -2.9, X1 = 1.2, FL = 0.75, TOP = 3.05;
  const OX0 = -2.3, OX1 = 0.85, OY0 = 1.6, OY1 = 2.75; // apertura del bancone
  box(bodyMat, X1 - X0, TOP - FL, 0.05, (X0 + X1) / 2, (FL + TOP) / 2, -1.075); // lato strada
  box(bodyMat, 0.05, TOP - FL, 2.2, X0 + 0.025, (FL + TOP) / 2, 0); // retro
  box(bodyMat, X1 - X0, 0.42, 2.2, (X0 + X1) / 2, FL - 0.17, 0); // fascia sotto il pianale
  box(floorMat, X1 - X0 - 0.1, 0.04, 2.1, (X0 + X1) / 2, FL + 0.02, 0);
  box(whiteMat, X1 - X0 + 0.15, 0.1, 2.32, (X0 + X1) / 2 + 0.02, TOP + 0.05, 0); // tetto
  box(whiteMat, X1 - X0 - 0.4, 0.04, 1.9, (X0 + X1) / 2, TOP - 0.05, 0); // controsoffitto
  // Lato bancone con l'apertura (forma con foro)
  const side = new THREE.Shape();
  side.moveTo(X0, FL - 0.38); side.lineTo(X1, FL - 0.38); side.lineTo(X1, TOP); side.lineTo(X0, TOP); side.closePath();
  const hole = new THREE.Path();
  hole.moveTo(OX0, OY0); hole.lineTo(OX0, OY1); hole.lineTo(OX1, OY1); hole.lineTo(OX1, OY0); hole.closePath();
  side.holes.push(hole);
  const sideGeo = new THREE.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: false });
  sideGeo.translate(0, 0, 1.05);
  const sideMesh = new THREE.Mesh(sideGeo, bodyMat);
  sideMesh.castShadow = sideMesh.receiveShadow = true;
  group.add(sideMesh);
  // Fascia decorativa a righe sotto l'apertura
  const stripeC = makeCanvas(256, 32);
  const sg = stripeC.getContext('2d');
  for (let i = 0; i < 16; i++) { sg.fillStyle = i % 2 ? '#f4f2ec' : menu.stripe; sg.fillRect(i * 16, 0, 16, 32); }
  const stripeTex = new THREE.CanvasTexture(stripeC);
  stripeTex.colorSpace = THREE.SRGBColorSpace;
  const band = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 - 0.1, 0.22), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.5 }));
  band.position.set((X0 + X1) / 2, FL + 0.18, 1.102);
  group.add(band);

  /* ---- Cabina di guida (profilo estruso con parabrezza inclinato) ---- */
  const cab = new THREE.Shape();
  cab.moveTo(X1, 0.45);
  cab.lineTo(2.72, 0.45);
  cab.quadraticCurveTo(2.95, 0.45, 2.95, 0.7);
  cab.lineTo(2.95, 1.3);
  cab.quadraticCurveTo(2.95, 1.48, 2.78, 1.52);
  cab.lineTo(2.55, 1.6);
  cab.lineTo(2.18, 2.62);
  cab.quadraticCurveTo(2.08, 2.82, 1.86, 2.82);
  cab.lineTo(X1, 2.82);
  cab.closePath();
  const cabGeo = new THREE.ExtrudeGeometry(cab, { depth: 2.06, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2, curveSegments: 6 });
  cabGeo.translate(0, 0, -1.03);
  const cabMesh = new THREE.Mesh(cabGeo, bodyMat);
  cabMesh.castShadow = cabMesh.receiveShadow = true;
  group.add(cabMesh);
  // Parabrezza e finestrini
  const wsLen = Math.hypot(2.55 - 2.18, 2.62 - 1.6);
  box(glassMat, 0.02, wsLen - 0.12, 1.9, (2.55 + 2.18) / 2 + 0.05, (1.6 + 2.62) / 2, 0, 0, 0, Math.atan2(2.55 - 2.18, 2.62 - 1.6));
  // Finestrini laterali (forma trapezoidale), visibili da entrambi i lati
  glassMat.side = THREE.DoubleSide;
  for (const s of [-1, 1]) {
    const win = new THREE.Shape();
    win.moveTo(1.35, 1.72); win.lineTo(2.42, 1.72); win.lineTo(2.1, 2.58); win.lineTo(1.35, 2.58); win.closePath();
    batch.add(glassMat, new THREE.ShapeGeometry(win), 0, 0, s * 1.095);
  }
  // Griglia, paraurti, fari e specchietti
  box(darkMat, 0.04, 0.42, 1.3, 2.97, 1.0, 0);
  for (let i = 0; i < 4; i++) box(steelMat, 0.05, 0.03, 1.28, 2.99, 0.84 + i * 0.1, 0);
  box(darkMat, 0.18, 0.2, 2.24, 2.98, 0.52, 0);
  box(darkMat, 0.16, 0.2, 2.24, X0 - 0.06, 0.52, 0);
  for (const s of [-1, 1]) {
    cyl(steelMat, 0.11, 0.11, 0.05, 16, 2.97, 1.18, s * 0.82, 0, 0, Math.PI / 2);
    box(darkMat, 0.05, 0.14, 0.08, X0 - 0.02, 1.0, s * 0.95); // fanali posteriori (cornice)
    box(darkMat, 0.06, 0.24, 0.16, 2.2, 1.95, s * 1.2);
    box(darkMat, 0.04, 0.04, 0.16, 2.2, 1.95, s * 1.12);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff0c8, emissiveIntensity: 0.15, roughness: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a0a0a, emissive: 0xff2010, emissiveIntensity: 0.12, roughness: 0.3 });
  for (const s of [-1, 1]) {
    cyl(headMat, 0.095, 0.095, 0.02, 16, 3.0, 1.18, s * 0.82, 0, 0, Math.PI / 2);
    box(tailMat, 0.02, 0.12, 0.06, X0 - 0.05, 1.0, s * 0.95);
  }
  // Ruote con cerchi
  for (const wx of [-1.9, 2.05]) for (const s of [-1, 1]) {
    cyl(rubberMat, 0.37, 0.37, 0.26, 22, wx, 0.37, s * 0.98, Math.PI / 2);
    cyl(steelMat, 0.21, 0.21, 0.27, 14, wx, 0.37, s * 0.98, Math.PI / 2);
    cyl(darkMat, 0.07, 0.07, 0.28, 8, wx, 0.37, s * 0.98, Math.PI / 2);
  }
  // Piedini stabilizzatori (il furgone è in sosta)
  for (const fx of [X0 + 0.3, 0.9]) for (const s of [-1, 1]) cyl(steelMat, 0.04, 0.06, 0.4, 8, fx, 0.2, s * 0.9);

  /* ---- Interno: bancone, piastra con cappa, friggitrice, mensole ---- */
  box(steelMat, OX1 - OX0 + 0.3, 0.04, 0.5, (OX0 + OX1) / 2, OY0 - 0.02, 0.8); // piano del bancone
  box(whiteMat, OX1 - OX0 + 0.3, OY0 - FL - 0.06, 0.46, (OX0 + OX1) / 2, (FL + OY0) / 2 - 0.02, 0.8);
  box(steelMat, OX1 - OX0 + 0.2, 0.04, 0.36, (OX0 + OX1) / 2, OY0 - 0.08, 1.28); // mensola esterna
  for (const bx of [OX0 + 0.1, OX1 - 0.1]) box(steelMat, 0.03, 0.22, 0.3, bx, OY0 - 0.2, 1.22, 0.6, 0, 0);
  // Piastra (lato strada) con fiamma sotto, cappa e camino
  const GX = -1.75, GZ = -0.72;
  box(steelMat, 1.2, 0.85, 0.58, GX, FL + 0.43, GZ);
  box(darkMat, 1.1, 0.04, 0.52, GX, FL + 0.87, GZ);
  box(grillGlow, 1.0, 0.02, 0.04, GX, FL + 0.8, GZ + 0.27);
  box(steelMat, 1.25, 0.4, 0.62, GX, TOP - 0.42, GZ);
  box(steelMat, 0.9, 0.18, 0.5, GX, TOP - 0.15, GZ);
  cyl(steelMat, 0.1, 0.1, 0.62, 12, GX - 0.2, TOP + 0.3, GZ);
  cyl(darkMat, 0.17, 0.17, 0.05, 12, GX - 0.2, TOP + 0.63, GZ);
  // Cibo sulla piastra (colori dei primi piatti del menù)
  const foodMats = menu.dishes.slice(0, 3).map((id) => std(Number(`0x${DISHES[id].color}`), { roughness: 0.65 }));
  for (let i = 0; i < 6; i++) {
    const fm = foodMats[i % foodMats.length];
    if (i % 2) cyl(fm, 0.07, 0.07, 0.035, 12, GX - 0.4 + i * 0.16, FL + 0.91, GZ - 0.08 + (i % 3) * 0.08);
    else batch.add(fm, new THREE.CapsuleGeometry(0.025, 0.14, 3, 8), GX - 0.4 + i * 0.16, FL + 0.915, GZ + 0.1, 0, 0, Math.PI / 2);
  }
  // Friggitrice e mensole con bottiglie e barattoli
  box(steelMat, 0.55, 0.85, 0.55, -0.6, FL + 0.43, -0.75);
  box(std(0xd9a441, { roughness: 0.2, metalness: 0.1 }), 0.4, 0.03, 0.38, -0.6, FL + 0.84, -0.75);
  for (const sy of [2.05, 2.45]) {
    box(steelMat, 1.6, 0.03, 0.22, 0.25, sy, -0.95);
    for (let k = 0; k < 6; k++) cyl(std([0xb3122a, 0xf0c84a, 0x2f855a, 0xe9e9e6, 0x7a4a1e, 0x2b6cb0][k], { roughness: 0.3 }), 0.035, 0.04, 0.2, 8, -0.4 + k * 0.25, sy + 0.115, -0.95);
  }
  // Pannello luminoso sul soffitto e striscia LED sotto il tendalino
  box(glowMat, 2.6, 0.03, 0.5, (OX0 + OX1) / 2, TOP - 0.09, 0.2);
  // Tendalino: sportello alzato (rigido) con telo a righe e mantovana smerlata
  const flapW = OX1 - OX0 + 0.4, flapD = 1.25, tilt = 0.32;
  const hingeY = OY1 + 0.08;
  const flap = new THREE.Group();
  flap.position.set((OX0 + OX1) / 2, hingeY, 1.1);
  flap.rotation.x = tilt;
  group.add(flap);
  const awnC = makeCanvas(256, 128);
  const ag = awnC.getContext('2d');
  for (let i = 0; i < 12; i++) { ag.fillStyle = i % 2 ? '#f6f3ea' : menu.stripe; ag.fillRect(i * (256 / 12), 0, 256 / 12 + 1, 128); }
  const awnTex = new THREE.CanvasTexture(awnC);
  awnTex.colorSpace = THREE.SRGBColorSpace;
  const awnMat = new THREE.MeshStandardMaterial({ map: awnTex, roughness: 0.8, side: THREE.DoubleSide });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(flapW, flapD), awnMat);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 0, flapD / 2);
  top.castShadow = true;
  flap.add(top);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(flapW + 0.04, 0.05, 0.05), bodyMat);
  frame.position.set(0, -0.02, flapD);
  flap.add(frame);
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(flapW - 0.2, 0.02, 0.05), glowMat);
  ledStrip.position.set(0, -0.03, flapD - 0.12);
  flap.add(ledStrip);
  // Mantovana smerlata
  const valC = makeCanvas(256, 64);
  const vg = valC.getContext('2d');
  for (let i = 0; i < 12; i++) {
    vg.fillStyle = i % 2 ? '#f6f3ea' : menu.stripe;
    const x0 = i * (256 / 12), w = 256 / 12 + 1;
    vg.beginPath();
    vg.moveTo(x0, 0); vg.lineTo(x0 + w, 0); vg.lineTo(x0 + w, 34);
    vg.arc(x0 + w / 2, 34, w / 2, 0, Math.PI);
    vg.closePath();
    vg.fill();
  }
  const valTex = new THREE.CanvasTexture(valC);
  valTex.colorSpace = THREE.SRGBColorSpace;
  const valance = new THREE.Mesh(new THREE.PlaneGeometry(flapW, 0.32), new THREE.MeshStandardMaterial({ map: valTex, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.8 }));
  valance.position.set(0, -0.15, flapD + 0.02);
  valance.rotation.x = -tilt; // resta verticale
  flap.add(valance);
  // Lampadine sul bordo del tendalino
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), bulbMat, 9);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 9; i++) {
    m4.makeTranslation(-flapW / 2 + 0.15 + (i / 8) * (flapW - 0.3), -0.08, flapD + 0.06);
    bulbs.setMatrixAt(i, m4);
  }
  flap.add(bulbs);
  // Aste di sostegno dello sportello
  for (const s of [-1, 1]) {
    const len = Math.hypot(flapD * Math.cos(tilt), flapD * Math.sin(tilt) + 0.55);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 6), steelMat);
    const ex = flap.position.z + Math.cos(tilt) * flapD * 0.95;
    const ey = hingeY + Math.sin(tilt) * flapD * 0.95;
    rod.position.set((OX0 + OX1) / 2 + s * (flapW / 2 - 0.08), (ey + OY0) / 2, (ex + 1.12) / 2);
    rod.rotation.x = Math.atan2(ex - 1.12, ey - OY0);
    group.add(rod);
  }

  /* ---- Insegna luminosa sul tetto ---- */
  const signW = 3.4;
  box(darkMat, signW + 0.1, 0.78, 0.12, (X0 + X1) / 2 - 0.1, TOP + 0.5, 0.55);
  cyl(steelMat, 0.03, 0.03, 0.3, 6, (X0 + X1) / 2 - 1.3, TOP + 0.15, 0.55);
  cyl(steelMat, 0.03, 0.03, 0.3, 6, (X0 + X1) / 2 + 1.1, TOP + 0.15, 0.55);
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture(tr(menu.sign), '#fff6d8', 'rgba(20,16,12,0.96)'), toneMapped: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(signW, 0.7), signMat);
  sign.position.set((X0 + X1) / 2 - 0.1, TOP + 0.5, 0.615);
  group.add(sign);
  const bodyRgba = `rgba(${(menu.body >> 16) & 255},${(menu.body >> 8) & 255},${menu.body & 255},0.95)`;
  const nameMat = new THREE.MeshBasicMaterial({ map: signTexture(menu.name, menu.body === 0xf2efe6 || menu.body === 0xf2c200 || menu.body === 0xe8b81e ? '#1d1d1f' : '#ffffff', bodyRgba), toneMapped: false });
  const nameSide = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), nameMat);
  nameSide.position.set((X0 + X1) / 2, 2.25, -1.106);
  nameSide.rotation.y = Math.PI;
  group.add(nameSide);

  /* ---- Lavagna con i prezzi (cavalletto) ---- */
  const boardC = makeCanvas(256, 360);
  const bg = boardC.getContext('2d');
  bg.fillStyle = '#1e2a22'; bg.fillRect(0, 0, 256, 360);
  bg.strokeStyle = '#8a6a3e'; bg.lineWidth = 14; bg.strokeRect(0, 0, 256, 360);
  bg.fillStyle = '#f6efd8'; bg.textAlign = 'center';
  bg.font = '700 26px Oswald, Impact, sans-serif';
  bg.fillText('MENU', 128, 46);
  bg.font = '500 17px Inter, Arial, sans-serif';
  menu.dishes.forEach((id, i) => {
    const d = DISHES[id];
    const y = 92 + i * 52;
    bg.textAlign = 'left';
    let label = tr(d.name);
    while (bg.measureText(label).width > 160 && label.length > 4) label = label.slice(0, -2);
    if (label !== tr(d.name)) label += '…';
    bg.fillText(label, 18, y);
    bg.textAlign = 'right';
    bg.fillStyle = '#ffd27a';
    bg.fillText(formatMoney(ITEMS[`sf_${id}`]?.price ?? d.price), 240, y);
    bg.fillStyle = '#f6efd8';
  });
  const boardTex = new THREE.CanvasTexture(boardC);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Group();
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.88), new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.9 }));
  boardFace.position.set(0, 0.62, 0.06);
  boardFace.rotation.x = -0.14;
  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.92, 0.03), std(0x6b4a2b, { roughness: 0.9 }));
  boardBack.position.set(0, 0.6, -0.06);
  boardBack.rotation.x = 0.14;
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.92, 0.03), std(0x6b4a2b, { roughness: 0.9 }));
  boardFrame.position.set(0, 0.6, 0.04);
  boardFrame.rotation.x = -0.14;
  board.add(boardFrame, boardFace, boardBack);
  board.position.set(1.6, 0, 1.9);
  board.rotation.y = -0.5;
  group.add(board);

  /* ---- Tavolino alto, sgabelli, cestino e bombola ---- */
  const TX = -0.8, TZ = 3.3;
  cyl(steelMat, 0.035, 0.035, 1.05, 8, TX, 0.53, TZ);
  cyl(steelMat, 0.25, 0.28, 0.03, 16, TX, 0.02, TZ);
  cyl(std(0x6b4a2b, { roughness: 0.7 }), 0.38, 0.38, 0.04, 20, TX, 1.07, TZ);
  for (const s of [-1, 1]) {
    cyl(steelMat, 0.025, 0.025, 0.72, 6, TX + s * 0.62, 0.36, TZ);
    cyl(darkMat, 0.17, 0.17, 0.05, 14, TX + s * 0.62, 0.74, TZ);
  }
  cyl(std(0x2f5a3a, { roughness: 0.6 }), 0.24, 0.21, 0.85, 14, 2.4, 0.43, 1.6);
  cyl(darkMat, 0.25, 0.25, 0.04, 14, 2.4, 0.87, 1.6);
  cyl(std(0xc53030, { roughness: 0.4, metalness: 0.3 }), 0.15, 0.15, 0.6, 12, X0 - 0.25, 0.3, 0.6);
  cyl(steelMat, 0.05, 0.05, 0.12, 8, X0 - 0.25, 0.66, 0.6);

  batch.build(group);
  group.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  world.collidables.push(sideMesh, cabMesh);

  /* ---- Collisioni (box allineati agli assi: facing multiplo di 90°) ---- */
  const toWorld = (lx, lz) => {
    const c = Math.cos(facing), s = Math.sin(facing);
    return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
  };
  const quarter = Math.round(facing / (Math.PI / 2)) % 2 !== 0;
  const addBox = (lx, lz, hx, hz, hy = 1.5) => {
    const p = toWorld(lx, lz);
    world.addStaticBox(p.x, gy + hy, p.z, quarter ? hz : hx, hy, quarter ? hx : hz);
  };
  addBox(-0.05, 0, 3.0, 1.12, 1.55);
  addBox(TX, TZ, 0.4, 0.4, 0.55);
  addBox(2.4, 1.6, 0.25, 0.25, 0.45);
  addBox(1.6, 1.9, 0.3, 0.2, 0.5);

  /* ---- Venditore: cucina alla piastra, poi si gira verso i clienti ---- */
  const vendor = makePerson({ sex: Math.random() < 0.5 ? 'm' : 'f', shirt: 0xf4f2ec, pants: 0x2b2b33, shoes: 0x1b1b1d, cap: menu.body, height: 1.72, skin: [0xf3d3b8, 0xd29f78, 0xb7835b, 0x8d5a3b, 0x6b4129][Math.floor(Math.random() * 5)] });
  // Grembiule
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.55, 0.02), std(Number(menu.stripe.replace('#', '0x')), { roughness: 0.9 }));
  apron.position.set(0, 1.0, 0.14);
  vendor.add(apron);
  vendor.position.set(-0.8, FL + 0.04, 0.1);
  vendor.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  group.add(vendor);
  const anim = new HumanAnimator(vendor);

  /* ---- Fumo e profumo dalla piastra: particelle con trasparenza per vertice (una sola draw call) ---- */
  const N = 26;
  const smokePos = new Float32Array(N * 3);
  const smokeCol = new Float32Array(N * 4);
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute('color', new THREE.BufferAttribute(smokeCol, 4));
  const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ size: 0.85, map: smokeTexture(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
  smoke.frustumCulled = false;
  group.add(smoke);
  const chim = { x: GX - 0.2, y: TOP + 0.68, z: GZ };
  const seeds = Array.from({ length: N }, () => Math.random());

  const spotLocal = toWorld((OX0 + OX1) / 2, 2.0);
  const truck = {
    name: menu.name, menu, place, cityId,
    x: spotLocal.x, z: spotLocal.z, facing,
    serveT: 0,
    serve() { this.serveT = 2.2; },
  };
  let lastT = null, cycle = Math.random() * 10;
  truck.update = (t, focus) => {
    const dt = lastT == null ? 0 : Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    // Lontano dal giocatore: niente animazioni (risparmio)
    if (focus && Math.hypot(focus.x - x, focus.z - z) > 140) return;
    cycle += dt;
    truck.serveT = Math.max(0, truck.serveT - dt);
    const cooking = truck.serveT <= 0 && (cycle % 10) < 6;
    const want = cooking ? Math.PI : 0;
    vendor.rotation.y += (want - vendor.rotation.y) * Math.min(1, dt * 4);
    vendor.position.z = cooking ? -0.2 : 0.15;
    anim.update(dt, { speed: 0, state: truck.serveT > 0 ? 'give' : cooking && Math.abs(vendor.rotation.y - Math.PI) < 0.3 ? 'hood' : 'auto', look: cooking ? 0 : Math.sin(t * 0.5) * 0.4 });
    // Fumo: sale dal camino e dalla cappa, si allarga e sfuma (più denso quando si cucina)
    for (let i = 0; i < N; i++) {
      const life = 3.2 + seeds[i] * 1.6;
      const age = ((t + seeds[i] * life) % life);
      const k = age / life;
      smokePos[i * 3] = chim.x + Math.sin(t * 0.7 + i) * 0.12 * k + k * 0.9;
      smokePos[i * 3 + 1] = chim.y + age * 0.6 + k * k * 0.6;
      smokePos[i * 3 + 2] = chim.z + Math.cos(t * 0.5 + i * 1.7) * 0.15 * k + k * 0.35;
      const a = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (cooking ? 0.42 : 0.26);
      const grey = 0.78 + seeds[i] * 0.15;
      smokeCol[i * 4] = grey; smokeCol[i * 4 + 1] = grey; smokeCol[i * 4 + 2] = grey; smokeCol[i * 4 + 3] = Math.max(0, a);
    }
    smokeGeo.attributes.position.needsUpdate = true;
    smokeGeo.attributes.color.needsUpdate = true;
  };
  return truck;
}

/** Piatto del menù con le sue caratteristiche. */
export function dishInfo(id) {
  const d = DISHES[id];
  // Il prezzo è quello dell'oggetto sf_<piatto>, già adeguato al prestigio della città (applyCityPrices in items.js)
  return d ? { id, itemId: `sf_${id}`, ...d, price: ITEMS[`sf_${id}`]?.price ?? d.price } : null;
}

/** Finestra di ordinazione al furgoncino: "Mangia qui" o "Da asporto", pagamento in contanti o con carta. */
export function openFoodTruck(game, truck) {
  const d = game.dialogs;
  const st = game.state;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const render = () => {
    const rows = truck.menu.dishes.map((id) => {
      const it = dishInfo(id);
      const owned = st.count(it.itemId);
      const fx = [`+${it.heal} salute`];
      if (it.stamina) fx.push(`+${it.stamina} energia`);
      if (it.happy) fx.push(`+${it.happy} Felicità`);
      return `<div class="shop-row sf-row">
        <div class="shop-icon">${it.icon}</div>
        <div class="shop-info"><b>${esc(it.name)}</b><span>${esc(it.desc)}</span><span class="sf-fx">${fx.join(' · ')}</span></div>
        <div class="shop-owned">${owned ? `x${owned}` : ''}</div>
        <div class="sf-btns">
          <button class="btn-solid small" data-act="here" data-id="${id}">Mangia qui · ${formatMoney(it.price)}</button>
          <button class="btn-ghost small" data-act="away" data-id="${id}">Da asporto</button>
        </div>
      </div>`;
    }).join('');
    d.show({
      title: `🚚 ${truck.menu.name}`,
      subtitle: `Street food tipico di ${game.city.city}. Il cibo di strada ridà salute ed energia e mette di buon umore.`,
      wide: true,
      body: d.payToggleHtml() + `<div class="shop-list">${rows}</div>`,
      handlers: {
        pay: (x) => { d.payMethod = x.m; render(); },
        here: (x) => buy(x.id, true),
        away: (x) => buy(x.id, false),
      },
    });
  };
  const buy = (id, here) => {
    const it = dishInfo(id);
    if (here && (game.drinking || game.driving)) { game.toast('Finisci prima quello che stai facendo.', 2000); return; }
    if (!st.payWith(it.price, d.payMethod)) {
      game.toast(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.');
      return;
    }
    audio.cash();
    truck.serve();
    st.stats.streetFood = (st.stats.streetFood || 0) + 1;
    if (here) {
      d.close();
      game.startEating({ name: it.name, heal: it.heal, stamina: it.stamina || 0, happy: it.happy || 0, color: it.color });
    } else {
      st.addItem(it.itemId, 1);
      game.toast(`Da asporto: ${it.name} nell'inventario [TAB]`, 2400);
      render();
    }
  };
  render();
}
