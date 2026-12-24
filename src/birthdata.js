// Dati del mondo: città di nascita, contesti familiari e generatore casuale.
import { birthNamePool } from './names.js';

export const CITIES = [
  {
    id: 'napoli', city: 'Napoli', country: 'Italia', code: 'IT', lat: 40.85, lon: 14.27, moneyMult: 0.85, prestige: 45,
    mods: { resistenza: 2, carisma: 6, riflessi: 3 },
    bonus: ['Carisma di strada (+6 Carisma)', 'Rete familiare e di quartiere fortissima'],
    malus: ['Disoccupazione giovanile alta', 'Burocrazia lenta (−15% patrimonio)'],
    palette: [0xe8c9a0, 0xd9a27a, 0xf0dcc0, 0xc98f6b, 0xe3b98f, 0xb9785a],
    names: { m: ['Gennaro', 'Ciro', 'Salvatore', 'Vincenzo', 'Pasquale'], f: ['Carmela', 'Assunta', 'Teresa', 'Rosa', 'Chiara'] },
    surnames: ['Esposito', 'Russo', 'De Luca', 'Coppola', 'Ferrara'],
  },
  {
    id: 'newyork', city: 'New York', country: 'Stati Uniti', code: 'US', lat: 40.71, lon: -74.0, moneyMult: 1.35, prestige: 95,
    mods: { resistenza: 1, carisma: 4, riflessi: 4 },
    bonus: ['Opportunità economiche enormi (+35% patrimonio)', 'Città che non dorme mai'],
    malus: ['Costo della vita altissimo', 'Competizione spietata'],
    palette: [0x9a8f86, 0x7d6f66, 0xb7aca0, 0x8e5a48, 0x5d6670, 0xa7a29c],
    names: { m: ['Jayden', 'Marcus', 'Tyler', 'Daniel', 'Luis'], f: ['Ashley', 'Kayla', 'Maya', 'Brianna', 'Sofia'] },
    surnames: ['Johnson', 'Rivera', 'Williams', 'Brooks', 'Morales'],
  },
  {
    id: 'tokyo', city: 'Tokyo', country: 'Giappone', code: 'JP', lat: 35.68, lon: 139.69, moneyMult: 1.2, prestige: 88,
    mods: { resistenza: 2, carisma: -2, riflessi: 7 },
    bonus: ['Sicurezza e trasporti eccellenti', 'Disciplina e precisione (+7 Riflessi)'],
    malus: ['Pressione sociale e lavorativa', 'Spazi abitativi minuscoli'],
    palette: [0xd4d4d0, 0xb9bcc0, 0xe6e2da, 0x8f959c, 0xc7c0b5, 0x6f757c],
    names: { m: ['Haruto', 'Ren', 'Sota', 'Yuto', 'Kaito'], f: ['Yui', 'Hina', 'Sakura', 'Aoi', 'Mei'] },
    surnames: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe'],
  },
  {
    id: 'rio', city: 'Rio de Janeiro', country: 'Brasile', code: 'BR', lat: -22.91, lon: -43.17, moneyMult: 0.6, prestige: 50,
    mods: { resistenza: 5, carisma: 6, riflessi: 3 },
    bonus: ['Energia e carisma contagiosi (+6 Carisma)', 'Clima e mare tutto l’anno'],
    malus: ['Criminalità diffusa', 'Forti disuguaglianze (−40% patrimonio)'],
    palette: [0xf2d16b, 0xe89a5c, 0x7fc4b8, 0xf0efe6, 0xd46c5a, 0x9bc96f],
    names: { m: ['Gabriel', 'Lucas', 'Matheus', 'Thiago', 'Rafael'], f: ['Ana', 'Beatriz', 'Larissa', 'Júlia', 'Camila'] },
    surnames: ['Silva', 'Santos', 'Oliveira', 'Souza', 'Pereira'],
  },
  {
    id: 'berlino', city: 'Berlino', country: 'Germania', code: 'DE', lat: 52.52, lon: 13.4, moneyMult: 1.15, prestige: 75,
    mods: { resistenza: 3, carisma: 1, riflessi: 2 },
    bonus: ['Welfare solido e istruzione gratuita', 'Scena culturale vivace'],
    malus: ['Inverni lunghi e grigi', 'Affitti in forte crescita'],
    palette: [0xc9c3b8, 0x9d978d, 0xe0dbd0, 0x7a8288, 0xb59f86, 0x8c9a8f],
    names: { m: ['Leon', 'Finn', 'Jonas', 'Elias', 'Emre'], f: ['Mia', 'Lena', 'Hannah', 'Emma', 'Leyla'] },
    surnames: ['Müller', 'Schmidt', 'Weber', 'Wagner', 'Yilmaz'],
  },
  {
    id: 'lagos', city: 'Lagos', country: 'Nigeria', code: 'NG', lat: 6.52, lon: 3.38, moneyMult: 0.4, prestige: 28,
    mods: { resistenza: 8, carisma: 4, riflessi: 2 },
    bonus: ['Spirito imprenditoriale (+4 Carisma)', 'Tempra durissima (+8 Resistenza)'],
    malus: ['Infrastrutture fragili', 'Economia instabile (−60% patrimonio)'],
    palette: [0xe0c49a, 0xc77d4f, 0xd8d0b8, 0x8fae7d, 0xb5a27f, 0x6f8fa6],
    names: { m: ['Chinedu', 'Tunde', 'Emeka', 'Seun', 'Ifeanyi'], f: ['Ngozi', 'Amaka', 'Funmi', 'Chioma', 'Zainab'] },
    surnames: ['Okafor', 'Adeyemi', 'Balogun', 'Eze', 'Bello'],
  },
  {
    id: 'mumbai', city: 'Mumbai', country: 'India', code: 'IN', lat: 19.08, lon: 72.88, moneyMult: 0.45, prestige: 35,
    mods: { resistenza: 6, carisma: 2, riflessi: 4 },
    bonus: ['Capitale del cinema e degli affari', 'Adattabilità estrema'],
    malus: ['Sovraffollamento', 'Divario enorme tra ricchi e poveri'],
    palette: [0xe9d7b6, 0xd6a86b, 0xc2c9b0, 0xe78f6a, 0x9c8a7a, 0xf3e7cf],
    names: { m: ['Arjun', 'Rohan', 'Vikram', 'Aditya', 'Imran'], f: ['Priya', 'Ananya', 'Kavya', 'Sana', 'Isha'] },
    surnames: ['Sharma', 'Patel', 'Iyer', 'Khan', 'Desai'],
  },
  {
    id: 'cdmx', city: 'Città del Messico', country: 'Messico', code: 'MX', lat: 19.43, lon: -99.13, moneyMult: 0.55, prestige: 45,
    mods: { resistenza: 5, carisma: 5, riflessi: 2 },
    bonus: ['Comunità calorosa (+5 Carisma)', 'Cucina e cultura leggendarie'],
    malus: ['Smog e traffico', 'Corruzione diffusa'],
    palette: [0xe7b26a, 0xd56e5c, 0x6fb3c9, 0xf1e3c8, 0xb0c46f, 0xc58fbb],
    names: { m: ['Santiago', 'Diego', 'Emiliano', 'Mateo', 'Alejandro'], f: ['Valentina', 'Ximena', 'Regina', 'Fernanda', 'Lucía'] },
    surnames: ['Hernández', 'García', 'Martínez', 'López', 'Ramírez'],
  },
  {
    id: 'mosca', city: 'Mosca', country: 'Russia', code: 'RU', lat: 55.75, lon: 37.62, moneyMult: 0.75, prestige: 68,
    mods: { resistenza: 8, carisma: -1, riflessi: 2 },
    bonus: ['Resistenza al freddo e alla fatica (+8)', 'Ottime scuole tecniche'],
    malus: ['Inverni estremi', 'Mercato del lavoro chiuso'],
    palette: [0xc4b8a6, 0xa69683, 0xdcd3c3, 0x8b4a3c, 0x7d8a96, 0xbdae8f],
    names: { m: ['Dmitri', 'Ivan', 'Aleksei', 'Mikhail', 'Artem'], f: ['Anastasia', 'Daria', 'Polina', 'Sofia', 'Ksenia'] },
    surnames: ['Ivanov', 'Smirnov', 'Kuznetsov', 'Popov', 'Volkov'],
  },
  {
    id: 'sydney', city: 'Sydney', country: 'Australia', code: 'AU', lat: -33.87, lon: 151.21, moneyMult: 1.2, prestige: 82,
    mods: { resistenza: 4, carisma: 3, riflessi: 3 },
    bonus: ['Qualità della vita altissima', 'Vita all’aria aperta (+4 Resistenza)'],
    malus: ['Lontano da tutto', 'Case carissime'],
    palette: [0xe8dcc7, 0xc9b291, 0xf3efe6, 0x9ab3bf, 0xd29b74, 0xb5c2a0],
    names: { m: ['Jack', 'Oliver', 'Liam', 'Noah', 'Kai'], f: ['Charlotte', 'Olivia', 'Isla', 'Ruby', 'Zoe'] },
    surnames: ['Smith', 'Nguyen', 'Taylor', 'Wilson', 'Kelly'],
  },
  {
    id: 'cairo', city: 'Il Cairo', country: 'Egitto', code: 'EG', lat: 30.04, lon: 31.24, moneyMult: 0.45, prestige: 30,
    mods: { resistenza: 6, carisma: 3, riflessi: 3 },
    bonus: ['Città millenaria e vivissima', 'Abilità nel commercio (+3 Carisma)'],
    malus: ['Caldo e sovraffollamento', 'Salari bassi (−55% patrimonio)'],
    palette: [0xd9c29a, 0xc4a36f, 0xe6d6b4, 0xb08a5b, 0xa39782, 0xd1b48a],
    names: { m: ['Omar', 'Youssef', 'Karim', 'Mostafa', 'Ahmed'], f: ['Nour', 'Salma', 'Yasmin', 'Farida', 'Mariam'] },
    surnames: ['Hassan', 'Mahmoud', 'Fathy', 'Saleh', 'Ibrahim'],
  },
  {
    id: 'londra', city: 'Londra', country: 'Regno Unito', code: 'GB', lat: 51.51, lon: -0.13, moneyMult: 1.3, prestige: 95,
    mods: { resistenza: 2, carisma: 4, riflessi: 3 },
    bonus: ['Hub finanziario mondiale (+30% patrimonio)', 'Multiculturale'],
    malus: ['Affitti proibitivi', 'Pioggia, tanta pioggia'],
    palette: [0xa65a44, 0xc9b9a0, 0x8f8f8a, 0xe1dbcf, 0x6b7680, 0xb38b6d],
    names: { m: ['Harry', 'George', 'Kwame', 'Ollie', 'Rhys'], f: ['Amelia', 'Freya', 'Aisha', 'Poppy', 'Grace'] },
    surnames: ['Smith', 'Jones', 'Patel', 'Evans', 'Clarke'],
  },
  {
    id: 'seoul', city: 'Seul', country: 'Corea del Sud', code: 'KR', lat: 37.57, lon: 126.98, moneyMult: 1.1, prestige: 78,
    mods: { resistenza: 2, carisma: 2, riflessi: 6 },
    bonus: ['Tecnologia ovunque', 'Riflessi da gamer (+6 Riflessi)'],
    malus: ['Competizione scolastica feroce', 'Ritmi di lavoro estenuanti'],
    palette: [0xd8d8d4, 0xb5b8bc, 0xece8df, 0x8c97a3, 0xc9b6a4, 0x737c86],
    names: { m: ['Min-jun', 'Seo-jun', 'Ji-ho', 'Do-yun', 'Ha-joon'], f: ['Seo-yeon', 'Ji-woo', 'Ha-eun', 'Min-seo', 'Yu-na'] },
    surnames: ['Kim', 'Lee', 'Park', 'Choi', 'Jung'],
  },
  {
    id: 'buenosaires', city: 'Buenos Aires', country: 'Argentina', code: 'AR', lat: -34.6, lon: -58.38, moneyMult: 0.55, prestige: 45,
    mods: { resistenza: 4, carisma: 6, riflessi: 3 },
    bonus: ['Passione e talento (+6 Carisma)', 'Università pubblica gratuita'],
    malus: ['Inflazione galoppante (−45% patrimonio)', 'Crisi economiche cicliche'],
    palette: [0xe5d3b3, 0xc79a6b, 0x9fb6c4, 0xf0e8da, 0xb3765a, 0x8fa38a],
    names: { m: ['Bautista', 'Thiago', 'Facundo', 'Joaquín', 'Lautaro'], f: ['Martina', 'Catalina', 'Delfina', 'Abril', 'Lucía'] },
    surnames: ['González', 'Fernández', 'Rodríguez', 'Gómez', 'Romero'],
  },
  {
    id: 'parigi', city: 'Parigi', country: 'Francia', code: 'FR', lat: 48.86, lon: 2.35, moneyMult: 1.15, prestige: 92,
    mods: { resistenza: 1, carisma: 6, riflessi: 2 },
    bonus: ['Stile e fascino (+6 Carisma)', 'Servizi pubblici efficienti'],
    malus: ['Banlieue isolate', 'Costo della vita alto'],
    palette: [0xe9dfcb, 0xd6c6a8, 0xc2b59b, 0x8d99a6, 0xf1ebe0, 0xb7a58a],
    names: { m: ['Lucas', 'Hugo', 'Karim', 'Louis', 'Nathan'], f: ['Léa', 'Chloé', 'Inès', 'Camille', 'Manon'] },
    surnames: ['Martin', 'Bernard', 'Dubois', 'Benali', 'Moreau'],
  },
  {
    id: 'istanbul', city: 'Istanbul', country: 'Turchia', code: 'TR', lat: 41.01, lon: 28.98, moneyMult: 0.6, prestige: 52,
    mods: { resistenza: 4, carisma: 5, riflessi: 3 },
    bonus: ['Ponte tra due continenti', 'Arte del commercio (+5 Carisma)'],
    malus: ['Inflazione alta (−40% patrimonio)', 'Traffico infernale'],
    palette: [0xe4cfae, 0xc98b5f, 0xd9d1c0, 0x8aa1ad, 0xb55f4b, 0xa9b38a],
    names: { m: ['Emir', 'Yusuf', 'Kerem', 'Mert', 'Burak'], f: ['Zeynep', 'Elif', 'Defne', 'Ecrin', 'Ayşe'] },
    surnames: ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik'],
  },
  {
    id: 'losangeles', city: 'Los Angeles', country: 'Stati Uniti', code: 'US', lat: 34.05, lon: -118.24, moneyMult: 1.3, prestige: 90,
    mods: { resistenza: 2, carisma: 5, riflessi: 4 },
    bonus: ['Industria dello spettacolo', 'Sole 300 giorni l’anno'],
    malus: ['Senza auto non sei nessuno', 'Gang e quartieri difficili'],
    palette: [0xf0e2c8, 0xe3b98b, 0xc9d3c5, 0xd98f74, 0xa7b9c7, 0xf5efe3],
    names: { m: ['Carlos', 'Andre', 'Ethan', 'Marcus', 'Diego'], f: ['Jasmine', 'Madison', 'Isabella', 'Destiny', 'Camila'] },
    surnames: ['Garcia', 'Lee', 'Washington', 'Flores', 'Kim'],
  },
  {
    id: 'johannesburg', city: 'Johannesburg', country: 'Sudafrica', code: 'ZA', lat: -26.2, lon: 28.05, moneyMult: 0.5, prestige: 40,
    mods: { resistenza: 7, carisma: 3, riflessi: 4 },
    bonus: ['Città dell’oro e degli affari', 'Sopravvivenza urbana (+7 Resistenza)'],
    malus: ['Criminalità elevata', 'Disuguaglianze storiche (−50% patrimonio)'],
    palette: [0xd8c3a0, 0xb98b5e, 0xcfd2c4, 0x8f7c66, 0xa6b59a, 0xe6dcc6],
    names: { m: ['Thabo', 'Sipho', 'Lwazi', 'Pieter', 'Kagiso'], f: ['Lerato', 'Naledi', 'Thandi', 'Zanele', 'Anika'] },
    surnames: ['Nkosi', 'Dlamini', 'Mokoena', 'Botha', 'Khumalo'],
  },
];

/**
 * Capoluoghi di regione italiani e capitali europee (stessa forma delle città qui sopra).
 * prestige (0-100): quanto è cara e ambita la città; alza o abbassa i prezzi di veicoli, negozi, albergo, cibo e
 * servizi (vedi priceMult). nick: soprannomi da strada nella lingua del posto (dove names.js non ha un pool nazionale).
 */
const C = (id, city, country, code, lat, lon, moneyMult, prestige, [resistenza, carisma, riflessi], bonus, malus, palette, m, f, surnames, nick = null) => ({
  id, city, country, code, lat, lon, moneyMult, prestige, mods: { resistenza, carisma, riflessi }, bonus, malus, palette, names: { m, f }, surnames, ...(nick ? { nick } : {}),
});
CITIES.push(
  // ---- Capoluoghi di regione italiani ----
  C('torino', 'Torino', 'Italia', 'IT', 45.07, 7.69, 1.0, 58, [3, 1, 4], ['Design, moda e industria', 'Riflessi da metropoli (+4 Riflessi)'], ['Nebbia e inverni freddi', 'Industria pesante e inquinamento'],
    [0xd9c7a7, 0xc29a6b, 0xe8dcc4, 0xa8876a, 0xcdb48e, 0x8f7a64], ['Luca', 'Andrea', 'Matteo', 'Stefano', 'Davide'], ['Giulia', 'Chiara', 'Federica', 'Elena', 'Silvia'], ['Ferrero', 'Bianco', 'Gallo', 'Bertola', 'Rosso']),
  C('aosta', 'Aosta', 'Italia', 'IT', 45.74, 7.32, 1.05, 55, [7, -1, 2], ['Natura e montagne a due passi', 'Tempra montanara (+7 Resistenza)'], ['Città piccola: poche occasioni', 'Inverni lunghi e bui'],
    [0xcfc6b4, 0xa89b86, 0xe4ddcf, 0x8c7f6d, 0xb9ad98, 0x6f675c], ['Corrado', 'Ivo', 'Fabrizio', 'Paolo', 'Marco'], ['Elisa', 'Monica', 'Nadia', 'Ivana', 'Sara'], ['Perrin', 'Bionaz', 'Cerise', 'Jaccod', 'Charrère']),
  C('milano', 'Milano', 'Italia', 'IT', 45.46, 9.19, 1.25, 82, [1, 3, 5], ['Ricchezza e opportunità (+25% patrimonio)', 'Design, moda e industria'], ['Affitti alle stelle', 'Traffico e smog'],
    [0xd8cfc0, 0xb8a58c, 0xe6dfd2, 0x9b8b7a, 0xc9a66b, 0x7f8890], ['Alessandro', 'Lorenzo', 'Riccardo', 'Filippo', 'Tommaso'], ['Beatrice', 'Ludovica', 'Camilla', 'Alice', 'Martina'], ['Colombo', 'Brambilla', 'Fumagalli', 'Galli', 'Mauri']),
  C('trento', 'Trento', 'Italia', 'IT', 46.07, 11.12, 1.15, 60, [6, 0, 3], ['Qualità della vita altissima', 'Natura e montagne a due passi'], ['Lontano dai grandi centri', 'Inverni lunghi e bui'],
    [0xe3d6bf, 0xc9a77c, 0xf0e6d4, 0xb08d6a, 0xd8c2a0, 0x8a7a66], ['Mattia', 'Simone', 'Nicola', 'Michele', 'Giacomo'], ['Sara', 'Valentina', 'Anna', 'Elisa', 'Giorgia'], ['Pedrotti', 'Zanella', 'Dallapiccola', 'Moser', 'Tomasi']),
  C('venezia', 'Venezia', 'Italia', 'IT', 45.44, 12.33, 1.05, 85, [2, 5, 3], ['Arte e storia a ogni angolo', 'Mare e porto: aria di libertà'], ['Turismo di massa', 'Acqua alta e umidità'],
    [0xe8b49a, 0xd98c6a, 0xf2dcc4, 0xc46b4e, 0xe9cfa8, 0xa8574a], ['Nicolò', 'Marco', 'Alvise', 'Giacomo', 'Riccardo'], ['Elena', 'Giorgia', 'Anna', 'Irene', 'Linda'], ['Vianello', 'Scarpa', 'Zennaro', 'Boscolo', 'Tagliapietra']),
  C('trieste', 'Trieste', 'Italia', 'IT', 45.65, 13.78, 1.0, 55, [4, 2, 3], ['Lingue e culture che si incontrano', 'Mare e porto: aria di libertà'], ['Bora fortissima d\'inverno', 'Lontano dai grandi centri'],
    [0xe2d8c4, 0xc8b89c, 0xf0e9dc, 0xa99a82, 0xd5c3a3, 0x8a8478], ['Igor', 'Stefano', 'Fabio', 'Paolo', 'Marco'], ['Erika', 'Tamara', 'Barbara', 'Martina', 'Nives'], ['Pertot', 'Zuliani', 'Gherbaz', 'Sossi', 'Visintin']),
  C('genova', 'Genova', 'Italia', 'IT', 44.41, 8.93, 0.95, 55, [4, 2, 3], ['Mare e porto: aria di libertà', 'Cucina tra le migliori al mondo'], ['Emigrazione dei giovani', 'Traffico e smog'],
    [0xe9b98c, 0xd99a6c, 0xf2d6b0, 0xc77f5a, 0xe5c79b, 0x9b6b52], ['Giacomo', 'Lorenzo', 'Edoardo', 'Andrea', 'Pietro'], ['Francesca', 'Benedetta', 'Sofia', 'Chiara', 'Marta'], ['Parodi', 'Ferrari', 'Repetto', 'Canepa', 'Bruzzone']),
  C('bologna', 'Bologna', 'Italia', 'IT', 44.49, 11.34, 1.1, 62, [2, 5, 3], ['Città universitaria vivace', 'Cucina tra le migliori al mondo'], ['Affitti alle stelle', 'Estati torride'],
    [0xc96a45, 0xb5553a, 0xd98c66, 0xa04a34, 0xe0a27c, 0x8a3f2e], ['Filippo', 'Matteo', 'Luca', 'Enrico', 'Gianluca'], ['Giulia', 'Silvia', 'Elisa', 'Alessia', 'Roberta'], ['Bernardi', 'Zanotti', 'Montanari', 'Gualandi', 'Venturi']),
  C('firenze', 'Firenze', 'Italia', 'IT', 43.77, 11.26, 1.05, 80, [1, 5, 3], ['Arte e storia a ogni angolo', 'Cucina tra le migliori al mondo'], ['Turismo di massa', 'Affitti alle stelle'],
    [0xe8d5b0, 0xd2b48a, 0xf1e6cf, 0xb9976b, 0xc78d5c, 0x8f7a5e], ['Duccio', 'Lapo', 'Niccolò', 'Tommaso', 'Leonardo'], ['Ginevra', 'Matilde', 'Costanza', 'Bianca', 'Margherita'], ['Bartolini', 'Innocenti', 'Cecchi', 'Bencini', 'Del Bene']),
  C('ancona', 'Ancona', 'Italia', 'IT', 43.62, 13.52, 0.95, 48, [4, 2, 3], ['Mare e porto: aria di libertà', 'Comunità unita e accogliente'], ['Terremoti e ricostruzione', 'Città piccola: poche occasioni'],
    [0xe6d3b3, 0xcfb08a, 0xf0e4cc, 0xb4936c, 0xd9bf98, 0x8f7b62], ['Simone', 'Mattia', 'Riccardo', 'Federico', 'Luca'], ['Sara', 'Giada', 'Ilaria', 'Michela', 'Laura'], ['Pierini', 'Santoni', 'Pieroni', 'Cardinali', 'Gabrielli']),
  C('perugia', 'Perugia', 'Italia', 'IT', 43.11, 12.39, 0.9, 50, [4, 3, 2], ['Città universitaria vivace', 'Arte e storia a ogni angolo'], ['Lontano dai grandi centri', 'Terremoti e ricostruzione'],
    [0xd8c3a0, 0xc2a57e, 0xe6d8bf, 0xa88d6a, 0xcdb48e, 0x8c7a62], ['Francesco', 'Lorenzo', 'Edoardo', 'Mirko', 'Luca'], ['Benedetta', 'Chiara', 'Sofia', 'Giulia', 'Elena'], ['Mariotti', 'Bartolucci', 'Brunelli', 'Ricci', 'Fiorucci']),
  C('roma', 'Roma', 'Italia', 'IT', 41.9, 12.5, 1.05, 80, [2, 6, 3], ['Arte e storia a ogni angolo', 'Calore umano contagioso (+6 Carisma)'], ['Traffico e smog', 'Turismo di massa'],
    [0xe0a96d, 0xd18c52, 0xf0cf9e, 0xc0763f, 0xe8c08a, 0xa5613a], ['Valerio', 'Daniele', 'Fabrizio', 'Emanuele', 'Tiziano'], ['Valentina', 'Ilaria', 'Flavia', 'Roberta', 'Federica'], ['Proietti', 'Mancini', 'De Angelis', 'Ferri', 'Marchetti']),
  C('laquila', 'L\'Aquila', 'Italia', 'IT', 42.35, 13.4, 0.85, 42, [6, 2, 2], ['Natura e montagne a due passi', 'Tempra montanara (+6 Resistenza)'], ['Terremoti e ricostruzione', 'Emigrazione dei giovani'],
    [0xe4dccb, 0xcbbd9f, 0xf0ebe0, 0xb2a283, 0xd6c8ab, 0x958a73], ['Massimo', 'Antonio', 'Domenico', 'Luca', 'Pierpaolo'], ['Annalisa', 'Daniela', 'Paola', 'Marianna', 'Rossella'], ['Di Giacomo', 'Ciuffini', 'De Santis', 'Di Marco', 'Colaiuda']),
  C('campobasso', 'Campobasso', 'Italia', 'IT', 41.56, 14.66, 0.78, 36, [5, 2, 1], ['Comunità unita e accogliente', 'Costo della vita basso'], ['Emigrazione dei giovani', 'Stipendi bassi (−22% patrimonio)'],
    [0xdccdb2, 0xc4ad88, 0xe9dfcb, 0xa8916d, 0xcfbb97, 0x8a7a60], ['Michele', 'Nicola', 'Giuseppe', 'Antonio', 'Pasquale'], ['Maria', 'Angela', 'Michela', 'Rosaria', 'Carmela'], ['Di Iorio', 'Di Lisa', 'Mastropietro', 'Iacovino', 'Petrella']),
  C('bari', 'Bari', 'Italia', 'IT', 41.12, 16.87, 0.85, 46, [3, 6, 3], ['Calore umano contagioso (+6 Carisma)', 'Mare e porto: aria di libertà'], ['Disoccupazione giovanile alta', 'Burocrazia lenta (−15% patrimonio)'],
    [0xefe4cf, 0xd9c7a4, 0xf6efe0, 0xc4ad85, 0xe5d3b0, 0xa8946f], ['Nicola', 'Vito', 'Michele', 'Giuseppe', 'Domenico'], ['Anna', 'Angela', 'Mariangela', 'Rosanna', 'Grazia'], ['Lorusso', 'Lopez', 'Laterza', 'Caputo', 'Ranieri']),
  C('potenza', 'Potenza', 'Italia', 'IT', 40.64, 15.8, 0.78, 36, [6, 1, 2], ['Natura incontaminata', 'Tempra montanara (+6 Resistenza)'], ['Emigrazione dei giovani', 'Stipendi bassi (−22% patrimonio)'],
    [0xd9ccb3, 0xbfae8e, 0xe7decc, 0xa69675, 0xcbbd9e, 0x887b63], ['Rocco', 'Vito', 'Donato', 'Canio', 'Antonio'], ['Maria', 'Rosa', 'Teresa', 'Angela', 'Filomena'], ['Summa', 'Pace', 'Laurenzana', 'Romaniello', 'Colangelo']),
  C('catanzaro', 'Catanzaro', 'Italia', 'IT', 38.91, 16.59, 0.75, 34, [5, 3, 2], ['Comunità unita e accogliente', 'Costo della vita basso'], ['Disoccupazione giovanile alta', 'Stipendi bassi (−25% patrimonio)'],
    [0xe6d6b8, 0xcdb48c, 0xf1e7d2, 0xb39770, 0xd9c49e, 0x917c5d], ['Francesco', 'Antonio', 'Giuseppe', 'Domenico', 'Salvatore'], ['Maria', 'Caterina', 'Rosa', 'Francesca', 'Teresa'], ['Mazza', 'Scalise', 'Talarico', 'Gentile', 'Rotundo']),
  C('palermo', 'Palermo', 'Italia', 'IT', 38.12, 13.36, 0.78, 46, [4, 6, 3], ['Cucina tra le migliori al mondo', 'Calore umano contagioso (+6 Carisma)'], ['Disoccupazione giovanile alta', 'Economia sommersa e corruzione'],
    [0xe8cfa0, 0xd8b077, 0xf2e2c2, 0xc39458, 0xe0be86, 0xa47a48], ['Salvatore', 'Giuseppe', 'Gaetano', 'Rosario', 'Calogero'], ['Rosalia', 'Giuseppina', 'Concetta', 'Maria', 'Francesca'], ['Lo Cascio', 'Caruso', 'Cusumano', 'La Rosa', 'Di Salvo']),
  C('cagliari', 'Cagliari', 'Italia', 'IT', 39.22, 9.12, 0.85, 50, [4, 3, 3], ['Mare e porto: aria di libertà', 'Natura incontaminata'], ['Isolamento geografico', 'Disoccupazione giovanile alta'],
    [0xf0e1c4, 0xdcc39a, 0xf6eedd, 0xc9a877, 0xe8d4ad, 0xa58a62], ['Efisio', 'Giovanni', 'Antonio', 'Gianluca', 'Andrea'], ['Maria', 'Giovanna', 'Francesca', 'Valentina', 'Ilaria'], ['Sanna', 'Piras', 'Pinna', 'Melis', 'Serra']),
  // ---- Capitali europee ----
  C('tirana', 'Tirana', 'Albania', 'AL', 41.33, 19.82, 0.5, 30, [5, 5, 2], ['Costo della vita basso', 'Calore umano contagioso (+5 Carisma)'], ['Stipendi bassi (−50% patrimonio)', 'Emigrazione dei giovani'],
    [0xf2c14e, 0xe76f51, 0x8ab17d, 0xf4a261, 0x2a9d8f, 0xe9c46a], ['Arben', 'Besnik', 'Ermal', 'Klajdi', 'Gentian'], ['Ana', 'Elira', 'Jonida', 'Blerta', 'Anisa'], ['Hoxha', 'Shehu', 'Kola', 'Leka', 'Gjoni'], ['Shqiponja', 'Kokëforti', 'Ziku']),
  C('andorra', 'Andorra la Vella', 'Andorra', 'AD', 42.51, 1.52, 1.2, 72, [6, 1, 3], ['Banche e finanza (+20% patrimonio)', 'Natura e montagne a due passi'], ['Città piccola: poche occasioni', 'Isolamento geografico'],
    [0xb9a893, 0x8f7d6a, 0xd2c6b5, 0x6f6458, 0xa69580, 0x5a5048], ['Joan', 'Jordi', 'Marc', 'Pere', 'Xavier'], ['Maria', 'Montserrat', 'Laia', 'Núria', 'Anna'], ['Riba', 'Pallarés', 'Cerqueda', 'Marsal', 'Rossell'], ['El Pirata', 'Xato', 'El Ros']),
  C('vienna', 'Vienna', 'Austria', 'AT', 48.21, 16.37, 1.25, 82, [2, 2, 4], ['Qualità della vita altissima', 'Musica e teatri di fama mondiale'], ['Affitti alle stelle', 'Inverni lunghi e bui'],
    [0xf1e6cf, 0xe8d3a6, 0xf6efe2, 0xd8c08a, 0xe9dcc2, 0xb9a57c], ['Lukas', 'Florian', 'Maximilian', 'Tobias', 'Stefan'], ['Anna', 'Lena', 'Sophie', 'Katharina', 'Julia'], ['Gruber', 'Huber', 'Bauer', 'Wagner', 'Pichler']),
  C('minsk', 'Minsk', 'Bielorussia', 'BY', 53.9, 27.57, 0.5, 30, [6, -1, 3], ['Sicurezza e ordine ovunque', 'Inverni duri, gente forte (+6 Resistenza)'], ['Stipendi bassi (−50% patrimonio)', 'Inverni lunghi e bui'],
    [0xd9d6cf, 0xbfb9ad, 0xe8e5df, 0xa39d92, 0xcfc4b0, 0x8b867d], ['Aliaksandr', 'Dzmitry', 'Siarhei', 'Andrei', 'Pavel'], ['Nasta', 'Volha', 'Hanna', 'Katsiaryna', 'Darya'], ['Ivanou', 'Kavaliou', 'Novik', 'Karpovich', 'Zhuk'], ['Bulba', 'Sasha Grom', 'Kot']),
  C('bruxelles', 'Bruxelles', 'Belgio', 'BE', 50.85, 4.35, 1.2, 78, [2, 3, 3], ['Cuore delle istituzioni europee', 'Lingue e culture che si incontrano'], ['Clima piovoso e grigio', 'Traffico e smog'],
    [0xc8b49a, 0xa58a6a, 0xdccbb4, 0x8d7258, 0xb59f82, 0x6e5a46], ['Lucas', 'Noah', 'Arthur', 'Louis', 'Maxime'], ['Emma', 'Louise', 'Olivia', 'Elise', 'Charlotte'], ['Peeters', 'Janssens', 'Dubois', 'Lambert', 'Maes'], ['Le Ket', 'Zinneke', 'Mich']),
  C('sarajevo', 'Sarajevo', 'Bosnia ed Erzegovina', 'BA', 43.86, 18.41, 0.5, 30, [7, 4, 2], ['Lingue e culture che si incontrano', 'Tempra montanara (+7 Resistenza)'], ['Ferite della guerra ancora aperte', 'Stipendi bassi (−50% patrimonio)'],
    [0xe3d5bd, 0xc9a983, 0xefe6d6, 0xae8a64, 0xd7c09d, 0x8c6e52], ['Amir', 'Emir', 'Haris', 'Adnan', 'Mirza'], ['Amra', 'Lejla', 'Selma', 'Ajla', 'Emina'], ['Hodžić', 'Begić', 'Hadžić', 'Delić', 'Kovačević'], ['Raja', 'Faco', 'Brko']),
  C('sofia', 'Sofia', 'Bulgaria', 'BG', 42.7, 23.32, 0.6, 36, [5, 2, 3], ['Costo della vita basso', 'Natura e montagne a due passi'], ['Stipendi bassi (−40% patrimonio)', 'Economia sommersa e corruzione'],
    [0xe2d4b8, 0xc8b28c, 0xeee5d4, 0xaf9670, 0xd4c09c, 0x8d7a5c], ['Georgi', 'Ivan', 'Dimitar', 'Nikolay', 'Stoyan'], ['Maria', 'Elena', 'Desislava', 'Gergana', 'Viktoria'], ['Ivanov', 'Georgiev', 'Dimitrov', 'Petrov', 'Stoyanov'], ['Bai Ganyo', 'Kaltaka', 'Mitko']),
  C('zagabria', 'Zagabria', 'Croazia', 'HR', 45.81, 15.98, 0.75, 48, [4, 3, 3], ['Comunità unita e accogliente', 'Natura e montagne a due passi'], ['Emigrazione dei giovani', 'Burocrazia lenta (−25% patrimonio)'],
    [0xe9dcc0, 0xd2b88f, 0xf3ecdc, 0xbb9d74, 0xe0cba5, 0x9a8060], ['Luka', 'Ivan', 'Marko', 'Josip', 'Filip'], ['Ana', 'Petra', 'Ivana', 'Lucija', 'Marija'], ['Horvat', 'Kovačević', 'Babić', 'Marić', 'Novak'], ['Purger', 'Frajer', 'Štef']),
  C('nicosia', 'Nicosia', 'Cipro', 'CY', 35.17, 33.36, 0.95, 55, [3, 4, 3], ['Lingue e culture che si incontrano', 'Sicurezza e ordine ovunque'], ['Estati torride', 'Isolamento geografico'],
    [0xead9b8, 0xd8bd8e, 0xf4ead6, 0xc4a271, 0xe2cba1, 0xa4865c], ['Andreas', 'Giorgos', 'Christos', 'Michalis', 'Kyriakos'], ['Maria', 'Eleni', 'Andri', 'Christina', 'Despina'], ['Georgiou', 'Ioannou', 'Christodoulou', 'Charalambous', 'Constantinou'], ['O Psilos', 'Koumbaros', 'Tsakos']),
  C('praga', 'Praga', 'Repubblica Ceca', 'CZ', 50.08, 14.44, 0.9, 62, [3, 2, 4], ['Arte e storia a ogni angolo', 'Trasporti pubblici eccellenti'], ['Turismo di massa', 'Lingua difficile per gli stranieri'],
    [0xf0d9a8, 0xe6b98a, 0xf6ead0, 0xd59a6a, 0xeccd9c, 0xb37c55], ['Jakub', 'Jan', 'Tomáš', 'Petr', 'Martin'], ['Tereza', 'Eliška', 'Kateřina', 'Lucie', 'Petra'], ['Novák', 'Svoboda', 'Novotný', 'Dvořák', 'Černý'], ['Pepík', 'Franta', 'Kudla']),
  C('copenaghen', 'Copenaghen', 'Danimarca', 'DK', 55.68, 12.57, 1.35, 88, [3, 2, 4], ['Qualità della vita altissima', 'Welfare solido e servizi efficienti'], ['Costo della vita altissimo', 'Inverni lunghi e bui'],
    [0xf2c94c, 0xe07a5f, 0x81b29a, 0xf4f1de, 0x3d85c6, 0xeab69f], ['William', 'Mads', 'Frederik', 'Mikkel', 'Rasmus'], ['Ida', 'Freja', 'Emma', 'Sofie', 'Mathilde'], ['Nielsen', 'Jensen', 'Hansen', 'Pedersen', 'Andersen'], ['Store Lars', 'Kaj', 'Bølle']),
  C('tallinn', 'Tallinn', 'Estonia', 'EE', 59.44, 24.75, 0.9, 56, [5, 0, 5], ['Spirito imprenditoriale', 'Trasporti pubblici eccellenti'], ['Inverni lunghi e bui', 'Lingua difficile per gli stranieri'],
    [0xe9dcc4, 0xd4b48c, 0xf3ece0, 0xb98f66, 0xdfc8a6, 0x8a7258], ['Rasmus', 'Markus', 'Karl', 'Martin', 'Kristjan'], ['Liisa', 'Kadri', 'Mari', 'Triin', 'Kertu'], ['Tamm', 'Saar', 'Sepp', 'Mägi', 'Kask'], ['Kalev', 'Siil', 'Hunt']),
  C('helsinki', 'Helsinki', 'Finlandia', 'FI', 60.17, 24.94, 1.2, 78, [6, -1, 4], ['Welfare solido e servizi efficienti', 'Inverni duri, gente forte (+6 Resistenza)'], ['Inverni lunghi e bui', 'Lingua difficile per gli stranieri'],
    [0xe9e4d8, 0xd2c8b5, 0xf4f1ea, 0xb5a991, 0xdcd3c0, 0x8f8775], ['Mikko', 'Juho', 'Eetu', 'Antti', 'Ville'], ['Aino', 'Emilia', 'Siiri', 'Venla', 'Laura'], ['Korhonen', 'Virtanen', 'Mäkinen', 'Nieminen', 'Laine'], ['Pitkä', 'Kalle', 'Susi']),
  C('atene', 'Atene', 'Grecia', 'GR', 37.98, 23.73, 0.75, 55, [3, 5, 3], ['Arte e storia a ogni angolo', 'Carisma mediterraneo (+5 Carisma)'], ['Estati torride', 'Burocrazia lenta (−25% patrimonio)'],
    [0xf2efe6, 0xe3dccb, 0xf7f5ef, 0xd2c6ae, 0xe9e2d2, 0xb9ad94], ['Giorgos', 'Dimitris', 'Kostas', 'Nikos', 'Giannis'], ['Maria', 'Eleni', 'Katerina', 'Sofia', 'Georgia'], ['Papadopoulos', 'Pappas', 'Georgiou', 'Nikolaidis', 'Vlachos'], ['O Mavros', 'Koutsos', 'Tsakalos']),
  C('budapest', 'Budapest', 'Ungheria', 'HU', 47.5, 19.04, 0.75, 52, [4, 3, 3], ['Arte e storia a ogni angolo', 'Vita notturna e cultura giovane'], ['Lingua difficile per gli stranieri', 'Stipendi bassi (−25% patrimonio)'],
    [0xe6d5b3, 0xcdb184, 0xf0e6d0, 0xb2925f, 0xdac39a, 0x8f7350], ['Bence', 'Máté', 'Levente', 'Dániel', 'Gábor'], ['Hanna', 'Anna', 'Zsófia', 'Réka', 'Eszter'], ['Nagy', 'Kovács', 'Tóth', 'Szabó', 'Horváth'], ['Bicska', 'Fecó', 'Csöpi']),
  C('reykjavik', 'Reykjavík', 'Islanda', 'IS', 64.15, -21.94, 1.3, 85, [7, 1, 3], ['Natura incontaminata', 'Sicurezza e ordine ovunque'], ['Isolamento geografico', 'Costo della vita altissimo'],
    [0xd94f3d, 0x3a6ea5, 0xf2f2f2, 0xf2c14e, 0x5b8c5a, 0x2e3440], ['Jón', 'Gunnar', 'Sigurður', 'Einar', 'Ólafur'], ['Guðrún', 'Anna', 'Sigríður', 'Kristín', 'Helga'], ['Jónsson', 'Sigurðsson', 'Guðmundsson', 'Magnússon', 'Ólafsson'], ['Bjössi', 'Siggi', 'Nonni']),
  C('dublino', 'Dublino', 'Irlanda', 'IE', 53.35, -6.26, 1.3, 82, [3, 5, 2], ['Spirito imprenditoriale', 'Calore umano contagioso (+5 Carisma)'], ['Affitti alle stelle', 'Clima piovoso e grigio'],
    [0x9c4a3c, 0x7a3a2f, 0xb86a54, 0x2f5d50, 0xc94f3d, 0x3a4a6b], ['Seán', 'Conor', 'Cian', 'Darragh', 'Patrick'], ['Aoife', 'Niamh', 'Saoirse', 'Ciara', 'Siobhán'], ['Murphy', 'Kelly', 'Byrne', 'O\'Brien', 'Walsh'], ['Mick the Knife', 'Gerry', 'Fitzer']),
  C('riga', 'Riga', 'Lettonia', 'LV', 56.95, 24.11, 0.8, 48, [5, 1, 3], ['Arte e storia a ogni angolo', 'Costo della vita basso'], ['Inverni lunghi e bui', 'Emigrazione dei giovani'],
    [0xe7dcc6, 0xcdb79a, 0xf2ece0, 0xb49a78, 0xdcc9ab, 0x927b60], ['Jānis', 'Andris', 'Mārtiņš', 'Kārlis', 'Edgars'], ['Anna', 'Līga', 'Ilze', 'Laura', 'Kristīne'], ['Bērziņš', 'Kalniņš', 'Ozoliņš', 'Liepiņš', 'Krūmiņš'], ['Lācis', 'Vilks', 'Žanis']),
  C('vaduz', 'Vaduz', 'Liechtenstein', 'LI', 47.14, 9.52, 1.6, 92, [5, 1, 3], ['Banche e finanza (+60% patrimonio)', 'Natura e montagne a due passi'], ['Città piccola: poche occasioni', 'Costo della vita altissimo'],
    [0xf1ece2, 0xdcd3c2, 0xf7f4ee, 0xc4b8a2, 0xe6dfd1, 0xa89c86], ['Elias', 'Noah', 'Jonas', 'Fabian', 'Marco'], ['Lena', 'Mia', 'Laura', 'Nina', 'Sarah'], ['Büchel', 'Frick', 'Marxer', 'Wohlwend', 'Ospelt']),
  C('vilnius', 'Vilnius', 'Lituania', 'LT', 54.69, 25.28, 0.85, 50, [4, 2, 4], ['Arte e storia a ogni angolo', 'Spirito imprenditoriale'], ['Inverni lunghi e bui', 'Emigrazione dei giovani'],
    [0xeee2c6, 0xd8c09a, 0xf6efe0, 0xc1a274, 0xe5d2ae, 0x9e845e], ['Lukas', 'Matas', 'Jonas', 'Mantas', 'Tomas'], ['Emilija', 'Gabija', 'Austėja', 'Ugnė', 'Rūta'], ['Kazlauskas', 'Petrauskas', 'Jankauskas', 'Stankevičius', 'Vasiliauskas'], ['Lokys', 'Vilkas', 'Bajeris']),
  C('lussemburgo', 'Lussemburgo', 'Lussemburgo', 'LU', 49.61, 6.13, 1.6, 94, [3, 2, 3], ['Banche e finanza (+60% patrimonio)', 'Lingue e culture che si incontrano'], ['Affitti alle stelle', 'Città piccola: poche occasioni'],
    [0xe9e1cf, 0xd1c3a6, 0xf3eee3, 0xb7a684, 0xdfd3bb, 0x968669], ['Luca', 'Tom', 'Ben', 'Jeff', 'Gilles'], ['Emma', 'Léa', 'Chloé', 'Anne', 'Joëlle'], ['Schmit', 'Muller', 'Weber', 'Hoffmann', 'Wagner'], ['De Jhang', 'Mett', 'Pitti']),
  C('lavalletta', 'La Valletta', 'Malta', 'MT', 35.9, 14.51, 0.95, 62, [3, 4, 3], ['Mare e porto: aria di libertà', 'Fede e tradizioni radicate'], ['Estati torride', 'Turismo di massa'],
    [0xe8d2a2, 0xd9bb83, 0xf2e4c4, 0xc8a465, 0xe3c995, 0xa8874f], ['Joseph', 'John', 'Matthew', 'Luke', 'Andrew'], ['Maria', 'Rebecca', 'Martina', 'Michela', 'Sarah'], ['Borg', 'Camilleri', 'Vella', 'Farrugia', 'Zammit'], ['Il-Kbir', 'Ġużeppi', 'Pepè']),
  C('chisinau', 'Chișinău', 'Moldavia', 'MD', 47.01, 28.86, 0.4, 22, [6, 2, 2], ['Costo della vita basso', 'Comunità unita e accogliente'], ['Stipendi bassi (−60% patrimonio)', 'Emigrazione dei giovani'],
    [0xdcd6c8, 0xc0b6a2, 0xe9e5dc, 0xa49a86, 0xcfc5b1, 0x878071], ['Ion', 'Vasile', 'Andrei', 'Mihai', 'Alexandru'], ['Maria', 'Elena', 'Ana', 'Cristina', 'Natalia'], ['Rusu', 'Ceban', 'Ciobanu', 'Țurcanu', 'Lungu'], ['Ursu', 'Lupu', 'Bădița']),
  C('monaco', 'Monaco', 'Principato di Monaco', 'MC', 43.74, 7.42, 1.8, 100, [1, 6, 4], ['Banche e finanza (+80% patrimonio)', 'Sicurezza e ordine ovunque'], ['Costo della vita altissimo', 'Spazi abitativi minuscoli'],
    [0xf2dcc0, 0xeac7a0, 0xf8ecdc, 0xe2b48a, 0xf0d6b4, 0xcf9e72], ['Louis', 'Pierre', 'Antoine', 'Jules', 'Raphaël'], ['Charlotte', 'Camille', 'Pauline', 'Inès', 'Clara'], ['Boisson', 'Notari', 'Médecin', 'Pastor', 'Gastaud']),
  C('podgorica', 'Podgorica', 'Montenegro', 'ME', 42.44, 19.26, 0.55, 34, [6, 3, 2], ['Natura incontaminata', 'Costo della vita basso'], ['Estati torride', 'Città piccola: poche occasioni'],
    [0xe4dccc, 0xcbbfa6, 0xefeae0, 0xb1a386, 0xd8ceb8, 0x938771], ['Marko', 'Nikola', 'Luka', 'Stefan', 'Vuk'], ['Milica', 'Jovana', 'Ana', 'Teodora', 'Marija'], ['Popović', 'Vujović', 'Đukanović', 'Radović', 'Bulatović'], ['Vuk', 'Brko', 'Gari']),
  C('amsterdam', 'Amsterdam', 'Paesi Bassi', 'NL', 52.37, 4.9, 1.3, 86, [3, 3, 4], ['Spirito imprenditoriale', 'Trasporti pubblici eccellenti'], ['Affitti alle stelle', 'Clima piovoso e grigio'],
    [0x6e3b2a, 0x8c4a32, 0x3a2b26, 0xa45a3c, 0x5a4a3c, 0xd9c7a8], ['Daan', 'Sem', 'Lucas', 'Bram', 'Jesse'], ['Emma', 'Julia', 'Sanne', 'Lotte', 'Fleur'], ['de Jong', 'Jansen', 'de Vries', 'van den Berg', 'Bakker'], ['De Lange', 'Bolle Jan', 'Sjonnie']),
  C('skopje', 'Skopje', 'Macedonia del Nord', 'MK', 42.0, 21.43, 0.5, 28, [5, 3, 2], ['Costo della vita basso', 'Lingue e culture che si incontrano'], ['Industria pesante e inquinamento', 'Stipendi bassi (−50% patrimonio)'],
    [0xe6dfd0, 0xcfc3a8, 0xf1ece2, 0xb5a68a, 0xdbd0b8, 0x968a72], ['Aleksandar', 'Nikola', 'Stefan', 'Bojan', 'Goran'], ['Elena', 'Marija', 'Ana', 'Sara', 'Simona'], ['Stojanovski', 'Petrovski', 'Nikolovski', 'Ristovski', 'Trajkovski'], ['Kole', 'Mile', 'Tošo']),
  C('oslo', 'Oslo', 'Norvegia', 'NO', 59.91, 10.75, 1.45, 90, [6, 1, 3], ['Welfare solido e servizi efficienti', 'Natura incontaminata'], ['Costo della vita altissimo', 'Inverni lunghi e bui'],
    [0xe9dcc4, 0xcfa883, 0xf3ecdf, 0xb9845f, 0xdcc5a4, 0x8e6648], ['Jakob', 'Emil', 'Henrik', 'Magnus', 'Sander'], ['Nora', 'Ingrid', 'Emma', 'Sofie', 'Maja'], ['Hansen', 'Johansen', 'Olsen', 'Larsen', 'Andersen'], ['Ola', 'Bamse', 'Kniven']),
  C('varsavia', 'Varsavia', 'Polonia', 'PL', 52.23, 21.01, 0.85, 55, [5, 2, 4], ['Spirito imprenditoriale', 'Inverni duri, gente forte (+5 Resistenza)'], ['Traffico e smog', 'Lingua difficile per gli stranieri'],
    [0xe9dcc2, 0xd3b98e, 0xf3ecde, 0xbd9c6c, 0xe0cba4, 0x9a7f58], ['Jakub', 'Kacper', 'Michał', 'Piotr', 'Tomasz'], ['Zuzanna', 'Julia', 'Maja', 'Agnieszka', 'Katarzyna'], ['Nowak', 'Kowalski', 'Wiśniewski', 'Wójcik', 'Kamiński'], ['Łysy', 'Grubas', 'Szczur']),
  C('lisbona', 'Lisbona', 'Portogallo', 'PT', 38.72, -9.14, 0.9, 62, [3, 5, 3], ['Mare e porto: aria di libertà', 'Calore umano contagioso (+5 Carisma)'], ['Affitti alle stelle', 'Stipendi bassi (−10% patrimonio)'],
    [0xf2d06b, 0x5b8fc7, 0xf4f1e8, 0xe8a87c, 0xd9534f, 0xa0c4e2], ['João', 'Tiago', 'Rodrigo', 'Miguel', 'Duarte'], ['Maria', 'Inês', 'Beatriz', 'Leonor', 'Mariana'], ['Silva', 'Santos', 'Ferreira', 'Pereira', 'Costa'], ['O Magro', 'Zé Gordo', 'Ruço']),
  C('bucarest', 'Bucarest', 'Romania', 'RO', 44.43, 26.1, 0.7, 42, [5, 3, 3], ['Vita notturna e cultura giovane', 'Costo della vita basso'], ['Traffico e smog', 'Burocrazia lenta (−30% patrimonio)'],
    [0xe4d8c0, 0xcab698, 0xefe8da, 0xb09a78, 0xd8c8a8, 0x8f7c60], ['Andrei', 'Alexandru', 'Mihai', 'Ștefan', 'Ionuț'], ['Maria', 'Ioana', 'Andreea', 'Elena', 'Alexandra'], ['Popescu', 'Ionescu', 'Popa', 'Dumitru', 'Stan'], ['Cocalarul', 'Bombardierul', 'Nea Mitică']),
  C('sanmarino', 'San Marino', 'San Marino', 'SM', 43.94, 12.45, 1.1, 64, [4, 3, 2], ['Fede e tradizioni radicate', 'Sicurezza e ordine ovunque'], ['Città piccola: poche occasioni', 'Lontano dai grandi centri'],
    [0xe9e2d2, 0xd3c6aa, 0xf3efe6, 0xbcab89, 0xe0d5bd, 0x9c8e70], ['Marco', 'Mattia', 'Alessandro', 'Nicola', 'Giacomo'], ['Giulia', 'Sara', 'Elisa', 'Martina', 'Chiara'], ['Gasperoni', 'Giardi', 'Gatti', 'Casadei', 'Stefanelli']),
  C('belgrado', 'Belgrado', 'Serbia', 'RS', 44.79, 20.45, 0.6, 38, [5, 4, 3], ['Vita notturna e cultura giovane', 'Calore umano contagioso (+4 Carisma)'], ['Stipendi bassi (−40% patrimonio)', 'Ferite della guerra ancora aperte'],
    [0xdcd3c2, 0xc2b39a, 0xe9e3d8, 0xa69679, 0xcfc2aa, 0x857a65], ['Stefan', 'Nikola', 'Lazar', 'Marko', 'Miloš'], ['Milica', 'Jelena', 'Ana', 'Teodora', 'Katarina'], ['Jovanović', 'Petrović', 'Nikolić', 'Marković', 'Đorđević'], ['Ćora', 'Šone', 'Žika']),
  C('bratislava', 'Bratislava', 'Slovacchia', 'SK', 48.15, 17.11, 0.85, 50, [4, 2, 3], ['Spirito imprenditoriale', 'Design, moda e industria'], ['Città piccola: poche occasioni', 'Lingua difficile per gli stranieri'],
    [0xeee4cd, 0xd6c19c, 0xf6f0e2, 0xbfa477, 0xe4d4b3, 0x9f875f], ['Jakub', 'Samuel', 'Martin', 'Peter', 'Tomáš'], ['Zuzana', 'Lucia', 'Katarína', 'Petra', 'Simona'], ['Horváth', 'Kováč', 'Varga', 'Tóth', 'Nagy'], ['Ďuro', 'Fero', 'Šuhaj']),
  C('lubiana', 'Lubiana', 'Slovenia', 'SI', 46.06, 14.51, 0.9, 58, [5, 2, 3], ['Qualità della vita altissima', 'Natura e montagne a due passi'], ['Città piccola: poche occasioni', 'Lingua difficile per gli stranieri'],
    [0xf0e2c4, 0xdcc097, 0xf6eedc, 0xc6a271, 0xe9d4ae, 0xa5855a], ['Luka', 'Jan', 'Nejc', 'Žiga', 'Matej'], ['Eva', 'Nika', 'Maja', 'Špela', 'Ana'], ['Novak', 'Horvat', 'Krajnc', 'Kovačič', 'Zupančič'], ['Zmaj', 'Frajer', 'Čuk']),
  C('madrid', 'Madrid', 'Spagna', 'ES', 40.42, -3.7, 1.05, 72, [3, 5, 4], ['Vita notturna e cultura giovane', 'Arte e storia a ogni angolo'], ['Estati torride', 'Affitti alle stelle'],
    [0xe8d2ac, 0xd4b080, 0xf2e6cf, 0xbf8f5a, 0xe3c79a, 0x9c7048], ['Hugo', 'Pablo', 'Álvaro', 'Javier', 'Daniel'], ['Lucía', 'María', 'Paula', 'Carmen', 'Marta'], ['García', 'Fernández', 'González', 'Rodríguez', 'López'], ['El Flaco', 'El Chato', 'El Rubio']),
  C('stoccolma', 'Stoccolma', 'Svezia', 'SE', 59.33, 18.07, 1.3, 86, [5, 1, 4], ['Welfare solido e servizi efficienti', 'Spirito imprenditoriale'], ['Inverni lunghi e bui', 'Affitti alle stelle'],
    [0xe6b35a, 0xc9603e, 0xf0e1c0, 0xb8862f, 0xd98b5f, 0x7d5a3c], ['Oscar', 'William', 'Erik', 'Lucas', 'Axel'], ['Alice', 'Maja', 'Elsa', 'Astrid', 'Wilma'], ['Andersson', 'Johansson', 'Karlsson', 'Nilsson', 'Eriksson'], ['Tjocka Bengt', 'Kniven', 'Lill-Erik']),
  C('berna', 'Berna', 'Svizzera', 'CH', 46.95, 7.45, 1.55, 92, [5, 1, 4], ['Qualità della vita altissima', 'Banche e finanza (+55% patrimonio)'], ['Costo della vita altissimo', 'Città piccola: poche occasioni'],
    [0xd9cbb0, 0xb9a885, 0xe9e1d2, 0x9a8a6a, 0xcbbd9e, 0x7f735b], ['Noah', 'Luca', 'Leon', 'Nico', 'Jonas'], ['Mia', 'Lena', 'Anna', 'Lara', 'Elena'], ['Müller', 'Meier', 'Schneider', 'Zbinden', 'Gerber']),
  C('kiev', 'Kiev', 'Ucraina', 'UA', 50.45, 30.52, 0.45, 34, [8, 2, 3], ['Inverni duri, gente forte (+8 Resistenza)', 'Fede e tradizioni radicate'], ['Anni difficili segnati dalla guerra', 'Stipendi bassi (−55% patrimonio)'],
    [0xece6d8, 0xd6cbb2, 0xf5f2ea, 0xbfae8c, 0xe3d9c3, 0x9e8f70], ['Oleksandr', 'Andriy', 'Dmytro', 'Bohdan', 'Taras'], ['Olena', 'Iryna', 'Oksana', 'Kateryna', 'Sofiia'], ['Shevchenko', 'Kovalenko', 'Bondarenko', 'Tkachenko', 'Melnyk'], ['Kozak', 'Sirko', 'Bandura']),
  C('pristina', 'Pristina', 'Kosovo', 'XK', 42.66, 21.17, 0.45, 24, [6, 3, 2], ['Popolazione giovanissima', 'Comunità unita e accogliente'], ['Stipendi bassi (−55% patrimonio)', 'Disoccupazione giovanile alta'],
    [0xe2dbcc, 0xc8bca3, 0xeeeae1, 0xae9f82, 0xd5cab3, 0x8f8470], ['Arben', 'Blerim', 'Driton', 'Ilir', 'Valon'], ['Arta', 'Besa', 'Drita', 'Fjolla', 'Vlora'], ['Krasniqi', 'Berisha', 'Gashi', 'Morina', 'Shala'], ['Ujku', 'Shqipja', 'Bafa']),
  C('vaticano', 'Città del Vaticano', 'Città del Vaticano', 'VA', 41.9, 12.45, 1.0, 90, [2, 5, 2], ['Fede e tradizioni radicate', 'Arte e storia a ogni angolo'], ['Città piccola: poche occasioni', 'Turismo di massa'],
    [0xead9b4, 0xd8bf8e, 0xf3e9d3, 0xc5a56f, 0xe2cc9f, 0xa48552], ['Giovanni', 'Pietro', 'Francesco', 'Paolo', 'Lorenzo'], ['Maria', 'Chiara', 'Teresa', 'Lucia', 'Anna'], ['Colonna', 'Ferri', 'Romano', 'Bianchi', 'Rossi']),
);

/** Moltiplicatore dei prezzi della città (prestigio 45 = prezzi base, come Napoli): da ~0,77 (Chișinău) a 1,55 (Monaco). */
/** Differenza dei prezzi rispetto alla media (Napoli): «nella media», «+50%», «−17%». */
export function priceDeltaText(cityOrId) {
  const pct = Math.round((priceMult(cityOrId) - 1) * 100);
  return pct === 0 ? 'nella media' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
}

export function priceMult(cityOrId) {
  const c = typeof cityOrId === 'string' ? getCity(cityOrId) : cityOrId;
  const p = c && Number.isFinite(c.prestige) ? c.prestige : 45;
  return Math.round((1 + (p - 45) * 0.01) * 100) / 100;
}

export const FAMILIES = [
  {
    id: 'rich', label: 'Famiglia Benestante', short: 'Benestante', weight: 14,
    desc: 'Genitori professionisti, casa di proprietà in un quartiere elegante. Scuole private, viaggi e nessuna preoccupazione economica.',
    money: [45000, 95000], mods: { resistenza: -2, carisma: 4, riflessi: 0 }, hospital: 'premium',
  },
  {
    id: 'middle', label: 'Ceto Medio', short: 'Ceto medio', weight: 34,
    desc: 'Due stipendi, un mutuo e le vacanze d’estate. Una vita stabile, ma a fine mese bisogna fare i conti.',
    money: [9000, 22000], mods: { resistenza: 1, carisma: 1, riflessi: 1 }, hospital: 'standard',
  },
  {
    id: 'worker', label: 'Famiglia Operaia', short: 'Operaia', weight: 30,
    desc: 'Turni in fabbrica, lavori manuali e straordinari. Pochi soldi, tanta dignità e una famiglia unita.',
    money: [2500, 7000], mods: { resistenza: 4, carisma: 0, riflessi: 1 }, hospital: 'public',
  },
  {
    id: 'poor', label: 'Quartiere Popolare · Disagiato', short: 'Disagiata', weight: 22,
    desc: 'Case popolari, un genitore spesso assente, la strada come seconda scuola. Si cresce in fretta.',
    money: [80, 1500], mods: { resistenza: 7, carisma: -2, riflessi: 4 }, hospital: 'poor',
  },
];

export const SKIN_TONES = [0xf3d3b8, 0xe7bc98, 0xd29f78, 0xb7835b, 0x8d5a3b, 0x6b4129, 0x4a2c1c];
export const HAIR_COLORS = [0x1b1410, 0x2e1f15, 0x4a2f1d, 0x6b4a2b, 0xa8763e, 0xd8b27a, 0x2a2a2a];

/**
 * Caratteristiche fisiche tipiche per area geografica (distribuzioni, non stereotipi rigidi):
 * skin = pesi sugli indici di SKIN_TONES, hair = pesi su HAIR_COLORS, height = [media, dev. standard] in metri.
 */
const REGIONS = {
  med: { skin: [1, 4, 4, 2, 0, 0, 0], hair: [4, 4, 3, 1, 0, 0, 0], height: { m: [1.75, 0.07], f: [1.62, 0.06] }, styles: { m: ['short', 'short', 'curly', 'buzz'], f: ['long', 'long', 'curly', 'bun'] } },
  north_eu: { skin: [6, 3, 1, 0, 0, 0, 0], hair: [0, 1, 2, 3, 3, 3, 0], height: { m: [1.81, 0.07], f: [1.67, 0.06] }, styles: { m: ['short', 'short', 'buzz'], f: ['long', 'long', 'bun'] } },
  east_eu: { skin: [6, 3, 1, 0, 0, 0, 0], hair: [0, 2, 3, 3, 2, 2, 0], height: { m: [1.78, 0.07], f: [1.65, 0.06] }, styles: { m: ['short', 'buzz', 'buzz'], f: ['long', 'long', 'bun'] } },
  mixed_eu: { skin: [3, 3, 2, 2, 2, 1, 1], hair: [3, 3, 2, 2, 1, 1, 0], height: { m: [1.77, 0.08], f: [1.64, 0.07] }, styles: { m: ['short', 'short', 'curly', 'buzz'], f: ['long', 'long', 'curly', 'bun'] } },
  mixed_us: { skin: [3, 2, 2, 2, 2, 2, 1], hair: [3, 3, 2, 2, 1, 1, 0], height: { m: [1.76, 0.08], f: [1.63, 0.07] }, styles: { m: ['short', 'buzz', 'curly'], f: ['long', 'curly', 'bun', 'long'] } },
  east_asia: { skin: [3, 5, 2, 0, 0, 0, 0], hair: [6, 2, 0, 0, 0, 0, 1], height: { m: [1.72, 0.06], f: [1.59, 0.05] }, styles: { m: ['short', 'short', 'buzz'], f: ['long', 'long', 'bun'] } },
  south_asia: { skin: [0, 1, 3, 4, 3, 1, 0], hair: [6, 3, 0, 0, 0, 0, 1], height: { m: [1.67, 0.07], f: [1.54, 0.06] }, styles: { m: ['short', 'short', 'curly'], f: ['long', 'long', 'bun'] } },
  latin_br: { skin: [1, 2, 3, 3, 2, 2, 1], hair: [4, 4, 2, 1, 0, 0, 0], height: { m: [1.73, 0.07], f: [1.60, 0.06] }, styles: { m: ['short', 'curly', 'buzz'], f: ['long', 'curly', 'long'] } },
  latin_mx: { skin: [0, 2, 4, 4, 1, 0, 0], hair: [6, 3, 1, 0, 0, 0, 0], height: { m: [1.70, 0.07], f: [1.57, 0.06] }, styles: { m: ['short', 'short', 'buzz'], f: ['long', 'long', 'bun'] } },
  latin_ar: { skin: [3, 4, 3, 1, 0, 0, 0], hair: [3, 4, 3, 1, 1, 0, 0], height: { m: [1.75, 0.07], f: [1.62, 0.06] }, styles: { m: ['short', 'curly', 'short'], f: ['long', 'long', 'curly'] } },
  west_africa: { skin: [0, 0, 0, 1, 3, 4, 4], hair: [7, 2, 0, 0, 0, 0, 1], height: { m: [1.71, 0.07], f: [1.59, 0.06] }, styles: { m: ['buzz', 'buzz', 'curly', 'bald'], f: ['curly', 'bun', 'long'] } },
  south_africa: { skin: [1, 1, 1, 2, 3, 3, 3], hair: [6, 2, 1, 1, 0, 0, 0], height: { m: [1.70, 0.07], f: [1.59, 0.06] }, styles: { m: ['buzz', 'short', 'curly'], f: ['curly', 'bun', 'long'] } },
  north_africa: { skin: [0, 2, 4, 3, 1, 0, 0], hair: [6, 3, 1, 0, 0, 0, 0], height: { m: [1.73, 0.07], f: [1.60, 0.06] }, styles: { m: ['short', 'curly', 'buzz'], f: ['long', 'bun', 'long'] } },
  med_east: { skin: [1, 3, 4, 2, 0, 0, 0], hair: [5, 4, 1, 0, 0, 0, 0], height: { m: [1.74, 0.07], f: [1.61, 0.06] }, styles: { m: ['short', 'short', 'curly'], f: ['long', 'long', 'bun'] } },
  oceania: { skin: [4, 3, 2, 1, 1, 0, 0], hair: [2, 2, 3, 2, 2, 2, 0], height: { m: [1.79, 0.07], f: [1.65, 0.06] }, styles: { m: ['short', 'short', 'curly'], f: ['long', 'long', 'bun'] } },
};
const CITY_REGION = {
  napoli: 'med', newyork: 'mixed_us', tokyo: 'east_asia', rio: 'latin_br', berlino: 'north_eu', lagos: 'west_africa',
  mumbai: 'south_asia', cdmx: 'latin_mx', mosca: 'east_eu', sydney: 'oceania', cairo: 'north_africa', londra: 'mixed_eu',
  seoul: 'east_asia', buenosaires: 'latin_ar', parigi: 'mixed_eu', istanbul: 'med_east', losangeles: 'mixed_us', johannesburg: 'south_africa',
  // Capoluoghi italiani e capitali europee
  torino: 'med', aosta: 'med', milano: 'med', trento: 'med', venezia: 'med', trieste: 'med', genova: 'med', bologna: 'med',
  firenze: 'med', ancona: 'med', perugia: 'med', roma: 'med', laquila: 'med', campobasso: 'med', bari: 'med', potenza: 'med',
  catanzaro: 'med', palermo: 'med', cagliari: 'med', vaticano: 'med', sanmarino: 'med', monaco: 'med', andorra: 'med',
  madrid: 'med', lisbona: 'med', atene: 'med', lavalletta: 'med', nicosia: 'med', tirana: 'med',
  copenaghen: 'north_eu', oslo: 'north_eu', stoccolma: 'north_eu', helsinki: 'north_eu', reykjavik: 'north_eu', dublino: 'north_eu',
  tallinn: 'north_eu', riga: 'north_eu',
  vienna: 'mixed_eu', bruxelles: 'mixed_eu', amsterdam: 'mixed_eu', lussemburgo: 'mixed_eu', berna: 'mixed_eu', vaduz: 'mixed_eu',
  minsk: 'east_eu', sarajevo: 'east_eu', sofia: 'east_eu', zagabria: 'east_eu', praga: 'east_eu', budapest: 'east_eu',
  vilnius: 'east_eu', chisinau: 'east_eu', podgorica: 'east_eu', skopje: 'east_eu', varsavia: 'east_eu', bucarest: 'east_eu',
  belgrado: 'east_eu', bratislava: 'east_eu', lubiana: 'east_eu', kiev: 'east_eu', pristina: 'east_eu',
};

function weightedIndex(weights, rng = Math.random) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

/** Aspetto fisico realistico in base al luogo di nascita e al sesso. */
export function physicalTraits(cityId, sex, rng = Math.random) {
  const region = REGIONS[CITY_REGION[cityId]] || REGIONS.mixed_eu;
  const skinIdx = weightedIndex(region.skin, rng);
  let hairIdx = weightedIndex(region.hair, rng);
  // Capelli molto chiari rari con carnagioni scure
  if (skinIdx >= 4 && hairIdx >= 4) hairIdx = 0;
  const [mean, sd] = region.height[sex];
  const u = 1 - rng(), v = rng();
  const height = Math.max(sex === 'f' ? 1.45 : 1.55, Math.min(sex === 'f' ? 1.86 : 2.0, mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
  const styles = region.styles[sex];
  return {
    region: CITY_REGION[cityId] || 'mixed_eu',
    skin: SKIN_TONES[skinIdx],
    hair: HAIR_COLORS[hairIdx],
    height: Math.round(height * 100) / 100,
    hairStyle: styles[Math.floor(rng() * styles.length)],
  };
}

const BLOOD = [['0+', 38], ['A+', 32], ['B+', 9], ['AB+', 3], ['0-', 7], ['A-', 7], ['B-', 2], ['AB-', 2]];

export const getCity = (id) => CITIES.find((c) => c.id === id) || CITIES[0];

// Nomi completi già usati (altri personaggi salvati su questo dispositivo, amici della stanza multiplayer)
let avoidNames = [];
/** Il prossimo personaggio non riceverà uno di questi nomi completi (e, se possibile, nemmeno lo stesso nome proprio). */
export function setAvoidNames(list) {
  avoidNames = Array.isArray(list) ? list.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean) : [];
}

/** Nome e cognome del nuovo personaggio: tipici della città, mai uguali a quelli di avoidNames. */
function birthName(city, sex) {
  const pool = birthNamePool(city.id, sex);
  const local = city.names[sex] || pool.first;
  const full = new Set(avoidNames);
  const firsts = new Set(avoidNames.map((n) => n.split(' ')[0]));
  for (let i = 0; i < 80; i++) {
    // Di solito i nomi tipici della città; altrimenti quelli della nazione
    const name = Math.random() < (i < 20 ? 0.6 : 0.25) ? pick(local) : pick(pool.first);
    const surname = Math.random() < (i < 20 ? 0.55 : 0.25) ? pick(city.surnames) : pick(pool.last);
    if (full.has(`${name} ${surname}`.toLowerCase())) continue;
    if (i < 50 && firsts.has(name.toLowerCase())) continue; // meglio anche un nome proprio diverso
    return { name, surname };
  }
  return { name: pick(pool.first), surname: pick(pool.last) };
}
export const getFamily = (id) => FAMILIES.find((f) => f.id === id) || FAMILIES[1];

const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

function weighted(list, getWeight, rng = Math.random) {
  const total = list.reduce((s, x) => s + getWeight(x), 0);
  let r = rng() * total;
  for (const x of list) {
    r -= getWeight(x);
    if (r <= 0) return x;
  }
  return list[list.length - 1];
}

function gaussian(mean, sd, rng = Math.random) {
  const u = 1 - rng();
  const v = rng();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clampStat = (v) => Math.max(5, Math.min(99, Math.round(v)));

export function formatMoney(n) {
  // Punto come separatore delle migliaia anche per i numeri a 4 cifre (es. € 5.400)
  const v = Math.round(n);
  return (v < 0 ? '−€ ' : '€ ') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatCoords(lat, lon) {
  const la = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lo = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'O'}`;
  return `${la} · ${lo}`;
}

/** Genera una destinazione di nascita casuale (diversa dalla città precedente). */
export function generateBirth(excludeCityId = null, chosenSex = null) {
  const pool = CITIES.filter((c) => c.id !== excludeCityId);
  const city = pick(pool);
  const family = weighted(FAMILIES, (f) => f.weight);
  const sex = chosenSex === 'm' || chosenSex === 'f' ? chosenSex : Math.random() < 0.5 ? 'm' : 'f';
  const traits = physicalTraits(city.id, sex);

  const genetics = {};
  for (const key of ['resistenza', 'carisma', 'riflessi']) {
    genetics[key] = clampStat(gaussian(52, 14) + (city.mods[key] || 0) + (family.mods[key] || 0));
  }

  const [minM, maxM] = family.money;
  const baseMoney = minM + Math.random() * (maxM - minM);

  return {
    cityId: city.id,
    familyId: family.id,
    city,
    family,
    sex,
    ...birthName(city, sex),
    genetics,
    baseMoney,
    moneyRange: [minM * city.moneyMult, maxM * city.moneyMult],
    weightKg: +(2.6 + Math.random() * 1.6).toFixed(2),
    blood: weighted(BLOOD, (b) => b[1])[0],
    bpm: Math.round(122 + genetics.riflessi * 0.4 + Math.random() * 8),
    skin: traits.skin,
    hair: traits.hair,
    height: traits.height,
    hairStyle: traits.hairStyle,
    region: traits.region,
    // Genitori con tratti coerenti con le origini (servono per i ricordi in Paradiso)
    mother: physicalTraits(city.id, 'f'),
    father: physicalTraits(city.id, 'm'),
    seed: Math.floor(Math.random() * 1e9),
    birthYear: new Date().getFullYear() - 18,
  };
}

/* ---------- Rarità della nascita (schermata New Game) ---------- */
// Fasce di partenza secondo i soldi medi appena esci di casa (centro della forbice famiglia × città), dalla più ricca
export const WEALTH_BANDS = [
  { id: 'elite', label: 'Élite', min: 85000 },
  { id: 'rich', label: 'Ricca', min: 40000 },
  { id: 'wealthy', label: 'Agiata', min: 18000 },
  { id: 'middle', label: 'Intermedia', min: 5000 },
  { id: 'popular', label: 'Popolare', min: 0 },
];

// Rarità dalla probabilità della fascia: più è bassa, più la nascita è rara
export const BIRTH_RARITY = [
  { id: 'legend', label: 'Leggendaria', max: 0.03 },
  { id: 'epic', label: 'Rarissima', max: 0.1 },
  { id: 'rare', label: 'Rara', max: 0.2 },
  { id: 'common', label: 'Comune', max: 1 },
];

const familyWeightTotal = () => FAMILIES.reduce((s, f) => s + f.weight, 0);
/** Soldi medi appena esci di casa per una città e una famiglia (stessa forbice di generateBirth). */
export const averageStartMoney = (city, family) => ((family.money[0] + family.money[1]) / 2) * city.moneyMult;
export const wealthBandOf = (money) => WEALTH_BANDS.find((b) => money >= b.min) || WEALTH_BANDS[WEALTH_BANDS.length - 1];
export const rarityOf = (p) => BIRTH_RARITY.find((r) => p <= r.max) || BIRTH_RARITY[BIRTH_RARITY.length - 1];

let bandOddsCache = null;
/**
 * Probabilità esatta di ogni fascia con le regole di generateBirth: famiglie con i loro pesi e città equiprobabili
 * (generateBirth evita solo di ripetere la città appena vista, quindi alla lunga ognuna esce 1 volta su CITIES.length).
 */
export function wealthBandOdds() {
  if (bandOddsCache) return bandOddsCache;
  const total = familyWeightTotal();
  const odds = Object.fromEntries(WEALTH_BANDS.map((b) => [b.id, 0]));
  for (const c of CITIES) {
    for (const f of FAMILIES) odds[wealthBandOf(averageStartMoney(c, f)).id] += f.weight / total / CITIES.length;
  }
  bandOddsCache = odds;
  return odds;
}

/**
 * Quanto è rara una nascita estratta: fascia di partenza con la sua probabilità di uscire (p, 0-1) e la rarità,
 * probabilità di questa città con questa famiglia (combo) e tutte le fasce (dalla più comune) per la barra.
 */
export function birthOdds(birth) {
  const odds = wealthBandOdds();
  const avg = averageStartMoney(birth.city, birth.family);
  const band = wealthBandOf(avg);
  const p = odds[band.id];
  return {
    band, p, avg,
    rarity: rarityOf(p),
    combo: birth.family.weight / familyWeightTotal() / CITIES.length,
    bands: WEALTH_BANDS.map((b, i) => ({ ...b, max: i > 0 ? WEALTH_BANDS[i - 1].min : null, p: odds[b.id], current: b.id === band.id })).reverse(),
  };
}

/** Generatore pseudo-casuale deterministico (mulberry32). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
