# Plan fase 3: medicatie en recepten

Status: **concept**; F1 gebouwd (2026-12-13, [plan F1](2026-12-13-f1-naslag-geneesmiddelen.md));
F2 gebouwd (2026-12-13, [plan F2](2026-12-13-f2-gegevensmodel.md));
F3 uitgebracht als 0.9.5 en beproefd (2026-12-17, [plan F3](2026-12-16-f3-medicatieoverzicht.md));
F3b kleine punten uit de proef uitgebracht als 0.9.6 (2026-12-17, [plan F3b](2026-12-17-f3b-kleine-punten.md));
besluiten gebruiker 2026-12-12 verwerkt (M1–M12, grenzen,
V1–V11), review ronde 1 (R1, R2) verwerkt, en de bron van geneesmiddelen
uit PR #95 opgenomen in M3; ter review in PR #94. F0 klaar (2026-12-12):
[toets recepteisen](../compliance/recept-eisen.md) met besluiten K1–K7
Datum: 2026-12-12
Hoort bij: [vervolgplan](2026-11-26-vervolgplan.md) (fase 3),
[projectplan](2026-11-25-projectplan.md) §5 en §6 *Fase 3*, issue
[#54](https://github.com/DrArts87/dahis/issues/54)
Soort: per taak een eigen plan en een eigen PR
Basis: `main` op `6effd8d` (app 0.8.4, formaat 1 vastgesteld; met het
begin van dit plan uit PR #95)

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 op Medicatieproces 9 | Gaat mee: dit plan is de uitwerking. Sluiten met de PR van de laatste taak (F6, `Closes #54`); de taken ervoor `Zie #54` |
| [#33](https://github.com/DrArts87/dahis/issues/33) voorbeeld in Recente apps | Geraakt: medicatie en recepten staan straks ook op het scherm; hetzelfde geaccepteerde restrisico, geen nieuwe maatregel (`Zie #33`) |
| [#30](https://github.com/DrArts87/dahis/issues/30) delen mislukt | Geraakt: een recept gaat via afdrukken, niet via het deelmenu. Een PDF van een recept staat net als bij het dossieroverzicht (E4) onversleuteld op het toestel; zie *Risico's* (`Zie #30`) |
| [#73](https://github.com/DrArts87/dahis/issues/73) alle patiënten sorteren | Niet geraakt; voorstel: na fase 3, of als kleine tussen-PR als de gebruiker dat wil |
| [#77](https://github.com/DrArts87/dahis/issues/77) tekengrootte | Niet geraakt door de inhoud; de nieuwe schermen houden rekening met grotere tekst. Voorstel: na fase 3 |
| [#18](https://github.com/DrArts87/dahis/issues/18) biometrie | Niet geraakt |
| [#92](https://github.com/DrArts87/dahis/issues/92) dosering met NHG-Tabel 25 | Na fase 3 (besluit V1); fase 3 houdt er rekening mee door de dosering in een eigen `schema` vast te leggen (`Zie #92`) |
| [#93](https://github.com/DrArts87/dahis/issues/93) afronden op hele verpakkingen | Na fase 3 (besluit V2); het CBG-bestand heeft geen verpakkingen, dus dit vraagt de G-Standaard (M3). De naslag van F1 krijgt een vorm die later een verpakkingsgrootte kan bevatten (`Zie #93`) |

Uit eerdere toetsen gaan mee: #52 V2 (soort functie), V5 (datum uit
dienst) en V6 (gegevens op het recept), zie
[toets voorschrijver](../compliance/voorschrijver-referentiemodel.md); en
het punt *Eisen aan een recept* uit
[vóór echte dossiers](../compliance/voor-echte-dossiers.md).

## In het kort
Fase 3 maakt van Dahis een voorschrijfmodule. Per patiënt komt er een
**medicatieoverzicht**: welke middelen lopen, sinds wanneer, in welke
dosering en waarom gestopt of gewijzigd. Vanuit dat overzicht start, wijzig
of stop je een middel, en druk je een **recept** af, ook een herhaalrecept.
We volgen de taal en de indeling van het NHG HIS-Referentiemodel
(*Medicatieproces 9*): de **afspraak met de patiënt** (wat en hoeveel
gebruiken) staat los van het **verzoek aan de apotheek** (hoeveel
meegeven). Het recept is het afgedrukte verzoek.

Wat de app níét doet: geen controle op wisselwerkingen, allergieën of
dosering. De app rekent wel de hoeveelheid uit dosering en duur uit, als
voorzet (besluit 2026-12-12). De app toont de allergieën die je zelf hebt ingevoerd, maar koppelt
er niets aan (MDR). De lijst met geneesmiddelen komt voorlopig uit het gratis databestand van
het CBG (PR #95). Dat bestand is vrij te gebruiken; voorlopig laad je het
zelf in, net als de ICPC-tabel, en of het wordt meegeleverd, besluit F1. De G-Standaard blijft een optie voor later.

De gebruiker heeft op 2026-12-12 over de twaalf raakpunten (M1–M12)
besloten, en over de vervolgvragen V1–V11; de besluiten staan per punt en
in de tabel *Vervolgvragen*. Wat nog moet worden uitgezocht, staat onder
*Uit te zoeken*.

## Grenzen (vast, geen beslispunt)
- **Geen medicatiebewaking, interactiecontrole, contra-indicaties of
  doseeradvies** zonder apart besluit (`CLAUDE.md` §1 *Nooit*,
  [MDR-toets](../compliance/mdr.md)).
- **Hoeveelheid berekenen mag** (besluit gebruiker 2026-12-12): de
  hoeveelheid = dosering × duur is een rekenkundige voorzet die de arts
  ziet en kan aanpassen; ze geeft geen advies over de dosis en beïnvloedt
  de klinische keuze niet. Vastleggen in de MDR-toets (F0), naast de lijst
  *Wat de conclusie verandert*: een berekening **van de dosis** (op gewicht,
  nierfunctie) blijft buiten de grens.
- **Opiumwetmiddelen (lijst I en II) gaan mee** (besluit gebruiker
  2026-12-12; wijzigt projectplan §5). De extra eisen aan een
  Opiumwetrecept staan in de toets van F0 (Opiumwetbesluit art. 3 en 8).
- **Geen elektronisch voorschrijven** (medicatievoorschrift-bericht naar de
  apotheek): Dahis heeft geen netwerkverbinding met andere partijen
  (`CLAUDE.md` §1). Afdrukken is de gewone weg; in het model is het de
  uitzondering. Dat is een bewuste afwijking.
- **Kennis over geneesmiddelen** vraagt Claude aan de gebruiker (KNMP
  Kennisbank, `CLAUDE.md` §4), niet uit het eigen geheugen.
- **Alleen testgegevens** tot fase 3 is afgerond en het punt *Eisen aan een
  recept* in [vóór echte dossiers](../compliance/voor-echte-dossiers.md) is
  afgevinkt.

## Referentiemodel nagelopen
Gelezen in de publieksversie op 2026-12-12: thema
[Medicatie](https://referentiemodel.nhg.org/node/8), dossierdeel
[Medicatie](https://referentiemodel.nhg.org/node/15), medische gegevens
[Medicamenteuze behandeling](https://referentiemodel.nhg.org/node/12),
[Medicatieafspraak](https://referentiemodel.nhg.org/node/9),
[Verstrekkingsverzoek](https://referentiemodel.nhg.org/node/10) en
[Medicatiegebruik](https://referentiemodel.nhg.org/node/2112), het
[Overzicht Medicatie](https://referentiemodel.nhg.org/node/2181),
[Reden van voorschrijven](https://referentiemodel.nhg.org/node/1231) en het
begrip [Medicatievoorschrift-bericht](https://referentiemodel.nhg.org/node/2778).
De pagina over de G-Standaard (node 1954) is niet openbaar.

### Wat het model zegt, kort
- Een **medicamenteuze behandeling** is het beloop van één geneesmiddel
  (zelfde voorschrijfproduct: werkzame stof, toedieningsweg, sterkte). Een
  andere stof, weg of sterkte is staken en een nieuwe behandeling.
- Een **medicatieafspraak** legt vast wat met de patiënt is afgesproken:
  geneesmiddel, dosering (NHG-Tabel 25, of in vier dagdelen), afspraakdatum,
  ingangsdatum (mag in de toekomst), einddatum (open = onbepaalde duur), of
  *gestaakt*. Wijzigen en staken zijn allebei een **nieuwe** afspraak; de
  vorige vervalt vanaf de ingangsdatum van de nieuwe (*effectieve
  periode*). Reden van wijzigen of stoppen uit NHG-Tabel 54. Een afspraak
  hoort bij een episode.
- Een **verstrekkingsverzoek** is optioneel en zegt hoeveel (of voor welke
  duur) de apotheek meegeeft. Alleen een arts slaat het definitief op en
  verstuurt of drukt het af.
- Het **medicatievoorschrift-bericht** bevat de actuele afspraak en zo nodig
  het verstrekkingsverzoek; afdrukken en meegeven is de uitzondering.
- **Reden van voorschrijven**: wettelijk verplicht bij middelen met een
  kenmerk in de G-Standaard; de ICPC van de episode is de standaard.
- **Medicatiegebruik** komt uit de anamnese (wat de patiënt werkelijk
  gebruikt, ook van andere voorschrijvers of zonder recept).
- Het **overzicht** toont per behandeling een *medicatieregel* met de
  actuele afspraak (middel en sterkte, dosering, ingangs- en einddatum,
  reden van wijzigen of stoppen), plus contra-indicaties en
  medicatie-overgevoeligheden.
- Toedieningsafspraak, verstrekking en toediening komen van de apotheek of
  de thuiszorg; concept-afspraken bestaan om medicatiebewaking te kunnen
  doen.

### Raakpunten van fase 3
| Dahis (fase 3) | Referentiemodel | Raakpunt |
|---|---|---|
| Records en hun namen | Medicamenteuze behandeling, Medicatieafspraak, Verstrekkingsverzoek | M1 |
| Afgedrukt recept | Verstrekkingsverzoek, Medicatievoorschrift-bericht; Geneesmiddelenwet | M2 |
| Lijst met geneesmiddelen | G-Standaard (identificatie op voorschrijfniveau); Dahis gebruikt nu het CBG-bestand | M3 |
| Dosering | NHG-Tabel 25 Gebruiksvoorschrift, dagdelen | M4 |
| Reden van voorschrijven, wijzigen en stoppen | Reden van voorschrijven, NHG-Tabel 54, Episode | M5 |
| Medicatieoverzicht | Overzicht Medicatie, effectieve periode | M6 |
| Voorschrijver op het recept | Medewerker (#52, V2, V5, V6) | M7 |
| Overgevoeligheden bij voorschrijven | Contra-indicaties en overgevoeligheden (fase 2, R5) | M8 |
| Logboek | Toegangslog, Wijzigingslog (#53) | M9 |
| Formaat | — (formaat §6.3, §14) | M10 |
| Medicatiegebruik | Medicatiegebruik | M11 |
| Concept en herhaalrecept | Concept-afspraak, nieuw verstrekkingsverzoek | M12 |

### Raakpunten met besluit

**M1. Records en namen (Medicatieproces 9 in plaats van `prescription`).**
**Besluit 2026-12-12: akkoord.**
- Twee nieuwe kinds, dossiergegevens met `patient_id` (zoals R1):
  - `med_agreement` (**medicatieafspraak**): `patient_id`, `treatment_id`,
    geneesmiddel (bron, bronversie, registratienummer, productnaam en de
    andere productgegevens uit de naslag, zie M3),
    dosering (M4), `agreement_date`, `start_date`, optioneel `end_date`,
    `stopped: true` bij staken, reden van wijzigen of stoppen (M5),
    `episode_id` (verplicht, M5), optioneel
    toelichting;
  - `dispense_request` (**verstrekkingsverzoek**, het recept):
    `patient_id`, `treatment_id`, `agreement_id`, hoeveelheid met eenheid
    en gebruiksduur (M4), datum, optioneel toelichting voor de apotheek.
- De **medicamenteuze behandeling** wordt **geen eigen record**: het is een
  `treatment_id` (UUID) dat alle afspraken en verzoeken van één middel
  delen. Het model geeft de behandeling geen eigen eigenschappen; zo is er
  één record minder per middel en blijft vernietigen gelijk (alles met
  `patient_id`).
- Toedieningsafspraak, verstrekking en toediening: niet (komen van de
  apotheek of thuiszorg; Dahis ontvangt niets).

**M2. Het afgedrukte recept (Geneesmiddelenwet en Opiumwet).**
**Besluit 2026-12-12: handtekening standaard afgedrukt, optioneel een lege
regel; de rest volgt uit F0.**
- Taak **F0** legt de toets vast in `docs/compliance/recept-eisen.md`, naar
  het voorbeeld van de toetsen #52 en #53. **Eerste stand (aangeleverd door
  de gebruiker, 2026-12-12):** de wettelijke basis is de definitie van
  *recept* in de Geneesmiddelenwet (BWBR0021505), art. 1, eerste lid,
  onderdeel pp (versie geldig vanaf 31-01-2022, gecontroleerd door de
  gebruiker op wetten.overheid.nl). Daaruit volgt deze checklist, met waar het
  gegeven in Dahis vandaan komt:

  | # | Eis (art. 1 lid 1 pp Gmw) | In Dahis |
  |---|---|---|
  | 1 | Voorschrijver bevoegd (art. 36 lid 14 Wet BIG), met naam en werkadres | `prescriber`: naam, BIG, praktijk, adres, postcode, plaats |
  | 2 | Gericht aan een terhandsteller (art. 61 lid 1 Gmw) | De bekende apotheek van de patiënt (veld *apotheek* in `patient`) komt op het recept; is die niet ingevuld, dan niets (V9) |
  | 3 | Geneesmiddel met stofnaam of merknaam | Naam uit de naslag (M3); bij vrije tekst verantwoordelijkheid van de arts |
  | 4 | Hoeveelheid, sterkte en wijze van gebruik | Hoeveelheid uit het verstrekkingsverzoek (M4), sterkte bij het middel, gebruiksvoorschrift uit de dosering (M4) |
  | 5 | Patiënt te identificeren | Naam, geboortedatum en adres; geen patiëntnummer (V5) |
  | 6 | Ondertekend (of met een code beveiligd) | Afgedrukte handtekening (V6); in de praktijk meestal geaccepteerd (gebruiker 2026-12-12). Wat *ondertekend* juridisch betekent, valt buiten de toets |

  **Afgerond in F0 (2026-12-12):** zie de
  [toets recepteisen](../compliance/recept-eisen.md). Art. 1 is niet nieuwer
  dan de versie van 31-01-2022; art. 61 lid 1 noemt apothekers,
  apotheekhoudende huisartsen en bij regeling aangewezen terhandstellers (V9
  past). Nieuw: voor 23 werkzame stoffen moet de reden van voorschrijven op
  het recept (Regeling Gmw art. 6.11, K4), en voor een Opiumwetrecept gelden
  de eisen van Opiumwetbesluit art. 3 waar art. 8 geen uitzondering maakt
  (K1–K3). Alle tien velden van de voorschrijver komen op het recept (K6).
  Herhalen: art. 6
  Besluit Gmw (alleen zo vaak herhalen als op het recept staat); Dahis zet
  geen herhalingen op een recept, een herhaalrecept is een nieuw recept
  (M12).

  **Zachte normen:** de KNMG-richtlijn *Elektronisch voorschrijven* (2013)
  maakt voorschrijven via een elektronisch voorschrijfsysteem (EVS) de norm
  sinds 2015; met de hand voorschrijven alleen in uitzonderingssituaties
  (art. 4), en tuchtcolleges toetsen daaraan. Een apotheek heeft geen
  afleverplicht en mag weigeren bij twijfel over echtheid, inhoud of
  leesbaarheid (KNMP). Zie *Risico's*.
- *Te beslissen in F0, met de uitkomst van de toets:*
  - **Handtekening** (besluit 2026-12-12): standaard de bekende
    handtekening uit `signature` (D2, V7); bij het afdrukken optioneel een
    lege regel om met de hand te tekenen. Ook een Opiumwetrecept krijgt
    standaard de afgedrukte handtekening (V6). F0: de wet zegt "ondertekend"
    (Opiumwetrecept: met de datum van ondertekening) zonder te zeggen of een
    afgedrukte handtekening telt. **Besluit K1:** de apotheker beoordeelt dat
    in F5; bij afwijzing wordt de lege regel de standaard.
  - **Papierformaat en opmaak**: alleen A4 staand, basistekst 11 pt,
    donkergroene kop met het witte Dahis-logo en de gegevens van de
    voorschrijver in wit, de groene onderrand uit de app, geen patiëntnummer
    op het recept (V5, besloten na de mocks).
  - **Meerdere middelen op één blad**: ja; een **Opiumwetmiddel** altijd op
    een eigen blad (V5, besloten na de mocks).
  - **Reden van voorschrijven op het recept**: standaard niet, per recept
    aan te vinken (de episode afdrukken; V4). Bij de 23 stoffen van Regeling
    Gmw art. 6.11 en bij een Opiumwetrecept staat het vinkje altijd aan en
    is het niet uit te zetten, met de uitleg "wettelijk verplicht" (besluit
    K4, F0, na review R1).
  - **Herdruk** (K5): "Herdruk, vervangt het recept van ‹datum›", naast V8.
- *Verhouding tot het medicatievoorschrift-bericht:* het afgedrukte recept
  bevat de gegevens van dat bericht (actuele afspraak plus verzoek), zodat
  de apotheek het kan overnemen; het is geen bericht en er gaat niets over
  het netwerk. Vastleggen als bewuste afwijking.
- *Geen proefmarkering* op de afdruk (besluit 2026-12-12). Tot F6 staan er
  alleen testgegevens in de app (*Grenzen*).

**M3. Bron van de geneesmiddelen.**
**Besluit 2026-12-12 (PR #95): nu het open databestand van het CBG; de
G-Standaard blijft een optie voor later.** Dit vervangt het eerdere voorstel
"G-Standaard als die beschikbaar is, anders CBG". Opiumwetmiddelen gaan mee
(*Grenzen*); het kenmerk komt niet uit het CBG-bestand, zie hieronder.
- een **naslagbestand** zoals de ICPC (`app/js/naslag.js`,
  `CLAUDE.md` §4 *Inzage alleen onder fair use*): de gebruiker laadt de
  lijst zelf in op het toestel, buiten de kluis en de back-up. Claude maakt
  het omzetscript en het bestand **buiten de repository** (voorlopig; zie
  *Licentie*). De app bevat
  alleen de lezer, met een eigen `kind` (`medication`) en een bron en
  bronversie, zodat later een tweede naslag (G-Standaard) naast of in plaats
  van het CBG-bestand kan. Tests gebruiken verzonnen middelen.

##### Wat we nu gebruiken
Het databestand van de
[Geneesmiddeleninformatiebank](https://www.geneesmiddeleninformatiebank.nl/)
van het CBG: `https://www.geneesmiddeleninformatiebank.nl/metadata.csv`
(op de startpagina: "Je kunt de Geneesmiddeleninformatiebank ook raadplegen
als databestand"). Gecontroleerd op 2026-12-12:

- tekst in UTF-8, velden gescheiden door `|`, een kopregel en 19.558
  producten; velden kunnen over meer regels lopen;
- 27 velden, onder meer `REGISTRATIENUMMER`, `SOORT` (RVG, RVH; leeg bij een
  EU-registratie), `PRODUCTNAAM`, `FARMACEUTISCHEVORM`, `TOEDIENINGSWEG`,
  `AFLEVERSTATUS`, `ATC`, `WERKZAMESTOFFEN`, `HULPSTOFFEN` (gescheiden door
  `#`), `HANDELSVERGUNNINGHOUDER`, links naar SmPC en bijsluiter, en
  wijzigingsdatums;
- 14.325 RVG, 1.411 RVH en 3.822 EU-registraties; 1.526 producten zonder
  ATC-code; hulpstoffen bij 18.192 producten;
- de sterkte staat alleen in de productnaam, niet in een eigen veld;
- parallelimport heeft een samengesteld nummer (`<eigen>//<oorspronkelijk>`),
  zodat hetzelfde middel vaker voorkomt.

**Licentie: vrij te gebruiken** (onderzocht door de gebruiker, 2026-12-12;
U1 afgehandeld). Bij het besluit in #95 was de licentie nog onbekend: bij
het bestand staat geen licentie of gebruiksvoorwaarde. [NORA Online](https://www.noraonline.nl/wiki/Geneesmiddeleninformatiebank)
noemt de Geneesmiddeleninformatiebank open toegankelijk, met "Licentie
onbekend" (contact: Geneesmiddelgebruik@cbg-meb.nl). De CC0-licentie van de
[kopie uit 2017 bij Open State](https://data.openstate.eu/dataset/geneesmiddeleninformatiebank)
geldt voor die kopie, niet voor het actuele bestand. Het onderzoek van de
gebruiker wijst uit dat het actuele bestand vrij te gebruiken is. Tot het
plan van F1 anders besluit, blijft de werkwijze van de ICPC
([plan E3](2026-11-28-e3-dossier.md), R6 ICPC):

- het bestand en alles wat ervan is afgeleid, komt **niet** in de repository
  of op de Pages-site;
- de gebruiker downloadt het bestand (of krijgt het van Claude, gemaakt
  buiten de repository) en laadt het zelf in de app; het staat op het
  toestel, buiten de kluis en de back-up;
- de app bevat alleen de lezer; tests gebruiken verzonnen voorbeelden;
- omdat de licentie vrij is, mag het bestand (of een afgeleide lijst) ook
  in de repository of in de app worden meegeleverd. Of dat gebeurt, is een
  voorstel ter beslissing in het plan van F1 (gevolgen voor de grootte van
  de app, de verversing en de bronvermelding).

##### Wat we daarmee missen tegenover de G-Standaard
Kolom CBG: gecontroleerd in het bestand. Kolom G-Standaard: volgens de
openbare beschrijving van Z-Index, niet in de bestanden zelf gecontroleerd.

| Wat | CBG `metadata.csv` | G-Standaard | Gevolg voor Dahis |
|---|---|---|---|
| Codes (ZI-nummer, HPK, PRK, GPK) | Nee, alleen het registratienummer | Ja | Geen elektronisch voorschrift, geen aansluiting op medicatieoverdracht; het afgedrukte recept is de gewone weg |
| Voorschrijven op stofnaam (PRK/GPK-niveau) | Nee, één rij per product | Ja | De app groepeert zelf op stof, vorm en sterkte (voorstel in het plan van de taak) |
| Sterkte en eenheid als eigen velden | Nee, in de productnaam | Ja | Afleiden uit de naam; niet altijd betrouwbaar, dus aanpasbaar bij het voorschrijven |
| Verpakkingen | Nee | Ja | Hoeveelheid zelf invullen |
| Leverbaar | Nee; registratie is niet hetzelfde als in de handel | Ja | Een gekozen middel kan niet leverbaar zijn |
| Vergoeding en prijs | Nee | Ja | Niet in de app |
| Hulpmiddelen, verbandmiddelen, dieetvoeding, apotheekbereidingen | Nee | Ja | Als vrije tekst voorschrijven (voorstel in het plan van de taak) |
| Standaard gebruiksvoorschriften, etiketteksten | Nee | Ja | Dosering zelf invullen |
| Contra-indicaties, interacties, maximale doseringen | Nee | Ja | Geen verschil: medicatiebewaking en doseeradvies bouwen we niet zonder apart besluit (MDR, `CLAUDE.md` §1) |

Wat het CBG-bestand wel geeft: hulpstoffen, links naar SmPC en bijsluiter,
afleverstatus, EU- en homeopathische registraties, gratis en zonder
abonnement.

##### Klaar voor de G-Standaard later
- Een voorschrift bewaart de gegevens van het gekozen product **op dat
  moment** (bron, bronversie of downloaddatum, registratienummer,
  productnaam, werkzame stoffen, vorm, weg, ATC), zoals een episode de
  ICPC-titel bewaart. Oude voorschriften blijven leesbaar als de naslag
  verandert of ontbreekt.
- Voorstel ter beslissing in het plan van de taak: een optioneel veld voor
  een code uit een ander codestelsel (bijvoorbeeld G-Standaard PRK of HPK),
  nu leeg. Dan vraagt de overstap geen nieuw formaatnummer.
- De lezer in de app kent een bron en een bronversie, zodat later een
  tweede naslag (G-Standaard) naast of in plaats van het CBG-bestand kan.
- Route naar de G-Standaard: een levering van Z-Index (abonnement op
  *G-Standaard download*, het eenmalige testbestand, of een afspraak via de
  gebruikersraad), onder fair use voor eigen gebruik (`CLAUDE.md` §4). De
  bestanden komen nooit in de repository. De KNMP Kennisbank biedt geen
  export en wordt **niet** automatisch uitgelezen.

##### Gevolgen voor de rest van dit plan
- *Record* (M1): een afspraak bewaart de gegevens van het gekozen product
  **op dat moment**: bron, bronversie of downloaddatum, registratienummer,
  productnaam, werkzame stoffen, vorm, toedieningsweg en ATC (zie *Klaar
  voor de G-Standaard later*). Zo blijven het overzicht en een herdruk
  leesbaar zonder (of met een nieuwere) naslag, zoals bij de ICPC. Het
  optionele veld voor een code uit een ander codestelsel is een voorstel ter
  beslissing in het plan van F2.
- *Vrije tekst* (besluit V7): een middel kan ook als vrije tekst, bijvoorbeeld
  een magistrale bereiding, een hulpmiddel of een middel dat niet in de
  naslag staat. Het is overal gemarkeerd als *niet gecodeerd*.
- *Sterkte en eenheid*: het CBG-bestand heeft ze niet als eigen veld. Het
  omzetscript of de app leidt ze af uit de productnaam en de
  farmaceutische vorm; de arts controleert en past ze aan bij het
  voorschrijven. De eenheid is nodig voor de berekening (M4).
- *Opiumwet*: het CBG-bestand geeft niet aan of een middel onder lijst I of
  II valt. **Besluit K2 (F0):** het kenmerk heet *Opiumwetrecept (art. 3)*
  en geldt voor lijst I en de tien stoffen van lijst II uit Opiumwetbesluit
  art. 8 lid 1; het omzetscript koppelt de werkzame stoffen daaraan
  (openbare wettekst). Bij die middelen is het altijd duidelijk en niet uit
  te zetten. Twijfelgevallen (de uitzonderingen van art. 8 lid 2, vrije
  tekst) werkt het plan van F1 uit (U2).
- *Verpakking* (#93): het CBG-bestand heeft geen verpakkingen; afronden op
  hele verpakkingen vraagt dus de G-Standaard of een andere bron.
- *Groeperen op stof*: één rij per product; de app groepeert zelf op stof,
  vorm en sterkte bij het zoeken (voorstel in het plan van F1).
- *Leverbaarheid*: een gekozen middel kan geregistreerd zijn maar niet in de
  handel; de arts en de apotheek blijven daarvoor verantwoordelijk.
- *Grootte*: de naslag staat nu in `localStorage` (grens 1 MiB per
  bestand). Het CBG-bestand heeft 19.558 producten; het omzetscript houdt
  alleen de velden die de app nodig heeft. F1 meet de grootte; past het
  niet, dan een apart voorstel (een eigen opslag in IndexedDB buiten de
  kluis is een schemawijziging en vraagt apart akkoord).
- **NHG-Prescriptor**: niet in fase 3 (licentie en MDR, projectplan §5).

##### Bronnen
- [Geneesmiddeleninformatiebank (CBG)](https://www.geneesmiddeleninformatiebank.nl/)
- [Geneesmiddeleninformatiebank – NORA Online](https://www.noraonline.nl/wiki/Geneesmiddeleninformatiebank)
- [Geneesmiddeleninformatiebank 2017 – Open State](https://data.openstate.eu/dataset/geneesmiddeleninformatiebank)
- [G-Standaard download (Z-Index)](https://www.z-index.nl/product/g-standaard-download)
- [Kostenoverzicht (Z-Index)](https://www.z-index.nl/kostenoverzicht)
- [Achtergrondinformatie G-Standaard structuur (Z-Index, pdf)](https://www.z-index.nl/sites/z-index-nl/files/2025-04/Achtergrondinformatie%20G-Standaard%20structuur.pdf)
- [Wat is de G-Standaard (KNMP)](https://www.knmp.nl/over-de-knmp/producten-en-diensten/wat-is-de-g-standaard)
- [Module Medicatiebewaking, Prijs en Logistiek (KNMP)](https://www.knmp.nl/over-de-knmp/producten-en-diensten/modules-en-bestanden-knmp-kennisbank/module-medicatiebewaking)

**M4. Dosering.**
**Besluit 2026-12-12: gestructureerd.**
- De dosering wordt gestructureerd vastgelegd, zodat de app er een leesbaar
  gebruiksvoorschrift ("2 maal daags 1 tablet") en de hoeveelheid uit kan
  maken. **Besluit V1:** een eigen eenvoudige structuur (aantal per keer,
  eenheid, keer per dag of per week, *zo nodig* met een maximum per dag),
  daarnaast de vier dagdelen; geen codes van NHG-Tabel 25 (later, #92).
- **Hoeveelheid**: de app rekent dosering × duur uit als voorzet in het
  verstrekkingsverzoek; de arts ziet en kan aanpassen (grens hierboven). Bij
  *zo nodig* rekent de app met het maximum per dag. **Besluit V2:** niet
  afronden; de exacte uitkomst, de arts rondt zelf af (later, #93).
- Een afbouw- of wisselend schema wordt een reeks afspraken, elk met een
  eigen ingangsdatum, zoals het model (besluit V1).

**M5. Reden van voorschrijven, wijzigen en stoppen.**
**Besluit 2026-12-12: ieder recept vereist een koppeling aan een episode;
NHG-Tabel 54 mag in de app.**
- Elke medicatieafspraak heeft een verplichte **episode** (`episode_id`); de
  reden van voorschrijven is de ICPC van die episode. Een verstrekkingsverzoek
  hoort bij een afspraak en dus bij die episode. Heeft de patiënt nog geen
  passende episode, dan maakt de arts die aan vanuit het receptscherm (het
  bestaande episodeformulier, daarna terug naar het recept; besluit V3).
  **Vervangen door D2 ([plan F3](2026-12-16-f3-medicatieoverzicht.md), 2026-12-16)**: in het formulier van de
  afspraak eerst kiezen uit de open episodes, anders een ICPC-zoeker in
  hetzelfde formulier; *Opslaan* maakt episode en afspraak samen, de episode
  met *vandaag* als startdatum.
- De reden (ICPC en titel) komt standaard **niet** op het recept (privacy
  richting de apotheek); per recept aan te vinken (besluit V4). Bij de 23
  stoffen van Regeling Gmw art. 6.11 en bij een Opiumwetrecept staat het
  vinkje altijd aan en is het niet uit te zetten (besluit K4, F0).
- *Reden van wijzigen of stoppen*: verplicht bij wijzigen en staken, uit
  **NHG-Tabel 54**, met de codes in de app, zoals NHG-Tabel 4 en 42 in
  fase 2 (besluit 2026-12-12). In F2: versie 5, codes 1–17 (de sortering),
  code plus tabelversie in het record; code 17 *overig* vraagt een
  toelichting.
- Geen melding die de app aan een gekozen middel koppelt (MDR).

**M6. Medicatieoverzicht.**
**Besluit 2026-12-12: akkoord; het tabblad *Recept* in het lint heet
voortaan *Medicatie*.**
- Tabblad *Medicatie* in het lint: bovenaan de
  overgevoeligheden (M8), daaronder **actueel** (één medicatieregel per
  behandeling met de actuele afspraak) en **gestopt of afgelopen** (recent,
  inklapbaar). De effectieve periode wordt bij het tonen **berekend**; een
  oude afspraak wordt nooit overschreven om haar einddatum aan te passen.
- Geen indicatie van therapietrouw of geschatte einddatum (dat is een
  berekening uit logistieke gegevens; later te bespreken).
- Het overzicht komt ook in het afdrukbare dossieroverzicht (E4), als eigen
  blok.

**M7. Voorschrijver (#52 V2, V5, V6).**
**Besluit 2026-12-12: een herdruk gebruikt de actuele gegevens en
handtekening van de voorschrijver** (die kunnen dus afwijken van de eerste
afdruk). De records bewaren daarom geen versie van `prescriber` of
`signature`.
- Een herdruk toont de oorspronkelijke datum van het recept, met "herdruk"
  en de datum van de herdruk erbij (besluit V8).
- **Besluit 2026-12-12 (review R2, optie a): een herdruk toont de actuele,
  gecorrigeerde versie van de medicatieafspraak.** Een correctie (`update`
  met detail `correction`) herstelt een fout; die fout opnieuw afdrukken is
  niet de bedoeling. Is de afspraak na de eerste afdruk gecorrigeerd, dan
  staat op de herdruk naast "herdruk" ook "gecorrigeerd op" met de datum
  van de correctie, zodat inhoud en aanduiding kloppen. Een andere dosering
  voorschrijven is geen correctie maar een wijziging: een nieuwe afspraak
  met een nieuw verstrekkingsverzoek (M1, M12). Het verzoek bewaart daarom
  geen versie van de afspraak. Getest: afdrukken → dosering corrigeren →
  herdrukken.
- **Vervallen door B2 ([plan F3](2026-12-16-f3-medicatieoverzicht.md), 2026-12-16)**: *Corrigeren* staat uit
  zodra bij de afspraak een verstrekkingsverzoek is gemaakt, zoals in
  bestaande HIS'sen. Wat de apotheek kreeg, verandert dus niet meer; een
  fout na het recept herstel je met wijzigen of stoppen. Een herdruk toont
  daarom altijd de afspraak zoals ze bij het eerste recept was, met de
  actuele voorschrijver (het besluit hierboven over de voorschrijver
  blijft).
- V2 soort functie (NHG-Tabel 2): nog steeds niet; zonder berichten naar de
  apotheek heeft de code geen functie. V5 datum uit dienst: niet (één
  voorschrijver). V6: afgerond door F0: alle tien velden op het recept (K6).
- UZI: niet (geen elektronisch voorschrijven).

**M8. Overgevoeligheden bij voorschrijven (fase 2, R5).**
**Besluit 2026-12-12: akkoord.**
- de **actuele** medicatie-overgevoeligheden staan **altijd
  bovenaan** het medicatieoverzicht en het receptscherm, zonder koppeling met
  het gekozen middel en zonder melding (MDR-toets: tonen is vastleggen en
  tonen). Geen vinkje "gezien".

**M9. Logboek (#53).**
**Besluit 2026-12-12: akkoord.**
- binnen formaat 1, zonder nieuwe actie (de lijst met acties ligt
  vast in `crypto.js`):
  - `create` bij een nieuwe afspraak (ook wijzigen en staken zijn nieuwe
    afspraken) en bij een nieuw verzoek;
  - `update` met detail `correction` bij corrigeren van een fout (zoals E3);
  - `print` bij elke afdruk of PDF van een recept, met `kind`
    `dispense_request`, het record-id en `patient_id`, vóór het
    afdrukvenster (zoals E4). Een herdruk is een nieuwe regel `print`;
  - het openen van het medicatieoverzicht valt onder de bestaande regel
    `view` van het dossier (geen nieuwe regel).
- *Dossier log* toont deze regels met eigen teksten.

**M10. Formaat.**
**Besluit 2026-12-12: akkoord.**
- de kinds uit M1 worden nieuwe kinds met schema 1 in formaat
  §6.3 en in `RECORD_SCHEMAS`. Formaat 1 blijft (vastgesteld; nieuwe kinds
  mogen volgens §14, een oudere app laat een onbekend kind ongemoeid en
  neemt het mee in de back-up). Geen nieuw formaatnummer, geen migratie.
- De bevroren testbestanden blijven ongewijzigd. Nieuw: een **testbestand
  fase 3** onder een nieuwe naam (`testbestand-formaat-1-fase-3.json`) met
  verzonnen afspraken en verzoeken, ook bevroren na F6.
- Een patiënt vernietigen wist ook de nieuwe kinds (zelfde regel:
  alles met `patient_id`); getest.
- **Besluit 2026-12-12 (review R1).** Een app tot en met 0.9.0 laadt en
  vernietigt alleen de dossiersoorten die ze kent (`DOSSIER_KINDS` in
  `patientstore.js`); na terugzetten van een back-up met medicatie in zo'n
  versie blijven afspraken en verzoeken achter bij *Dossier vernietigen*.
  Daarom:
  - vanaf F2 verzamelt *Dossier vernietigen* **alle** records met het
    `patient_id`, ook van een kind dat de app niet kent, zodat een
    volgende fase dit gat niet opnieuw heeft;
  - een back-up met medicatie is niet bedoeld voor een app vóór 0.9.1. Er
    zijn nog geen echte databases in omloop, dus er is geen oudere echte
    back-up die dit raakt; een technische blokkade (formaatwijziging) is
    niet nodig;
  - getest: terugzetten → dossier vernietigen laat niets met dat
    `patient_id` achter, naast behoud van onbekende kinds bij opnieuw
    exporteren.
- Dit raakt het databaseschema in de zin van `CLAUDE.md` §1 (nieuwe kinds):
  akkoord op M1 en M10 geldt als dat aparte akkoord.

**M11. Medicatiegebruik (eigen opgave, andere voorschrijvers).**
**Besluit 2026-12-12: niet.** Dahis toont alleen wat in de app zelf is
vastgelegd; geen medicatiegebruik, ook later niet zonder nieuw besluit.

**M12. Concept en herhaalrecept.**
**Besluit 2026-12-12: akkoord.**
- **geen concept-records**. Het formulier is het concept; er
  wordt pas iets bewaard bij *Opslaan* of *Opslaan en afdrukken*. Concepten
  bestaan in het model voor medicatiebewaking, die Dahis niet doet.
- **Herhaalrecept** = een nieuw verstrekkingsverzoek bij een nog actuele
  afspraak, vanuit de medicatieregel (*Herhalen*), met de vorige hoeveelheid
  als voorzet. Een nieuwe afspraak is dan niet nodig. Is de afspraak
  afgelopen, dan eerst een nieuwe afspraak.

## Taken
| Stap | Wat | Versie |
|---|---|---|
| F0 | **Toets en besluiten** (alleen documentatie): `docs/compliance/recept-eisen.md` (M2, ook Opiumwet), MDR-toets bijgewerkt (voorschrijfmodule, berekening van de hoeveelheid), #52 V6 afgerond, projectplan §5 (Opiumwet) en §6 bijgewerkt. **Klaar 2026-12-12** ([plan F0](2026-12-12-f0-recepteisen.md), K1–K7) | geen release |
| F1 | **Naslag geneesmiddelen** (M3): de app leest het CBG-bestand (`metadata.csv`) zelf, zonder omzetscript, en bewaart het in een eigen IndexedDB-database `dahis-naslag` buiten de kluis; sterkte uit de naam, het kenmerk *Opiumwetrecept (art. 3)* (K2) en de 23 stoffen van Regeling Gmw art. 6.11 (K4) uit `wetlijsten.js`; inladen onder *Meer → Algemeen → Naslag*, zoeken op het tabblad *Medicatie* (voorheen *Recept*), meting onder *Snelheid meten*. **Gebouwd 2026-12-13** ([plan F1](2026-12-13-f1-naslag-geneesmiddelen.md), N1–N4, O1–O6) | 0.9.0 |
| F2 | **Gegevensmodel** (M1, M4, M5, M10): `app/js/medication.js` met regels per veld, gestructureerde dosering, gebruiksvoorschrift als tekst en berekening van de hoeveelheid, kinds in formaat §6.3 en `RECORD_SCHEMAS`, effectieve periode als functie, vernietigen van alle records met het `patient_id` ongeacht kind (R1) met de test terugzetten → vernietigen, tests met verzonnen gegevens; geen UI. **Gebouwd 2026-12-13** ([plan F2](2026-12-13-f2-gegevensmodel.md), P1–P8, A1, A2; eenheden uit NHG-Tabel 25 versie 12, redenen uit NHG-Tabel 54 versie 5) | 0.9.1 |
| F2b | **Dubbele code samenvoegen** (#101 en de hele codebase): gedeelde invoerregels (`fields.js`), opslag en bestanden (`io.js`), één opruiming bij vergrendelen, één navigatie, gedeelde schermonderdelen; gedrag gelijk. **Gebouwd 2026-12-13** ([plan invoerregels](2026-12-13-invoerregels.md), I1–I8) | 0.9.2 |
| F2c | **Tweede refactorstap** ([plan schermtoestand en naslag](2026-12-14-refactor-schermtoestand-naslag.md)): de schermtoestand op één plek (S), en de NHG-tabellen en wetlijsten als tabelbestanden met de module `naslag`, ICPC naar `dahis-naslag` (N, #97); gedrag gelijk | 0.9.3 |
| F3 | **Medicatieoverzicht en afspraken** (M5, M6, M8, M9, M12): lint *Recept* wordt *Medicatie*; tabblad met het overzicht, starten, wijzigen, staken, corrigeren; *Eerdere versies* en *Dossier log*; eerst op het canvas. Ook: de datumfout bij de begindatum van een afspraak (I8). **Gebouwd 2026-12-16** ([plan F3](2026-12-16-f3-medicatieoverzicht.md), D1–D5, B1–B6), uitgebracht en beproefd; de uitkomsten van de proef staan in het plan F3 | 0.9.5 |
| F3b | **Kleine punten uit proef 0.9.5** (#119, #121, #123, #124, #125, #133): stopdatum in het stopformulier, sinds of vanaf, *Stopdatum wijzigen* bij een geplande stop, tekst binnen het vak, lege voorvertoning, begindatum vandaag ([plan F3b](2026-12-17-f3b-kleine-punten.md), G1–G4) | 0.9.6 |
| F4 | **Recept afdrukken en herhalen** (M2, M4, M7, M12): verstrekkingsverzoek met berekende hoeveelheid, afdruk volgens de mocks (V5), handtekening of lege regel, middel als vrije tekst, checklists A en B van `recept-eisen.md` (Opiumwetrecept met hoeveelheid in letters, maximum per etmaal en "Herhalingen: geen", K3; reden altijd bij de 23 stoffen, ook op een Opiumwetrecept, en standaard uit bij een ander Opiumwetrecept, K4; herdruk "vervangt" met receptdatum, herdrukdatum en datum van ondertekening, K5 en A12; waarschuwing bij een ontbrekend patiëntgegeven, K7), regel `print`, herdruk met actuele voorschrijver; na het eerste verzoek geen *Corrigeren* meer (B2 in het plan F3, vervangt R2), herhaalrecept; blok medicatie in het dossieroverzicht (E4); eerst op het canvas. Ook #131: het maximum bij zo nodig volgt uit de dosering en wordt niet opgeslagen; dezelfde berekening levert het maximum per etmaal op een Opiumwetrecept (K3; besluit gebruiker 2026-12-17). Uitgevoerd volgens [plan F4](2026-12-17-f4-recept.md); de waarschuwing van K7 is vervangen door een harde blokkade (B1 in dat plan) | 0.9.7 |
| F4b | **Gegevens en keten** (#120, #128, #134, #136): annuleren en schrappen volgens MP9 (`cancel_type`), generiek voorschrijven (`source: 'generic'`), een stap in de keten kiezen met meeschuiven, invoegen en annuleren van de stappen erna, de melding *mogelijk tekort* en de einddatum met reden. B5 geldt alleen nog bij *Stoppen*; B6 is vervangen: het middel corrigeren kan zolang in de behandeling geen recept is, voor alle stappen. Uitgevoerd volgens [plan F4b](2026-12-18-f4b-gegevens-en-keten.md) (P1–P8, K1–K12). Geen eigen release (wens gebruiker 2026-12-18): samen met F4c in 0.9.8, met één volledige testronde | 0.9.8 (met F4c) |
| F4c | **Het medicatiescherm** (#127, #129, #130): vaak voorgeschreven middelen met een ster, zoekresultaat op één regel en het scherm na het kiezen, compacter formulier met voorgevulde doseereenheid. Apart van F4b voor kleinere PR's (besluit gebruiker 2026-12-18). Uitgevoerd volgens [plan F4c](2026-12-19-f4c-voorschrijven-sneller.md) (P1–P5, variant A); nieuw kind `prescribe_count` | 0.9.8 |
| F5 | **Proef met een apotheek** (geen code, akkoord gebruiker): de gebruiker legt een afgedrukt testrecept (verzonnen patiënt, ook een Opiumwetrecept) voor aan een apotheker: is het compleet en leesbaar? Uitkomst in `recept-eisen.md` | geen release |
| F5b | **Faseafsluiting fase 3** (tests saneren, refactor, aannames, reflectie) volgens [`docs/faseafsluiting.md`](../faseafsluiting.md): de code van F3, F4, F4b en F4c nalopen op dubbele code en samenvoegen, gedrag gelijk | 0.9.9 |
| F6 | **Afronden**: testbestand fase 3 (M10), review van de keten voor de nieuwe kinds door de auditor, *Eisen aan een recept* in *vóór echte dossiers* afgevinkt, `Closes #54` | 0.9.10 |

Elke taak krijgt een eigen plan in `docs/plans/` (met open issues en
referentiemodel), wacht op akkoord en wordt één PR. Na elke merge die `app/`
wijzigt: releasetekst en teststappen op de *Dahis proeflijst*, daarna het
canvas (`CLAUDE.md` §3). De gebruiker beslist per versie of er een release
en proef komt (zoals bij 0.6.0, die niet apart is uitgebracht).

Projectplan §6 *Fase 3*: "Importscript CBG-data" wordt *naslag
geneesmiddelen* (F1, bron volgens M3); "Medicatieoverzicht per patiënt
(start, stop, reden)" is F3; "Recept maken en afdrukken; herhaalrecept" is
F4.

### Buiten de omvang
- Links naar het Farmacotherapeutisch Kompas en de NHG-Standaarden per
  middel (projectplan §5): later, eigen besluit (een link opent een externe
  site; de app zelf maakt geen verbinding).
- Medicatiegebruik (M11), toedieningsafspraken, berichten van en naar de
  apotheek, elektronisch voorschrijven.
- Het SOEP-journaal (lint *SOEP*): na fase 3.

## Risico's
| Risico | Maatregel |
|---|---|
| Recept voldoet niet aan de wet (Geneesmiddelenwet, Opiumwet) | Toets F0 met de KNMP Kennisbank, proef met een apotheker (F5); tot F6 alleen testgegevens |
| Tuchtrecht: de KNMG-richtlijn *Elektronisch voorschrijven* (2013) noemt het EVS de norm en voorschrijven buiten een EVS een uitzondering; Dahis is een afgedrukt recept zonder medicatiebewaking | De gebruiker legt in F0 vast wanneer en waarom Dahis wordt gebruikt (V10); vastleggen in `recept-eisen.md` en in de MDR-toets |
| Apotheek weigert het recept (geen afleverplicht) | Volledig en leesbaar recept volgens de checklist; proef met een apotheker (F5) |
| Verwarring tussen gecodeerd middel en vrije tekst | Vrije tekst overal gemarkeerd als *niet gecodeerd*; Opiumwet en eenheid verplicht in te vullen |
| Verkeerd middel door een fout in de naslag (ook sterkte of eenheid afgeleid uit de productnaam) | Bron, bronversie, registratienummer en productnaam in het record; sterkte en eenheid aanpasbaar; naam en sterkte groot op het scherm en op de afdruk; de arts controleert vóór afdrukken |
| Gelicentieerde inhoud in de repository of in tests | Naslag alleen buiten de repository (`CLAUDE.md` §4); tests met verzonnen middelen; `privacy_check.py` |
| Sluipend richting beslisondersteuning (MDR) | Grenzen hierboven; MDR-toets bijgewerkt in F0; geen melding die de app aan een middel koppelt |
| CBG-bestand verouderd of anders van opbouw | Bron en bronversie in de naslag en in het record (M3); het omzetscript controleert de kopregel en de velden; verversen door opnieuw in te laden |
| Naslag te groot voor `localStorage` | Meting in F1; anders een apart voorstel (schemawijziging, apart akkoord) |
| Onversleutelde PDF of afdruk op het toestel | Zoals E4: melding vóór afdrukken en regel `print`; restrisico zoals bij het dossieroverzicht |
| Herdruk toont andere gegevens dan de eerste afdruk | Alleen de voorschrijver kan verschillen (M7, bewust); de afspraak niet, want na het eerste verzoek kan ze niet meer gecorrigeerd worden (B2 in het plan F3). De datum van het recept blijft zichtbaar (V8) |
| Opiumwetrecept voldoet niet aan de extra eisen | Eisen in F0, kenmerk uit de naslag, eigen tests en een Opiumwetrecept in de proef met de apotheker (F5) |
| Berekende hoeveelheid klopt niet (eenheid, zo nodig, afronden) | Voorzet altijd zichtbaar en aan te passen; tests per soort dosering |
| Effectieve periode verkeerd berekend | Functie met tests over wijzigen, staken en een ingangsdatum in de toekomst |
| Oude back-ups of een oudere app | Alleen nieuwe kinds (M10); test dat een back-up met de nieuwe kinds in de oudere lezer intact blijft; bevroren testbestanden ongewijzigd. Een app vóór 0.9.1 vernietigt de medicatie niet mee (R1): zo'n back-up is niet voor die versies bedoeld, en vanaf F2 wist vernietigen elk kind met het `patient_id` |
| Echte gegevens te vroeg | Alleen testgegevens tot F6; herhaald in elke releasetekst en proef |

## Acceptatiecriteria (fase 3)
- Een middel starten, wijzigen, staken en corrigeren, een recept afdrukken
  en herhalen werkt op de OnePlus, met verzonnen gegevens, ook voor een
  Opiumwetmiddel.
- De berekende hoeveelheid klopt voor elke soort dosering (tests).
- Het afgedrukte recept bevat alle gegevens uit `recept-eisen.md`; een
  apotheker heeft het testrecept beoordeeld (F5).
- In de opslag, de back-up en het logboek staat geen leesbare naam van een
  middel, dosering of patiëntgegeven (tests).
- Elke afdruk of PDF geeft één regel `print` vóór het afdrukvenster (tests).
- Na vergrendelen staat er geen medicatiegegeven meer in de toestand van de
  app (tests).
- Vernietigen van een dossier wist ook alle afspraken en verzoeken, ook na
  terugzetten van een back-up (tests).
- Een herdruk na een correctie toont de gecorrigeerde afspraak met
  "gecorrigeerd op" (tests).
- Beide bevroren testbestanden en het nieuwe testbestand fase 3 zijn terug
  te zetten; de controles uit `CLAUDE.md` §2 slagen per taak.
- Geen gelicentieerde tabel in de repository of op de Pages-site.
- De tabel *Raakpunten van fase 3* is bij de afronding bijgewerkt met de
  besluiten.

## Vervolgvragen (besluiten gebruiker 2026-12-12)
| # | Vraag | Besluit |
|---|---|---|
| V1 | Structuur van de dosering (M4) | Eigen eenvoudige structuur plus de vier dagdelen; afbouw- of wisselend schema als reeks afspraken. NHG-Tabel 25 later: #92 |
| V2 | Afronden op hele verpakkingen | Nee, exacte uitkomst. Verpakkingsgrootte later: #93 |
| V3 | Episode aanmaken vanuit het receptscherm | Ja; vervangen door D2 in het plan F3 (ICPC-zoeker in het formulier van de afspraak) |
| V4 | Reden van voorschrijven op het recept | Standaard niet, per recept aan te vinken (episode afdrukken). Aangevuld door K4 (F0): bij de 23 stoffen van Regeling Gmw art. 6.11 altijd aan, niet uit te zetten (ook op een Opiumwetrecept; een ander Opiumwetrecept volgt de standaard) |
| V5 | Indeling van de afdruk | Alleen A4 staand, basistekst 11 pt, donkergroene kop met wit logo en witte gegevens van de voorschrijver, groene onderrand uit de app, geen patiëntnummer; meerdere middelen op één blad; een Opiumwetmiddel op een eigen blad (besluit na de mocks op het canvas) |
| V6 | Opiumwetrecept met afgedrukte handtekening | Ja, afgedrukte handtekening; de apotheker beoordeelt dat in F5, bij afwijzing de lege regel (K1, F0) |
| V7 | Middel als vrije tekst | Ja, in fase 3, gemarkeerd als *niet gecodeerd* |
| V8 | Datum op een herdruk | Oorspronkelijke datum, met "herdruk" en de datum van de herdruk |
| V9 | Terhandsteller op het recept (eis 2) | De bekende apotheek van de patiënt; anders niets |
| V10 | KNMG-richtlijn *Elektronisch voorschrijven* | Vastgelegd in F0 (`recept-eisen.md`, *Zachte normen*): alleen recepten voor naasten, buiten de huisartsenpraktijk; geen HIS of EVS beschikbaar; zelfstandig bevoegd |
| V11 | Extra eisen Opiumwetrecept | Uitgezocht in F0: Opiumwetbesluit art. 3, met de uitzonderingen van art. 8 (`recept-eisen.md`, checklist B; K1–K3) |
| – | Proefmarkering op de afdruk | Niet |
| – | Proef met een apotheker (F5) | Ja |

## Uit te zoeken (stand 2026-12-12)
| # | Wat | Wie | Nodig voor |
|---|---|---|---|
| U1 | *Afgehandeld 2026-12-12*: de licentie van het CBG-bestand is vrij te gebruiken (onderzocht door de gebruiker). Of het bestand wordt meegeleverd, besluit het plan van F1 | – | – |
| U2 | *Afgehandeld in F1 (2026-12-13)*: O1, O1b, O2, O6 en vrije tekst in het [plan F1](2026-12-13-f1-naslag-geneesmiddelen.md) | – | – |
| U3 | Route naar de G-Standaard voor later (abonnement, testbestand of afspraak via de gebruikersraad; fair use) | Gebruiker | na fase 3 |
| U4, U5 | *Vervallen, afgehandeld in PR #95*: route, vorm, velden, omvang en voorbeeldregels van de bron (eerder U1–U5, voor de G-Standaard); het CBG-bestand is openbaar en beschreven in M3 | – | – |
| U6–U8 | *Afgehandeld in F0 (2026-12-12)*: wetteksten gelezen door Claude op verzoek van de gebruiker, situaties van de gebruiker vastgelegd; zie `recept-eisen.md` | – | – |
| U9 | *Afgehandeld 2026-12-13*: NHG-Tabel 54 versie 5 gelezen in het inkijkexemplaar; de sortering is de code (1–17) en de tabel mag in verwerkte vorm in de repository (besluiten gebruiker, [plan F2](2026-12-13-f2-gegevensmodel.md)) | – | – |
| U10 | Een apotheker voor de proef | Gebruiker | F5 |
