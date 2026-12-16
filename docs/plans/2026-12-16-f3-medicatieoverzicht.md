# Plan F3: medicatieoverzicht en afspraken

Status: **akkoord** (gebruiker 2026-12-16)
Datum: 2026-12-16
Hoort bij: [#54](https://github.com/DrArts87/dahis/issues/54) (fase 3),
[plan fase 3](2026-12-12-fase-3-medicatie.md) stap F3
Soort: `feat`; release **0.9.5**
Basis: `main` op `8229548`

## Besluiten van de gebruiker (2026-12-16)
Na de verwachtingen (blok 4) en een kritische ronde:

| # | Besluit | Reden |
|---|---|---|
| D1 | Overzicht: de afspraken staan centraal. Bovenaan een kader met vaste hoogte: *"Er zijn n overgevoeligheden bekend"* of *"Geen overgevoeligheden bekend"*. Een tik klapt het uit tot een korte lijst; elke regel opent het bestaande detailscherm. Per afspraak *Wijzigen*, *Stoppen* en *Corrigeren*; bovenaan *Nieuwe afspraak* | Afspraken centraal; het kader blijft zichtbaar en even groot (M8) |
| B1 | In het kader alleen het aantal, geen namen | Keuze van de gebruiker (zie D1); de namen staan één tik verder |
| D2 | Episode: eerst kiezen uit de open episodes; anders een eenvoudige ICPC-zoeker in hetzelfde formulier, zonder eigen omschrijving. *Opslaan* maakt dan episode en afspraak in één keer | Sneller dan het episodeformulier (vervangt V3); voorladen vanuit decursus of dossier is een toekomstwens |
| D3 | Na *Opslaan* terug naar het overzicht, met de nieuwe afspraak gemarkeerd. *Opslaan en recept* komt in F4 | Het verstrekkingsverzoek hoort bij F4 |
| D4 | Een geplande opvolger staat op de regel in het overzicht: *"Gepland vanaf 15-03: 2 × per dag"* | Anders ga je vóór de ingangsdatum uit van de oude dosering zonder het te zien |
| D5 | Stoppen met reden *overgevoeligheid* (NHG-Tabel 54 code 1) biedt een knop *Overgevoeligheid vastleggen*, met het middel al ingevuld. Niets automatisch | Een bijwerking is niet altijd een overgevoeligheid; reactie en ernst vult de arts zelf in |
| B2 | *Corrigeren* staat uit (grijs) zodra bij de afspraak een verstrekkingsverzoek is afgedrukt of verstuurd. Besluit R2 (M7) vervalt | Zo werkt het ook in bestaande HIS'sen: wat de apotheek kreeg, verander je niet stilletjes. Een fout na het recept herstel je met wijzigen of stoppen |
| B4 | De interne naam van het tabblad wordt `medication` in plaats van `recept`. Algemeen: een interne naam die niet meer past bij wat de gebruiker ziet, hernoemt Claude voortaan zonder te vragen | De code moet herkenbaar blijven bij wat er op het scherm staat |
| B3 | Een ingangsdatum mag elke datum in de toekomst zijn, met een waarschuwing: *"Startdatum ligt in de toekomst: dd-mm-jjjj, over n dagen. Klopt dat?"*. De grens van een jaar (P4) vervalt | Langer vooruit vastleggen moet kunnen; het aantal dagen maakt een typefout zichtbaar. Een oudere app (0.9.1–0.9.4) controleert bij terugzetten alleen de buitenkant van een record (`validateRecordRow`), niet de inhoud, en heeft geen medicatieschermen |

Ook vast uit het plan van fase 3: M5 (episode verplicht, reden uit
NHG-Tabel 54 bij wijzigen en stoppen), M6 (actueel en *gestopt of
afgelopen*, effectieve periode berekend), M8, M9 (logregels binnen formaat
1), M12 (geen concepten). Geen medicatiebewaking, interactiecontrole of
doseeradvies (MDR).

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt, niet gesloten (`Zie #54`); sluit bij F6 |
| [#92](https://github.com/DrArts87/dahis/issues/92) dosering met NHG-Tabel 25 | Geraakt: de dosering blijft zoals in F2 (vrije eenheid uit Tabel 25 versie 12, geen gebruiksvoorschriftcodes) |
| [#93](https://github.com/DrArts87/dahis/issues/93) hele verpakkingen | Niet geraakt (hoeveelheid hoort bij F4) |
| [#77](https://github.com/DrArts87/dahis/issues/77) tekengrootte | Geraakt: het kader met vaste hoogte moet ook bij grotere tekst passen; de hoogte volgt de regelhoogte, niet een vast aantal pixels |
| #109, #73, #33, #30, #18 | Niet geraakt |

Nieuw voor te stellen (niet in F3):
- **Contra-indicaties vastleggen**: wens van de gebruiker bij route 1. Een
  nieuwe dossiersoort met een eigen afweging tegen het referentiemodel.
- **Episode voorladen vanuit decursus of dossier**: toekomstwens bij D2.

## 2. Referentiemodel nagelopen
| Dossierdeel | Raakpunt | Voorstel ter beslissing |
|---|---|---|
| Medicatieafspraak | Starten, wijzigen, stoppen en corrigeren; keten met `previous_id` (P3) | Zoals F2; geen nieuwe velden |
| Overzicht Medicatie | Actueel, gepland en *gestopt of afgelopen*, berekend uit de effectieve periode (M6) | De toestand *gepland* (`treatmentState`) als eigen regel op de actuele behandeling (D4), niet als aparte groep |
| Reden van voorschrijven | Episode verplicht (M5); nieuwe episode via ICPC-zoeker (D2) | De nieuwe episode krijgt de ICPC-titel als omschrijving en de ingangsdatum van de afspraak als startdatum; aanpasbaar in het episodescherm |
| Reden van wijzigen of stoppen | NHG-Tabel 54 versie 5, code 17 met toelichting | Zoals F2 |
| Overgevoeligheden | Kader bovenaan (D1); vastleggen na stoppen (D5) | Hergebruik van het bestaande formulier, voorgevuld met het middel |
| Wijzigingslog | `create`, `update` met detail `correction`; openen valt onder `view` van het dossier (M9) | Teksten in *Dossier log* per handeling |

## 3. Hergebruik nagelopen
| Nodig | Bestaand | Gebruik |
|---|---|---|
| Keten, actuele afspraak, toestand | `effectivePeriods`, `treatmentState`, `currentAgreement` (`medication.js`) | Ongewijzigd |
| Controle en opslaan | `validateAgreement`, `readMedication` | Regel van een jaar eruit (B3); waarschuwing als losse functie die ook in de tekst het aantal dagen geeft |
| Dosering als tekst | `doseText` | Op de regel en in het verloop |
| Middel zoeken | het zoekscherm van F1 (`views/medication.js`, `medicines.js`) | Wordt de keuze in het afspraakformulier |
| ICPC zoeken | de zoeker uit het episodeformulier (`views/dossier.js`, `icpc.js`) | Losmaken tot één gedeelde zoeker, zonder eigen omschrijving (D2) |
| Formulieren | `editForm`, `formInput`, `field`, `fields.js` | Zoals de dossierformulieren |
| *Eerdere versies*, *Dossier log* | `versionsScreen`, `dossierLogScreen`, `auditLabel`, `logList` | Uitbreiden met de soort `med_agreement`, niet kopiëren |
| Overgevoeligheid | `itemScreen`, `itemFormScreen` | Detailscherm vanuit het kader (D1); formulier voorgevuld (D5) |
| Datumberekening | `addDays` en de datumregels in `fields.js` | Aantal dagen voor de waarschuwing |

Nieuwe gedeelde functies krijgen een regel in `tests/hergebruik.test.mjs`
(`CLAUDE.md` §2). Het getal in de waarschuwing komt uit dezelfde berekening
als de controle.

## 4. Verwachtingen van de gebruiker
Letterlijk (2026-12-16), bij de verzonnen voorbeelden uit de vraag:

> 1. In het overzicht zie je eerst de lopende afspraak, met opties voor bijv
>    wijzigen/staken/recept sturen/nieuwe afspraak aanmaken. en daaronder de
>    overgevoeligheden en contra indicaties.
> 2. via medicijn vak zoek je het middel. dan bij dosering vul je velden in
>    met getal - tijdseenheid  - aantal - type - opmerking. Als er geen
>    passende episode voorgeladen is (bijv vanuit decursus, dossier  dat is
>    een toekomstwens) dan moet je deze met icpc zoeker invullen. Na opslaan
>    kom je in pincipe uit bij scherm om een verstrekkingsverzoek te
>    maken/versturen.
> 3. op 1mrt zie je doude afspraak op 15 en 20 maart de nieuwe. de oude
>    afspraak staat in historie van de huidige afspraak (en daar zie je op
>    1mrt ook de geplande wijziging)
> 4. in het overzicht medicatie onder gestopte middelen. Ja, zie je. Ook
>    wordt het bij overgevoeligheden geregistreerd.
> 5. met een correctie knop. Je ziet dit bij eerdere versies en log, maar
>    niet in de historie van de medicijnafspraak.
> 6. in principe kan dat passend zijn, maar ik zou dan een check melding
>    verwachten met: startdatum ligt in de toekomst, namelijk op dd-mm-jjjj,
>    xxx dagen van nu. Klopt dat?

Afwijkingen, met de gebruiker besproken: route 1 → D1 en B1 (kader
bovenaan; contra-indicaties buiten F3); route 2 → D3 (verstrekkingsverzoek
in F4); route 4 → D5 (aanbieden, niet automatisch); route 6 → B3.

Als controleerbare routes (verzonnen gegevens; *vandaag* in de tests vast
op 1 maart 2027):

| Route | Gegeven | Verwacht |
|---|---|---|
| R1 overzicht | Testpersoon, C.; overgevoeligheid Testmiddel A; afspraak Proefmiddel B 10 mg, 1 × per dag | Kader *"Er is 1 overgevoeligheid bekend"* bovenaan; Proefmiddel B onder *Actueel*; uitklappen toont Testmiddel A, tik opent het detailscherm |
| R2 starten | Proefmiddel B via de naslag; episode R96 kiezen, of nieuwe episode via ICPC | Na *Opslaan* het overzicht met Proefmiddel B gemarkeerd; zonder episode geen opslaan |
| R3 wijzigen | Op 1 maart: 2 × per dag vanaf 15 maart | 1 maart: oude dosering actueel, op de regel *"Gepland vanaf 15-03: 2 × per dag"*; 15 en 20 maart: nieuwe dosering; *Verloop* toont beide |
| R4 stoppen | Stoppen met reden 1 *overgevoeligheid* | Onder *Gestopt of afgelopen* met datum en reden; knop *Overgevoeligheid vastleggen* opent het voorgevulde formulier |
| R5 corrigeren | 100 mg moet 10 mg zijn | *Corrigeren* maakt een nieuwe versie; te zien bij *Eerdere versies* en in *Dossier log*, niet in *Verloop* |
| R6 ingangsdatum | 15-03-2027 en 15-09-2028 | Waarschuwing met datum en *"over 14 dagen"* of *"over 564 dagen"*; opslaan kan na bevestigen |

## In het kort
Het tabblad *Medicatie* toont nu alleen de naslag (F1). F3 maakt er het
medicatieoverzicht van, met formulieren voor starten, wijzigen, stoppen en
corrigeren, en de geschiedenis per behandeling. De gegevens en regels
bestaan al sinds F2 (`medication.js`); F3 is vooral schermen en controller.
Recepten volgen in F4.

## Schermen (eerst op het canvas, onder *Voorstellen*)
Met de onderdelen `Onderdeel-Kop`, `Onderdeel-Lint` (tabblad *Medicatie*)
en `Onderdeel-Randen`.

1. **Medicatieoverzicht**: kader overgevoeligheden (dicht en open),
   *Nieuwe afspraak*, *Actueel* (regel per behandeling met middel, dosering,
   sinds, en eventueel *Gepland vanaf*), *Gestopt of afgelopen*
   (inklapbaar). Leeg: een lege toestand met *Nieuwe afspraak*.
2. **Behandeling**: actuele afspraak, knoppen *Wijzigen*, *Stoppen*,
   *Corrigeren* (uit na een verstrekkingsverzoek, B2), *Verloop* (de keten,
   ook de geplande opvolger) en *Eerdere versies*.
3. **Afspraak starten of wijzigen**: middel (zoeken in de naslag, of vrije
   tekst), dosering (aantal, eenheid, keer per dag of week, of dagdelen;
   zo nodig met maximum), gebruiksinstructie, ingangsdatum, einddatum,
   episode (kiezen of ICPC-zoeker), reden bij wijzigen.
4. **Stoppen**: stopdatum, reden (NHG-Tabel 54), toelichting bij code 17;
   daarna bij code 1 de knop uit D5.
5. **Waarschuwing ingangsdatum** (B3), binnen het formulier.

## Taken
1. **Canvas.** De vijf schermen op *Voorstellen* als *#54 F3 …*; eerst aan
   de gebruiker laten zien, opmerkingen verwerken.
2. **Lint.** Het tabblad heet op het scherm al *Medicatie*; in de code wordt
   `recept` ook `medication` (B4). Het tabblad opent het overzicht; de
   naslag blijft bereikbaar vanuit het formulier.
3. **Model.** De grens van een jaar eruit (B3) en een functie voor de
   waarschuwing met het aantal dagen; eigen foutteksten in plaats van
   `dossier.error.date` (I8). Gedeelde testgevallen bijwerken.
4. **Controller.** Een nieuw deel `controller/medication.js`: overzicht
   laden, opslaan van starten, wijzigen, stoppen en corrigeren, nieuwe
   episode in dezelfde handeling (D2), logregels (M9).
5. **Schermen.** In `views/medication.js`: overzicht, behandeling,
   formulieren; `versionsScreen` en `dossierLogScreen` uitbreiden.
6. **Regel voor B2.** *Corrigeren* uit als er een verstrekkingsverzoek bij
   de afspraak hoort; in F3 al getest met een verzonnen verzoek.
7. **Tests.** Node-tests voor model en controller, browsertests voor de
   routes R1–R6, met *vandaag* op een vaste datum.
8. **Documentatie.** Plan fase 3: M7 en F4 bijwerken voor B2, P4 voor B3,
   V3 voor D2. Overdracht, releasetekst 0.9.5 en de proeflijst met R1–R6.
9. **Release 0.9.5** na de merge, met de proef door de gebruiker.

## Buiten de omvang
- Verstrekkingsverzoek, afdrukken en herhalen (F4).
- Contra-indicaties (issue voorstellen).
- Episode voorladen vanuit decursus of dossier.
- Medicatie in het afdrukbare dossieroverzicht (E4, in F4).

## Risico's
- **Datumgrenzen.** De berekening van *actueel* en *gepland* hangt aan
  *vandaag*. Tests zetten *vandaag* vast; de proef doet route 3 met een
  ingangsdatum enkele dagen vooruit.
- **Episode en afspraak in één keer (D2).** Twee records; mislukt het
  tweede, dan moet het eerste niet half achterblijven. De controller slaat
  ze in één schrijfactie op, of maakt de episode pas na een geldige
  afspraak.
- **Twee soorten geschiedenis.** *Verloop* en *Eerdere versies* kunnen door
  elkaar lopen; daarom verschillende namen en elk een korte uitleg.
- **Vaste hoogte van het kader (D1)** bij grotere tekst (#77): hoogte uit
  de regelhoogte.
- **MDR.** Het kader en de knop uit D5 koppelen niets aan het gekozen
  middel en geven geen melding; ook in de tests vastgelegd.

## Acceptatiecriteria
- Routes R1–R6 werken zoals in blok 4, in browsertests en in de proef.
- *Corrigeren* staat uit bij een afspraak met een verstrekkingsverzoek (B2).
- Geen grens meer op de ingangsdatum; wel de waarschuwing met het juiste
  aantal dagen (B3, I8).
- *Eerdere versies* en *Dossier log* tonen afspraken met eigen teksten.
- Alle controles uit `CLAUDE.md` §2 slagen; `privacy_check.py` schoon;
  alleen verzonnen gegevens.

## Leerwaarde
De keuzes D1, D5 en B2 zijn afwegingen tussen gemak en veiligheid. In een
team zou ik ze vastleggen als ontwerpbesluit met de reden, zoals hier. Taak
1 (eerst het canvas) is de werkwijze uit `docs/ui/ontwerpcanvas.md`, nu voor
het eerst met de gedeelde onderdelen.
