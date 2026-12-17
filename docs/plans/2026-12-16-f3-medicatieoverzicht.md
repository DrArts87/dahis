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
| B5 | Een geplande afspraak kan vervallen: een wijziging of stop hangt aan de afspraak die op haar ingangsdatum geldt; latere geplande afspraken vervallen na bevestiging, als nieuwe versie met het optionele veld `cancelled` (zie *Review van Codex*) | Antwoord op Codex R2; zonder dit kan een geplande wijziging niet meer terug. Vervolg na de proef: een afspraak in de keten kiezen om te corrigeren of te wijzigen ([#134](https://github.com/DrArts87/dahis/issues/134)) |
| B3 | Een ingangsdatum mag elke datum in de toekomst zijn, met een waarschuwing: *"Startdatum ligt in de toekomst: dd-mm-jjjj, over n dagen. Klopt dat?"*. De grens van een jaar (P4) vervalt | Langer vooruit vastleggen moet kunnen; het aantal dagen maakt een typefout zichtbaar. Een oudere app (0.9.1–0.9.4) controleert bij terugzetten alleen de buitenkant van een record (`validateRecordRow`), niet de inhoud, en heeft geen medicatieschermen |
| B6 | *Corrigeren* mag het middel alleen aanpassen bij een afspraak zonder opvolger. Heeft de afspraak al een wijziging of stop (ook gepland), dan staat het middel vast in het formulier; is het fout, stop de behandeling en schrijf het juiste middel opnieuw voor. Dosering en de andere velden blijven te corrigeren | Antwoord op Codex R1 op PR #118: een opvolger nam het middel over, en een mengsel van middelen in één behandeling klopt nooit. Zo werkt het ook in een HIS: een verkeerd middel is stoppen en opnieuw voorschrijven. Na de proef herbevestigd: binnen één behandeling blijft het middel hetzelfde; corrigeren zolang er niets verstuurd is, met de positie in de keten te kiezen ([#134](https://github.com/DrArts87/dahis/issues/134)) |

### Uit de canvasronde (2026-12-16)
Opmerkingen van de gebruiker op het canvas, verwerkt in de voorstellen:
- De knop in het overzicht heet *Schrijf voor* (was *+ Nieuwe afspraak*).
- Het scherm van één behandeling heet *Med. afspraak* (was *Behandeling*);
  *Wijzigen* en *Corrigeren* naast elkaar, *Stoppen* breed eronder.
- Dosering: direct onder *Aantal keer* een keuzelijst voor de frequentie,
  standaard *maal daags*, zonder eigen label; ook de eenheid zonder label.
  Welke frequenties het NHG kent, vraagt Claude na bij de gebruiker (niet
  uit het geheugen); nu staan er *maal daags*, *maal per week* en *per
  dagdeel*, de soorten uit F2.
- *Gebruiksinstructie* heet op het scherm *Opmerking* (veld `instructions`
  blijft).
- Het eerste vak staat op elk scherm op dezelfde hoogte.

### Review van Codex op het plan (issue #54, 2026-12-16)
| ID | Bevinding | Uitkomst |
|---|---|---|
| R1 | Een nieuwe episode krijgt de ingangsdatum van de afspraak; bij een afspraak in de toekomst weigert de episodecontrole die datum | **Verwerkt**: de nieuwe episode krijgt standaard *vandaag* als startdatum; de afspraak gaat in op de gekozen datum. Route R7 |
| R2 | Stoppen vóór een geplande wijziging maakt de keten ongeldig (`two_successors` of `order`) | **Verwerkt via B5** (besluit gebruiker); zie hieronder. Routes R8 en R9 |
| R3 | Een eerste afspraak die later ingaat, heeft nog geen actuele afspraak om onder te staan | **Verwerkt**: de behandeling krijgt onder *Actueel* een eigen regel *Gepland vanaf dd-mm-jjjj* met de dosering; vanaf de ingangsdatum een gewone regel, één keer. Route R10 |
| R4 | Eerst valideren garandeert geen gezamenlijke opslag van episode en afspraak | **Verwerkt**: beide records en hun logregels in één transactie (`putRecordsTx` met twee items). Test: de schrijfactie mislukt, na herladen geen van beide |
| Canvas | Geplande stop, meerdere toekomstige wijzigingen, uitleg bij een uitgeschakeld *Corrigeren*, melding bij een ongeldige keten | **Verwerkt** in taak 1: extra voorstellen |

### Review van Codex op de PR (#118, 2026-12-16)
| ID | Bevinding | Uitkomst |
|---|---|---|
| R1 | Na een correctie van het middel tonen overzicht en detail verschillende middelen; het voorgevulde middel komt uit de eerste afspraak | **Verwerkt**: naam, dosering en voorgevuld middel uit dezelfde afspraak (`focusAgreement`); het middel corrigeren alleen zonder opvolger (B6) |
| R2 | Een eerdere bevestiging geldt ook voor extra afspraken die vervallen | **Verwerkt**: een bevestiging is de datum of de lijst van id's die het formulier toonde; de controller slaat alleen op als die precies kloppen, en een andere datum zet de vakjes uit. Ronde 2: bij opnieuw tekenen zette de app de oude sleutel van een vinkje terug; `restoreInputs` slaat vinkjes en keuzerondjes nu over |
| R3 | Stoppen op de ingangsdag van een wijziging wordt geweigerd | **Verwerkt**: een afspraak die op dezelfde dag begint en vandaag al geldt, is de voorganger (`planSuccessor`) |
| R4 | Bij twee geplande afspraken kiest *Corrigeren* een andere afspraak dan het overzicht | **Verwerkt**: één regel (`focusAgreement`): de afspraak van vandaag, anders de eerstvolgende geplande, anders de laatste die niet gestopt is |

**B5 (besloten door de gebruiker, 2026-12-16): een geplande afspraak laten vervallen.**
Een afspraak die nog niet is ingegaan, kan nu niet weg: records worden niet
verwijderd, en een stop of wijziging ertussen maakt de keten ongeldig.
Uitwerking:
- Een nieuwe afspraak (wijzigen of stoppen) hangt aan de afspraak die op
  haar ingangsdatum geldt.
- Liggen er geplande afspraken ná die datum, dan toont het formulier ze en
  vervallen ze bij *Opslaan*, na bevestiging. Vervallen is een nieuwe
  versie van die afspraak met `cancelled: true`, in dezelfde transactie,
  logregel `update` met detail `cancelled`.
- De keten slaat vervallen afspraken over; *Verloop* toont ze doorgestreept
  als *vervallen*, *Eerdere versies* zoals altijd.
- Dit is één nieuw, optioneel veld in de afspraak; oude gegevens en
  back-ups blijven geldig (ontbreekt het veld, dan geldt de afspraak).

Afgewezen alternatief zonder nieuw veld: stoppen en wijzigen pas toestaan
ná de laatste geplande afspraak. Dan kan een geplande wijziging niet meer
worden teruggedraaid.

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

Nieuw, niet in F3 (aangemaakt 2026-12-16):
- **Contra-indicaties vastleggen** (#116): wens van de gebruiker bij route 1.
  Een nieuwe dossiersoort met een eigen afweging tegen het referentiemodel.
- **Episode voorladen vanuit decursus of dossier** (#117): toekomstwens bij D2.

## 2. Referentiemodel nagelopen
| Dossierdeel | Raakpunt | Voorstel ter beslissing |
|---|---|---|
| Medicatieafspraak | Starten, wijzigen, stoppen en corrigeren; keten met `previous_id` (P3); een geplande afspraak laten vervallen (B5) | Zoals F2, plus één optioneel veld `cancelled` (B5) |
| Overzicht Medicatie | Actueel, gepland en *gestopt of afgelopen*, berekend uit de effectieve periode (M6) | De toestand *gepland* (`treatmentState`) als eigen regel op de actuele behandeling (D4), niet als aparte groep |
| Reden van voorschrijven | Episode verplicht (M5); nieuwe episode via ICPC-zoeker (D2) | De nieuwe episode krijgt de ICPC-titel als omschrijving en *vandaag* als startdatum (Codex R1: een episode kan niet in de toekomst beginnen); aanpasbaar in het episodescherm |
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
| R7 nieuwe episode bij een latere start (R2 × R6) | Op 1 maart: Proefmiddel B vanaf 15 maart, nieuwe episode via ICPC | Opslaan lukt; episode met startdatum 01-03-2027, afspraak vanaf 15-03-2027 (Codex R1) |
| R8 stoppen vóór een geplande wijziging | 1 maart: wijziging gepland vanaf 15 maart; stoppen per 5 maart | Het formulier noemt de geplande wijziging die vervalt; na opslaan op 5 en 15 maart *gestopt*; *Verloop* toont de wijziging als *vervallen* (B5, Codex R2) |
| R9 wijzigen vóór een geplande wijziging | Zelfde, maar wijzigen per 5 maart | Op 5 maart de nieuwe dosering; de wijziging van 15 maart is vervallen (B5) |
| R10 eerste afspraak later | Op 1 maart: eerste afspraak Proefmiddel B vanaf 15 maart | 1 maart: onder *Actueel* de regel *Gepland vanaf 15-03-2027* met de dosering; 15 maart: één gewone regel (Codex R3) |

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
   *Schrijf voor*, *Actueel* (regel per behandeling met middel, dosering,
   sinds, en eventueel *Gepland vanaf*; een behandeling die nog moet
   beginnen als eigen regel *Gepland vanaf*), *Gestopt of afgelopen*
   (inklapbaar). Leeg: een lege toestand met *Schrijf voor*. Een keten die
   niet te volgen is, krijgt een eigen regel met een melding, zodat het
   overzicht niet onterecht leeg of volledig lijkt.
2. **Med. afspraak**: actuele afspraak, knoppen *Wijzigen* en
   *Corrigeren* (uit na een verstrekkingsverzoek, B2, met de reden eronder),
   *Stoppen*, *Verloop* (de keten, ook geplande wijzigingen, een geplande
   stop en vervallen afspraken) en *Eerdere versies*.
3. **Afspraak starten of wijzigen**: middel (zoeken in de naslag, of vrije
   tekst), dosering (aantal keer met frequentie, aantal per keer met
   eenheid, of dagdelen; zo nodig met maximum), opmerking, ingangsdatum,
   einddatum, episode (kiezen of ICPC-zoeker), reden bij wijzigen; geplande
   afspraken die vervallen (B5).
4. **Stoppen**: stopdatum, reden (NHG-Tabel 54), toelichting bij code 17;
   daarna bij code 1 de knop uit D5.
5. **Waarschuwing ingangsdatum** (B3), binnen het formulier.

## Taken
1. **Canvas.** De vijf schermen op *Voorstellen* als *#54 F3 …*; eerst aan
   de gebruiker laten zien, opmerkingen verwerken. Daarnaast (Codex):
   een geplande stop, meerdere geplande wijzigingen, *Corrigeren* uit met
   uitleg, een ongeldige keten, en het formulier met een vervallende
   geplande wijziging (B5).
2. **Lint.** Het tabblad heet op het scherm al *Medicatie*; in de code wordt
   `recept` ook `medication` (B4). Het tabblad opent het overzicht; de
   naslag blijft bereikbaar vanuit het formulier.
3. **Model.** De grens van een jaar eruit (B3) en een functie voor de
   waarschuwing met het aantal dagen; eigen foutteksten in plaats van
   `dossier.error.date` (I8). Voor B5: `cancelled` in de
   controle en in `effectivePeriods`, en een functie die bij een nieuwe
   afspraak de voorganger en de vervallende geplande afspraken bepaalt.
   Gedeelde testgevallen bijwerken.
4. **Controller.** Een nieuw deel `controller/medication.js`: overzicht
   laden, opslaan van starten, wijzigen, stoppen en corrigeren, nieuwe
   episode in dezelfde handeling (D2) met startdatum *vandaag* (Codex R1),
   logregels (M9). Alles wat bij één handeling hoort (episode, afspraak,
   vervallende afspraken) in één transactie (Codex R4).
5. **Schermen.** In `views/medication.js`: overzicht, behandeling,
   formulieren; `versionsScreen` en `dossierLogScreen` uitbreiden.
6. **Regel voor B2.** *Corrigeren* uit als er een verstrekkingsverzoek bij
   de afspraak hoort; in F3 al getest met een verzonnen verzoek.
7. **Tests.** Node-tests voor model en controller, browsertests voor de
   routes R1–R10, met *vandaag* op een vaste datum. Een test waarin de
   schrijfactie mislukt: na herladen geen episode, geen afspraak en geen
   logregel (Codex R4).
8. **Documentatie.** Plan fase 3: M7 en F4 bijwerken voor B2, P4 voor B3,
   V3 voor D2. Overdracht, releasetekst 0.9.5 en de proeflijst met R1–R6.
9. **Release 0.9.5** na de merge, met de proef door de gebruiker.

## Buiten de omvang
- Verstrekkingsverzoek, afdrukken en herhalen (F4).
- Contra-indicaties (#116).
- Episode voorladen vanuit decursus of dossier (#117).
- Alle tijdseenheden uit NHG-Tabel 25 (per uur tot per 8 jaar, eenmalig).
  F3 biedt een selectie: per dag, om de dag, per week, per 2 weken, per
  maand, per 3 maanden en per jaar, met de memocode uit de tabel. Of de
  volledige lijst nodig is, en hoe (meegeleverd of in te laden onder fair
  use), volgt later: #115.
- Medicatie in het afdrukbare dossieroverzicht (E4, in F4).

## Risico's
- **Datumgrenzen.** De berekening van *actueel* en *gepland* hangt aan
  *vandaag*. Tests zetten *vandaag* vast; de proef doet route 3 met een
  ingangsdatum enkele dagen vooruit.
- **Episode en afspraak in één keer (D2).** Twee records; mislukt het
  tweede, dan moet het eerste niet half achterblijven. De controller slaat
  ze in één transactie op (Codex R4); vooraf valideren alleen is niet
  genoeg.
- **Geplande afspraken en de keten (Codex R2).** Een stop of wijziging
  vóór een geplande afspraak maakt de keten ongeldig; B5 lost dat op door
  latere geplande afspraken te laten vervallen. Een vervallen afspraak telt
  nergens meer mee; tests leggen vast dat ze ook niet als *gepland* verschijnt.
- **Twee soorten geschiedenis.** *Verloop* en *Eerdere versies* kunnen door
  elkaar lopen; daarom verschillende namen en elk een korte uitleg.
- **Vaste hoogte van het kader (D1)** bij grotere tekst (#77): hoogte uit
  de regelhoogte.
- **MDR.** Het kader en de knop uit D5 koppelen niets aan het gekozen
  middel en geven geen melding; ook in de tests vastgelegd.

## Acceptatiecriteria
- Routes R1–R10 werken zoals in blok 4, in browsertests en in de proef.
- *Corrigeren* staat uit bij een afspraak met een verstrekkingsverzoek (B2).
- Geen grens meer op de ingangsdatum; wel de waarschuwing met het juiste
  aantal dagen (B3, I8).
- *Eerdere versies* en *Dossier log* tonen afspraken met eigen teksten.
- Alle controles uit `CLAUDE.md` §2 slagen; `privacy_check.py` schoon;
  alleen verzonnen gegevens.

## Proef 0.9.5 (2026-12-17)
De gebruiker deed de proef op de telefoon met verzonnen gegevens
(*Dahis proeflijst*, stappen r1, r2 en t1–t10). r1–t9 in orde; t10 nog
open. Claude liep elke stap vooraf zelf na in de app (wegwerpprofiel) en
vond daarbij de punten #119–#123 en #125.

| Uit de proef | Issue | Waar |
|---|---|---|
| Stopformulier noemt de stopdatum "ingangsdatum" | [#119](https://github.com/DrArts87/dahis/issues/119) | F3b (0.9.6) |
| Een behandeling die nog niet begonnen is, laten vervallen | [#120](https://github.com/DrArts87/dahis/issues/120) | Plan F4 |
| "sinds" bij een datum in de toekomst | [#121](https://github.com/DrArts87/dahis/issues/121) | F3b |
| Stop op de startdag van een geplande behandeling niet zichtbaar | [#122](https://github.com/DrArts87/dahis/issues/122) | Later, met #132 |
| Knop *Stoppen* bij een geplande stop | [#123](https://github.com/DrArts87/dahis/issues/123) | F3b: *Stopdatum wijzigen* |
| Lange tekst loopt buiten het vak (gemeld tijdens de proef) | [#124](https://github.com/DrArts87/dahis/issues/124) | F3b |
| Leeg formulier toont "null maal daags 0 tablet" | [#125](https://github.com/DrArts87/dahis/issues/125) | F3b |
| t2: terugknop volgt de schermgeschiedenis | [#126](https://github.com/DrArts87/dahis/issues/126) | Later |
| t3: vaak voorgeschreven middelen bovenaan, met een ster | [#127](https://github.com/DrArts87/dahis/issues/127) | Plan F4 |
| t3: generiek voorschrijven op stof, sterkte en vorm | [#128](https://github.com/DrArts87/dahis/issues/128) | Plan F4 |
| t3: zoekresultaat op één regel | [#129](https://github.com/DrArts87/dahis/issues/129) | Plan F4 |
| t3: formulier *Schrijf voor* compacter | [#130](https://github.com/DrArts87/dahis/issues/130) | Plan F4 |
| t3: bij zo nodig volgt het maximum uit de dosering | [#131](https://github.com/DrArts87/dahis/issues/131) | Plan F4 (zie K3 in het faseplan) |
| t4: geplande medicatie als eigen groep | [#132](https://github.com/DrArts87/dahis/issues/132) | Later |
| t6: begindatum van een nieuwe overgevoeligheid vandaag | [#133](https://github.com/DrArts87/dahis/issues/133) | F3b |
| t8: een afspraak in de keten kiezen om te corrigeren of te wijzigen | [#134](https://github.com/DrArts87/dahis/issues/134) | Plan F4 (wat telt als *verstuurd*) |

De kleine punten gaan in [F3b](2026-12-17-f3b-kleine-punten.md).

## Leerwaarde
De keuzes D1, D5 en B2 zijn afwegingen tussen gemak en veiligheid. In een
team zou ik ze vastleggen als ontwerpbesluit met de reden, zoals hier. Taak
1 (eerst het canvas) is de werkwijze uit `docs/ui/ontwerpcanvas.md`, nu voor
het eerst met de gedeelde onderdelen.
