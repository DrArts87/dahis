# Faseafsluiting

Aan het eind van elke fase, vóór de afronding ervan, volgt één
faseafsluiting. Ook na een grote module kan de gebruiker er een vragen. Die
bestaat uit vier onderdelen, in deze volgorde:

1. **Tests saneren**: de tests zelf nalopen, als eerste en aparte commit.
2. **Refactorstap**: dubbele en overlappende code samenvoegen, met
   hetzelfde gedrag.
3. **Aannames herbeoordelen**: de uitgangspunten met de meeste gevolgen
   voor de gebruiker opnieuw toetsen.
4. **Reflectie**: wat de fase heeft opgeleverd voor Dahis, voor het
   leerdoel en voor de werkwijze (`CLAUDE.md` §8).

Alles komt in één plan, `docs/plans/JJJJ-MM-DD-faseafsluiting-<fase>.md`.
Het plan wordt pas uitgevoerd na akkoord. Het mag over meer dan één PR
verdeeld worden, met per PR één samenhangend gebied.

Waarom: een regel die op twee plekken staat, loopt uiteen zodra er één
plek wordt aangepast. Tests die alleen groeien, worden traag en
onoverzichtelijk. Aannames die alleen uit het eigen plan komen, kunnen
plan, code en review samen doorstaan terwijl de arts toch iets verkeerds
ziet. De eerste refactorstap was het
[plan invoerregels](plans/2026-12-13-invoerregels.md) (0.9.2).

## Waar de gedeelde code staat

| Wat | Waar |
|---|---|
| Invoerregels: tekens, tekst, datum, verwijzing, getallen, veldtabellen, formulierwaarden | `app/js/fields.js` |
| IndexedDB-verzoeken, database wissen, gekozen bestanden inlezen met een grenscontrole | `app/js/io.js` |
| DOM-hulpen, afbeeldingen (`IMAGES`, `picture`) | `app/js/dom.js` |
| Schermhulpen: formuliervelden, hints en fouten, bestandskiezers, nieuw wachtwoord, logboeklijst, getallen, naslagkaart | alleen `app/js/views/common.js` (`formInput`, `hintFor`, `knownError`, `workValue`, `focusFirstError`, `editForm`, `rowButton`, `filePicker`, `newPasswordFields`, `secretModeToggle`, `logList`, `count`, `referenceCard`, `sinceOrFrom` voor "sinds" of "vanaf" bij een datum); de wachtwoordmodus van het vergrendelscherm in `setLockedMode` (`views/unlock.js`) |
| Wat de schermen van de app krijgen (controller, `render`, `root`, `ui`) | `app/js/views/context.js`; een scherm importeert nooit `app.js` |
| Schermwissels | `go` en `goSub` in `views/common.js`, `navigate` en `showScreen` in `controller.js` |
| De app uit en in beeld | `appOutOfView` en `appInView` in `app.js` |
| Opruimen bij vergrendelen, stoppen en wissen | `forgetUnlocked` en `emptyUnlocked` in `controller.js` |
| De controller per onderdeel | één klasse `AppController`: de kern in `controller.js`, de methoden per onderdeel in `app/js/controller/*.js`; hulpen voor de kern en meer dan één deel in `controller/shared.js`. De delen importeren elkaar niet |
| Opzoeken en weigeren in de controller | `patientById` (`controller/patients.js`), `itemById` en `rejectItem` (`controller/dossier.js`), `readSingle` (`controller/shared.js`), `reloadAndCheck` (`controller/data.js`) |
| Gegevens bij een patiënt (kinds, schema, lezer) | het register `PATIENT_DATA` in `app/js/patientstore.js` |
| Laadschermen (tabblad, inhoud, leesfunctie, scherm eronder) en alle werkschermen | de registers `LOADED_SCREENS` en `SCREENS` in `app/js/screens.js`; de weergave in `LOADED_VIEWS` in `app.js`; openen alleen via `openLoaded(sub, doel)` |
| NHG-tabellen en wetlijsten (codes, omschrijvingen, versies) | `app/naslag/*.js`, alleen via `app/js/naslag.js` (`table`, `codes`, `entry`, `text`) |
| Opslag van de ingeladen naslag (ICPC, geneesmiddelen) | `NaslagStore` in `app/js/naslag.js`, een document per soort |
| De keten van medicatieafspraken: welke afspraak geldt, welke volgt, wat vervalt | `app/js/medication.js` (`effectivePeriods`, `treatmentState`, `currentAgreement`, `focusAgreement`, `planSuccessor`, `plannedStop`, `sameStop`, `startAhead`) |
| Een stap in de keten kiezen, wijzigen of annuleren en wat er met de stappen erna gebeurt | `app/js/medication.js` (`selectableStep`, `endActions` voor de knoppen *Annuleren*, *Stoppen* en *Schrappen*, `planShift` voor alle keuzes, `shiftedData` om een plan toe te passen, `chainAfterPlan` voor de keten na een plan, ook in de voorvertoning) |
| Een recept bij een stap: is er een, welk, wat dekt het | `app/js/medication.js` (`hasRequest` voor alles wat met een recept niet meer mag, `firstRequestFor`, `lastRequestOf` per stap, `lastRequestFor` per behandeling, `compareRequests` voor de volgorde, `coveredUntil`, `shortages` voor de melding *mogelijk tekort*, `cancelledWithRequest` voor wat geannuleerd zichtbaar blijft) |
| De einddatum van een stap en waarom | `app/js/medication.js` (`lastUseDay`, `endReason`: *tijdelijk*, *stopdatum* of *wijziging*) |
| Generieke middelen in de naslag: naam, groep en momentopname | `app/js/medicines.js` (`genericName`, `substancePairs`, `genericStrength`, `genericOf`, `productSnapshot`; de groep uit paren van stof en sterkte; andere namen in `SUBSTANCE_SYNONYMS`); hetzelfde middel in een behandeling met `sameProduct` (`medication.js`) |
| Een dosering keuren zoals opslaan dat doet (ook voor de voorvertoning) | `app/js/medication.js` (`checkDose`) |
| Vaak voorgeschreven: sleutel, telling en volgorde | `countKeyOf` en `countOf` in `app/js/medicines.js` (de sleutel is de groep van de regel in *Generiek*; `searchGeneric` sorteert erop); `readPrescribeCounts` en `withPrescribed` in `app/js/medication.js` |
| Voorgevulde doseereenheid uit de vorm | `FORM_UNITS` en `unitForForm` in `app/js/medication.js` |
| Een keuze uit een paar knoppen (Generiek of Product, 1–4 of n, daags of per week) | `segmented` in `app/js/views/common.js` (`plain` voor getallen, `error` voor een foutmelding) |
| Tekst binnen het vak | één regel `overflow-wrap: anywhere` op `body` in `app/css/app.css`; keuzelijsten korten af met "…" |
| Grenzen in teksten | constanten als parameter in de tekst (`TEXT_LIMITS` in `views/common.js`) |
| Regels in Python én JavaScript | gedeelde testgevallen in `tests/fixtures/regels.json` |

`tests/hergebruik.test.mjs` bewaakt dit: een tweede kopie van een gedeelde
regel laat die test omvallen. `python3 tools/dubbel.py` geeft daarnaast een
rapport van gelijke functienamen, herhaalde regels en ongebruikte exports;
dat is geen controle maar een hulp bij de refactorstap.

## 1. Tests saneren

Loop alle tests na en leg per test die verandert of verdwijnt de reden
vast in het plan:

- **Dubbel getest**: hetzelfde gedrag op twee niveaus, zonder dat de
  tweede test iets extra's vangt. Noem bij het weghalen welke test het
  gedrag blijft dekken.
- **Implementatie in plaats van gedrag**: een test die faalt bij een
  verbouwing terwijl de gebruiker niets anders ziet. Broncodetests (zoals
  in `hergebruik.test.mjs`) mogen een bewust verschil tussen domeinen niet
  blokkeren.
- **Verouderd**: tests voor gedrag dat niet meer bestaat.
- **Traag**: meet de duur per bestand (`node --test`) en kijk of een
  testkluis, kleinere invoer of een gedeelde opzet volstaat.
- **Opbouw**: herhaalde opzet naar `tests/helpers/`; testnamen zonder
  PR-nummers of review-ID's (`CLAUDE.md` §2 *Commentaar*).
- **Gaten**: belangrijke gebruikersroutes uit *Verwachtingen van de
  gebruiker* (`CLAUDE.md` §4) zonder test.

Niet saneren zonder apart besluit: de bevroren testbestanden,
`vectoren.json` en de tests op formaat en back-up (contract met bestaande
gegevens, `CLAUDE.md` §5).

De sanering is een **eigen commit, vóór de refactor**. Daarna geldt weer:
tijdens de refactor blijven de bestaande tests ongewijzigd.

## 2. Refactorstap

1. **Inventaris.** Zoek naar functies en patronen die op meer plekken
   staan: dezelfde naam, dezelfde regex, dezelfde opbouw van een scherm of
   formulier, hetzelfde getal in code en tekst, hetzelfde gedrag bij een
   statuswissel (vergrendelen, verbergen, terugkomen) of schermwissel.
   Kijk ook naar Python en JavaScript naast elkaar. Herhaal de zoektocht
   na het samenvoegen, tot een ronde niets meer oplevert dat een helper
   waard is. Loop ook het commentaar na (`CLAUDE.md` §2 *Commentaar*), en
   toets per scherm of sessieroute of een lezer vanaf de aanroep kan
   voorspellen wat er gebeurt.
2. **Samenvoegen of apart laten.** Voeg alleen samen als het antwoord op
   deze vraag *ja* is: *als de regel in het ene domein verandert, moet het
   andere domein dan om dezelfde inhoudelijke reden mee veranderen?* Een
   kalenderdatum controleren is gedeeld; of een datum in de toekomst mag,
   hangt van het veld af. Wat bewust apart blijft, staat in het plan met
   de reden en een test die het verschil vastlegt.
3. **Bouwen** per groep, met na elke groep de tests. Elke tussencommit is
   los te testen, ook de hashes in `app/sw.js`.
   - Bestaande tests blijven ongewijzigd; er komen alleen tests bij.
   - Nieuwe gedeelde functies krijgen eigen tests en een regel in
     `tests/hergebruik.test.mjs`.
4. **Gedrag gelijk aantonen.**
   - Vergelijk de oude modules (een worktree van `main`) met de nieuwe op
     duizenden verzonnen invoerwaarden, bij voorkeur als herhaalbare test.
   - Leg de schermen van oud en nieuw vast (Playwright, vaste klok en vaste
     willekeur) en vergelijk ze.
   - Elk verschil staat in de PR, met de reden.
5. **Verslag**: welke toekomstige wijziging eenvoudiger wordt en hoe dat te
   zien is (bijvoorbeeld het aantal plekken dat een nieuw scherm moet
   raken, vóór en na). Daarnaast de opgeruimde kopieën, wat bewust apart
   bleef, en `git diff --stat main` voor `app/` en `tools/` (tests apart).
   Het aantal regels alleen zegt weinig.
6. **Release** met een eigen versie en de proef op de telefoon, zoals elke
   wijziging in `app/`.

## 3. Aannames herbeoordelen

Een gewone review toetst of de wijziging klopt met het plan, niet of het
plan zelf klopt. Kies daarom de drie tot vijf aannames met de grootste
gevolgen voor de gebruiker en zet ze in een tabel:

| Aanname | Bron | Gevolg als het niet klopt | Besluit gebruiker |
|---|---|---|---|
| bijvoorbeeld: een ingangsdatum mag tot een jaar vooruit | gebruiker, wet of andere bron, of **alleen het plan** | wat de arts dan verkeerd ziet | geldt / herzien / uitzoeken |

Hulpvragen:
- Welke eerdere keuze zou met de huidige kennis anders uitvallen?
- Welke verwachting komt uitsluitend uit het implementatieplan?
- Welke tests kunnen slagen terwijl de arts toch een verkeerde uitkomst ziet?
- Welke eigen voorziening vraagt meer onderhoud dan bij het besluit voorzien?
- Welk onderdeel kan eenvoudiger zonder verlies van aantoonbaar gedrag?

De auditor beoordeelt deze tabel in een aparte ronde (`AGENTS.md`,
*Review bij een faseafsluiting*): de aannames, niet de code.

## 4. Reflectie

Kies de vragen die voor deze fase iets opleveren:
- Wat kan de gebruiker nu zelf uitleggen of uitvoeren?
- Wat is er geleerd over plannen, GitHub en het afbakenen van werk?
- Welke aanname van Claude of de auditor bleek onjuist, en hoe kwam dat aan
  het licht?
- Welke afspraak hielp, en welke kostte vooral tijd? Moet er een vervallen?
- Welke werkwijze is bruikbaar voor een team, en wat verandert er als
  meerdere mensen samenwerken?

De drie tot vijf belangrijkste lessen gaan naar *Lessen* in de
[overdracht](overdracht.md). Een afspraak die niets meer oplevert, stelt
Claude voor om te schrappen.
