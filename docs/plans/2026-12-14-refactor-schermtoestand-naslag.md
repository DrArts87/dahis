# Plan: tweede refactorstap: schermtoestand en naslag

Status: **akkoord** (gebruiker 2026-12-14: B1, R1–R3, volgorde S dan N, één release na N)
Datum: 2026-12-14
Hoort bij: *Vervolg* in het [plan invoerregels](2026-12-13-invoerregels.md)
en issue [#97](https://github.com/DrArts87/dahis/issues/97)
Soort: `refactor`, twee PR's met elk één samenhangend gebied (advies
auditor): **S** schermtoestand en **N** naslag; samen één release, 0.9.3,
na N (B2)
Basis: `main` op `7f626ad` (0.9.2 uitgebracht, proef in orde). Volgt de
werkafspraken van PR #107 (vaste blokken, *faseafsluiting*); dat PR wordt
eerst gemerged.

**Besluit gebruiker 2026-12-14 (B1):** de tweede refactorstap omvat naast
de schermtoestand (D4) ook de naslag. Dat zijn de tabellen uit de code naar
losse bestanden, met toegang via één module `naslag`, en de ICPC naar
`dahis-naslag` (#97). Dit wijkt af van D4 in PR #107, waar #97 een los issue
bleef. Reden: de verhuizing van de ICPC en de tabellen raken dezelfde code
(opslag, kiezer, lezer). F3 en F4 gebruiken de eenheden en redenen meteen op
het scherm en op het recept.

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#97](https://github.com/DrArts87/dahis/issues/97) ICPC naar `dahis-naslag` | Meegenomen in PR N (`Closes #97`) |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt: F3 en F4 bouwen op de schermtoestand en de naslag (`Zie #54`) |
| [#92](https://github.com/DrArts87/dahis/issues/92) dosering met NHG-Tabel 25 | Geraakt: Tabel 25 komt in een eigen tabelbestand; #92 bouwt daarop voort (`Zie #92`) |
| [#106](https://github.com/DrArts87/dahis/issues/106) commentaar opschonen buiten de schermtoestand | Geraakt: PR S voegt de controle toe met een uitzonderingslijst; PR N schoont de naslagmodules op en haalt die van de lijst (`Zie #106`) |
| [#104](https://github.com/DrArts87/dahis/issues/104) `tools/dubbel.py` | Niet meegenomen; de inventaris gebeurt met de hand, zoals in de eerste stap |
| [#105](https://github.com/DrArts87/dahis/issues/105) canvas | Niet geraakt; deze stap verandert geen scherm |
| #18, #30, #33, #73, #77, #93 | Niet geraakt |

## 2. Referentiemodel nagelopen
Er verandert geen gegeven, veld of record; formaat 1 blijft gelijk. De
raakpunten zitten in de codestelsels die het referentiemodel noemt:

| Raakpunt | Nu | Voorstel ter beslissing |
|---|---|---|
| NHG-Tabel 4 (geslacht), 42 (naamgebruik), 55 (ernst) | Codes in `patient.js` en `dossier.js`, omschrijvingen in `nl.js`, zonder tabelversie | **R1**: één bestand per tabel met tabelnummer, versie en bron. Het record blijft alleen de code bewaren (geen formaatwijziging). De versie van de tabel zoekt Claude op bij het NHG en legt de gebruiker vast |
| NHG-Tabel 25 (eenheden, v12) en 54 (redenen, v5) | Codes in `medication.js`, omschrijvingen in `nl.js`; het record bewaart code + versie | **R2**: één bestand per tabelversie. Elke versie die in een record kan staan, blijft meegeleverd |
| NHG-Tabel 24 (ICPC) | Ingeladen door de gebruiker, in `localStorage` | **R3**: alleen de opslag verandert (`dahis-naslag`). De episode houdt code, titel en versie als momentopname |

## 3. Hergebruik nagelopen
| Wat | Gebruikt of uitgebreid | Nieuw |
|---|---|---|
| `showScreen`, `enterLoaded`, `leaveLoaded`, `returnTo`, `planRestore`, `afterRestore`, `forgetUnlocked`, `emptyUnlocked` | Gaan uit van één register in plaats van losse vergelijkingen per scherm | Register van laadschermen (S1) |
| `MedicineStore` (`medicines.js`) | Wordt de gedeelde opslag van `dahis-naslag` met een sleutel per soort | `NaslagStore` op IndexedDB (N3) |
| `filePicker`, `referenceCard` (`app.js`), `readPickedFile` (`io.js`) | Gebruikt door beide naslagkaarten, zoals nu | – |
| `fold`, `readText` (`fields.js`) | Ongewijzigd | – |
| `tests/hergebruik.test.mjs` | Krijgt regels voor het register en voor de module `naslag` | – |

Samenvoegen alleen bij dezelfde inhoudelijke reden (D3). Voor de
NHG-tabellen is dat zo: verandert de tabel, dan moeten formulier, dossier,
overzicht, afdruk en recept allemaal mee. Eigen lijsten (`RELATIONS`,
instellingen) blijven zoals ze zijn. Ze staan al op één plek, met hun
teksten in `nl.js`.

## 4. Verwachtingen van de gebruiker
Letterlijk van de gebruiker (2026-12-14):

> Na deze sessie zijn de schermen klaar voor dynamisch ingeladen data zodat
> labels en code niet meer kunnen verschillen. Tevens zijn alle data die
> gecentreerd moeten worden op de juiste plekken geplaatst.

Uitgewerkt tot controleerbare punten (Claude; de tests en proefstappen
verwijzen hiernaar):
- *Labels en code kunnen niet meer verschillen*: elke NHG-code en haar
  omschrijving komen uit hetzelfde tabelbestand. Geen code of omschrijving
  van een NHG-tabel staat nog in een module of in `nl.js`; een test bewaakt
  dat (N3, acceptatiecriteria).
- *Schermen klaar voor dynamisch ingeladen data*: een scherm dat zijn
  inhoud zelf inleest, staat in één register (S1), en de schermen halen hun
  omschrijvingen via de module `naslag` (N1).
- *Alle data op de juiste plek*: meegeleverde tabellen in `app/naslag/`,
  ingeladen tabellen (ICPC, CBG) in `dahis-naslag`, eigen lijsten en grenzen
  in de code (*Bewust apart* onder N).

Bij het bijwerken naar 0.9.3, ook uit te voeren in de proef:
- Na het bijwerken staat onder *Meer → Algemeen → Naslag* de
  ICPC-tabel er nog, met dezelfde versie en hetzelfde aantal codes, zonder
  opnieuw inladen. Een nieuwe episode kan meteen.
- Eenheden, redenen, geslacht, naamgebruik en ernst staan
  overal precies zoals in 0.9.2: in formulieren, dossier, overzicht en
  afdruk.
- Dossier log, Eerdere versies en Logboek gedragen zich zoals
  in 0.9.2: openen, het loepje en terug, vergrendelen en terugkomen.
- Na *Alles wissen* is ook de ICPC-tabel weg.

## In het kort
Twee delen, elk een eigen PR en versie:

- **S, schermtoestand.** Drie schermen lezen hun inhoud zelf in (Dossier
  log, Eerdere versies, Logboek). Wie er nu een vierde bij maakt, moet op
  zestien plekken iets toevoegen, verspreid over controller, app en tests.
  Vergeet je er één, dan blijft er na vergrendelen iets in beeld, of blijft
  het scherm op "Bezig" staan (dat gebeurde in #79 en #81). Na deze stap
  beschrijft één register per scherm wat erbij hoort. De rest leest dat
  register.
- **N, naslag.** De NHG-tabellen en de wetlijsten komen uit de code in
  losse tabelbestanden, met code, omschrijving, versie en bron samen. De
  ICPC-tabel verhuist naar `dahis-naslag`. Alles gaat via één module
  `naslag`.

Voor de gebruiker verandert er op het scherm niets.

## S. Schermtoestand op één plek (PR 1, nog geen release)

### Nulmeting: wat een nieuw laadscherm nu moet raken
| # | Plek | Waar |
|---|---|---|
| 1 | `WORK_SUBS` (bekend scherm) | `controller.js` |
| 2 | `LOADED_SUBS` | `controller.js` |
| 3 | `PATIENT_SUBS` (hoort bij een patiënt) | `controller.js` |
| 4 | `RESTORE_PARENT` / `planRestore` (scherm na ontgrendelen) | `controller.js` |
| 5 | Begintoestand in de constructor | `controller.js` |
| 6 | Eigen teller (`…Token`) in de constructor | `controller.js` |
| 7 | `emptyUnlocked` (leeg bij vergrendelen) | `controller.js` |
| 8 | `forgetUnlocked` (teller ophogen) | `controller.js` |
| 9 | `leaveLoaded` (een tak per scherm) | `controller.js` |
| 10 | `workEntry` (welk gegeven hoort erbij) | `controller.js` |
| 11 | `unlock` en `afterRestore` (opnieuw inlezen na ontgrendelen; `auditOpen`) | `controller.js` |
| 12 | `openPatient` en `closePatient` (sluiten bij een andere patiënt) | `controller.js` |
| 13 | `currentScreen` en `returnTo` (loepje en terug) | `controller.js` |
| 14 | Eigen open- en sluitfunctie | `controller.js` |
| 15 | Tak in de schermkeuze | `app.js` |
| 16 | Regel voor `watchRule` in de routetests | `tests/controller.test.mjs` |

**Doel:** een nieuw laadscherm raakt nog **drie** plekken: één regel in het
register, de weergave in `app.js` en de leesfunctie. De routetests lopen
vanzelf over alle schermen uit het register.

### Taken
| # | Wat |
|---|---|
| S1 | **Register van laadschermen** in een eigen module `app/js/screens.js`: per scherm het tabblad, het veld in de toestand, of het bij een patiënt of een gegeven hoort, het scherm eronder (terug, na ontgrendelen) en de leesfunctie. `WORK_SUBS`, `LOADED_SUBS`, `PATIENT_SUBS` en `RESTORE_PARENT` volgen eruit |
| S2 | **Eén teller voor alle laadschermen** (`loadToken`) in plaats van drie. Openen, verlaten, vergrendelen en een andere patiënt verhogen hem. Een leesactie met een oude teller zet niets meer terug |
| S3 | `enterLoaded`, `leaveLoaded`, `returnTo`, `afterRestore`, `workEntry`, `openPatient`/`closePatient` en `emptyUnlocked` gebruiken het register in plaats van een tak per scherm. Het vaste gedrag blijft: scherm en inhoud gaan in één `set()` |
| S4 | **Weergave** van de drie laadschermen uit `app.js` naar `app/js/screens/` (één module per scherm), met de gedeelde onderdelen (`logList`, `rowButton`) uit `app.js` |
| S5 | **Routetests uit het register**: `watchRule` en de routetest lopen over elk scherm in het register. Een nieuw scherm zonder register-regel valt om |
| S6 | **Combinaties** (advies auditor): bestandskiezer annuleren en dan naar de achtergrond; vergrendelen tijdens het inlezen van een laadscherm; `pageshow` na terugkomen uit de cache; opslag en back-up afbreken via de echte aanroepers |
| S7 | **Commentaar** in de geraakte code volgens `CLAUDE.md` §2. Een controle (`tests/commentaar.test.mjs`) weigert verwijzingen naar PR's, issues en reviews in `app/js`, met een uitzonderingslijst van bestanden die nog niet zijn opgeschoond (#106) |
| S8 | **Verslag** volgens de faseafsluiting, stap 2.5: het aantal plekken vóór en na (16 → 3), de opgeruimde kopieën, wat bewust apart bleef |

Bewust apart: de *werkstand* (§5.4, scherm en id's bij vergrendelen) blijft
een eigen formaatregel. Het register levert alleen welke schermen er
bestaan; het opgeslagen formaat verandert niet.

### Verslag S (stap 2.5 van de faseafsluiting)
**Wat een nieuw laadscherm nu raakt.** Vóór S waren dat 16 plekken (zie de
nulmeting). Nu zijn het er drie in de code en één in de tests:

| # | Plek | Waar |
|---|---|---|
| 1 | Een regel in `SCREENS` en een in `LOADED_SCREENS` (tabblad, veld, scherm eronder, leesfunctie, gedrag na ontgrendelen) | `app/js/screens.js` |
| 2 | De weergave in `LOADED_VIEWS` | `app/js/app.js` |
| 3 | De leesfunctie, die met `loadCurrent()` controleert of haar uitkomst nog telt | `app/js/controller.js` |
| 4 | Het doel van het scherm in `LOADED_TARGETS`; ontbreekt het, dan valt de test om | `tests/controller.test.mjs` |

Daarna lopen alle routes vanzelf mee: openen, `showScreen` weigert, terugknop,
loepje en terug, bezig, verlaten tijdens het laden, vergrendelen en
ontgrendelen, pagina sluiten, even weg en de bestandskiezer.

**Opgeruimd:**
- drie tellers (`auditToken`, `dossierLogToken`, `versionsToken`) en `auditOpen` worden één `loadToken` en `loadedOpen`;
- de losse open- en sluitfuncties per scherm, `enterLoaded`, `versionsParent` en de takken per scherm in `returnTo`, `afterRestore`, `leaveLoaded` en `planRestore`;
- `LOADED_SUBS`, `PATIENT_SUBS`, `SECRET_SUBS`, `RESTORE_PARENT` en `WORK_SUBS` komen nu uit één register; `hergebruik.test.mjs` bewaakt dat.

**Gevonden en verholpen:** `readVersions` las het doel uit de toestand zonder
eerst te kijken of het scherm nog open stond. Bij een late aanroep gaf dat een
fout in plaats van niets. De nieuwe test *verlaten tijdens laden* vond dit.

**S4 uitgesteld (B3).** De weergave van de drie schermen staat nog in
`app.js`, nu via `LOADED_VIEWS`. Ze verhuist niet naar `app/js/screens/`,
want ze gebruikt ruim tien hulpen die alleen in `app.js` staan (`page`,
`patientHeader`, `backLink`, `versionCard`, `logList` …). Dat wordt de
volgende refactorstap; zie *Volgende refactorstap* hieronder.

**Commentaar.** `tests/commentaar.test.mjs` telt de verwijzingen naar PR's,
issues en reviews per bestand en laat alleen afnemen. Nieuwe bestanden
hebben er nul; in de geraakte code zijn er drie verdwenen.

**Bewust apart gebleven:**
- het *formaat* van de werkstand;
- `moreDossierLog` en `moreAuditLog` (*meer laden*), die alleen bij hun eigen scherm horen;
- de vorm `{ tab, sub, versions }` van `currentScreen()`, omdat de bestaande tests die vastleggen.

### Volgende refactorstap (B3, inhoud nog vast te stellen)
Voorstel van acties die bij S4 passen. Er komt een eigen plan met de vaste
blokken, en het moment wordt nog besloten.

| # | Actie | Waarom het erbij past |
|---|---|---|
| V1 | Eerst `tools/dubbel.py` (#104) als meetinstrument | Kopieën en dode code vinden vóór het verplaatsen, en na afloop meten |
| V2 | Gedeelde schermhulpen (`page`, kop, `backLink`, `rowButton`, `logList` …) uit `app.js` naar een eigen module | Voorwaarde voor S4; elk volgend scherm gebruikt ze |
| V3 | De weergave van de laadschermen naar `app/js/screens/` (S4) | Dan staat een laadscherm met register, weergave en leesfunctie compleet bij elkaar |
| V4 | `app.js` en `controller.js` langs dezelfde lijn opdelen per domein (patiënt, dossier, medicatie, meer) | Ze zijn het grootst (circa 3200 en 2300 regels); gemeten aan wat later eenvoudiger wordt, niet aan het aantal regels |
| V5 | De dunne openfuncties (`openVersions`, `openDossierLog`, `openAuditLog`) vervangen door `openLoaded` vanuit de weergave | Eén ingang ook in `app.js` |
| V6 | Commentaar opschonen (#106): de uitzonderingslijst van `tests/commentaar.test.mjs` naar nul, bij elk verplaatst bestand meteen | Een verplaatst bestand is het moment om het op te schonen |
| V7 | Testnamen zonder PR- en review-ID's (nu ruim 80 namen) en de controle uitbreiden naar `tests/` | Dezelfde afspraak (`CLAUDE.md` §2) geldt voor tests |
| V8 | De eenmalige overzetting van de ICPC uit localStorage weghalen (#111), met de tests die alleen daarover gaan | Proef 0.9.3 is geslaagd; minder paden in de controller, en de tests voor laden, inladen en wissen blijven |

Past er niet bij: #105 (ontwerpcanvas), want dat raakt de code niet.

## N. Naslag op één plek (PR 2, release 0.9.3; `Closes #97`)

### Indeling
| Bron | Tabellen | Waar | Wie vernieuwt |
|---|---|---|---|
| **Meegeleverd** | NHG-Tabel 4, 25 (v12), 42, 54 (v5), 55, de wetlijsten | `app/naslag/*.js`, gecontroleerd door de service worker (codehash) | Claude via een PR en release |
| **Ingeladen** | NHG-Tabel 24 (ICPC), CBG-geneesmiddelen | IndexedDB `dahis-naslag`, sleutel per soort | De gebruiker, via *Naslag* |

**Vorm van een meegeleverd bestand.** De CSP van de app staat geen
`fetch` en geen JSON-modules toe (`connect-src 'none'`). Een tabel is daarom
een JavaScript-module met alleen data: `export default` gevolgd door een
JSON-object. Een test controleert dat er na `export default ` alleen geldige
JSON staat, zodat ook Python (`tools/`, `tests/`) het bestand kan lezen. De
CSP verandert niet.

```
export default {"table": 25, "version": 12, "source": "NHG-Tabel 25 …",
 "codes": [{"code": "T", "text": "tablet", "many": "tabletten", "gstd": "ST", "factor": 1}, …],
 "own": ["many"]}
```
`own` noemt de velden die geen NHG-inhoud zijn, maar een eigen toevoeging
(het meervoud).

### Taken
| # | Wat |
|---|---|
| N1 | **Module `app/js/naslag.js`** wordt de enige ingang: `table(kind, version)`, `text(kind, code, version)`, `codes(kind, version)`, plus de ingeladen tabellen (`icpc`, `medication`). De lezer van het ICPC-bestand gaat naar `app/js/icpc.js` |
| N2 | **Tabelbestanden** in `app/naslag/`: `nhg-04.js`, `nhg-25-v12.js`, `nhg-42.js`, `nhg-54-v5.js`, `nhg-55.js`, `wetlijsten-v2.js` |
| N3 | **Codes en omschrijvingen uit de modules**: `SEXES`, `NAME_USAGES`, `SEVERITIES` (`patient.js`, `dossier.js`) en `UNITS`, `STOP_REASONS` (`medication.js`) komen uit `naslag`. De omschrijvingen gaan uit `nl.js`. De i18n-test kijkt ook naar de tabelbestanden |
| N4 | **Wetlijsten**: de lijsten naar `wetlijsten-v2.js`; de match-logica (`opiumMatch`, `reasonMatch`, art. 8 lid 2 onder a) blijft in `wetlijsten.js`. `LISTS_VERSION` komt uit het bestand |
| N5 | **Opslag `dahis-naslag`**: `MedicineStore` wordt `NaslagStore` met een sleutel per soort (`medication`, `icpc`). Zelfde database, zelfde object store, **geen nieuwe IndexedDB-versie** |
| N6 | **ICPC verhuizen (#97)**: bij het opstarten eenmalig van `localStorage` naar `dahis-naslag`. Is er wel een tabel in `localStorage` en nog geen `icpc` in `dahis-naslag`: controleren, wegschrijven en pas dan `removeItem`. Lukt het niet, dan blijft de oude plek werken. Het inlezen wordt asynchroon, zoals bij de geneesmiddelen (`icpcStatus`: loading, ready, none, error). Het formulier van een nieuwe episode wacht tot de tabel klaar is. *Alles wissen* wist de database én de oude sleutel |
| N7 | **Bevroren**: de meegeleverde tabelbestanden krijgen een SHA-256-test, zoals de testbestanden van formaat 1. Een nieuwe tabelversie is een nieuw bestand; een oude versie verdwijnt nooit, want records verwijzen ernaar |
| N8 | **Documentatie**: `docs/formaat.md` §6.3 (de omschrijvingen komen uit `app/naslag/`; de ICPC staat in `dahis-naslag`), `docs/faseafsluiting.md` (*Waar de gedeelde code staat*), overdracht. Formaat 1 zelf verandert niet |
| N9 | **Commentaar** van de naslagmodules opgeschoond; die gaan van de uitzonderingslijst van S7 af |

Bewust apart:
- De kleine eigen lijsten (`RELATIONS`, instellingen): geen externe tabel,
  en ze veranderen om andere redenen.
- De leeslogica van het CBG-bestand (`CBG_COLUMNS`, `statusCodes`, de
  sterkte uit de naam): leeslogica, geen inhoud.
- De grenzen (`ICPC_CODE_RE`, `RETENTION_YEARS`, formaatgrenzen): contract
  met bestaande gegevens.

### Verslag N
**Wat er nu op één plek staat:**
- de omschrijvingen van NHG-Tabel 4, 25, 42, 54 en 55 en de wettelijke lijsten in `app/naslag/`, één bestand per tabelversie;
- de toegang tot die bestanden via `app/js/naslag.js`;
- de opslag van de ingeladen ICPC en geneesmiddelen in `NaslagStore`.

103 sleutels zijn uit `nl.js` verdwenen. `patient.js`, `dossier.js` en `medication.js` vragen hun codes op bij `naslag.js`, en `hergebruik.test.mjs` bewaakt dat er geen kopie terugkomt.

**Afwijkingen van het plan:**
- De bestandsnamen dragen ook bij Tabel 4, 42 en 55 de versie (`nhg-04-v5.js`, `nhg-42-v5.js`, `nhg-55-v1.js`), net als bij Tabel 25 en 54 (R2): een nieuwe versie is een nieuw bestand.
- `NaslagStore` staat in `naslag.js` zelf. `medicines.js` houdt de controle van het document (`validDocument`), de controller kiest de sleutel.
- De omschrijvingen staan zoals in de tabel van het NHG (geslacht en ernst met een kleine letter). Het scherm zet als label een hoofdletter vooraan (`codeLabel` in `app.js`), zodat de teksten op het scherm gelijk blijven.
- De bronvermelding noemt de tabel en versie, zonder het woord *inkijkexemplaar*. De bestaande test (geen NHG-document of -opmaak in de repository) loopt nu ook over `app/naslag/`.

**Gevonden bij het opzoeken (R1):** het NHG meldt dat versie 6 van NHG-Tabel 4 (geslacht) op 30-11-2026 is uitgebracht, met een wijziging na 21 jaar. Het openbare inkijkexemplaar is nog van versie 5, dus de wijziging is niet te zien. Dahis gebruikt versie 5. De gebruiker legt vast wat er in versie 6 veranderd is; daarna volgt een eigen bestand `nhg-04-v6.js`.

**ICPC (#97):**
- Bij het opstarten zet de app de tabel van localStorage over naar `dahis-naslag`: eerst controleren, dan wegschrijven, pas daarna de oude plek wissen. Lukt het wegschrijven niet, dan blijft de oude plek werken.
- Een oude kopie naast een geldige tabel in `dahis-naslag` wordt gewist.
- Het inlezen is asynchroon (`icpcStatus`). Het formulier van een nieuwe episode toont *bezig* tot de tabel er is.

**Zelf getest in de echte app.** Wegwerpprofiel, verzonnen tabel, service worker uit; de HTTP-cache geleegd voor de nieuwe versie.
- In 0.9.2 (`main`): onboarding, ICPC-tabel inladen (in localStorage) en een patiënt met een episode op R96.
- Daarna in hetzelfde profiel 0.9.3. Al vóór het ontgrendelen staat de tabel in `dahis-naslag`, de oude plek is leeg en de datum van inladen is behouden.
- De bestaande episode toont R96, en een nieuwe episode op R96 lukt.
- Keuzelijsten en weergave van geslacht, naamgebruik en ernst zijn in beide versies letterlijk gelijk.
- Na herladen komt de tabel uit `dahis-naslag`. *Alles wissen* wist de tabel, de geneesmiddelen en een oude kopie in localStorage.

### Review en proef N
**Review N (auditor):** advies mergen, met twee bevindingen (P3) over de eenmalige overzetting:
- R1: tegelijk inladen en overzetten bij de eerste start;
- R2: een oude kopie die na *Alles wissen* terugkomt als het wissen van localStorage mislukt.

Beide niet aangepast (B5).

**Proef 0.9.3 op de OnePlus (2026-12-14): 9 van 9 in orde**, zonder opmerkingen:
- r1 en r2: release `v0.9.3` gemaakt (codehash `2c835c38…dc23981c`) en gepubliceerd;
- t1–t4: de ICPC-tabel overleeft de update en een volledige herstart, met dezelfde versie, hetzelfde aantal en dezelfde datum, en zoeken werkt;
- t5: de labels van geslacht, naamgebruik en ernst zijn gelijk aan 0.9.2;
- t6: medicatie zoeken werkt zonder opnieuw inladen;
- t7: Eerdere versies, Dossier log en Logboek gedragen zich als in 0.9.2.

Daarmee zijn de verwachtingen in blok 4 bevestigd, behalve *Alles wissen*. Dat is niet op de telefoon geprobeerd, maar wel door Claude in de echte app (*Verslag N*). Het weghalen van de overzetting kan nu (#111, V8).

## Risico's
| Risico | Maatregel |
|---|---|
| Een laadscherm blijft op "Bezig" of laat inhoud zien na vergrendelen (S) | Routetests over alle schermen uit het register, met `watchRule` bij iedere melding. Oud tegen nieuw als herhaalbare test |
| Een omschrijving verandert ongemerkt (N) | DOM-vergelijking van alle schermen op `main` en de branch (Playwright, vaste klok). Een test vergelijkt elke code en tekst met de waarden van 0.9.2 |
| De ICPC is na de update weg (N6) | Pas `removeItem` als het wegschrijven bevestigd is. Test met een opslag die halverwege faalt. Claude voert de proefstap eerst zelf uit in de echte app |
| Een nieuwe episode vóór de ICPC is ingelezen (N6) | Status `loading` met de melding van nu (*eerst inladen*) tot de tabel klaar is; test |
| Een oude tabelversie verdwijnt (N7) | SHA-256-test op elk tabelbestand. Een test leest alle testbestanden van formaat 1 en controleert dat elke code met versie een omschrijving heeft |
| De CSP blokkeert de tabellen | Data-modules via `import` (`script-src 'self'`), geen `fetch`; browsertest in Chrome |
| De werkafspraken van PR #107 zijn nog niet gemerged | Eerst #107 mergen; dit plan volgt die blokken al |

## Acceptatiecriteria
- Formaat 1, de testbestanden en `vectoren.json` ongewijzigd; oude back-ups
  terug te zetten (bestaande tests groen, ongewijzigd).
- Een nieuw laadscherm raakt drie plekken; een test laat zien dat een
  scherm zonder register-regel omvalt.
- Geen NHG-code of -omschrijving meer in `patient.js`, `dossier.js`,
  `medication.js` of `nl.js`; `tests/hergebruik.test.mjs` bewaakt dat.
- De ICPC staat in `dahis-naslag`; de oude sleutel is na de update weg.
- De controle op verwijzingen in commentaar draait in CI, met een
  uitzonderingslijst die met N korter is geworden.
- Op het scherm geen verschil met 0.9.2 (DOM-vergelijking), behalve wat in
  de PR staat met de reden.
- PR S: geen release. Claude test S zelf in de echte app (lokaal
  geserveerd, wegwerpprofiel, verzonnen gegevens): alle routes van de drie
  laadschermen, met schermafbeeldingen in de PR (B2).
- PR N: release 0.9.3 (S en N samen) en de proef op de telefoon; de
  proefstappen zijn eerst door Claude in de echte app geprobeerd.

## Versies
| Stap | Versie |
|---|---|
| S schermtoestand | – (geen release; `sw.js` blijft 0.9.2 met nieuwe hashes) |
| N naslag | 0.9.3 (S en N samen) |
| F3 overzicht en afspraken | 0.9.4 |
| F4 recept afdrukken en herhalen | 0.9.5 |
| F5b faseafsluiting fase 3 | 0.9.6 |
| F6 afronden | 0.10.0 |

## Besluiten (gebruiker 2026-12-14)
| # | Besluit |
|---|---|
| B1 | De naslag en #97 horen bij deze stap, als tweede PR (wijkt af van D4) |
| B2 | Geen release tussen S en N: één release 0.9.3 na N. Claude test S zelf in de echte app |
| R1–R3 | Akkoord zoals in blok 2 |
| Blok 4 | De verwachting van de gebruiker, letterlijk opgenomen |
| Volgorde | Eerst S, dan N; versies zoals hierboven |
| PR #107 | Wordt gemerged nadat Claude het heeft bijgewerkt op B1 |
| B3 | S4 (weergave naar `app/js/screens/`) gaat niet mee in S, maar wordt de volgende refactorstap, met de acties die erbij passen (2026-12-14) |
| B4 | Dahis blijft voorlopig op versie 5 van NHG-Tabel 4. Versie 6 is uitgebracht, maar de inhoud is niet openbaar in te zien (#109) |
| B5 | R1 en R2 uit de review van N worden niet aangepast. Het gaat om een eenmalige overzetting van een naslagtabel zonder patiëntgegevens, en opnieuw inladen is het herstel. De overzetting gaat eruit na de geslaagde proef (#111) |
| V8 | #111 gaat mee in de volgende refactorstap (2026-12-14) |
