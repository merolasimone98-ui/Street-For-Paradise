// Stadi reali delle città di nascita e squadre famose (colori delle divise). Solo dati: usato da mondo e sport.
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
};

export function stadiumFor(cityId) {
  return STADIUMS[cityId] || STADIUMS.napoli;
}
