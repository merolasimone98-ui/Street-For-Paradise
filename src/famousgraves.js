// Tombe di personaggi famosi realmente sepolti nella città in cui ti trovi: nel cimitero del gioco formano il
// «Viale degli Illustri» (al massimo 3 per città, cemetery.js). Con [E] davanti alla lapide si legge la scheda:
// nome, anni, ruolo, breve biografia e luogo di sepoltura reale (scritto nella lingua del posto, non tradotto).
// Le città senza una sepoltura celebre certa non hanno il viale.

const G = (name, years, role, bio, place) => ({ name, years, role, bio, place });

export const FAMOUS_GRAVES = {
  napoli: [
    G('Enrico Caruso', '1873–1921', 'Tenore', 'Nato in un quartiere popolare di Napoli, divenne il tenore più famoso del mondo e una delle prime star dei dischi.', 'Cimitero di Santa Maria del Pianto, Napoli'),
    G('Totò (Antonio de Curtis)', '1898–1967', 'Attore e poeta', "Il «principe della risata»: quasi cento film, la maschera comica più amata d'Italia e la poesia «'A livella» sulla morte che rende tutti uguali.", 'Cimitero di Santa Maria del Pianto, Napoli'),
    G('Giacomo Leopardi', '1798–1837', 'Poeta', "Autore de «L'infinito» e dei «Canti», morì a Napoli durante l'epidemia di colera; riposa accanto alla tomba attribuita a Virgilio.", 'Parco Vergiliano a Piedigrotta, Napoli'),
  ],
  newyork: [
    G('Ulysses S. Grant', '1822–1885', 'Generale e presidente degli Stati Uniti', "Guidò l'esercito dell'Unione alla vittoria nella guerra civile americana; il suo mausoleo è il più grande del Nord America.", 'General Grant National Memorial, Manhattan'),
    G('Duke Ellington', '1899–1974', "Compositore e direttore d'orchestra jazz", 'Pianista e leader della sua big band per mezzo secolo, scrisse capolavori come «Mood Indigo» e portò il jazz nelle sale da concerto.', 'Woodlawn Cemetery, Bronx'),
    G('Leonard Bernstein', '1918–1990', "Direttore d'orchestra e compositore", 'Guidò la New York Philharmonic e compose le musiche di «West Side Story»; con le sue lezioni in TV avvicinò milioni di ragazzi alla musica.', 'Green-Wood Cemetery, Brooklyn'),
  ],
  tokyo: [
    G('Natsume Sōseki', '1867–1916', 'Scrittore', 'Autore di «Io sono un gatto» e «Kokoro», è il padre del romanzo giapponese moderno; il suo volto è stato sulle banconote da 1000 yen.', 'Zōshigaya Reien, Tōkyō'),
    G('Ōkubo Toshimichi', '1830–1878', 'Statista', 'Samurai di Satsuma, fu uno dei tre grandi artefici della Restaurazione Meiji, che trasformò il Giappone in uno Stato moderno.', 'Aoyama Reien, Tōkyō'),
    G('Tokugawa Hidetada', '1579–1632', 'Shōgun', 'Secondo shōgun della dinastia Tokugawa, consolidò la lunga pace del periodo Edo voluta dal padre Ieyasu.', 'Zōjō-ji, Shiba, Tōkyō'),
  ],
  rio: [
    G('Carmen Miranda', '1909–1955', 'Cantante e attrice', 'La «Brazilian Bombshell» con il cappello di frutta portò la samba a Hollywood e a Broadway.', 'Cemitério de São João Batista, Botafogo'),
    G('Tom Jobim', '1927–1994', 'Compositore', "Padre della bossa nova, scrisse «Garota de Ipanema» e «Águas de Março»; l'aeroporto internazionale di Rio porta il suo nome.", 'Cemitério de São João Batista, Botafogo'),
    G('Alberto Santos-Dumont', '1873–1932', "Pioniere dell'aviazione", "Nel 1906 volò a Parigi con il 14-bis davanti al pubblico: in Brasile è celebrato come il padre dell'aviazione.", 'Cemitério de São João Batista, Botafogo'),
  ],
  berlino: [
    G('Marlene Dietrich', '1901–1992', 'Attrice e cantante', "Diva de «L'angelo azzurro», scelse gli Stati Uniti e si schierò contro il nazismo cantando per i soldati alleati.", 'Städtischer Friedhof III, Berlin-Friedenau'),
    G('Bertolt Brecht', '1898–1956', 'Drammaturgo e poeta', "Autore de «L'opera da tre soldi» e «Madre Coraggio», rivoluzionò il teatro del Novecento.", 'Dorotheenstädtischer Friedhof, Berlin'),
    G('Georg Wilhelm Friedrich Hegel', '1770–1831', 'Filosofo', "Professore all'Università di Berlino, con la sua dialettica ha influenzato tutta la filosofia moderna.", 'Dorotheenstädtischer Friedhof, Berlin'),
  ],
  lagos: [
    G('Fela Kuti', '1938–1997', 'Musicista', "Inventore dell'afrobeat, con il sassofono e la sua band denunciò corruzione e dittature; riposa nella sua casa, oggi museo.", 'Kalakuta Museum, Ikeja, Lagos'),
    G('Herbert Macaulay', '1864–1946', 'Ingegnere e politico', 'Considerato il padre del nazionalismo nigeriano, fondò il primo partito politico del Paese.', 'Ikoyi Cemetery, Lagos'),
  ],
  mumbai: [
    G('Meena Kumari', '1933–1972', 'Attrice', 'La «regina della tragedia» del cinema hindi, indimenticabile in «Pakeezah»; scriveva anche poesie in urdu.', 'Rehmatabad Qabristan, Mazgaon, Mumbai'),
    G('Dilip Kumar', '1922–2021', 'Attore', 'Leggenda di Bollywood per oltre cinquant\'anni, celebre per «Mughal-e-Azam» e per il suo stile di recitazione naturale.', 'Juhu Qabristan, Mumbai'),
  ],
  cdmx: [
    G('Diego Rivera', '1886–1957', 'Pittore muralista', 'Dipinse enormi murales sulla storia del Messico e sul lavoro; fu il marito di Frida Kahlo.', 'Rotonda de las Personas Ilustres, Panteón de Dolores'),
    G('José Clemente Orozco', '1883–1949', 'Pittore muralista', 'Con Rivera e Siqueiros fu uno dei tre grandi del muralismo messicano, famoso per i suoi affreschi drammatici.', 'Rotonda de las Personas Ilustres, Panteón de Dolores'),
    G('Agustín Lara', '1897–1970', 'Compositore e cantante', 'Autore di centinaia di boleri, tra cui «Granada» e «Solamente una vez», cantati in tutto il mondo.', 'Rotonda de las Personas Ilustres, Panteón de Dolores'),
  ],
  mosca: [
    G('Anton Čechov', '1860–1904', 'Scrittore e drammaturgo', 'Medico e scrittore, autore de «Il giardino dei ciliegi» e di centinaia di racconti, maestro della narrativa breve.', 'Novodevichye kladbishche, Moskva'),
    G('Michail Bulgakov', '1891–1940', 'Scrittore', 'Il suo romanzo «Il Maestro e Margherita», censurato per decenni, è uno dei capolavori del Novecento.', 'Novodevichye kladbishche, Moskva'),
    G('Jurij Gagarin', '1934–1968', 'Cosmonauta', 'Il 12 aprile 1961 fu il primo essere umano a volare nello spazio, a bordo della Vostok 1.', 'Nekropol u Kremlyovskoy steny, Moskva'),
  ],
  sydney: [
    G('Henry Lawson', '1867–1922', 'Scrittore e poeta', 'Raccontò la vita dura del bush australiano in poesie e racconti; fu il primo scrittore australiano ad avere i funerali di Stato.', 'Waverley Cemetery, Sydney'),
    G('Dorothea Mackellar', '1885–1968', 'Poetessa', 'A 19 anni scrisse «My Country», la poesia che ogni australiano conosce: «Amo un paese bruciato dal sole».', 'Waverley Cemetery, Sydney'),
    G('Edmund Barton', '1849–1920', 'Primo ministro', "Guidò il movimento per la federazione e nel 1901 divenne il primo primo ministro dell'Australia.", 'South Head General Cemetery, Vaucluse'),
  ],
  cairo: [
    G('Umm Kulthum', '1904 ca.–1975', 'Cantante', "La «Stella d'Oriente»: i suoi concerti alla radio fermavano il mondo arabo e al suo funerale parteciparono milioni di persone.", 'al-Qarafa, al-Qāhira'),
    G('Abdel Halim Hafez', '1929–1977', 'Cantante e attore', "L'«usignolo bruno» della canzone egiziana, idolo dei giovani arabi negli anni '50 e '60.", 'al-Basatin, al-Qāhira'),
    G('Gamal Abdel Nasser', '1918–1970', "Presidente dell'Egitto", "Guidò l'Egitto dal 1954 al 1970, nazionalizzò il Canale di Suez e fece costruire la grande diga di Assuan.", 'Masjid Gamal Abdel Nasser, al-Qāhira'),
  ],
  londra: [
    G('Isaac Newton', '1643–1727', 'Fisico e matematico', 'Formulò la gravitazione universale e le leggi del moto, studiò la luce e creò il calcolo infinitesimale insieme a Leibniz.', 'Westminster Abbey, London'),
    G('Charles Darwin', '1809–1882', 'Naturalista', "Dopo il viaggio intorno al mondo sul Beagle spiegò l'evoluzione delle specie per selezione naturale.", 'Westminster Abbey, London'),
    G('Charles Dickens', '1812–1870', 'Scrittore', 'Autore di «Oliver Twist» e «Canto di Natale», raccontò la Londra dei poveri e dei bambini lavoratori.', "Poets' Corner, Westminster Abbey, London"),
  ],
  seoul: [
    G('Kim Koo', '1876–1949', "Leader dell'indipendenza", 'Presidente del governo provvisorio della Corea in esilio, lottò per una Corea libera e unita.', 'Hyochang Park, Seoul'),
    G('Ahn Chang-ho', '1878–1938', 'Educatore e patriota', "Fondò scuole e associazioni per l'indipendenza coreana; morì dopo la prigionia giapponese.", 'Dosan Park, Gangnam, Seoul'),
  ],
  buenosaires: [
    G('Eva Perón', '1919–1952', 'First lady e attivista', '«Evita» si batté per i lavoratori, i poveri e il voto alle donne: è ancora oggi un mito per gli argentini.', 'Cementerio de la Recoleta, Buenos Aires'),
    G('Domingo Faustino Sarmiento', '1811–1888', 'Presidente ed educatore', 'Scrittore e presidente dal 1868 al 1874, fondò centinaia di scuole: in Argentina il giorno della sua morte è la festa degli insegnanti.', 'Cementerio de la Recoleta, Buenos Aires'),
    G('Carlos Gardel', '1890–1935', 'Cantante di tango', 'La voce del tango, morto in un incidente aereo a Medellín; ancora oggi i fan mettono una sigaretta accesa nella mano della sua statua.', 'Cementerio de la Chacarita, Buenos Aires'),
  ],
  parigi: [
    G('Victor Hugo', '1802–1885', 'Scrittore', 'Autore de «I miserabili» e «Notre-Dame de Paris», ebbe funerali seguiti da due milioni di persone.', 'Panthéon, Paris'),
    G('Marie Curie', '1867–1934', 'Fisica e chimica', 'Scoprì il polonio e il radio e fu la prima persona a vincere due premi Nobel, per la fisica e per la chimica.', 'Panthéon, Paris'),
    G('Édith Piaf', '1915–1963', 'Cantante', 'Il «passerotto» di Parigi, voce de «La vie en rose» e «Non, je ne regrette rien».', 'Cimetière du Père-Lachaise, Paris'),
  ],
  istanbul: [
    G('Solimano il Magnifico', '1494–1566', 'Sultano ottomano', "Regnò 46 anni portando l'Impero ottomano al massimo splendore; in Turchia è ricordato come il Legislatore.", 'Süleymaniye Camii, İstanbul'),
    G('Mimar Sinan', '1490 ca.–1588', 'Architetto', 'Architetto capo di tre sultani, progettò centinaia di edifici, tra cui la grande moschea di Solimano.', 'Süleymaniye, İstanbul'),
    G('Barış Manço', '1943–1999', 'Musicista', 'Pioniere del rock anatolico e amato conduttore di un programma TV per bambini.', 'Kanlıca Mezarlığı, İstanbul'),
  ],
  losangeles: [
    G('Marilyn Monroe', '1926–1962', 'Attrice', 'Icona di Hollywood degli anni Cinquanta, protagonista di «A qualcuno piace caldo».', 'Westwood Village Memorial Park, Los Angeles'),
    G('Rodolfo Valentino', '1895–1926', 'Attore', 'Emigrato dalla Puglia, divenne il primo «latin lover» del cinema muto; alla sua morte il lutto fu mondiale.', 'Hollywood Forever Cemetery, Los Angeles'),
    G('Judy Garland', '1922–1969', 'Attrice e cantante', 'La Dorothy de «Il mago di Oz» cantò «Over the Rainbow», una delle canzoni più amate della storia del cinema.', 'Hollywood Forever Cemetery, Los Angeles'),
  ],
  johannesburg: [
    G('Lilian Ngoyi', '1911–1980', "Attivista contro l'apartheid", 'Nel 1956 guidò la marcia di 20.000 donne su Pretoria contro le leggi razziali.', 'Avalon Cemetery, Soweto'),
    G('Helen Joseph', '1905–1992', "Attivista contro l'apartheid", "Fu la prima persona messa agli arresti domiciliari in Sudafrica; volle essere sepolta accanto all'amica Lilian Ngoyi.", 'Avalon Cemetery, Soweto'),
    G('Joe Slovo', '1926–1995', 'Politico', "Combatté l'apartheid per tutta la vita e fu ministro della Casa nel primo governo di Nelson Mandela.", 'Avalon Cemetery, Soweto'),
  ],
  // Capoluoghi di regione italiani
  torino: [
    G('Primo Levi', '1919–1987', 'Scrittore e chimico', 'Sopravvissuto ad Auschwitz, raccontò il lager in «Se questo è un uomo», libro letto in tutte le scuole.', 'Cimitero monumentale di Torino'),
    G('Edmondo De Amicis', '1846–1908', 'Scrittore', 'Autore di «Cuore», il diario di uno scolaro torinese che ha accompagnato generazioni di ragazzi.', 'Cimitero monumentale di Torino'),
    G('Vittorio Amedeo II', '1666–1732', 'Re di Sardegna', 'Duca di Savoia e primo re della dinastia: fece costruire la Basilica di Superga come ringraziamento per la liberazione di Torino nel 1706.', 'Basilica di Superga, Torino'),
  ],
  aosta: [
    G("Sant'Orso", 'VI secolo', 'Sacerdote eremita', 'Prete amico dei poveri, secondo la tradizione intagliava zoccoli di legno per donarli: da lui nasce la Fiera di Sant\'Orso.', "Collegiata di Sant'Orso, Aosta"),
    G('San Grato', 'V secolo', 'Vescovo e patrono di Aosta', 'Vescovo di Aosta, è il patrono della città e il protettore dei campi e dei raccolti della Valle.', 'Cattedrale di Aosta'),
  ],
  milano: [
    G('Alessandro Manzoni', '1785–1873', 'Scrittore', "Con «I promessi sposi» creò il romanzo italiano moderno e diede all'Italia una lingua comune.", 'Famedio, Cimitero Monumentale di Milano'),
    G('Alda Merini', '1931–2009', 'Poetessa', 'La «poetessa dei Navigli» trasformò in versi la sofferenza e l\'amore.', 'Famedio, Cimitero Monumentale di Milano'),
    G('Giuseppe Verdi', '1813–1901', 'Compositore', 'Autore di «Aida», «La traviata» e «Nabucco»; riposa nella casa di riposo per musicisti che fondò con i suoi guadagni.', 'Casa di Riposo per Musicisti, Milano'),
  ],
  trento: [
    G('Cesare Battisti', '1875–1916', 'Geografo e patriota', 'Deputato trentino al parlamento di Vienna, combatté per l\'Italia nella Grande Guerra e fu giustiziato dagli austriaci.', 'Mausoleo di Cesare Battisti, Doss Trento'),
    G('San Vigilio', '355 ca.–405', 'Vescovo e patrono di Trento', 'Terzo vescovo di Trento, diffuse il Vangelo nelle valli alpine; la cattedrale porta il suo nome.', 'Cattedrale di San Vigilio, Trento'),
  ],
  venezia: [
    G('Igor Stravinskij', '1882–1971', 'Compositore', 'Autore de «La sagra della primavera», rivoluzionò la musica del Novecento e volle riposare a Venezia.', 'Isola di San Michele, Venezia'),
    G('Tiziano Vecellio', '1488 ca.–1576', 'Pittore', 'Il più grande pittore veneziano del Rinascimento, maestro del colore; morì durante la peste del 1576.', 'Basilica dei Frari, Venezia'),
    G('Claudio Monteverdi', '1567–1643', 'Compositore', "Con l'«Orfeo» fu tra i creatori dell'opera lirica; diresse la musica della Basilica di San Marco.", 'Basilica dei Frari, Venezia'),
  ],
  trieste: [
    G('Italo Svevo', '1861–1928', 'Scrittore', 'Uomo d\'affari triestino, scrisse «La coscienza di Zeno», romanzo sulla psicanalisi e sulle debolezze umane.', "Cimitero di Sant'Anna, Trieste"),
    G('Umberto Saba', '1883–1957', 'Poeta', 'Nel «Canzoniere» cantò Trieste, la sua libreria antiquaria e la vita di ogni giorno.', "Cimitero di Sant'Anna, Trieste"),
  ],
  genova: [
    G('Giuseppe Mazzini', '1805–1872', 'Patriota', "Fondatore della Giovine Italia, sognò un'Italia unita e repubblicana.", 'Cimitero monumentale di Staglieno, Genova'),
    G('Fabrizio De André', '1940–1999', 'Cantautore', 'Poeta della canzone italiana, diede voce agli ultimi in brani come «La guerra di Piero» e «Bocca di rosa».', 'Cimitero monumentale di Staglieno, Genova'),
    G('Nino Bixio', '1821–1873', 'Generale garibaldino', 'Uno dei Mille: comandò il piroscafo Lombardo nella spedizione di Garibaldi in Sicilia.', 'Cimitero monumentale di Staglieno, Genova'),
  ],
  bologna: [
    G('Giosuè Carducci', '1835–1907', 'Poeta', "Insegnò per oltre quarant'anni all'Università di Bologna e fu il primo italiano a vincere il Nobel per la letteratura.", 'Certosa di Bologna'),
    G('Lucio Dalla', '1943–2012', 'Cantautore', 'Clarinettista e cantautore di «Caruso» e «Piazza Grande», bolognese per sempre.', 'Certosa di Bologna'),
    G('Giorgio Morandi', '1890–1964', 'Pittore', 'Dipinse per tutta la vita bottiglie e vasi nel suo studio di via Fondazza, con una poesia silenziosa.', 'Certosa di Bologna'),
  ],
  firenze: [
    G('Michelangelo Buonarroti', '1475–1564', 'Scultore, pittore e architetto', 'Scolpì il David e la Pietà e affrescò la Cappella Sistina; morto a Roma, fu riportato di nascosto a Firenze.', 'Basilica di Santa Croce, Firenze'),
    G('Galileo Galilei', '1564–1642', 'Scienziato', 'Puntò il cannocchiale verso il cielo e scoprì i satelliti di Giove: è il padre del metodo scientifico.', 'Basilica di Santa Croce, Firenze'),
    G('Niccolò Machiavelli', '1469–1527', 'Politico e scrittore', 'Segretario della Repubblica fiorentina, scrisse «Il Principe», fondamento della scienza politica moderna.', 'Basilica di Santa Croce, Firenze'),
  ],
  ancona: [
    G('San Ciriaco', 'IV secolo', 'Vescovo e martire, patrono di Ancona', 'Secondo la tradizione aiutò a ritrovare la Croce di Cristo e morì martire; il duomo sul colle Guasco custodisce le sue reliquie.', 'Cattedrale di San Ciriaco, Ancona'),
  ],
  perugia: [
    G('Papa Benedetto XI', '1240–1304', 'Papa', 'Frate domenicano di Treviso, fu papa per soli otto mesi e morì a Perugia.', 'Basilica di San Domenico, Perugia'),
  ],
  roma: [
    G('Raffaello Sanzio', '1483–1520', 'Pittore e architetto', 'Maestro del Rinascimento, dipinse «La scuola di Atene» nei palazzi vaticani; volle essere sepolto nel Pantheon.', 'Pantheon, Roma'),
    G('Alberto Sordi', '1920–2003', 'Attore', '«Albertone» raccontò vizi e virtù degli italiani in oltre 150 film; il giorno dei suoi funerali Roma si fermò.', 'Cimitero del Verano, Roma'),
    G('John Keats', '1795–1821', 'Poeta', 'Poeta romantico inglese, morì a Roma a 25 anni; sulla sua lapide si legge «Qui giace uno il cui nome fu scritto sull\'acqua».', 'Cimitero acattolico, Roma'),
  ],
  laquila: [
    G('Papa Celestino V', '1215 ca.–1296', 'Papa ed eremita', 'Eremita del Morrone, fu incoronato papa a Collemaggio nel 1294 e istituì la Perdonanza; dopo pochi mesi rinunciò al papato.', "Basilica di Santa Maria di Collemaggio, L'Aquila"),
  ],
  bari: [
    G('San Nicola', '270 ca.–343 ca.', 'Vescovo di Myra', 'Vescovo generoso che, secondo la leggenda, portava doni ai bambini: da lui nasce Babbo Natale. I marinai baresi portarono le sue reliquie a Bari nel 1087.', 'Basilica di San Nicola, Bari'),
  ],
  potenza: [
    G('San Gerardo della Porta', '† 1119', 'Vescovo e patrono di Potenza', 'Nato a Piacenza, fu vescovo di Potenza, amato per la sua carità verso i poveri.', 'Cattedrale di San Gerardo, Potenza'),
  ],
  catanzaro: [
    G('San Vitaliano', 'VII secolo', 'Vescovo e patrono di Catanzaro', 'Vescovo di Capua, le sue reliquie furono portate a Catanzaro, che lo venera come patrono.', 'Cattedrale di Catanzaro'),
  ],
  palermo: [
    G('Federico II di Svevia', '1194–1250', 'Imperatore e re di Sicilia', 'Lo «stupor mundi»: imperatore colto e poliglotta, fece di Palermo una capitale di scienza e poesia.', 'Cattedrale di Palermo'),
    G('Giovanni Falcone', '1939–1992', 'Magistrato', 'Con il pool antimafia portò a processo centinaia di mafiosi; fu ucciso nella strage di Capaci.', 'Chiesa di San Domenico, Palermo'),
    G('Paolo Borsellino', '1940–1992', 'Magistrato', 'Amico e collega di Falcone, fu ucciso in via D\'Amelio 57 giorni dopo di lui.', 'Cimitero di Santa Maria di Gesù, Palermo'),
  ],
  // Capitali europee
  tirana: [
    G('Re Zog I', '1895–1961', 'Re degli Albanesi', "Primo e unico re d'Albania dal 1928 al 1939; morto in esilio in Francia, nel 2012 è stato riportato a Tirana.", 'Mauzoleu i Familjes Mbretërore, Tiranë'),
  ],
  vienna: [
    G('Ludwig van Beethoven', '1770–1827', 'Compositore', 'Nato a Bonn, visse a Vienna; compose la Nona Sinfonia quando era ormai completamente sordo.', 'Wiener Zentralfriedhof'),
    G('Franz Schubert', '1797–1828', 'Compositore', 'Scrisse più di 600 Lieder e morì a 31 anni; riposa accanto al suo idolo Beethoven.', 'Wiener Zentralfriedhof'),
    G('Johann Strauss figlio', '1825–1899', 'Compositore', 'Il «re del valzer», autore de «Il bel Danubio blu», che si suona ogni anno al Concerto di Capodanno.', 'Wiener Zentralfriedhof'),
  ],
  minsk: [
    G('Janka Kupala', '1882–1942', 'Poeta', 'Padre della letteratura bielorussa moderna; il teatro nazionale di Minsk porta il suo nome.', 'Vajskovyja mohilki, Minsk'),
    G('Jakub Kolas', '1882–1956', 'Poeta e scrittore', 'Con Kupala fu il grande poeta del popolo bielorusso, cantore della vita dei campi.', 'Vajskovyja mohilki, Minsk'),
  ],
  bruxelles: [
    G('Pieter Bruegel il Vecchio', '1525 ca.–1569', 'Pittore', 'Dipinse con ironia contadini, feste e proverbi fiamminghi; si sposò e riposa nella chiesa della Chapelle.', 'Église Notre-Dame de la Chapelle, Bruxelles'),
    G('Victor Horta', '1861–1947', 'Architetto', "Padre dell'Art Nouveau: le sue case di ferro e vetro sono patrimonio UNESCO.", "Cimetière d'Ixelles"),
    G('Re Alberto I', '1875–1934', 'Re dei Belgi', 'Il «re soldato» guidò il Belgio nella Prima guerra mondiale; morì in un incidente di arrampicata.', 'Église Notre-Dame de Laeken, Bruxelles'),
  ],
  sarajevo: [
    G('Gazi Husrev-beg', '1480–1541', 'Governatore ottomano della Bosnia', 'Fece costruire moschee, scuole, bagni e il bazar: è considerato il fondatore della Sarajevo moderna.', 'Gazi Husrev-begova džamija, Sarajevo'),
    G('Alija Izetbegović', '1925–2003', 'Primo presidente della Bosnia ed Erzegovina', 'Guidò il Paese durante la guerra degli anni Novanta e firmò gli accordi di pace di Dayton.', 'Šehidsko mezarje Kovači, Sarajevo'),
  ],
  sofia: [
    G('Ivan Vazov', '1850–1921', 'Poeta e scrittore', 'Il «patriarca della letteratura bulgara», autore del romanzo «Sotto il giogo».', 'Tsarkva Sveta Sofia, Sofia'),
    G('Alessandro I di Battenberg', '1857–1893', 'Principe di Bulgaria', "Primo principe della Bulgaria moderna, guidò il Paese all'unione con la Rumelia orientale nel 1885.", 'Mavzoley na Aleksandar Batenberg, Sofia'),
  ],
  zagabria: [
    G('Dražen Petrović', '1964–1993', 'Cestista', 'Il «Mozart dei canestri», stella della NBA con i New Jersey Nets, morto a 28 anni in un incidente stradale.', 'Groblje Mirogoj, Zagreb'),
    G('August Šenoa', '1838–1881', 'Scrittore', "Padre del romanzo croato, raccontò la storia di Zagabria ne «Il tesoro dell'orafo».", 'Groblje Mirogoj, Zagreb'),
    G('Vatroslav Lisinski', '1819–1854', 'Compositore', 'Scrisse «Ljubav i zloba», la prima opera lirica in lingua croata.', 'Groblje Mirogoj, Zagreb'),
  ],
  praga: [
    G('Franz Kafka', '1883–1924', 'Scrittore', "Autore de «La metamorfosi» e «Il processo», raccontò l'angoscia dell'uomo moderno.", 'Nový židovský hřbitov, Praha'),
    G('Antonín Dvořák', '1841–1904', 'Compositore', 'Autore della Sinfonia «Dal Nuovo Mondo», scritta durante gli anni trascorsi in America.', 'Vyšehradský hřbitov, Praha'),
    G('Alfons Mucha', '1860–1939', 'Pittore e illustratore', "Maestro dell'Art Nouveau, famoso per i manifesti con Sarah Bernhardt e per l'«Epopea slava».", 'Vyšehradský hřbitov (Slavín), Praha'),
  ],
  copenaghen: [
    G('Hans Christian Andersen', '1805–1875', 'Scrittore di fiabe', 'Autore de «La sirenetta» e «Il brutto anatroccolo», fiabe tradotte in tutte le lingue del mondo.', 'Assistens Kirkegård, København'),
    G('Søren Kierkegaard', '1813–1855', 'Filosofo', "Padre dell'esistenzialismo, scrisse sulla fede, sull'angoscia e sulla libertà di scegliere.", 'Assistens Kirkegård, København'),
    G('Niels Bohr', '1885–1962', 'Fisico', "Premio Nobel nel 1922 per il suo modello dell'atomo, fu uno dei padri della fisica quantistica.", 'Assistens Kirkegård, København'),
  ],
  tallinn: [
    G('Lydia Koidula', '1843–1886', 'Poetessa', 'Voce del risveglio nazionale estone, scrisse «Mu isamaa on minu arm», canto amato come un secondo inno.', 'Metsakalmistu, Tallinn'),
    G('Georg Ots', '1920–1975', 'Cantante baritono', "Baritono amatissimo in tutta l'Unione Sovietica, famoso per l'opera e la canzone popolare.", 'Metsakalmistu, Tallinn'),
  ],
  helsinki: [
    G('Alvar Aalto', '1898–1976', 'Architetto e designer', "Maestro dell'architettura moderna nordica, progettò la Finlandia-talo e mobili prodotti ancora oggi.", 'Hietaniemen hautausmaa, Helsinki'),
    G('Tove Jansson', '1914–2001', 'Scrittrice e illustratrice', 'Creò i Mumin, i piccoli troll bianchi amati dai bambini di tutto il mondo.', 'Hietaniemen hautausmaa, Helsinki'),
    G('Carl Gustaf Emil Mannerheim', '1867–1951', 'Maresciallo e presidente', "Guidò l'esercito finlandese nelle guerre del Novecento e fu presidente della Finlandia dal 1944 al 1946.", 'Hietaniemen hautausmaa, Helsinki'),
  ],
  atene: [
    G('Melina Merkouri', '1920–1994', 'Attrice e ministra della cultura', 'Attrice di «Mai di domenica», da ministra lanciò le Capitali europee della cultura e chiese il ritorno dei marmi del Partenone.', 'Próto Nekrotafeío Athinón'),
    G('Heinrich Schliemann', '1822–1890', 'Archeologo', 'Commerciante tedesco diventato archeologo, scavò Troia e Micene; riposa in un mausoleo a forma di tempio.', 'Próto Nekrotafeío Athinón'),
    G('Giorgos Seferis', '1900–1971', 'Poeta e diplomatico', 'Primo greco a vincere il premio Nobel per la letteratura, nel 1963.', 'Próto Nekrotafeío Athinón'),
  ],
  budapest: [
    G('Ferenc Puskás', '1927–2006', 'Calciatore', "Capitano della leggendaria Ungheria degli anni Cinquanta e campione del Real Madrid; il premio FIFA per il gol più bello porta il suo nome.", 'Szent István-bazilika, Budapest'),
    G('Lajos Kossuth', '1802–1894', 'Politico e patriota', 'Guidò la rivoluzione ungherese del 1848 e morì in esilio a Torino.', 'Fiumei úti sírkert, Budapest'),
    G('Attila József', '1905–1937', 'Poeta', "Il più grande poeta ungherese del Novecento; il giorno della sua nascita, l'11 aprile, è la Giornata della poesia.", 'Fiumei úti sírkert, Budapest'),
  ],
  reykjavik: [
    G('Jón Sigurðsson', '1811–1879', "Leader dell'indipendenza", "Guidò la lotta pacifica per l'autonomia dell'Islanda; il suo compleanno, il 17 giugno, è la festa nazionale.", 'Hólavallagarður, Reykjavík'),
  ],
  dublino: [
    G('Jonathan Swift', '1667–1745', 'Scrittore', 'Decano della cattedrale di San Patrizio, scrisse «I viaggi di Gulliver».', "St Patrick's Cathedral, Dublin"),
    G("Daniel O'Connell", '1775–1847', 'Politico', '«Il Liberatore» ottenne l\'emancipazione dei cattolici d\'Irlanda senza violenza.', 'Glasnevin Cemetery, Dublin'),
    G('Michael Collins', '1890–1922', 'Leader rivoluzionario', "Protagonista della guerra d'indipendenza irlandese, fu ucciso in un'imboscata a 31 anni.", 'Glasnevin Cemetery, Dublin'),
  ],
  riga: [
    G('Rainis', '1865–1929', 'Poeta e drammaturgo', 'Il più grande poeta lettone, autore di «Fuoco e notte»; il cimitero dove riposa porta il suo nome.', 'Raiņa kapi, Rīga'),
    G('Krišjānis Barons', '1835–1923', 'Folklorista', "Raccolse oltre 200.000 dainas, i brevi canti popolari lettoni, custoditi nell'«armadio delle dainas».", 'Lielie kapi, Rīga'),
  ],
  vaduz: [
    G('Principe Francesco Giuseppe II', '1906–1989', 'Principe del Liechtenstein', 'Primo principe a vivere stabilmente nel Paese, regnò per 51 anni e lo trasformò da Stato agricolo a Paese moderno e prospero.', 'Fürstliche Gruft, Kathedrale St. Florin, Vaduz'),
  ],
  vilnius: [
    G('Mikalojus Konstantinas Čiurlionis', '1875–1911', 'Pittore e compositore', 'Pittore e compositore insieme, dipinse la musica nei suoi quadri sognanti.', 'Rasų kapinės, Vilnius'),
    G('Jonas Basanavičius', '1851–1927', 'Medico e patriota', "Medico e studioso, firmò l'atto d'indipendenza della Lituania del 16 febbraio 1918.", 'Rasų kapinės, Vilnius'),
  ],
  lussemburgo: [
    G('Giovanni il Cieco', '1296–1346', 'Re di Boemia e conte di Lussemburgo', 'Pur essendo cieco volle combattere nella battaglia di Crécy, dove morì: è un eroe nazionale.', 'Cathédrale Notre-Dame, Luxembourg'),
    G('Granduchessa Carlotta', '1896–1985', 'Granduchessa del Lussemburgo', "Durante l'occupazione nazista parlava ai lussemburghesi dalla radio di Londra: simbolo della resistenza.", 'Crypte grand-ducale, Cathédrale Notre-Dame, Luxembourg'),
  ],
  lavalletta: [
    G('Jean de la Valette', '1495–1568', 'Gran Maestro dei Cavalieri di Malta', 'Difese Malta dal Grande Assedio ottomano del 1565 e fondò la città che porta il suo nome.', "St John's Co-Cathedral, Valletta"),
  ],
  chisinau: [
    G('Doina e Ion Aldea Teodorovici', '1958–1992 · 1954–1992', 'Cantanti', 'Coppia nella vita e sul palco, cantarono la lingua e l\'identità romena della Moldova; morirono insieme in un incidente stradale.', 'Cimitirul Central (Armenesc), Chișinău'),
    G('Alexei Mateevici', '1888–1917', 'Poeta e sacerdote', 'Scrisse «Limba noastră», la poesia che è diventata l\'inno nazionale della Moldova.', 'Cimitirul Central (Armenesc), Chișinău'),
  ],
  monaco: [
    G('Grace Kelly', '1929–1982', 'Attrice e principessa', 'Premio Oscar a Hollywood, lasciò il cinema per sposare il principe Ranieri III e diventare principessa di Monaco.', 'Cathédrale Notre-Dame-Immaculée, Monaco'),
    G('Ranieri III', '1923–2005', 'Principe di Monaco', 'Regnò per 56 anni e trasformò il Principato in una capitale del turismo e dello sport.', 'Cathédrale Notre-Dame-Immaculée, Monaco'),
    G('Joséphine Baker', '1906–1975', 'Artista e partigiana', 'Stella del music-hall parigino, fu agente della Resistenza francese e lottò contro il razzismo.', 'Cimetière de Monaco'),
  ],
  amsterdam: [
    G('Rembrandt van Rijn', '1606–1669', 'Pittore', "Maestro della luce e dell'ombra, dipinse «La ronda di notte»; morì povero e fu sepolto in una tomba senza nome.", 'Westerkerk, Amsterdam'),
    G('Michiel de Ruyter', '1607–1676', 'Ammiraglio', "Il più celebre ammiraglio olandese: ebbe funerali di Stato e un monumento al posto dell'altare maggiore.", 'Nieuwe Kerk, Amsterdam'),
  ],
  skopje: [
    G('Goce Delčev', '1872–1903', 'Rivoluzionario', "Maestro elementare e rivoluzionario, guidò la lotta per la libertà della Macedonia dall'Impero ottomano.", 'Crkva Sveti Spas, Skopje'),
  ],
  oslo: [
    G('Henrik Ibsen', '1828–1906', 'Drammaturgo', 'Autore di «Casa di bambola» e «Peer Gynt», portò sul palco la vita borghese e i diritti delle donne.', 'Vår Frelsers gravlund, Oslo'),
    G('Edvard Munch', '1863–1944', 'Pittore', "Dipinse «L'urlo», l'immagine più famosa dell'angoscia moderna.", 'Vår Frelsers gravlund, Oslo'),
    G('Bjørnstjerne Bjørnson', '1832–1910', 'Scrittore', "Premio Nobel per la letteratura nel 1903, scrisse il testo dell'inno nazionale norvegese.", 'Vår Frelsers gravlund, Oslo'),
  ],
  varsavia: [
    G('Irena Sendler', '1910–2008', 'Assistente sociale', 'Salvò circa 2.500 bambini ebrei dal ghetto di Varsavia, nascondendo i loro nomi in barattoli sotto un albero.', 'Cmentarz Powązkowski, Warszawa'),
    G('Krzysztof Kieślowski', '1941–1996', 'Regista', 'Autore del «Decalogo» e della trilogia «Tre colori».', 'Cmentarz Powązkowski, Warszawa'),
    G('Stanisław Moniuszko', '1819–1872', 'Compositore', "Padre dell'opera nazionale polacca, autore di «Halka».", 'Cmentarz Powązkowski, Warszawa'),
  ],
  lisbona: [
    G('Vasco da Gama', '1469 ca.–1524', 'Navigatore', "Nel 1498 fu il primo europeo a raggiungere l'India per mare, doppiando l'Africa.", 'Mosteiro dos Jerónimos, Lisboa'),
    G('Fernando Pessoa', '1888–1935', 'Poeta', "Scrisse con decine di nomi diversi, gli eteronimi; il suo «Libro dell'inquietudine» è un classico.", 'Mosteiro dos Jerónimos, Lisboa'),
    G('Amália Rodrigues', '1920–1999', 'Cantante di fado', 'La «regina del fado» portò la malinconia di Lisbona nei teatri di tutto il mondo.', 'Panteão Nacional, Lisboa'),
  ],
  bucarest: [
    G('Mihai Eminescu', '1850–1889', 'Poeta', 'Il poeta nazionale della Romania, autore di «Luceafărul», il poema più amato del Paese.', 'Cimitirul Bellu, București'),
    G('Ion Luca Caragiale', '1852–1912', 'Drammaturgo', 'Con commedie come «Una lettera perduta» prese in giro con ironia la società romena.', 'Cimitirul Bellu, București'),
    G('Maria Tănase', '1913–1963', 'Cantante', 'La voce della musica popolare romena, chiamata la «Piaf della Romania».', 'Cimitirul Bellu, București'),
  ],
  sanmarino: [
    G('San Marino (il Santo)', 'IV secolo', 'Santo fondatore', 'Scalpellino dalmata, secondo la tradizione fondò sul monte Titano nel 301 la comunità che diventò la Repubblica più antica del mondo.', 'Basilica di San Marino'),
  ],
  belgrado: [
    G('Ivo Andrić', '1892–1975', 'Scrittore', 'Premio Nobel nel 1961, autore de «Il ponte sulla Drina», saga di un ponte e dei popoli dei Balcani.', 'Novo groblje, Beograd'),
    G('Branislav Nušić', '1864–1938', 'Commediografo', 'Il grande autore comico serbo: nelle sue commedie prese in giro la burocrazia e la vanità.', 'Novo groblje, Beograd'),
    G('Vuk Karadžić', '1787–1864', 'Linguista', "Riformò l'alfabeto cirillico serbo con la regola «scrivi come parli».", 'Saborna crkva, Beograd'),
  ],
  bratislava: [
    G('Alexander Dubček', '1921–1992', 'Politico', 'Volto della Primavera di Praga del 1968 e del «socialismo dal volto umano»; dopo la Rivoluzione di velluto presiedette il parlamento cecoslovacco.', 'Cintorín Slávičie údolie, Bratislava'),
  ],
  lubiana: [
    G('Jože Plečnik', '1872–1957', 'Architetto', 'Ridisegnò Lubiana con ponti, piazze e il Triplice ponte; le sue opere sono patrimonio UNESCO.', 'Žale, Ljubljana'),
  ],
  madrid: [
    G('Miguel de Cervantes', '1547–1616', 'Scrittore', 'Autore del «Don Chisciotte», il primo romanzo moderno; i suoi resti sono stati ritrovati nel 2015.', 'Convento de las Trinitarias Descalzas, Madrid'),
    G('Francisco Goya', '1746–1828', 'Pittore', 'Pittore di corte e testimone degli orrori della guerra; riposa sotto i suoi stessi affreschi.', 'Ermita de San Antonio de la Florida, Madrid'),
  ],
  stoccolma: [
    G('Greta Garbo', '1905–1990', 'Attrice', 'La «Divina» del cinema di Hollywood: si ritirò a 36 anni, lasciando un mito.', 'Skogskyrkogården, Stockholm'),
    G('Avicii', '1989–2018', 'DJ e produttore', 'Tim Bergling, autore di «Wake Me Up» e «Levels», portò la musica elettronica svedese in tutto il mondo.', 'Skogskyrkogården, Stockholm'),
    G('Alfred Nobel', '1833–1896', 'Chimico e inventore', 'Inventò la dinamite e lasciò il suo patrimonio per creare i premi Nobel.', 'Norra begravningsplatsen, Solna'),
  ],
  berna: [
    G('Paul Klee', '1879–1940', 'Pittore', 'Maestro del colore e insegnante al Bauhaus; lo Zentrum Paul Klee di Berna custodisce migliaia delle sue opere.', 'Schosshaldenfriedhof, Bern'),
  ],
  kiev: [
    G('Lesja Ukrajinka', '1871–1913', 'Poetessa', 'La più grande poetessa ucraina, autrice del dramma fiabesco «Il canto della foresta».', 'Baikove kladovyshche, Kyiv'),
    G("Valerij Lobanovs'kyj", '1939–2002', 'Allenatore di calcio', 'Allenatore leggendario della Dinamo Kiev, vinse due Coppe delle Coppe con un calcio scientifico.', 'Baikove kladovyshche, Kyiv'),
    G("Mychajlo Hruševs'kyj", '1866–1934', 'Storico e politico', "Grande storico dell'Ucraina, nel 1917-1918 presiedette la Rada Centrale della prima Repubblica ucraina.", 'Baikove kladovyshche, Kyiv'),
  ],
  pristina: [
    G('Ibrahim Rugova', '1944–2006', 'Presidente del Kosovo', 'Scrittore e politico, guidò la resistenza pacifica degli albanesi del Kosovo: lo chiamavano il «Gandhi dei Balcani».', 'Varrezat e Dëshmorëve, Prishtinë'),
  ],
  vaticano: [
    G('San Pietro apostolo', '† 64-67 ca.', 'Apostolo e primo papa', 'Pescatore di Galilea, fu scelto da Gesù come pietra della Chiesa e morì martire a Roma.', 'Basilica di San Pietro, Città del Vaticano'),
    G('Papa Giovanni Paolo II', '1920–2005', 'Papa', 'Il papa polacco che viaggiò in tutto il mondo e amava i giovani; è santo dal 2014.', 'Basilica di San Pietro, Città del Vaticano'),
    G('Papa Giovanni XXIII', '1881–1963', 'Papa', 'Il «papa buono» aprì il Concilio Vaticano II; è santo dal 2014.', 'Basilica di San Pietro, Città del Vaticano'),
  ],
};

/** Tombe celebri della città (al massimo 3), nell'ordine del viale. */
export function gravesFor(cityId) {
  return (FAMOUS_GRAVES[cityId] || []).slice(0, 3);
}

/** Santi e papi: tomba ad altare con la croce (le altre tombe non hanno simboli religiosi). */
export function isSaintGrave(g) {
  return /^(San |Sant'|Santa |Santo |Papa )/.test(g.name);
}
