# Toets: eisen aan een recept (fase 3, F0)

Status: besloten (2026-12-12): K1–K7, review (R1–R4) verwerkt; bijgewerkt
na F4 (2026-12-17): K7 vervangen door een harde blokkade, het maximum per
etmaal uit de dosering (#131); de proef met een apotheker (F5) volgt
Hoort bij: [plan fase 3](../plans/2026-12-12-fase-3-medicatie.md) (M2, V6,
V11, U6–U8), [plan F0](../plans/2026-12-12-f0-recepteisen.md); issue #54
Bronnen: zie *Bronnen* onderaan. Gelezen op 2026-12-12 in de geldende versie
(open data van de Wettenbank).

Eigen toets, **geen juridisch advies**. Opnieuw lezen vóór de afronding van
fase 3 (F6) en bij elke wijziging van de bronnen.

## Kort
Het afgedrukte recept van Dahis kan voldoen aan de definitie van *recept* in
de Geneesmiddelenwet; alle gegevens zijn er (voorschrijver, patiënt, middel,
hoeveelheid, sterkte, wijze van gebruik, handtekening). Daarbovenop gelden:

- voor **23 werkzame stoffen** de reden van voorschrijven op het recept
  (Regeling Geneesmiddelenwet art. 6.11), ook als zo'n stof op een
  Opiumwetrecept staat (K4);
- voor een **Opiumwetrecept** de eisen van Opiumwetbesluit art. 3: een eigen
  blad, ondertekend met de datum van ondertekening, de hoeveelheid en het
  aantal herhalingen voluit in letters, en het maximum per etmaal. Art. 3
  geldt niet voor elk middel van lijst I of II (art. 8).

Of een afgedrukte handtekening telt als *ondertekend*, zegt de wet niet. De
gebruiker legt dat voor aan een apotheker (F5, K1); wordt ze afgewezen, dan
wordt de lege regel om met de hand te tekenen de standaard.

## Wettelijke basis

**Geneesmiddelenwet (Gmw) art. 1, eerste lid, onderdeel pp** (BWBR0021505,
toestand 2025-09-09; art. 1 laatst gewijzigd bij Stb. 2022, 34, in werking
31-01-2022, dus geen nieuwere versie dan die van de eerste stand in het plan):

> recept: een door een met naam en werkadres aangeduide beroepsbeoefenaar als
> bedoeld in artikel 36, veertiende lid, van de [Wet BIG] dan wel een daartoe
> in een andere lidstaat bevoegde beroepsbeoefenaar, opgesteld document
> waarin aan een persoon of instantie als bedoeld in artikel 61, eerste lid,
> een voorschrift wordt gegeven om een met zijn stofnaam of merknaam
> aangeduid geneesmiddel in de aangegeven hoeveelheid, sterkte en wijze van
> gebruik ter hand te stellen aan een te identificeren patiënt, en dat is
> ondertekend door de desbetreffende beroepsbeoefenaar dan wel, zonder te
> zijn ondertekend, met een zodanige code is beveiligd dat een daartoe
> bevoegde persoon of instantie de authenticiteit ervan kan vaststellen;

**Gmw art. 61, eerste lid**: UR- en UA-geneesmiddelen ter hand stellen mogen
alleen (a) apothekers die hun beroep in een apotheek uitoefenen, (b)
huisartsen met een vergunning (apotheekhoudend) en (c) bij ministeriële
regeling aangewezen personen en instanties. Het recept richt zich dus tot
zo'n terhandsteller; een bepaalde apotheek noemen is niet verplicht (V9 past).

## Checklist A: elk recept
"F4" is de taak die het bouwt en test. Gegevens uit de kluis komen alleen op
het papier, nooit in een logregel (formaat §8).

| # | Eis | Bron | In Dahis | F4 bouwt en test |
|---|---|---|---|---|
| A1 | Voorschrijver bevoegd, met naam en werkadres | Gmw art. 1 pp; Wet BIG art. 36 lid 14 | `prescriber`: alle tien velden (K6): naam, presentatierol, BIG, AGB, praktijk, adres, postcode, plaats, telefoon, e-mail | Kop van het recept met alle velden; test dat geen veld ontbreekt |
| A2 | Gericht aan een terhandsteller | Gmw art. 1 pp, art. 61 lid 1 | De bekende apotheek van de patiënt (`patient`), anders niets (V9) | Apotheek op het recept als ingevuld; leeg blijft leeg |
| A3 | Geneesmiddel met stofnaam of merknaam | Gmw art. 1 pp | Productnaam en werkzame stoffen uit de naslag (M3); vrije tekst gemarkeerd als *niet gecodeerd* (V7) | Naam groot op het recept; vrije tekst gemarkeerd als *niet gecodeerd* (V7) |
| A4 | Hoeveelheid | Gmw art. 1 pp | Verstrekkingsverzoek: hoeveelheid met eenheid (M4, voorzet dosering × duur, V2), op elk recept een geheel getal (plan F4, P5). De voorzet wordt naar boven afgerond; bij zo nodig blijft de hoeveelheid leeg en moet de arts haar invullen | Hoeveelheid met eenheid; bij een Opiumwetrecept ook B4; tests voor afronden, zo nodig en een decimaal getal |
| A5 | Sterkte | Gmw art. 1 pp | Bij het middel (uit de naam afgeleid, aanpasbaar; M3) | Sterkte bij de naam |
| A6 | Wijze van gebruik | Gmw art. 1 pp | Gebruiksvoorschrift uit de gestructureerde dosering (M4, V1) | Leesbare tekst per soort dosering; tests |
| A7 | Patiënt te identificeren | Gmw art. 1 pp | Uit `patient`, per gegeven: naam (geslachtsnaam met voorvoegsels volgens het naamgebruik), geboortedatum, adres (straat en huisnummer, postcode) en woonplaats; geen patiëntnummer (V5). Ontbreekt een van deze gegevens, dan gaat het receptscherm niet open en noemt de app wat ontbreekt (harde blokkade, plan F4; vervangt K7) | Elk gegeven op het recept; geen patiëntnummer; test met een dossier zonder adres of woonplaats: blokkade met het ontbrekende gegeven, geen receptscherm |
| A8 | Ondertekend (of met een code beveiligd) | Gmw art. 1 pp | Afgedrukte handtekening uit `signature` (V6); optioneel een lege regel (M2). Oordeel apotheker in F5 (K1) | Handtekening of lege regel; keuze per afdruk |
| A9 | Datum | (praktijk; de datum van ondertekening is voor het Opiumwetrecept verplicht, B3) | Datum van het verstrekkingsverzoek | Datum op elk recept; herdruk zie A12 |
| A10 | Herhalen alleen zo vaak als op het recept staat | Besluit Gmw art. 6 lid 1 | Dahis zet geen herhalingen op een recept; een herhaalrecept is een nieuw recept (M12) | Geen herhaalregel op een gewoon recept. Let op: anticonceptiva en insuline worden ook zonder vermelding herhaald, tenzij "slechts eenmaal" op het recept staat (Besluit art. 6 lid 2, Regeling art. 6.8); Dahis doet daar niets mee |
| A11 | Reden van voorschrijven bij 23 werkzame stoffen | Gmw art. 68 lid 2; Regeling Gmw art. 6.11 en bijlage | De lijst van de bijlage zit in de app (openbare wettekst). Het vinkje *reden op het recept* staat standaard uit en is aan te vinken (V4). Bij een stof van de lijst, ook in een combinatie of op een Opiumwetrecept, staat het **altijd aan en is het niet uit te zetten**, met de uitleg "wettelijk verplicht" (K4). Een Opiumwetrecept met een middel buiten de lijst volgt de standaard: art. 3 Opiumwetbesluit vraagt de wijze van gebruik, niet de reden (review R4). De reden is de ICPC en titel van de episode; die is altijd ingevuld, want een afspraak hoort verplicht bij een episode (M5) | Tests met verzonnen middelen: standaard uit en aan te vinken bij een gewoon middel; bij een stof van de lijst en een combinatiepreparaat met zo'n stof aan en niet uit te zetten; bij een Opiumwetrecept met een middel buiten de lijst standaard uit en aan te vinken, zonder "wettelijk verplicht"; reden op de afdruk; een afspraak zonder episode is niet op te slaan |
| A12 | Herdruk | (geen wettelijke eis; risico op dubbele aflevering) | Drie datums, elk met een eigen label: de **receptdatum** blijft de oorspronkelijke datum (V8); "Herdruk, vervangt het recept van ‹receptdatum›" met de **herdrukdatum** (K5); de **datum van ondertekening** is de datum van deze afdruk, bij een herdruk dus de herdrukdatum (B3). "Gecorrigeerd op" na een correctie (R2) | Tests: afdrukken → corrigeren → herdrukken; herdruk op een latere dag: receptdatum ongewijzigd, herdrukdatum en datum van ondertekening gelijk aan de dag van de herdruk |

**Bijlage bij Regeling Gmw art. 6.11** (reden van voorschrijven verplicht):
azathioprine, carbamazepine, chloroquine, ciclosporine, colchicine, danazol,
dapson, fenytoïne, fluconazol, flucytosine, ketoconazol, lithiumcarbonaat,
methotrexaat, metronidazol, minocycline, paromomycine, ribafutine,
rifampicine, sulfasalazine, tacrolimus, trimethoprim, valaciclovir,
valproïnezuur (stand 2013, ongewijzigd in de toestand van 2026-01-01).
Koppeling in de app ([plan F1](../plans/2026-12-13-f1-naslag-geneesmiddelen.md),
`app/js/wetlijsten.js`): een werkzame stof telt als haar naam gelijk is aan
een stof van de lijst of alleen in de uitgang verschilt (zout,
watergehalte), ook in een combinatie en ongeacht de toedieningsweg (O3, O4).
Natriumvalproaat telt als valproïnezuur (O3). "Ribafutine" in de bijlage is
vermoedelijk een tikfout; rifabutine telt mee (O5).

## Checklist B: Opiumwetrecept

### Wanneer geldt het (K2)
Voorschrijven op recept mag alleen voor middelen uit bijlage 1 van het
Opiumwetbesluit (art. 2 lid 1; Opiumwet art. 4); dat blijft de
verantwoordelijkheid van de arts. De eisen van **art. 3** gelden voor:

- middelen met een stof van **lijst I**;
- middelen met een stof van **lijst II** als het een van deze tien is:
  amobarbital, buprenorfine, butalbital, cathine, cyclobarbital,
  flunitrazepam, gluthethimide, hennep, pentazocine, pentobarbital
  (art. 8 lid 1);
- **niet** voor de preparaten van art. 8 lid 2 (onder meer codeïne,
  dihydrocodeïne, ethylmorfine en verwante stoffen tot 100 mg per
  doseringseenheid in een preparaat met een of meer andere bestanddelen, of
  tot 2,5 % in een onverdeeld preparaat); die worden wel alleen op recept
  afgeleverd (art. 8 lid 3).

Besluit K2: het kenmerk heet *Opiumwetrecept (art. 3)* en volgt uit de
naslag (lijst I en de tien stoffen van lijst II). Bij die middelen is het
**altijd** zichtbaar en niet uit te zetten. Uitgewerkt in het
[plan F1](../plans/2026-12-13-f1-naslag-geneesmiddelen.md) (O1, O2):

- een stof telt als haar naam gelijk is aan een naam van de lijst of alleen
  in de uitgang verschilt (*oxycodonhydrochloride*); een voorvoegsel telt
  niet (*esketamine*, *lisdexamfetamine*: dat zijn andere stoffen). Een stof
  van lijst I telt altijd, ook onder een andere naam (O6): natriumoxybaat
  (*natriumhydroxybutyraat*) telt als GHB. Sativex (*cannabis sativa*) telt
  als hennep;
- art. 8 lid 2 onder a: de app past de uitzondering alleen toe als die zeker
  uit de naslag volgt (alleen stoffen van onderdeel a, een andere werkzame
  stof, ten hoogste 100 mg per doseringseenheid of 2,5 % onverdeeld); anders
  het kenmerk. Als *ander bestanddeel* telt alleen een andere werkzame stof,
  geen hulpstof (O1b). De overige onderdelen (b–h) past de app niet toe;
- vrije tekst: geen controle; de arts vinkt het kenmerk zelf aan.

### Eisen (Opiumwetbesluit art. 3)
| # | Eis | Bron | In Dahis | F4 bouwt en test |
|---|---|---|---|---|
| B1 | Elk middel op een afzonderlijk recept | art. 3 lid 1 | Eigen blad (V5) | Nooit twee middelen op een Opiumwetblad |
| B2 | In onuitwisbare letters | art. 3 lid 2 | Afgedrukt (laser of inkt) | – |
| B3 | Ondertekend, met de datum van ondertekening | art. 3 lid 2 | Handtekening volgens V6 (K1) met "Datum ondertekening": de datum van deze afdruk (bij een eerste afdruk gelijk aan de receptdatum, bij een herdruk de herdrukdatum, A12). Plan B na afwijzing in F5: lege regel om te tekenen en een lege plek voor de datum, met de hand in te vullen | Datum bij de handtekening; herdruk op een latere dag (A12) |
| B4 | Naam van het middel en de hoeveelheid **voluit in letters** | art. 3 lid 2 b | Hoeveelheid in cijfers én letters, bijvoorbeeld "30 (dertig) tabletten"; alleen een geheel getal, de arts rondt af (K3) | Getal naar Nederlandse tekst, tests over grenzen; geen decimaal getal toegestaan |
| B5 | Voorschrijver: naam en voorletters, adres, woonplaats, telefoonnummer | art. 3 lid 2 a | `prescriber` (alle velden, K6) | Als A1 |
| B6 | Patiënt: naam en voorletters, adres, woonplaats | art. 3 lid 3 a | Per gegeven: geslachtsnaam (als A7), **voorletters** (afgeleid uit de voornamen, of het veld voorletters), adres en **woonplaats**. Ontbreekt een van deze gegevens, dan gaat het receptscherm niet open en noemt de app wat ontbreekt (als A7) | Voorletters en woonplaats apart getest; afleiden van voorletters uit voornamen; test met een dossier zonder voorletters of voornamen: blokkade |
| B7 | Wijze van gebruik met de **per etmaal ten hoogste te gebruiken hoeveelheid** | art. 3 lid 3 b | Altijd op het Opiumwetrecept, ook bij een vaste dosering (K3). Het maximum volgt uit de dosering: aantal keer × per keer, of de som van de dagdelen; het wordt niet apart ingevuld of opgeslagen (#131, plan F4 P2) | Op het Opiumwetblad, ook in letters ("4 (vier) tabletten per etmaal"); tests |
| B8 | Toegelaten aantal herhalingen, **voluit in letters** | art. 3 lid 3 c | "Herhalingen: geen" (K3) | Op elk Opiumwetrecept |
| – | "in manu medici" | art. 3 lid 4 | Niet van toepassing (de voorschrijver levert niet zelf af) | – |

Een recept aanbieden met een andere naam of een ander adres dan dat van de
patiënt is verboden (Opiumwet art. 4 lid 3); de gegevens komen daarom altijd
uit het record `patient` en zijn op het recept niet met de hand te wijzigen.

## Besluiten (gebruiker, 2026-12-12)
| # | Vraag | Besluit |
|---|---|---|
| K1 | Handtekening op een Opiumwetrecept | Zoals V6: standaard afgedrukt. De apotheker beoordeelt in F5 of dat voldoet; bij afwijzing wordt de lege regel om met de hand te tekenen en dateren de standaard (plan B) |
| K2 | Wanneer is iets een Opiumwetrecept | Kenmerk *Opiumwetrecept (art. 3)* volgens art. 3 en 8, uit de naslag; bij die middelen altijd duidelijk en niet uit te zetten. Twijfelgevallen uitgewerkt in het plan van F1 (O1, O2) |
| K3 | Hoeveelheid en herhalingen in letters | Hoeveelheid in cijfers en letters, alleen een geheel getal (de arts rondt af); "Herhalingen: geen"; maximum per etmaal verplicht |
| K4 | Reden van voorschrijven bij de 23 stoffen | De lijst zit in de app. Het vinkje staat standaard uit en is aan te vinken; bij de 23 stoffen altijd aan en niet uit te zetten, met de uitleg "wettelijk verplicht" (aangescherpt na review R1). Een Opiumwetrecept met een middel buiten de lijst volgt de standaard; de wet eist daar geen reden (review R4). Administratieve wettelijke eis, geen klinische beslisondersteuning (MDR-toets) |
| K5 | Herdruk | "Herdruk, vervangt het recept van ‹datum›", naast V8; de handtekening volgt K1 |
| K6 | Gegevens van de voorschrijver | Alle tien velden op het recept; meer dan de wet vraagt, zodat de apotheek alles kan vinden |
| K7 | Ontbrekend verplicht patiëntgegeven (review R2) | **Vervangen (gebruiker, 2026-12-17, plan F4):** een harde blokkade. Het receptscherm gaat niet open als van de patiënt naam, voorletters, geboortedatum, adres, postcode of woonplaats ontbreekt, of als de gegevens van de voorschrijver onvolledig zijn; de melding noemt wat ontbreekt. Reden: een onvolledig recept wordt geweigerd, beter vooraf aanvullen. Eerder: een waarschuwing, afdrukken bleef mogelijk |

## Zachte normen

**KNMG-richtlijn *Elektronisch voorschrijven* (2013).** Voorschrijven via een
elektronisch voorschrijfsysteem (EVS) is sinds 2015 de norm; met de hand
voorschrijven alleen in uitzonderingssituaties (art. 4). Tuchtcolleges toetsen
daaraan. **Verantwoording (gebruiker, 2026-12-12, U8, V10):** Dahis wordt
alleen gebruikt in uitzonderingssituaties: recepten voor naasten, buiten de
praktijk van de gebruiker als huisarts. Die vallen niet binnen de gebruikelijke
routes of het HIS, dus er is geen alternatief. De gebruiker is zelfstandig
bevoegd om voor te schrijven (Wet BIG art. 36 lid 14). Verder onderzoek naar
andere normen is niet nodig (besluit gebruiker).

**Gmw art. 67** (verbod op voorschrijven via internet aan iemand die de
voorschrijver niet kent): niet van toepassing; Dahis drukt af en de
voorschrijver kent de patiënt.

**Apotheek.** Een apotheek heeft geen afleverplicht en mag weigeren bij twijfel
over echtheid, inhoud of leesbaarheid (KNMP). Daarom de proef in F5.

## Bewuste afwijkingen
- Geen elektronisch voorschrift en geen medicatievoorschrift-bericht: het
  afgedrukte recept bevat de gegevens van dat bericht (actuele afspraak en
  verstrekkingsverzoek), maar er gaat niets over het netwerk (`CLAUDE.md` §1).
- Geen medicatiebewaking, interactiecontrole of doseeradvies (MDR-toets).
- Geen herhalingen op een recept (A10); een herhaalrecept is een nieuw recept.
- Geen EU-gegevens volgens Regeling Gmw art. 6.14 (alleen op verzoek van de
  patiënt bij gebruik in een andere lidstaat); buiten de omvang.

## Proef met een apotheker (F5)
Nog te doen. De gebruiker legt een afgedrukt testrecept (verzonnen patiënt)
voor, ook een Opiumwetrecept, met de vragen: is het compleet en leesbaar, en
voldoet de afgedrukte handtekening (K1)? Uitkomst hier.

## Bronnen
Gelezen op 2026-12-12 via de open data van de Wettenbank
(`zoekservice.overheid.nl`, geldend op 2026-12-12, en
`repository.officiele-overheidspublicaties.nl`); te raadplegen op
wetten.overheid.nl.

| Regeling | BWB-id | Toestand | Artikelen |
|---|---|---|---|
| Geneesmiddelenwet | BWBR0021505 | 2025-09-09 | 1 lid 1 pp, 61 lid 1, 67, 68 lid 2 |
| Besluit Geneesmiddelenwet | BWBR0021672 | 2018-08-01 | 6 |
| Regeling Geneesmiddelenwet | BWBR0022160 | 2026-01-01 | 6.8, 6.11 met bijlage, 6.14 |
| Opiumwet | BWBR0001941 | 2026-11-26 | 4 |
| Opiumwetbesluit | BWBR0014405 | 2023-01-01 | 2, 3, 8 |

Verder: KNMG-richtlijn *Elektronisch voorschrijven* (2013) en de KNMP over de
afleverplicht, aangeleverd door de gebruiker (plan fase 3, M2).
