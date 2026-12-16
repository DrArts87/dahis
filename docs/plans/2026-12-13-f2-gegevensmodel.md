# Plan F2: gegevensmodel medicatie

Status: **akkoord** gebruiker 2026-12-13 (P1–P8, A1, A2; P5 gewijzigd naar
NHG-Tabel 25, zie *NHG-Tabel 25, eenheden*)
Datum: 2026-12-13
Hoort bij: [plan fase 3](2026-12-12-fase-3-medicatie.md) taak F2 (M1, M4,
M5, M10, U9); issue [#54](https://github.com/DrArts87/dahis/issues/54)
Soort: `feat`, één PR, versie 0.9.1
Basis: `main` op `967b3e4` (F1 uitgebracht als 0.9.0, proef in orde)

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt (`Zie #54`); sluiten in F6 |
| [#92](https://github.com/DrArts87/dahis/issues/92) dosering met NHG-Tabel 25 | Geraakt: de dosering krijgt een eigen object met een `type`, zodat later een type voor Tabel 25 kan worden toegevoegd zonder nieuw schema (`Zie #92`) |
| [#93](https://github.com/DrArts87/dahis/issues/93) hele verpakkingen | Geraakt: de berekende hoeveelheid is exact, niet afgerond (V2) (`Zie #93`) |
| [#97](https://github.com/DrArts87/dahis/issues/97) ICPC naar `dahis-naslag` | Niet geraakt |
| #18, #30, #33, #73, #77 | Niet geraakt (geen UI in F2) |

## Referentiemodel nagelopen
| Dossierdeel of gegeven | In F2 | Voorstel |
|---|---|---|
| Medicamenteuze behandeling | Geen record, een `treatment_id` (M1) | Besloten (M1) |
| Medicatieafspraak | Kind `med_agreement` | Besloten (M1); velden zie *Gegevensmodel* |
| Wijzigen en staken als nieuwe afspraak, *effectieve periode* | Functie `effectivePeriods`, nooit een oude afspraak overschrijven | P3: hoe de volgorde vastligt |
| Ingangsdatum in de toekomst | Mag bij `start_date`, niet bij `agreement_date` | P4 |
| Verstrekkingsverzoek | Kind `dispense_request` | Besloten (M1); velden zie *Gegevensmodel* |
| Dosering (Tabel 25 of dagdelen) | Eigen structuur plus dagdelen (V1); eenheden uit NHG-Tabel 25 | P5: eenheden |
| Reden van wijzigen of stoppen, **NHG-Tabel 54** | Codes in de app (M5), versie 5 | P6, P7 |
| Reden van voorschrijven (episode) | `episode_id` verplicht (M5) | Besloten (M5) |
| Identificatie van het middel (G-Standaard) | Momentopname van het product uit de naslag (M3) | P2: veld voor een ander codestelsel |

### NHG-Tabel 54 (U9, afgehandeld 2026-12-13)
NHG-Tabel 54 *Reden stoppen of wijzigen van voorschrift*, **versie 5** (juni
2024), gelezen in het inkijkexemplaar op `referentiemodel.nhg.org`. Besluiten
van de gebruiker op 2026-12-13:

- **De sortering is de code** (`1` tot en met `17`); de tabel heeft geen
  aparte codekolom.
- **De tabel mag in de repository, in verwerkte vorm**: alleen de gegevens
  (code, omschrijving, toelichting), niet het document of de opmaak.

### NHG-Tabel 25, eenheden (P5, besloten 2026-12-13)
NHG-Tabel 25 *Gebruiksvoorschrift*, **versie 12**, deel *Eenheden
gebruiksadvies* (40 eenheden), gelezen in het inkijkexemplaar op
`referentiemodel.nhg.org`. Per eenheid: de code (mnemonic), de omschrijving,
de eenheid in de G-Standaard en de hoeveelheid in die eenheid. Besluiten van
de gebruiker op 2026-12-13:

- De eenheden van de dosering en de hoeveelheid komen uit deze tabel; het
  record bewaart de code en de tabelversie (zoals Tabel 54), zodat de eenheid
  al in het stelsel van #92 staat.
- **De tabel mag in de repository, in verwerkte vorm**: alleen code,
  omschrijving, G-Standaardeenheid en factor; niet het document of de opmaak,
  en niet de rest van Tabel 25. Meervoudsvormen ("tabletten") zijn een eigen
  toevoeging van de app.
- **Restgroep is `SK` stuk**, met een toelichting. `EH` eenheid is geen
  restgroep: die verwijst naar de G-Standaardeenheid `E`.
- Eenheden zonder G-Standaardeenheid of factor (onder meer creme, zalf, gel,
  lotion, oplossing, shampoo, strooipoeder, spray) zijn te kiezen, maar de
  app rekent er geen hoeveelheid voor uit; de arts vult die zelf in.
- De legenda van het inkijkexemplaar noemt `MG` *Microgram*; dat is
  milligram (de omschrijving van de eenheid `MG` zelf is *milligram*).

### Aanvullingen A1 en A2 (besloten 2026-12-13)
- **A1.** De bewaartermijn (WGBO 7:454, 20 jaar na de laatste wijziging van
  het dossier) en het dossierlog van de patiënt tellen de medicatie mee:
  `patientRecordIds` in `controller.js` neemt afspraken en verzoeken op. Een
  nieuw recept verschuift de bewaartermijn dus, zoals een nieuwe episode nu.
- **A2.** De nieuwe functie in `patientstore.js` die in de opslag zelf
  zoekt, heet `storedPatientRecordIds`, om verwarring met
  `patientRecordIds` in de controller te voorkomen.

### Review PR #100 (2026-12-13)
- **R1** (verwerkt): bij *zo nodig* past elk ingevuld dagdeel binnen het
  maximum per dag, zoals één gift bij de frequentie.
- **R2** (verwerkt): `quantityFor` geeft `null` als de uitkomst 0 is na
  weergave of groter dan `MAX_QUANTITY`; de arts vult dan zelf in.
- **Daarnaast**, rekenpunten (akkoord gebruiker 2026-12-13):
  1. alleen de komma als decimaalteken in een formulier; een punt wordt
     geweigerd, zodat "1.000" nooit stil 1 wordt;
  2. de eenheid van een verstrekkingsverzoek is gelijk aan die van de
     dosering van de afspraak;
  3. overkoepelende tests: elk getal dat de app toont (`formatAmount`),
     leest ze terug als hetzelfde getal; elke geldige dosering geeft een
     zin in elke eenheid; elke voorzet past in een verzoek bij de eigen
     afspraak. De hoeveelheid in letters (K3) komt in F4 in hetzelfde
     deel van `medication.js`.

## In het kort
F2 legt vast hoe medicatie in de kluis staat, zonder scherm. Er komen twee
nieuwe soorten records: de **afspraak** met de patiënt (welk middel, welke
dosering, vanaf wanneer, en waarom gewijzigd of gestopt) en het **verzoek**
aan de apotheek (hoeveel meegeven, het recept). De app krijgt de regels per
veld, rekent de hoeveelheid uit (dosering × duur, niet afgerond), maakt van
de dosering een leesbare zin ("2 maal daags 1 tablet") en bepaalt welke
afspraak op een dag geldt. NHG-Tabel 54 komt in de app. *Dossier vernietigen*
wist voortaan alles met het `patient_id`, ook soorten die de app niet kent.
Alles getest met verzonnen gegevens; de schermen komen in F3.

## Gegevensmodel (voorstel)
Beide kinds hebben schema 1, staan in `RECORD_SCHEMAS` en in formaat §6.3
(M10). Datums `jjjj-mm-dd`, niet vóór 1900. Alleen ingevulde velden worden
bewaard; onbekende velden vallen weg (zoals de bestaande kinds).

### `med_agreement` (medicatieafspraak)
| Veld | Regel |
|---|---|
| `patient_id` | UUID, verplicht |
| `treatment_id` | UUID, verplicht; gelijk voor alle afspraken van één middel |
| `previous_id` | UUID van de afspraak die deze opvolgt; leeg bij de eerste (P3) |
| `episode_id` | UUID, verplicht (M5) |
| `product` | Momentopname, verplicht (P1), zie hieronder |
| `dose` | Verplicht, behalve bij `stopped` (P5), zie hieronder |
| `instructions` | Aanvullende tekst voor het etiket, ≤ 200 tekens ("voor het eten") |
| `agreement_date` | Verplicht, niet in de toekomst |
| `start_date` | Verplicht, mag in de toekomst (P4) |
| `end_date` | Optioneel, ≥ `start_date`; leeg = onbepaalde duur |
| `stopped: true` | Staken; dan geen `dose` en geen `end_date` |
| `reason_code`, `reason_version` | NHG-Tabel 54 (`1`–`17`, versie `5`); verplicht bij een opvolgende afspraak en bij staken, anders afwezig (P6) |
| `reason_text` | ≤ 200 tekens; verplicht bij code `17` *overig* (P7) |
| `note` | Toelichting, ≤ 500 tekens |

`product`, de gegevens van het gekozen middel op dat moment (M3):

| Veld | Uit de naslag (CBG) | Vrije tekst (V7) |
|---|---|---|
| `source` | `cbg` | `free` |
| `source_version` | stand van het bestand (datum) | — |
| `registration` | registratienummer | — |
| `name` | productnaam | eigen omschrijving, verplicht |
| `substances` | werkzame stoffen | — |
| `form`, `route` | vorm, toedieningsweg | optioneel |
| `atc`, `atc_name` | ATC | — |
| `strength` | sterkte uit de naam, door de arts aanpasbaar (tekst) | optioneel |
| `opium: true` | kenmerk *Opiumwetrecept (art. 3)* | door de arts aangevinkt |
| `reason_required: true` | kenmerk *Reden verplicht (art. 6.11)* | door de arts aangevinkt |

De kenmerken gaan mee in de momentopname, zodat een herdruk hetzelfde
Opiumwetrecept geeft, ook als de naslag later anders is.

`dose`, de dosering (V1):

| `type` | Velden | Zin (voorbeeld) |
|---|---|---|
| `frequency` | `amount`, `unit`, `unit_version`, `times`, `per` (`day` of `week`) | 2 maal daags 1 tablet |
| `dayparts` | `unit`, `unit_version`, en `morning`, `noon`, `evening`, `night` (minstens één) | 1-0-1-0 tablet |

Bij beide optioneel `as_needed: true` met `max_per_day` (verplicht bij
*zo nodig*). Aantallen zijn getallen > 0 met hooguit drie decimalen
(bijvoorbeeld 0,5). Een afbouwschema is een reeks afspraken (V1).

### `dispense_request` (verstrekkingsverzoek, het recept)
| Veld | Regel |
|---|---|
| `patient_id`, `treatment_id`, `agreement_id` | UUID, verplicht |
| `request_date` | Verplicht, niet in de toekomst |
| `quantity`, `unit`, `unit_version` | Verplicht; getal > 0, eenheid uit NHG-Tabel 25 (P5) met tabelversie |
| `duration_days` | Gebruiksduur in dagen, 1–366 |
| `pharmacy_note` | Toelichting voor de apotheek, ≤ 200 tekens |

Wat F4 nodig heeft voor de afdruk (reden op het recept aangevinkt, herdruk)
komt in F4 als optioneel veld erbij; dat mag binnen schema 1 (formaat §14,
zoals `source` in 0.7.1).

### Functies in `app/js/medication.js`
- `validateAgreement`, `validateRequest`: regels per veld, foutsleutels voor
  de schermen van F3 (zoals `validateItem` in `dossier.js`).
- `doseText(dose)`: de zin, in het Nederlands via `i18n`.
- `dailyAmount(dose)`: per dag; bij *zo nodig* het maximum per dag, bij
  `week` gedeeld door 7.
- `quantityFor(dose, days)`: `dailyAmount × days`, exact, niet afgerond (V2);
  `null` als het niet te berekenen is (staken, eenheid onbekend).
- `effectivePeriods(agreements)`: per behandeling de afspraken in volgorde,
  elk met de periode waarin ze gelden; `currentAgreement(agreements, today)`
  en de toestand *actueel*, *gepland*, *gestopt* of *afgelopen* voor het
  overzicht van F3.
- `STOP_REASONS`: NHG-Tabel 54 versie 5, codes `1`–`17`; de omschrijvingen
  in `i18n/nl.js` (`med.reason.<versie>.<code>`), zodat een latere versie
  ernaast kan.
- `UNITS`: NHG-Tabel 25 versie 12, eenheden met G-Standaardeenheid en
  factor; omschrijving en meervoud in `i18n/nl.js` (`med.unit.<versie>.<code>`).

### Vernietigen (R1 uit het plan fase 3)
- `patientstore.js` krijgt `storedPatientRecordIds(store, session, patientId)` (A2):
  alle records waarvan een versie dit `patient_id` heeft, **ongeacht kind**,
  ook een onbekend kind of een nieuwer schema (alleen het `patient_id` wordt
  gelezen). `destroyDossier` gebruikt die lijst in plaats van de lijst in
  het geheugen.
- De nieuwe kinds worden na ontgrendelen ingelezen zoals de dossiergegevens
  en na vergrendelen gewist (nog zonder scherm).

## Voorstellen ter beslissing
| # | Vraag | Voorstel |
|---|---|---|
| P1 | Welke productgegevens gaan mee in de afspraak | De velden in de tabel `product` hierboven, inclusief de twee kenmerken. Geen hulpstoffen, afleverstatus of vergunninghouder (blijven in de naslag) |
| P2 | Optioneel veld voor een code uit een ander codestelsel (G-Standaard PRK/HPK), nu leeg (M3) | **Nu niet.** Een optioneel veld kan later binnen schema 1 worden toegevoegd (formaat §14), dus het levert nu niets op en is niet te testen tegen echte codes |
| P3 | Hoe ligt de volgorde van de afspraken vast | Met `previous_id`: elke wijziging of staking wijst naar de afspraak die ze opvolgt. Een afspraak geldt van haar `start_date` tot de dag vóór de `start_date` van haar opvolger, of tot haar `end_date` als die eerder is. Geen gok op datum en tijd, en een correctie (`update`) verandert de keten niet. Alternatief: sorteren op ingangsdatum en afspraakdatum, met het risico van gelijke datums |
| P4 | Ingangsdatum in de toekomst | Ja, tot een jaar vooruit (het model staat het toe; de grens vangt typefouten). Een opvolger mag niet vóór de ingangsdatum van zijn voorganger beginnen. **De grens van een jaar is vervallen door B3** ([plan F3](2026-12-16-f3-medicatieoverzicht.md), vanaf app 0.9.5): elke datum vooruit, met een waarschuwing in dagen |
| P5 | Eenheden van dosering en hoeveelheid | ~~Een eigen vaste lijst~~ (had geen bron). **Besluit:** de eenheden uit NHG-Tabel 25 versie 12 (*Eenheden gebruiksadvies*), code plus tabelversie in het record, restgroep `SK` stuk; zie *NHG-Tabel 25* hierboven |
| P6 | Wat bewaart een afspraak van Tabel 54 | Code en tabelversie (`reason_code`, `reason_version`); de omschrijving komt uit de app per versie. Anders dan bij de ICPC (die buiten de repository staat) zit de tabel in de app, dus de titel hoeft niet in het record |
| P7 | Code 17 *overig* | Toelichting (`reason_text`) verplicht; bij de andere codes optioneel |
| P8 | Release en proef | 0.9.1 zonder zichtbare wijziging. Voorstel: wel een release (de keten en het vernietigen veranderen), met een korte proef op de telefoon: openen, terugzetten van een back-up, dossier vernietigen. De gebruiker beslist |

## Taken
1. `app/js/medication.js`: kinds, velden, `STOP_REASONS`, functies hierboven.
2. `app/js/i18n/nl.js`: Tabel 54 (versie 5), eenheden (Tabel 25 versie 12), zinnen en
   foutmeldingen; `tests/i18n.test.mjs` blijft slagen.
3. `vault.js`: `RECORD_SCHEMAS` met `med_agreement: 1`,
   `dispense_request: 1`.
4. `patientstore.js` en `controller.js`: inlezen, wissen bij vergrendelen,
   en vernietigen ongeacht kind (R1); bewaartermijn en dossierlog tellen de
   medicatie mee (A1).
5. `docs/formaat.md` §6.3 (twee rijen, tekst onder de tabel) en §13;
   plan fase 3 (U9 afgehandeld, M5 codes, F2 gebouwd); `docs/overdracht.md`.
6. Tests, alleen verzonnen gegevens:
   - `tests/medication.test.mjs`: elk veld goed en fout; vrije tekst;
     *zo nodig* zonder maximum geweigerd; zinnen per soort dosering;
     hoeveelheid voor dag, week, dagdelen, *zo nodig* en halve tabletten
     (niet afgerond); effectieve periode bij starten, wijzigen, staken,
     een ingangsdatum in de toekomst, een einddatum vóór de opvolger, een
     correctie en een kapotte keten (onbekende `previous_id`, twee
     opvolgers);
   - Tabel 54: 17 codes, elke code een tekst, code 17 vraagt toelichting;
   - controller: terugzetten van een back-up met medicatie → dossier
     vernietigen laat niets met dat `patient_id` achter, ook geen record van
     een onbekend kind (`test_*` met `patient_id`); de `destroy`-regels in
     het log;
   - een nieuwer schema van `med_agreement` geeft de melding *eerst
     bijwerken*;
   - na vergrendelen geen medicatie in de toestand;
   - bewaartermijn en dossierlog met een recept dat later is dan de rest
     van het dossier (A1);
   - Tabel 25: elke eenheid een tekst; een eenheid zonder factor geeft geen
     hoeveelheid;
   - in de opslag en de back-up geen leesbare naam van een middel of
     dosering;
   - de bevroren testbestanden blijven ongewijzigd en terug te zetten.
7. `python3 tools/release.py` (0.9.1) en alle controles uit `CLAUDE.md` §2.

## Buiten de omvang
Schermen (F3), afdrukken en herhalen (F4), het testbestand fase 3 (F6),
NHG-Tabel 25 (#92), verpakkingen (#93), medicatiebewaking of doseeradvies
(MDR: de app rekent alleen de hoeveelheid uit, nooit de dosis).

## Risico's
| Risico | Maatregel |
|---|---|
| Berekende hoeveelheid klopt niet | Tests per soort dosering; exact, niet afgerond; altijd zichtbaar en aan te passen in F4 |
| Effectieve periode verkeerd | Keten via `previous_id` met tests, ook voor een kapotte keten (melden, niet raden) |
| Vernietigen laat records achter | Zoeken op `patient_id` in de opslag zelf, ongeacht kind; test na terugzetten |
| Medicatie leesbaar in opslag of back-up | Zelfde versleuteling als de andere records; test op leesbare tekst |
| Tabel 54 verandert | Code plus tabelversie in het record; teksten per versie |
| Schema later te krap | Nieuwe optionele velden mogen binnen schema 1; `dose.type` maakt Tabel 25 later mogelijk |

## Acceptatiecriteria
- Beide kinds staan in formaat §6.3 en `RECORD_SCHEMAS`; formaat 1 blijft;
  de bevroren testbestanden zijn ongewijzigd en terug te zetten.
- De berekening, de zinnen en de effectieve periode zijn getest voor elke
  soort dosering en elke overgang (starten, wijzigen, staken, toekomst).
- NHG-Tabel 54 versie 5 staat in de app met alle 17 codes; geen document of
  opmaak van het NHG in de repository.
- *Dossier vernietigen* wist alle records met het `patient_id`, ook na
  terugzetten en ook van een onbekend kind (test).
- Alle controles uit `CLAUDE.md` §2 slagen; `privacy_check.py` schoon.
