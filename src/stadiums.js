// Stadi reali delle città di nascita e squadre famose (colori delle divise): usato da mondo e sport.
import { CITIES } from './birthdata.js';
import { tr } from './i18n.js';

const T = (name, c1, c2) => ({ name, c1, c2 });
/**
 * Stadio reale della città e squadre famose (la prima è quella del giocatore). Le altre sono le rivali più note
 * della stessa nazione. Colori: c1 maglia, c2 pantaloncini/dettagli.
 */
export const STADIUMS = {
  napoli: { name: 'Stadio Diego Armando Maradona', teams: [T('Napoli', 0x12a0d7, 0xffffff), T('Juventus', 0xf2f2f2, 0x111111), T('Inter', 0x0068a8, 0x111111), T('Milan', 0xc8102e, 0x111111)] },
  newyork: { name: 'Yankee Stadium', teams: [T('New York City FC', 0x6cace4, 0x041e42), T('New York Red Bulls', 0xf2f2f2, 0xed1e36), T('LA Galaxy', 0x00245d, 0xf2f2f2), T('Inter Miami', 0xf7b5cd, 0x231f20)] },
  tokyo: { name: 'Ajinomoto Stadium', teams: [T('FC Tokyo', 0x1f3d8c, 0xe60012), T('Tokyo Verdy', 0x00a85a, 0xf2f2f2), T('Kawasaki Frontale', 0x2a9bd8, 0x111111), T('Urawa Reds', 0xe60012, 0xf2f2f2)] },
  rio: { name: 'Estádio do Maracanã', teams: [T('Flamengo', 0xc8102e, 0x111111), T('Fluminense', 0x7a1e3a, 0x0a6b3a), T('Vasco da Gama', 0x111111, 0xf2f2f2), T('Botafogo', 0xf2f2f2, 0x111111)] },
  berlino: { name: 'Olympiastadion', teams: [T('Hertha BSC', 0x005ca9, 0xf2f2f2), T('Union Berlin', 0xe30613, 0xf2f2f2), T('Bayern Monaco', 0xdc052d, 0x0b2a5b), T('Borussia Dortmund', 0xfde100, 0x111111)] },
  lagos: { name: 'Teslim Balogun Stadium', teams: [T('Ikorodu City', 0x1a7f3c, 0xf2f2f2), T('MFM FC', 0x5b2c83, 0xffd200), T('Enyimba', 0x1f4fa3, 0xf2f2f2), T('Rangers International', 0xf2f2f2, 0x1d1d1d)] },
  mumbai: { name: 'Mumbai Football Arena', teams: [T('Mumbai City FC', 0x5bb0e3, 0xf26722), T('Mohun Bagan', 0x7a1e2e, 0x0a6b3a), T('East Bengal', 0xd4161b, 0xffd200), T('Kerala Blasters', 0xffd200, 0x1d3f8f)] },
  cdmx: { name: 'Estadio Azteca', teams: [T('Club América', 0xffd100, 0x0b2a5b), T('Cruz Azul', 0x0033a0, 0xf2f2f2), T('Pumas UNAM', 0xf2f2f2, 0x002b5c), T('Chivas', 0xd0102d, 0xf2f2f2)] },
  mosca: { name: 'Stadio Lužniki', teams: [T('Spartak Mosca', 0xc8102e, 0xf2f2f2), T('CSKA Mosca', 0x1c3f94, 0xc8102e), T('Dinamo Mosca', 0x0a4ea2, 0xf2f2f2), T('Lokomotiv Mosca', 0x0b7a3e, 0xc8102e)] },
  sydney: { name: 'Allianz Stadium', teams: [T('Sydney FC', 0x6cace4, 0x0b1f4b), T('Western Sydney Wanderers', 0xc8102e, 0x111111), T('Melbourne Victory', 0x0b1f4b, 0xf2f2f2), T('Melbourne City', 0xf2f2f2, 0x6cace4)] },
  cairo: { name: 'Stadio Internazionale del Cairo', teams: [T('Al Ahly', 0xc8102e, 0xf2f2f2), T('Zamalek', 0xf2f2f2, 0xc8102e), T('Pyramids FC', 0x1a2f6d, 0xf2f2f2), T('Ismaily', 0xffd200, 0x1a7f3c)] },
  londra: { name: 'Wembley Stadium', teams: [T('Arsenal', 0xef0107, 0xf2f2f2), T('Chelsea', 0x034694, 0xf2f2f2), T('Tottenham Hotspur', 0xf2f2f2, 0x132257), T('West Ham United', 0x7a263a, 0x1bb1e7)] },
  seoul: { name: 'Seoul World Cup Stadium', teams: [T('FC Seoul', 0xb30838, 0x111111), T('Jeonbuk Hyundai', 0x0e7a3b, 0xf2f2f2), T('Ulsan HD', 0x1d4ea0, 0xffd200), T('Pohang Steelers', 0xf2f2f2, 0xc8102e)] },
  buenosaires: { name: 'La Bombonera', teams: [T('Boca Juniors', 0x0b3d91, 0xffcc00), T('River Plate', 0xf2f2f2, 0xd50032), T('San Lorenzo', 0x1a2f6d, 0xc8102e), T('Racing Club', 0x8ec5ea, 0xf2f2f2)] },
  parigi: { name: 'Parc des Princes', teams: [T('Paris Saint-Germain', 0x004170, 0xda291c), T('Paris FC', 0x0b1f4b, 0xf2f2f2), T('Olympique Marsiglia', 0xf2f2f2, 0x2faee0), T('Olympique Lione', 0xf2f2f2, 0xc8102e)] },
  istanbul: { name: 'Stadio Olimpico Atatürk', teams: [T('Galatasaray', 0xfdb912, 0xa90432), T('Fenerbahçe', 0xffed00, 0x0b1f4b), T('Beşiktaş', 0x111111, 0xf2f2f2), T('Trabzonspor', 0x8b1c2c, 0x47a6dc)] },
  losangeles: { name: 'BMO Stadium', teams: [T('Los Angeles FC', 0x111111, 0xc39e6d), T('LA Galaxy', 0xf2f2f2, 0x00245d), T('Seattle Sounders', 0x5d9741, 0x005595), T('Inter Miami', 0xf7b5cd, 0x231f20)] },
  johannesburg: { name: 'FNB Stadium', teams: [T('Kaizer Chiefs', 0xffc72c, 0x111111), T('Orlando Pirates', 0x111111, 0xf2f2f2), T('Mamelodi Sundowns', 0xffd200, 0x0a7a3e), T('SuperSport United', 0x1d3f8f, 0xf2f2f2)] },
  // Capoluoghi di regione italiani
  torino: { name: 'Allianz Stadium', teams: [T('Juventus', 0xf2f2f2, 0x111111), T('Torino', 0x8a1e1e, 0xf2f2f2), T('Inter', 0x0068a8, 0x111111), T('Milan', 0xc8102e, 0x111111)] },
  aosta: { name: 'Stadio Mario Puchoz', teams: [T('Aosta 1911', 0xc8102e, 0x111111), T('Juventus', 0xf2f2f2, 0x111111), T('Torino', 0x8a1e1e, 0xf2f2f2), T('Milan', 0xc8102e, 0x111111)] },
  milano: { name: 'Stadio San Siro', teams: [T('Milan', 0xc8102e, 0x111111), T('Inter', 0x0068a8, 0x111111), T('Juventus', 0xf2f2f2, 0x111111), T('Napoli', 0x12a0d7, 0xffffff)] },
  trento: { name: 'Stadio Briamasco', teams: [T('Trento', 0xf2c200, 0x1f3f8f), T('Südtirol', 0xf2f2f2, 0xc8102e), T('Juventus', 0xf2f2f2, 0x111111), T('Inter', 0x0068a8, 0x111111)] },
  venezia: { name: 'Stadio Pier Luigi Penzo', teams: [T('Venezia', 0x111111, 0xf26a21), T('Padova', 0xf2f2f2, 0xc8102e), T('Inter', 0x0068a8, 0x111111), T('Juventus', 0xf2f2f2, 0x111111)] },
  trieste: { name: 'Stadio Nereo Rocco', teams: [T('Triestina', 0xc8102e, 0xf2f2f2), T('Udinese', 0xf2f2f2, 0x111111), T('Juventus', 0xf2f2f2, 0x111111), T('Inter', 0x0068a8, 0x111111)] },
  genova: { name: 'Stadio Luigi Ferraris', teams: [T('Genoa', 0xa81c3a, 0x0b2a5b), T('Sampdoria', 0x1f4fa3, 0xf2f2f2), T('Juventus', 0xf2f2f2, 0x111111), T('Milan', 0xc8102e, 0x111111)] },
  bologna: { name: 'Stadio Renato Dall\'Ara', teams: [T('Bologna', 0xa21c26, 0x1b2a5b), T('Fiorentina', 0x5b2a86, 0xf2f2f2), T('Juventus', 0xf2f2f2, 0x111111), T('Inter', 0x0068a8, 0x111111)] },
  firenze: { name: 'Stadio Artemio Franchi', teams: [T('Fiorentina', 0x5b2a86, 0xf2f2f2), T('Juventus', 0xf2f2f2, 0x111111), T('Inter', 0x0068a8, 0x111111), T('Milan', 0xc8102e, 0x111111)] },
  ancona: { name: 'Stadio del Conero', teams: [T('Ancona', 0xc8102e, 0xf2f2f2), T('Ascoli', 0xf2f2f2, 0x111111), T('Juventus', 0xf2f2f2, 0x111111), T('Roma', 0x8e1f2f, 0xf0bc42)] },
  perugia: { name: 'Stadio Renato Curi', teams: [T('Perugia', 0xc8102e, 0xf2f2f2), T('Ternana', 0x0a7a3a, 0xc8102e), T('Roma', 0x8e1f2f, 0xf0bc42), T('Lazio', 0x87d8f7, 0xf2f2f2)] },
  roma: { name: 'Stadio Olimpico', teams: [T('Roma', 0x8e1f2f, 0xf0bc42), T('Lazio', 0x87d8f7, 0xf2f2f2), T('Juventus', 0xf2f2f2, 0x111111), T('Napoli', 0x12a0d7, 0xffffff)] },
  laquila: { name: 'Stadio Gran Sasso d\'Italia', teams: [T('L\'Aquila', 0x0a6b3a, 0x111111), T('Pescara', 0xf2f2f2, 0x6cace4), T('Roma', 0x8e1f2f, 0xf0bc42), T('Lazio', 0x87d8f7, 0xf2f2f2)] },
  campobasso: { name: 'Stadio Nuovo Romagnoli', teams: [T('Campobasso', 0xc8102e, 0x1f3f8f), T('Pescara', 0xf2f2f2, 0x6cace4), T('Napoli', 0x12a0d7, 0xffffff), T('Roma', 0x8e1f2f, 0xf0bc42)] },
  bari: { name: 'Stadio San Nicola', teams: [T('Bari', 0xc8102e, 0xf2f2f2), T('Lecce', 0xffd200, 0xc8102e), T('Napoli', 0x12a0d7, 0xffffff), T('Juventus', 0xf2f2f2, 0x111111)] },
  potenza: { name: 'Stadio Alfredo Viviani', teams: [T('Potenza', 0xc8102e, 0x1f3f8f), T('Bari', 0xc8102e, 0xf2f2f2), T('Napoli', 0x12a0d7, 0xffffff), T('Juventus', 0xf2f2f2, 0x111111)] },
  catanzaro: { name: 'Stadio Nicola Ceravolo', teams: [T('Catanzaro', 0xffd200, 0xc8102e), T('Cosenza', 0xc8102e, 0x1f3f8f), T('Napoli', 0x12a0d7, 0xffffff), T('Juventus', 0xf2f2f2, 0x111111)] },
  palermo: { name: 'Stadio Renzo Barbera', teams: [T('Palermo', 0xf4a7c0, 0x111111), T('Catania', 0xc8102e, 0x1f3f8f), T('Juventus', 0xf2f2f2, 0x111111), T('Napoli', 0x12a0d7, 0xffffff)] },
  cagliari: { name: 'Unipol Domus', teams: [T('Cagliari', 0xa81c3a, 0x0b2a5b), T('Torres', 0xc8102e, 0x1f3f8f), T('Juventus', 0xf2f2f2, 0x111111), T('Inter', 0x0068a8, 0x111111)] },
  // Capitali europee
  tirana: { name: 'Arena Kombëtare', teams: [T('Partizani', 0xc8102e, 0xf2f2f2), T('KF Tirana', 0xf2f2f2, 0x1f3f8f), T('Dinamo Tirana', 0x1f4fa3, 0xf2f2f2), T('Vllaznia', 0xc8102e, 0x1f3f8f)] },
  andorra: { name: 'Estadi Nacional', teams: [T('FC Andorra', 0x1f3f8f, 0xffd200), T('Inter d\'Escaldes', 0xffd200, 0x0b2a5b), T('UE Santa Coloma', 0x0b7a3e, 0xf2f2f2), T('FC Santa Coloma', 0xc8102e, 0xf2f2f2)] },
  vienna: { name: 'Ernst-Happel-Stadion', teams: [T('Rapid Vienna', 0x0a7a3a, 0xf2f2f2), T('Austria Vienna', 0x5b2a86, 0xf2f2f2), T('Red Bull Salisburgo', 0xf2f2f2, 0xd0102d), T('Sturm Graz', 0x111111, 0xf2f2f2)] },
  minsk: { name: 'Stadio Dinamo', teams: [T('Dinamo Minsk', 0x1f4fa3, 0xf2f2f2), T('BATE Borisov', 0xffd200, 0x1f3f8f), T('Shakhtyor Soligorsk', 0xf26a21, 0x111111), T('Torpedo-BelAZ', 0x111111, 0xf2f2f2)] },
  bruxelles: { name: 'Stadio Re Baldovino', teams: [T('Anderlecht', 0x5b2a86, 0xf2f2f2), T('Club Brugge', 0x0b4ea2, 0x111111), T('Standard Liegi', 0xd0102d, 0xf2f2f2), T('Union Saint-Gilloise', 0xffd200, 0x1f3f8f)] },
  sarajevo: { name: 'Stadio Asim Ferhatović Hase', teams: [T('FK Sarajevo', 0x7a1e2e, 0xf2f2f2), T('Željezničar', 0x1f4fa3, 0xf2f2f2), T('Zrinjski Mostar', 0xc8102e, 0xf2f2f2), T('Borac Banja Luka', 0xc8102e, 0x1f3f8f)] },
  sofia: { name: 'Stadio Nazionale Vasil Levski', teams: [T('Levski Sofia', 0x1f4fa3, 0xf2f2f2), T('CSKA Sofia', 0xc8102e, 0xf2f2f2), T('Ludogorets', 0x0a7a3a, 0xf2f2f2), T('Botev Plovdiv', 0xffd200, 0x111111)] },
  zagabria: { name: 'Stadio Maksimir', teams: [T('Dinamo Zagabria', 0x1f4fa3, 0xf2f2f2), T('Hajduk Spalato', 0xf2f2f2, 0x1f3f8f), T('Rijeka', 0xf2f2f2, 0x1f4fa3), T('Osijek', 0x1f3f8f, 0xf2f2f2)] },
  nicosia: { name: 'Stadio GSP', teams: [T('APOEL', 0xffd200, 0x1f3f8f), T('Omonia', 0x0a7a3a, 0xf2f2f2), T('Anorthosis', 0x1f4fa3, 0xf2f2f2), T('Apollon Limassol', 0x6cace4, 0xf2f2f2)] },
  praga: { name: 'Stadio Letná', teams: [T('Sparta Praga', 0x8a1e2e, 0xf2f2f2), T('Slavia Praga', 0xc8102e, 0xf2f2f2), T('Viktoria Plzeň', 0xc8102e, 0x1f3f8f), T('Baník Ostrava', 0xf2f2f2, 0x1f3f8f)] },
  copenaghen: { name: 'Parken', teams: [T('FC Copenaghen', 0xf2f2f2, 0x1f3f8f), T('Brøndby', 0xffd200, 0x1f3f8f), T('FC Midtjylland', 0x111111, 0xc8102e), T('Aalborg', 0xc8102e, 0xf2f2f2)] },
  tallinn: { name: 'A. Le Coq Arena', teams: [T('Flora Tallinn', 0x0a7a3a, 0xf2f2f2), T('Levadia Tallinn', 0xf2f2f2, 0x0b7a3e), T('Nõmme Kalju', 0xf4a7c0, 0x111111), T('Paide', 0xc8102e, 0xf2f2f2)] },
  helsinki: { name: 'Stadio Olimpico di Helsinki', teams: [T('HJK Helsinki', 0x1f4fa3, 0xf2f2f2), T('KuPS', 0xffd200, 0x111111), T('Inter Turku', 0x111111, 0x1f4fa3), T('SJK', 0xf2f2f2, 0x111111)] },
  atene: { name: 'Stadio Olimpico di Atene', teams: [T('Panathinaikos', 0x0a7a3a, 0xf2f2f2), T('AEK Atene', 0xffd200, 0x111111), T('Olympiakos', 0xc8102e, 0xf2f2f2), T('PAOK', 0x111111, 0xf2f2f2)] },
  budapest: { name: 'Puskás Aréna', teams: [T('Ferencváros', 0x0a7a3a, 0xf2f2f2), T('Újpest', 0x5b2a86, 0xf2f2f2), T('Honvéd', 0xc8102e, 0x111111), T('MTK Budapest', 0x1f4fa3, 0xf2f2f2)] },
  reykjavik: { name: 'Laugardalsvöllur', teams: [T('KR Reykjavík', 0x111111, 0xf2f2f2), T('Valur', 0xc8102e, 0xf2f2f2), T('Víkingur', 0xc8102e, 0x111111), T('Breiðablik', 0x0a7a3a, 0xf2f2f2)] },
  dublino: { name: 'Aviva Stadium', teams: [T('Shamrock Rovers', 0x0a7a3a, 0xf2f2f2), T('Bohemians', 0xc8102e, 0x111111), T('St Patrick\'s Athletic', 0xc8102e, 0xf2f2f2), T('Dundalk', 0xf2f2f2, 0x111111)] },
  riga: { name: 'Skonto Stadium', teams: [T('RFS', 0x0b4ea2, 0xf2f2f2), T('Riga FC', 0x5bb0e3, 0x0b2a5b), T('Valmiera', 0xf2c200, 0x111111), T('Liepāja', 0xc8102e, 0xf2f2f2)] },
  vaduz: { name: 'Rheinpark Stadion', teams: [T('FC Vaduz', 0xc8102e, 0xf2f2f2), T('USV Eschen/Mauren', 0x1f4fa3, 0xf2f2f2), T('FC Balzers', 0xffd200, 0x1f3f8f), T('FC Schaan', 0x6cace4, 0xf2f2f2)] },
  vilnius: { name: 'LFF Stadionas', teams: [T('Žalgiris Vilnius', 0x0a7a3a, 0xf2f2f2), T('Sūduva', 0xc8102e, 0xf2f2f2), T('FK Panevėžys', 0xf26a21, 0x111111), T('Kauno Žalgiris', 0x0b7a3e, 0xf2f2f2)] },
  lussemburgo: { name: 'Stade de Luxembourg', teams: [T('F91 Dudelange', 0xffd200, 0xc8102e), T('Swift Hesperange', 0x1f4fa3, 0xf2f2f2), T('Progrès Niederkorn', 0x111111, 0xffd200), T('Racing Union', 0x5bb0e3, 0xf2f2f2)] },
  lavalletta: { name: 'Stadio Nazionale Ta\' Qali', teams: [T('Valletta FC', 0xf2f2f2, 0xc9a646), T('Floriana', 0x0a7a3a, 0xf2f2f2), T('Birkirkara', 0xffd200, 0xc8102e), T('Ħamrun Spartans', 0xc8102e, 0x111111)] },
  chisinau: { name: 'Stadionul Zimbru', teams: [T('Zimbru Chișinău', 0xffd200, 0x0a7a3a), T('Sheriff Tiraspol', 0xffd200, 0x111111), T('Milsami Orhei', 0xc8102e, 0xf2f2f2), T('Petrocub', 0x1f4fa3, 0xf2f2f2)] },
  monaco: { name: 'Stade Louis II', teams: [T('AS Monaco', 0xd0102d, 0xf2f2f2), T('Paris Saint-Germain', 0x0b2a5b, 0xd0102d), T('Olympique Marsiglia', 0xf2f2f2, 0x2faee0), T('Olympique Lione', 0xf2f2f2, 0x1f3f8f)] },
  podgorica: { name: 'Stadio Città di Podgorica', teams: [T('Budućnost', 0x1f4fa3, 0xf2f2f2), T('Sutjeska Nikšić', 0x1f3f8f, 0xf2f2f2), T('Rudar Pljevlja', 0xf26a21, 0x111111), T('Dečić', 0x6cace4, 0xf2f2f2)] },
  amsterdam: { name: 'Johan Cruijff ArenA', teams: [T('Ajax', 0xf2f2f2, 0xd0102d), T('PSV Eindhoven', 0xd0102d, 0xf2f2f2), T('Feyenoord', 0xd0102d, 0x111111), T('AZ Alkmaar', 0xc8102e, 0xf2f2f2)] },
  skopje: { name: 'Toše Proeski Arena', teams: [T('Vardar', 0xc8102e, 0x111111), T('Shkëndija', 0x111111, 0xc8102e), T('Rabotnički', 0xf2f2f2, 0xc8102e), T('Pelister', 0x0a7a3a, 0xf2f2f2)] },
  oslo: { name: 'Ullevaal Stadion', teams: [T('Vålerenga', 0x1f3f8f, 0xc8102e), T('Rosenborg', 0xf2f2f2, 0x111111), T('Bodø/Glimt', 0xffd200, 0x111111), T('Molde', 0x1f4fa3, 0xf2f2f2)] },
  varsavia: { name: 'Stadio Nazionale di Varsavia', teams: [T('Legia Varsavia', 0x0a7a3a, 0xf2f2f2), T('Lech Poznań', 0x1f4fa3, 0xf2f2f2), T('Wisła Cracovia', 0xc8102e, 0xf2f2f2), T('Górnik Zabrze', 0xf2f2f2, 0x1f3f8f)] },
  lisbona: { name: 'Estádio da Luz', teams: [T('Benfica', 0xd0102d, 0xf2f2f2), T('Sporting CP', 0x0a7a3a, 0xf2f2f2), T('FC Porto', 0x1f4fa3, 0xf2f2f2), T('Braga', 0xc8102e, 0xf2f2f2)] },
  bucarest: { name: 'Arena Națională', teams: [T('FCSB', 0xc8102e, 0x1f3f8f), T('Dinamo Bucarest', 0xc8102e, 0xf2f2f2), T('Rapid Bucarest', 0x7a1e2e, 0xf2f2f2), T('Universitatea Craiova', 0x5bb0e3, 0xf2f2f2)] },
  sanmarino: { name: 'San Marino Stadium', teams: [T('San Marino Calcio', 0x6cace4, 0xf2f2f2), T('Tre Penne', 0x1f4fa3, 0xf2f2f2), T('La Fiorita', 0xffd200, 0x1f4fa3), T('Folgore', 0xc8102e, 0xf2f2f2)] },
  belgrado: { name: 'Stadio Rajko Mitić', teams: [T('Stella Rossa', 0xc8102e, 0xf2f2f2), T('Partizan', 0x111111, 0xf2f2f2), T('Vojvodina', 0xc8102e, 0xf2f2f2), T('OFK Beograd', 0x1f4fa3, 0xf2f2f2)] },
  bratislava: { name: 'Tehelné pole', teams: [T('Slovan Bratislava', 0x6cace4, 0xf2f2f2), T('Spartak Trnava', 0xc8102e, 0x111111), T('DAC Dunajská Streda', 0xffd200, 0x1f3f8f), T('MŠK Žilina', 0xffd200, 0x0a7a3a)] },
  lubiana: { name: 'Stadio Stožice', teams: [T('Olimpija Lubiana', 0x0a7a3a, 0xf2f2f2), T('Maribor', 0x5b2a86, 0xffd200), T('Celje', 0xffd200, 0x1f3f8f), T('Koper', 0x1f4fa3, 0xffd200)] },
  madrid: { name: 'Estadio Santiago Bernabéu', teams: [T('Real Madrid', 0xf2f2f2, 0xc9a646), T('Atlético Madrid', 0xd0102d, 0x1f3f8f), T('Barcellona', 0xa50044, 0x004d98), T('Siviglia', 0xf2f2f2, 0xd0102d)] },
  stoccolma: { name: 'Strawberry Arena', teams: [T('AIK', 0x111111, 0xffd200), T('Djurgården', 0x5bb0e3, 0x0b2a5b), T('Hammarby', 0x0a7a3a, 0xf2f2f2), T('Malmö FF', 0x6cace4, 0xf2f2f2)] },
  berna: { name: 'Stadion Wankdorf', teams: [T('Young Boys', 0xffd200, 0x111111), T('Basilea', 0xc8102e, 0x1f3f8f), T('Zurigo', 0xf2f2f2, 0x1f4fa3), T('Servette', 0x7a1e2e, 0xf2f2f2)] },
  kiev: { name: 'Stadio Olimpico di Kiev', teams: [T('Dinamo Kiev', 0xf2f2f2, 0x1f4fa3), T('Shakhtar Donetsk', 0xf26a21, 0x111111), T('Zorya Luhansk', 0x111111, 0xf2f2f2), T('Metalist Kharkiv', 0xffd200, 0x1f3f8f)] },
  pristina: { name: 'Stadio Fadil Vokrri', teams: [T('FC Prishtina', 0x1f4fa3, 0xf2f2f2), T('Ballkani', 0xf26a21, 0x111111), T('Drita', 0x6cace4, 0xf2f2f2), T('Feronikeli', 0xc8102e, 0x111111)] },
  vaticano: { name: 'Campo Pio XI', teams: [T('Vaticano', 0xffd200, 0xf2f2f2), T('Roma', 0x8e1f2f, 0xf0bc42), T('Lazio', 0x87d8f7, 0xf2f2f2), T('Juventus', 0xf2f2f2, 0x111111)] },
};

export function stadiumFor(cityId) {
  return STADIUMS[cityId] || STADIUMS.napoli;
}

const CITY_NAMES = new Set(CITIES.map((c) => c.city));
/**
 * Nome della squadra nella lingua del gioco («Bayern Monaco» → «Bayern Munich»). Se è uguale al nome di una città resta
 * com'è: la Roma non diventa «Rome». A schermo va scritto dentro un elemento con data-notr.
 */
export const teamName = (name) => (CITY_NAMES.has(name) ? name : tr(name));
