# AVG: verwerkingsregister en uitgangspunten

Beginversie, bij te houden naarmate de app groeit. Geen juridisch advies.
Bijgewerkt in de compliance-toets van 2026-11-26; zie ook de
[DPIA](dpia.md) (concept), de [MDR-toets](mdr.md) en
[vóór echte dossiers](voor-echte-dossiers.md).

## Verwerkingsverantwoordelijke
De arts die de app gebruikt, in de rol van BIG-geregistreerd
zorgverlener. De eigen gegevens als voorschrijver (naam, beroep, BIG-nummer,
AGB-code, praktijk, adres, telefoon, e-mail) staan vanaf versie 0.5.0
versleuteld in de app (record `prescriber`, vaste stap na de eerste
ontgrendeling) en gaan mee in de back-up; nooit in deze repository. Vanaf
0.5.2 hoort daar de **handtekening** bij (record `signature`): getekend of uit
een afbeelding gemaakt, alleen een verkleind plaatje zwart op transparant,
nooit het originele bestand; versleuteld, in de back-up, en nooit in de
repository, tests of het ontwerpcanvas (alleen verzonnen krabbels). Misbruik
(vervalsing) is het belangrijkste risico; maatregel: alleen in de
versleutelde kluis en de versleutelde back-up.

Vanaf 0.6.0 (fase 2, E1) kan de app **persoonsgegevens van patiënten**
bewaren (record `patient`, met een patiëntnummer `DH000001`, …; formaat
§6.3). Tot de review van de keten en het vaststellen van formaat 1 alleen
**testgegevens** ([vóór echte dossiers](voor-echte-dossiers.md)). Het
patiëntnummer is het pseudoniem in het incidentenregister; de koppeling met
de persoon staat alleen in de versleutelde app. Vanaf 0.6.1 (E2) zijn er
schermen: lijst, zoeken, nieuwe patiënt, persoonsgegevens bekijken en
wijzigen. Zoeken gebeurt alleen in het geheugen; de zoektekst wordt nergens
bewaard. Elke keer dat een patiënt wordt geopend, staat er een regel in het
logboek (zonder inhoud).

Vanaf 0.7.0 (E3) heeft elke patiënt een dossier met **overgevoeligheden**
(medicatie en overig) en **episodes** met een ICPC-code, elk als eigen
versleuteld record (formaat §6.3). Gegevens worden afgesloten, niet
verwijderd; een correctie staat apart in het logboek (`correction`). Een heel
dossier kan **op verzoek van de patiënt** worden vernietigd, na bevestiging
met het patiëntnummer; het nummer wordt niet opnieuw uitgegeven. De
ICPC-tabel (NHG-Tabel 24) laadt de gebruiker zelf in; die staat buiten de
kluis en de back-up op het toestel en bevat geen persoonsgegevens.

## Verwerking: persoonlijk patiëntendossier

| Onderdeel | Invulling |
|---|---|
| Doel | Verlenen en vastleggen van zorg aan zichzelf, gezinsleden en vrienden; voorschrijven van geneesmiddelen |
| Grondslag | Art. 6 lid 1 sub b/c (behandelovereenkomst, WGBO-dossierplicht); uitzondering verwerkingsverbod art. 9 lid 2 sub h, met beroepsgeheim (art. 9 lid 3) |
| Betrokkenen | De arts zelf, gezinsleden, vrienden |
| Gegevens | Naam (geslachtsnaam, voorvoegsels, naam echtgenoot, naamgebruik, voornamen of voorletters, roepnaam), geboortedatum, geslacht, relatie tot de arts, adres, contactgegevens, BSN (optioneel), huisarts, apotheek, verzekering met polisnummer, patiëntnummer, allergieën, voorgeschiedenis, medicatie, recepten |
| Ontvangers | Geen. Recepten gaan op papier naar de apotheek via de patiënt |
| Verwerkers | Zie *Verwerkers en diensten* hieronder |
| Doorgifte buiten EER | Geen |
| Bewaartermijn | 20 jaar na de laatste wijziging van het dossier (WGBO art. 7:454), of langer als goed hulpverlenerschap dat vraagt; daarna vernietigen. De app toont de datum onder *Dossier acties* (vanaf 0.7.2) |
| Beveiliging | Versleuteld op het toestel (AES-GCM-256), hoofdwachtwoord + schermvergrendeling, automatisch vergrendelen, auditlog; zie `nen7510.md` |

## Verwerkers en diensten
| Dienst | Wat er staat | Persoonsgegevens? | Afspraak |
|---|---|---|---|
| Telefoon (Chrome, IndexedDB) | Alle dossiers, versleuteld | Ja, alleen versleuteld | Eigen toestel; geen verwerker |
| OneDrive (privéaccount Microsoft) | Versleutelde back-ups (`.dahis`); compliance-documenten (besluitenlog, DPIA-besluit, incidentenregister, checklist apparaten) | Back-ups: versleuteld, Microsoft heeft de sleutel niet. Incidentenregister: alleen patiëntnummers (gepseudonimiseerd, blijven persoonsgegevens). Eigen naam van de arts in de besluiten | Geen verwerkersovereenkomst (privéaccount). Restrisico geaccepteerd door de verwerkingsverantwoordelijke, 2026-11-26 ([DPIA](dpia.md) §6) |
| GitHub (repository, Pages) | Code en documentatie, openbaar | Nee (regel in `CLAUDE.md`, `privacy_check.py` in CI) | Geen verwerker |
| Google Calendar (agenda *App onderhoud*) | Onderhoudsafspraken (hersteltest, updates, herziening) | Nee | Geen verwerker |
| Claude (ontwikkeling) | Code en documentatie | Nee: nooit echte gegevens in sessies, issues of documenten | Geen verwerker |

### Incidentenregister en pseudonimisering
- Het incidentenregister staat op OneDrive en bevat per incident alleen
  **patiëntnummers**, geen namen, geboortedata of andere details die naar
  een persoon leiden (dus ook niet "mijn dochter" of een datum met een
  diagnose).
- De koppeling van nummer naar persoon staat **niet** op OneDrive. Tot
  fase 2 zijn er geen echte patiënten; daarna staat de koppeling
  versleuteld in de app zelf.
- Gepseudonimiseerde gegevens blijven persoonsgegevens (AVG overweging 26);
  daarom geldt het restrisico van OneDrive hierboven ook voor het register.

## Rechten van betrokkenen
- **Inzage en afschrift** (AVG art. 15, WGBO art. 7:456): *Dossier →
  Dossieroverzicht → Volledig dossier* (vanaf 0.7.2), af te drukken of als
  PDF op te slaan; eerst een melding dat de afdruk niet versleuteld is, en
  een regel `print` in het logboek. Wie het dossier wanneer inzag, staat in
  *Dossier log*. Eerste afschrift kosteloos.
- **Correctie/aanvulling** (art. 16, WGBO): wijzigen met versie­geschiedenis;
  een eigen verklaring van de patiënt kan worden toegevoegd. Vanaf 0.8.0
  (#75) zijn bij elk gegeven en bij de persoonsgegevens alle eerdere
  versies in te zien (*Eerdere versies*), met per versie wat er anders is
  en of het een correctie was.
- **Vernietiging** (WGBO art. 7:455): op verzoek, tenzij een aanmerkelijk
  belang van een ander zich verzet. In de app: *Dossier acties* →
  *Dossier vernietigen* (vanaf 0.7.0). Het logboek bewaart per record een
  regel `destroy` zonder inhoud; dat is de vastlegging dat het verzoek is
  uitgevoerd.
- **Informeren**: elke betrokkene weet dat er een dossier wordt bijgehouden
  en waarom (mondeling volstaat; vastleggen in het dossier).

## Back-ups
- Back-ups zijn versleuteld (zie `docs/formaat.md`) en worden minstens
  wekelijks gemaakt; de app herinnert eraan na 7 dagen. De app downloadt
  het bestand (Delen via het deelmenu werkt niet op de OnePlus, issue #30);
  bewaar het daarna op
  OneDrive (zie *Verwerkers en diensten*). Vanaf 0.8.0 (#24) vink je daarna
  in de app aan dat het bestand daar staat; de herinnering telt vanaf die
  bevestiging.
- **Hersteltest**: elk kwartaal volgens de
  [herstelprocedure](herstelprocedure.md) §6 (agenda *App onderhoud*).
- **Bestemming**: back-ups gaan alleen naar Downloads op de telefoon en de
  afgesproken privé-OneDrive; niet per mail en niet naar andere diensten. De
  app verwijst bij Downloaden naar de afgesproken cloudmap. Rol van
  de aanbieder, art. 28 AVG en doorgifte buiten de EER: nog te beoordelen
  vóór echte dossiers ([#25](https://github.com/DrArts87/dahis/issues/25)).
- **Bewaarbeleid**: bewaar de laatste vier wekelijkse back-ups en verwijder
  oudere, in Downloads én op OneDrive, **ook uit de prullenbak** (OneDrive
  bewaart verwijderde bestanden standaard nog ongeveer 30 dagen) en let op
  versiegeschiedenis. Zonder het legen van de prullenbak staat een
  vernietigd dossier eerder ongeveer acht dan vier weken in back-ups. Hoe dat
  wordt gecontroleerd, hoort bij #25. Na downloaden herinnert de
  app eraan, met de datum van de vorige back-up (vanaf 0.4.0,
  [#19](https://github.com/DrArts87/dahis/issues/19)); de app kan niet zien
  welke bestanden er buiten de app staan.
- **Vernietiging** (WGBO art. 7:455): de app wist een vernietigd dossier uit
  de actieve opslag, maar kan back-upbestanden buiten de app niet wissen.
  Door het bewaarbeleid bestaan vernietigde gegevens hooguit ongeveer vier
  weken in back-ups. Maak na een vernietiging direct een nieuwe back-up. Wie
  een back-up van vóór een vernietiging terugzet, voert de vernietiging
  opnieuw uit.

### Cloudopslag van back-ups beoordelen (#25)
Invulkader voor de verwerkingsverantwoordelijke, vóór echte dossiers
([#25](https://github.com/DrArts87/dahis/issues/25), plan E6). De vragen
komen uit het issue. Claude vult hier niets in: dit is een eigen
beoordeling, geen juridisch advies. Na het invullen gaat #25 dicht (in de PR
met de antwoorden) en gaat het punt op [vóór echte dossiers](voor-echte-dossiers.md)
op ☑.

| # | Vraag | Antwoord en onderbouwing | Datum |
|---|---|---|---|
| C1 | Welke bestemmingen voor back-ups van echte gegevens zijn toegestaan? (nu: Downloads op de telefoon en de privé-OneDrive; niet per mail) | *In te vullen* | |
| C2 | Welke rol heeft de aanbieder (verwerker of niet), en waarom? | *In te vullen* | |
| C3 | Als verwerker: welke afspraken vraagt art. 28 AVG, en zijn die met een privé-account te maken? Zo niet: welke andere bestemming (bijvoorbeeld een tweede eigen apparaat of een versleutelde USB-stick)? | *In te vullen* | |
| C4 | Hoe is doorgifte buiten de EER (AVG hoofdstuk V) beoordeeld? | *In te vullen* | |
| C5 | Hoe wordt het wekelijks verwijderen gecontroleerd, inclusief prullenbak en versiegeschiedenis? | *In te vullen* | |

## Logboek: bewaartermijn
Besluit verwerkingsverantwoordelijke 2026-12-11 (review van de keten, N10).
De regeling bij NEN 7513 noemt minimaal **vijf jaar** vanaf het schrijven van
een logregel ([Stcrt. 2019, 38007](https://zoek.officielebekendmakingen.nl/stcrt-2019-38007.html)).
- **Actieve opslag**: alle regels blijven bewaard. Formaat 1 kan geen regels
  verwijderen (formaat §14).
- **Nooit eerder dan vijf jaar**: een regel gaat op zijn vroegst vijf jaar na
  het schrijven weg, en niet zolang het dossier waar hij over gaat nog
  bewaard moet worden.
- **Inkorten** komt pas met een nieuw formaatnummer en een migratie (formaat
  §14), op zijn vroegst vijf jaar na de eerste echte gegevens.
- **Back-ups** volgen het bewaarbeleid hierboven (vier weken); het log gaat
  in elke back-up mee.
- **Buiten gebruik stellen** van de installatie: de laatste back-up, met het
  log, bewaren zolang het langst lopende dossier dat vraagt (20 jaar na de
  laatste wijziging, WGBO art. 7:454), met het wachtwoord of de
  herstelsleutel op de veilige plek.

## DPIA
Een DPIA is verplicht bij grootschalige verwerking van gezondheidsgegevens.
Dat is hier niet het geval, maar een korte DPIA wordt aanbevolen omdat het om
bijzondere gegevens gaat. Concept: [`dpia.md`](dpia.md); aan te vullen en
het besluit te ondertekenen vóór echte dossiers.

## Datalekken
- Een datalek met gezondheidsgegevens moet binnen 72 uur bij de Autoriteit
  Persoonsgegevens worden gemeld als het een risico vormt, en vaak ook aan
  de betrokkenen.
- Een verloren telefoon met een sterk wachtwoord op de app is in de regel
  geen meldplichtig risico; uitgelekte sleutels of leesbare gegevens wel.
- Elk incident, ook als het niet gemeld hoeft te worden, vastleggen in
  het incidentenregister op OneDrive, met alleen patiëntnummers (zie
  *Incidentenregister en pseudonimisering*). Wat te doen bij verlies of een
  afwijking: [herstelprocedure](herstelprocedure.md).

## BSN
Zorgaanbieders zijn bij de Wet gebruik BSN in de zorg verplicht het BSN te
gebruiken en te verifiëren. Verificatie (SBV-Z) vraagt een UZI-certificaat en
is in deze app niet mogelijk. Het BSN is daarom optioneel en wordt alleen
opgeslagen.
