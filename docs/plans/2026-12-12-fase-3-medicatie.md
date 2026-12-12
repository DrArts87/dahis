# Plan fase 3: medicatie en recepten (stap F)

Status: **concept, alleen het raakpunt *Bron van geneesmiddelen* is
uitgewerkt en besloten** (gebruiker 2026-12-12). De rest van het plan (doel,
omvang, taken F0, F1, …, risico's, acceptatiecriteria en de andere
raakpunten) volgt; zie [overdracht](../overdracht.md), *Volgende stap*.
Datum: 2026-12-12
Hoort bij: [vervolgplan](2026-11-26-vervolgplan.md),
[projectplan](2026-11-25-projectplan.md) §6 fase 3,
[#54](https://github.com/DrArts87/dahis/issues/54)
Soort: per taak een eigen plan en een eigen PR

## Open issues nagelopen
Voorlopig, uit de [overdracht](../overdracht.md); wordt bij het uitwerken
van het hele plan per issue bepaald.

| Issue | Verwerking |
|---|---|
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 op Medicatieproces 9 | Gaat mee |
| [#18](https://github.com/DrArts87/dahis/issues/18), [#30](https://github.com/DrArts87/dahis/issues/30), [#33](https://github.com/DrArts87/dahis/issues/33), [#73](https://github.com/DrArts87/dahis/issues/73), [#77](https://github.com/DrArts87/dahis/issues/77) | Nog te beoordelen |

## Referentiemodel nagelopen
Nog uit te werken: records volgens Medicatieproces 9, het afgedrukte
voorschrift, reden van voorschrijven, raakpunten met voorschrijver,
overgevoeligheden en logboek, en het formaat (zie de
[overdracht](../overdracht.md), *Volgende stap* punt 2). Uitgewerkt is:

### Bron van geneesmiddelen

**Besloten 2026-12-12: nu het open databestand van het CBG; de G-Standaard
blijft een optie voor later.**

#### Wat we nu gebruiken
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

**Licentie: onbekend.** Bij het bestand staat geen licentie of
gebruiksvoorwaarde. [NORA Online](https://www.noraonline.nl/wiki/Geneesmiddeleninformatiebank)
noemt de Geneesmiddeleninformatiebank open toegankelijk, met "Licentie
onbekend" (contact: Geneesmiddelgebruik@cbg-meb.nl). De CC0-licentie van de
[kopie uit 2017 bij Open State](https://data.openstate.eu/dataset/geneesmiddeleninformatiebank)
geldt voor die kopie, niet voor het actuele bestand. Daarom, net als bij de
ICPC ([plan E3](2026-11-28-e3-dossier.md), R6 ICPC):

- het bestand en alles wat ervan is afgeleid, komt **niet** in de repository
  of op de Pages-site;
- de gebruiker downloadt het bestand (of krijgt het van Claude, gemaakt
  buiten de repository) en laadt het zelf in de app; het staat op het
  toestel, buiten de kluis en de back-up;
- de app bevat alleen de lezer; tests gebruiken verzonnen voorbeelden;
- de gebruiker kan het CBG vragen naar de licentie; is die open (bijvoorbeeld
  CC0), dan besluiten we opnieuw.

#### Wat we daarmee missen tegenover de G-Standaard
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

#### Klaar voor de G-Standaard later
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

#### Bronnen
- [Geneesmiddeleninformatiebank (CBG)](https://www.geneesmiddeleninformatiebank.nl/)
- [Geneesmiddeleninformatiebank – NORA Online](https://www.noraonline.nl/wiki/Geneesmiddeleninformatiebank)
- [Geneesmiddeleninformatiebank 2017 – Open State](https://data.openstate.eu/dataset/geneesmiddeleninformatiebank)
- [G-Standaard download (Z-Index)](https://www.z-index.nl/product/g-standaard-download)
- [Kostenoverzicht (Z-Index)](https://www.z-index.nl/kostenoverzicht)
- [Achtergrondinformatie G-Standaard structuur (Z-Index, pdf)](https://www.z-index.nl/sites/z-index-nl/files/2025-04/Achtergrondinformatie%20G-Standaard%20structuur.pdf)
- [Wat is de G-Standaard (KNMP)](https://www.knmp.nl/over-de-knmp/producten-en-diensten/wat-is-de-g-standaard)
- [Module Medicatiebewaking, Prijs en Logistiek (KNMP)](https://www.knmp.nl/over-de-knmp/producten-en-diensten/modules-en-bestanden-knmp-kennisbank/module-medicatiebewaking)

## Besluiten van de gebruiker
| # | Datum | Onderwerp | Besluit |
|---|---|---|---|
| 1 | 2026-12-12 | Bron van geneesmiddelen | CBG-databestand nu; G-Standaard later als optie; bestand buiten de repository, ingeladen door de gebruiker |

## Nog uit te werken
Doel, omvang, taken (F0, F1, …), risico's, acceptatiecriteria en de overige
raakpunten met het referentiemodel.
