// Prodotti tipici di ogni città (market dell'aeroporto): quattro specialità confezionate, cartolina, calamita e miniatura
// del monumento. Solo dati e funzioni pure: gli oggetti si aggiungono a ITEMS in items.js (id tp_<città>_<n>, post_<città>,
// mag_<città>, mini_<città>), i modelli 3D delle confezioni sono in props.js, i bocconi in handfood.js (gd_*).
// I nomi dei prodotti sono nomi propri e restano nella lingua d'origine.
import { CITIES } from './birthdata.js';

/**
 * Tipi di prodotto: price = prezzo base, icon, desc, eat = ricetta del boccone o del bicchiere (handfood.js), pack = modello
 * della confezione (props.js); gift = non si consuma, si porta a casa o si regala.
 */
export const GOOD_KINDS = {
  snack: { price: 4, heal: 6, happy: 2, icon: '🥨', eat: 'gd_snack', pack: 'bag', desc: 'Sacchetto di stuzzichini salati e croccanti' },
  biscotti: { price: 8, heal: 6, happy: 5, icon: '🍪', eat: 'gd_biscotto', pack: 'box', desc: 'Dolcetti da forno in scatola regalo' },
  cioccolato: { price: 9, heal: 5, happy: 6, icon: '🍫', eat: 'gd_ciocco', pack: 'flat', desc: 'Cioccolatini artigianali' },
  torta: { price: 16, heal: 14, happy: 8, icon: '🍰', eat: 'gd_torta', pack: 'cake', desc: 'Dolce della tradizione, confezionato a mano' },
  caramelle: { price: 6, heal: 2, happy: 4, icon: '🍬', eat: 'gd_caramella', pack: 'tin', desc: 'Caramelle e confetti' },
  frutta: { price: 7, heal: 7, stamina: 20, happy: 2, icon: '🌰', eat: 'gd_frutta', pack: 'bag', desc: 'Frutta secca e candita' },
  salume: { price: 13, heal: 14, happy: 2, icon: '🥓', eat: 'gd_salume', pack: 'salami', desc: 'Salume stagionato, tagliato e pronto da mangiare' },
  formaggio: { price: 12, heal: 13, happy: 2, icon: '🧀', eat: 'parmigiano', pack: 'wedge', desc: 'Formaggio stagionato a pasta dura' },
  pesce: { price: 9, heal: 10, happy: 1, icon: '🐟', eat: 'gd_pesce', pack: 'can', desc: 'Conserva di pesce' },
  conserva: { price: 8, icon: '🫙', pack: 'jar', gift: true, desc: 'Vasetto artigianale da portare a casa o regalare' },
  olio: { price: 14, icon: '🫒', pack: 'oil', gift: true, desc: 'Bottiglia da portare a casa o regalare' },
  te: { price: 9, icon: '🍵', pack: 'tin', gift: true, desc: 'Latta da collezione da portare a casa o regalare' },
  caffe: { price: 8, icon: '☕', pack: 'coffee', gift: true, desc: 'Caffè macinato da portare a casa o regalare' },
  pasta: { price: 5, icon: '🍝', pack: 'pasta', gift: true, desc: 'Da cucinare a casa o regalare' },
  spezie: { price: 6, icon: '🧂', pack: 'tin', gift: true, desc: 'Spezie profumate da portare a casa o regalare' },
  vino: { price: 15, heal: 2, happy: 2, alcohol: 12, icon: '🍷', eat: 'vino_bar', pack: 'wine', desc: 'Vino del territorio' },
  liquore: { price: 18, heal: 1, happy: 2, alcohol: 18, icon: '🥃', eat: 'whisky', pack: 'liquor', desc: 'Liquore della tradizione' },
  birra: { price: 5, heal: 2, happy: 2, alcohol: 8, icon: '🍺', eat: 'birra_bar', pack: 'beer', desc: 'Birra locale' },
  bibita: { price: 3, heal: 3, stamina: 25, happy: 1, icon: '🥤', eat: 'soda', pack: 'soda', desc: 'Bevanda rinfrescante' },
};

/** Specialità di ogni città: 'nome|tipo' separati da punto e virgola. */
const GOODS = {
  napoli: 'Taralli sugna e pepe|snack;Limoncello|liquore;Pasta di Gragnano|pasta;Caffè napoletano|caffe',
  parigi: 'Macarons|biscotti;Moutarde à l\'ancienne|conserva;Vin de Bourgogne|vino;Caramels au beurre salé|caramelle',
  tokyo: 'Mochi|biscotti;Matcha|te;Senbei|snack;Sake|liquore',
  newyork: 'New York Cheesecake|torta;Pretzels|snack;Maple Syrup|conserva;Craft Lager|birra',
  losangeles: 'California Dates|frutta;Beef Jerky|salume;Napa Valley Red|vino;Hot Sauce|conserva',
  londra: 'Shortbread|biscotti;Earl Grey Tea|te;Mature Cheddar|formaggio;London Dry Gin|liquore',
  berlino: 'Lebkuchen|biscotti;Süßer Senf|conserva;Berliner Weiße|birra;Mettwurst|salume',
  mosca: 'Prjaniki|biscotti;Ikra|pesce;Ivan Čaj|te;Zefir|caramelle',
  istanbul: 'Lokum|caramelle;Baklava|biscotti;Türk kahvesi|caffe;Baharat|spezie',
  cairo: 'Datteri di Siwa|frutta;Karkadè|te;Basbousa|biscotti;Dukkah|spezie',
  rio: 'Brigadeiro|cioccolato;Café do Brasil|caffe;Castanha-do-pará|frutta;Cachaça|liquore',
  buenosaires: 'Alfajores|biscotti;Dulce de leche|conserva;Yerba mate|te;Malbec|vino',
  cdmx: 'Chocolate de Oaxaca|cioccolato;Mole poblano|conserva;Tequila reposado|liquore;Totopos|snack',
  lagos: 'Chin chin|snack;Kilishi|salume;Yaji|spezie;Zobo|te',
  mumbai: 'Chikki|caramelle;Masala chai|te;Bhujia|snack;Garam masala|spezie',
  seoul: 'Yakgwa|biscotti;Kimchi|conserva;Ginseng tea|te;Gim|snack',
  sydney: 'Macadamia nuts|frutta;Anzac biscuits|biscotti;Bush honey|conserva;Hunter Valley Shiraz|vino',
  johannesburg: 'Biltong|salume;Rooibos|te;Rusks|biscotti;Pinotage|vino',
  torino: 'Gianduiotti|cioccolato;Grissini stirati|snack;Vermut|liquore;Barolo|vino',
  aosta: 'Fontina|formaggio;Tegole valdostane|biscotti;Lard d\'Arnad|salume;Génépy|liquore',
  milano: 'Panettone|torta;Riso Carnaroli|pasta;Zafferano|spezie;Salame Milano|salume',
  trento: 'Speck|salume;Trentingrana|formaggio;Grappa|liquore;Mele essiccate|frutta',
  venezia: 'Baicoli|biscotti;Sarde in saor|pesce;Prosecco|vino;Bussolai|biscotti',
  trieste: 'Caffè triestino|caffe;Presnitz|torta;Terrano|vino;Miele di marasca|conserva',
  genova: 'Pesto genovese|conserva;Canestrelli|biscotti;Olio extravergine ligure|olio;Pandolce|torta',
  bologna: 'Mortadella|salume;Tortellini|pasta;Parmigiano Reggiano|formaggio;Aceto balsamico|olio',
  firenze: 'Cantucci|biscotti;Chianti Classico|vino;Finocchiona|salume;Olio toscano|olio',
  ancona: 'Ciauscolo|salume;Verdicchio|vino;Olive ascolane|snack;Moscioli sott\'olio|pesce',
  perugia: 'Baci al cioccolato|cioccolato;Capocollo umbro|salume;Tartufo nero|conserva;Sagrantino|vino',
  roma: 'Pecorino Romano|formaggio;Guanciale|salume;Mostaccioli|biscotti;Frascati|vino',
  laquila: 'Confetti di Sulmona|caramelle;Zafferano dell\'Aquila|spezie;Montepulciano d\'Abruzzo|vino;Pecorino abruzzese|formaggio',
  campobasso: 'Caciocavallo|formaggio;Ventricina|salume;Tintilia|vino;Cavatelli|pasta',
  bari: 'Taralli pugliesi|snack;Orecchiette|pasta;Olio pugliese|olio;Primitivo|vino',
  potenza: 'Peperoni cruschi|snack;Aglianico del Vulture|vino;Canestrato di Moliterno|formaggio;Lucanica|salume',
  catanzaro: '\'Nduja|salume;Liquirizia di Calabria|caramelle;Bergamotto|conserva;Cirò|vino',
  palermo: 'Pasta di mandorle|biscotti;Pistacchi di Bronte|frutta;Marsala|vino;Cioccolato di Modica|cioccolato',
  cagliari: 'Pane carasau|snack;Bottarga|pesce;Mirto|liquore;Pecorino sardo|formaggio',
  tirana: 'Ballokume|biscotti;Raki rrushi|liquore;Çaj mali|te;Djathë i bardhë|formaggio',
  andorra: 'Donja|salume;Mel de muntanya|conserva;Ratafia|liquore;Formatge d\'ovella|formaggio',
  vienna: 'Sachertorte|torta;Mozartkugeln|cioccolato;Manner-Waffeln|biscotti;Marillenmarmelade|conserva',
  minsk: 'Zefir|caramelle;Zubrovka|liquore;Sušeni|frutta;Bielorusskie tryufeli|cioccolato',
  bruxelles: 'Pralines|cioccolato;Speculoos|biscotti;Bière Trappiste|birra;Cuberdons|caramelle',
  sarajevo: 'Rahat lokum|caramelle;Bosanska kahva|caffe;Suho meso|salume;Tufahija|conserva',
  sofia: 'Rosa damascena lokum|caramelle;Lukanka|salume;Ljutenica|conserva;Mavrud|vino',
  zagabria: 'Licitar|biscotti;Kulen|salume;Bajadera|cioccolato;Šljivovica|liquore',
  nicosia: 'Halloumi|formaggio;Soutzoukos|caramelle;Commandaria|vino;Pasteli|frutta',
  praga: 'Oplatky|biscotti;Becherovka|liquore;Plzeňské pivo|birra;Perník|torta',
  copenaghen: 'Smørkager|biscotti;Lakrids|caramelle;Akvavit|liquore;Sild|pesce',
  tallinn: 'Martsipan|caramelle;Kiluvürts|spezie;Vana Tallinn|liquore;Kama šokolaad|cioccolato',
  helsinki: 'Salmiakki|caramelle;Suklaa|cioccolato;Reindeer jerky|salume;Lakkahillo|conserva',
  atene: 'Olio di Creta|olio;Feta|formaggio;Ouzo|liquore;Kourabiedes|biscotti',
  budapest: 'Paprika|spezie;Szalámi|salume;Tokaji aszú|vino;Dobos torta|torta',
  reykjavik: 'Harðfiskur|pesce;Lakkrís|caramelle;Brennivín|liquore;Skyr caramellato|conserva',
  dublino: 'Soda bread|biscotti;Irish whiskey|liquore;Irish cheddar|formaggio;Stout|birra',
  riga: 'Rīgas balzams|liquore;Šprotes|pesce;Rupjmaize|snack;Laima šokolāde|cioccolato',
  vaduz: 'Alpkäse|formaggio;Birnbrot|torta;Vaduzer Pinot Noir|vino;Bündnerfleisch|salume',
  vilnius: 'Šakotis|torta;Midus|liquore;Gintarinė arbata|te;Skilandis|salume',
  lussemburgo: 'Quetschentaart|torta;Crémant de Luxembourg|vino;Lëtzebuerger Hunneg|conserva;Pralinen|cioccolato',
  lavalletta: 'Qagħaq tal-għasel|biscotti;Ġbejna|formaggio;Kinnie|bibita;Bajtra|liquore',
  chisinau: 'Cabernet de Cricova|vino;Prune cu nucă|frutta;Dulceață de vișine|conserva;Bucuria|cioccolato',
  monaco: 'Fougasse monégasque|biscotti;Olives de Riviera|snack;Orange liqueur|liquore;Fleur de sel|spezie',
  podgorica: 'Njeguški pršut|salume;Njeguški sir|formaggio;Vranac|vino;Pivo iz Nikšića|birra',
  amsterdam: 'Stroopwafels|biscotti;Gouda|formaggio;Drop|caramelle;Jenever|liquore',
  skopje: 'Ajvar|conserva;Tikveš|vino;Alva|caramelle;Strumica nuts|frutta',
  oslo: 'Brunost|formaggio;Kvikk melkesjokolade|cioccolato;Røkt laks|pesce;Moltesyltetøy|conserva',
  varsavia: 'Pierniki|biscotti;Krówki|caramelle;Kabanosy|salume;Wódka żytnia|liquore',
  lisbona: 'Sardinhas em lata|pesce;Pastéis de feijão|biscotti;Vinho do Porto|vino;Ginjinha|liquore',
  bucarest: 'Cozonac|torta;Zacuscă|conserva;Țuică|liquore;Telemea|formaggio',
  sanmarino: 'Torta Tre Monti|torta;Moscato di San Marino|vino;Miele del Titano|conserva;Bustrengo|biscotti',
  belgrado: 'Ajvar domaći|conserva;Šljivovica|liquore;Užička pršuta|salume;Ratluk|caramelle',
  bratislava: 'Bryndza|formaggio;Bratislavské rožky|biscotti;Tokaj|vino;Medovník|torta',
  lubiana: 'Potica|torta;Kranjska klobasa|salume;Piranska sol|spezie;Medica|liquore',
  madrid: 'Jamón ibérico|salume;Turrón|cioccolato;Queso manchego|formaggio;Violetas|caramelle',
  stoccolma: 'Knäckebröd|snack;Pepparkakor|biscotti;Inlagd sill|pesce;Polkagrisar|caramelle',
  berna: 'Berner Lebkuchen|biscotti;Emmentaler|formaggio;Schweizer Schokolade|cioccolato;Kirsch|liquore',
  kiev: 'Kyivskyi tort|torta;Horilka z pertsem|liquore;Med|conserva;Salo|salume',
  pristina: 'Sharr cheese|formaggio;Rahat|caramelle;Rakia|liquore;Ajvar i Kosovës|conserva',
  vaticano: 'Ostie dolci|biscotti;Miele dei monasteri|conserva;Vino santo|vino;Cioccolato dei Trappisti|cioccolato',
};

const parsed = new Map();
/** Prodotti confezionati di una città: [{ id, name, kind }]. */
export function goodsOf(cityId) {
  let list = parsed.get(cityId);
  if (!list) {
    list = (GOODS[cityId] || GOODS.napoli).split(';').map((s, i) => { const [name, kind] = s.split('|'); return { id: `tp_${cityId}_${i}`, name, kind }; });
    parsed.set(cityId, list);
  }
  return list;
}

/** Dato di un oggetto tipico dal suo id: { city, good } oppure { city, sort: 'post'|'mag'|'mini' }; null per gli altri oggetti. */
export function localGood(id) {
  const m = /^(tp|post|mag|mini)_([a-z]+)(?:_(\d))?$/.exec(id || '');
  if (!m || !GOODS[m[2]]) return null;
  if (m[1] === 'tp') { const good = goodsOf(m[2])[+m[3]]; return good ? { city: m[2], good } : null; }
  return { city: m[2], sort: m[1] };
}

/** Oggetti da vendere nel market della città: specialità, poi i ricordi. */
export const marketStock = (cityId) => [...goodsOf(cityId).map((g) => g.id), `mini_${cityId}`, `mag_${cityId}`, `post_${cityId}`];

/** Voci di ITEMS per tutte le città. */
export function localItems() {
  const out = {};
  for (const c of CITIES) {
    if (!GOODS[c.id]) continue;
    for (const g of goodsOf(c.id)) {
      const k = GOOD_KINDS[g.kind];
      out[g.id] = {
        name: g.name, cat: k.gift ? 'varie' : 'cibo', price: k.price, icon: k.icon, local: c.id,
        desc: `${k.desc}. Specialità di ${c.city}.`,
        ...(k.heal ? { heal: k.heal } : {}), ...(k.stamina ? { stamina: k.stamina } : {}), ...(k.happy ? { happy: k.happy } : {}), ...(k.alcohol ? { alcohol: k.alcohol } : {}),
      };
    }
    out[`mini_${c.id}`] = { name: `Miniatura · ${c.city}`, cat: 'varie', price: 24, icon: '🗽', local: c.id, desc: `Modellino in metallo del monumento simbolo di ${c.city}.` };
    out[`mag_${c.id}`] = { name: `Calamita · ${c.city}`, cat: 'varie', price: 6, icon: '🧲', local: c.id, desc: `Ricordo di ${c.city} da attaccare al frigorifero.` };
    out[`post_${c.id}`] = { name: `Cartolina · ${c.city}`, cat: 'varie', price: 2, icon: '🏞️', local: c.id, desc: `Saluti da ${c.city}: un pensiero per chi ti vuole bene.` };
  }
  return out;
}
