# Plan: dubbele code samenvoegen (invoerregels en helpers)

Status: **uitgevoerd**, uitgebracht als `v0.9.2`, proef in orde (akkoord gebruiker 2026-12-13 op I1–I8; G en R op verzoek erbij)
Datum: 2026-12-13
Hoort bij: issue [#101](https://github.com/DrArts87/dahis/issues/101),
uitgebreid op verzoek van de gebruiker (2026-12-13): alle dubbele of
overlappende functionaliteit in de codebase in één PR
Soort: `refactor`, één PR (één commit per groep), versie 0.9.2 (I5)
Basis: `main` op `d8c0b04` (F2 uitgebracht als `v0.9.1`, proef in orde)

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#101](https://github.com/DrArts87/dahis/issues/101) gedeelde invoerregels | Dit plan, groep A (`Closes #101`) |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt: F3 en F4 bouwen hun formulieren, opslag en toestand op deze helpers (`Zie #54`) |
| [#92](https://github.com/DrArts87/dahis/issues/92) dosering met NHG-Tabel 25 | Niet geraakt; een latere `dose.type` gebruikt dezelfde getalregels |
| [#93](https://github.com/DrArts87/dahis/issues/93) hele verpakkingen | Niet geraakt |
| [#97](https://github.com/DrArts87/dahis/issues/97) ICPC naar `dahis-naslag` | Niet geraakt; de bestandskiezer van de naslag gaat wel over op de gedeelde helper (D5) |
| #18, #30, #33, #73, #77 | Niet geraakt |

## Referentiemodel nagelopen
Geen raakpunt. Er verandert geen gegeven, veld, codestelsel of formaat,
alleen *waar* een regel in de code staat. Formaat 1 blijft ongewijzigd;
records en back-ups worden precies zo gelezen en geschreven.

## In het kort
Op veel plekken staat dezelfde regel of hetzelfde stuk scherm twee tot zes
keer. Nu zijn de kopieën gelijk, maar een wijziging op één plek laat de
andere achter (zoals R3 in PR #100). Dit plan zet elke regel op één plek en
laat de rest daarnaar verwijzen. Voor de gebruiker verandert niets. Tests
bewaken dat het gedrag gelijk blijft en dat er geen nieuwe kopieën bijkomen.

## Hoe er gezocht is
- Alle bestanden in `app/js/`, `app/sw.js`, `tools/*.py` en `tests/helpers/`.
- Automatisch: functies met dezelfde naam in meer modules, en reeksen van
  twee of drie gelijke regels (script buiten de repository).
- Daarna met de hand: elke treffer gelezen, plus gericht gezocht naar
  dezelfde regel in andere vorm (constanten, teksten met getallen, regels
  in Python en JavaScript).

## Wat er samengaat

### A. Invoer en tekst → `app/js/fields.js` (nieuw; #101)
| # | Wat | Staat nu in |
|---|---|---|
| A1 | Tekenregel `CONTROL` | `patient.js`, `prescriber.js`, `dossier.js`, `medication.js`, `naslag.js` |
| A2 | Tekst opschonen (NFC, trimmen, dubbele spaties) en `readText` | `patient.js`, `prescriber.js`, `dossier.js`, `medication.js` |
| A3 | Datum: kalendercontrole, `dd-mm-jjjj` → `jjjj-mm-dd`, niet vóór 1900, niet na vandaag; en terug voor weergave (`formatDate`, nu in `patient.js`, gebruikt door elk scherm) | `patient.js` (eigen kopie), `dossier.js`, `medication.js` |
| A4 | Verwijzing (`readRef` via `uuidOf`) | `dossier.js`, `medication.js` |
| A5 | Getal met komma, geheel getal, tabelversie 1–999 | `medication.js`; tabelversie ook `dossier.js` (`icpc_version`) |
| A6 | `fold` (zoeken zonder hoofdletters en accenten) | `patient.js`, `naslag.js`, `wetlijsten.js` (`medicines.js` importeert die van `wetlijsten.js`) |
| A7 | De controle per veld uit een veldtabel (opschonen → leeg → tekens → `normalize` → lengte en `check`) | `patient.checkField`, `prescriber.checkField`, `dossier.checkValue` |
| A8 | Formulierwaarden: beginwaarden (`formValues`) en invoer samenvoegen (scherm → werkstand → bewaard) | `patient.formValues`, `patient.readPatientForm`, `prescriber.formValues`, `dossier.mergeInput` |
| A9 | Postcode, telefoon, e-mail | `patient.js`, `prescriber.js` |
| A10 | `own()` (eigen veld van een object) | `patient.js`, `dossier.js`, `medication.js`, plus 30 keer los `hasOwnProperty` |

Elke lezer in `fields.js` geeft `{value}` of `{error: <code>}` met een
vaste foutcode (`'text'`, `'date'`, `'ref'`, `'number'`, `'decimalComma'`,
`'whole'`). Elke module zet die om in haar eigen tekstsleutel (I2). Eigen
gedrag blijft eigen: de voorschrijver geeft *verplicht* bij lege of geen
tekst, het dossier houdt zijn afhandeling van `icpc_version` als getal, en
de volgorde van de stappen per module blijft gelijk.

### B. Gegevens bij een patiënt en de toestand (`patientstore.js`, `controller.js`)
| # | Wat | Staat nu in | Risico als het uit elkaar loopt |
|---|---|---|---|
| B1 | **Register van patiëntgegevens**: per kind de module, het schema en de lezer. Daaruit volgen het inlezen (`readAllDossier` en `readAllMedication` zijn dezelfde lus) en de lijst records van een patiënt in het geheugen (`patientRecordIds`) | `patientstore.js` (2 lussen), `controller.patientRecordIds`, test #83 | Een nieuw soort gegeven telt mee bij vernietigen (opslag, elk kind), maar niet bij de bewaartermijn of het Dossier log als één lijst wordt vergeten |
| B2 | **Alles wat bij vergrendelen, stoppen en alles wissen uit het geheugen moet** in één constante (`EMPTY_UNLOCKED`), naast `EMPTY_DOSSIER` | `controller.js`: drie losse kopieën van `patients: [], patientErrors: {}, …` plus delen in `closePatient` en vernietigen | **Beveiliging**: een nieuw veld (F3) dat op één plek wordt vergeten, blijft na vergrendelen ontsleuteld in het geheugen |
| B3 | Eén record van een kind lezen (`readSingle(kind)`) | `controller.readPrescriber`, `readSignature`, `readSettings` | Een verwijderde of dubbele versie wordt op één plek anders behandeld |
| B4 | Volledige controle op een vers ingelezen opslag, met duur | `controller.runFullCheck`, `controller.makeBackup` | Het opruimen van `checking` na een fout (review PR #12, P2) zit maar in één van beide |
| B5 | Patiënt of gegeven op id zoeken | 7× `state.patients.find`/`state.dossier.find` | Klein |

`RECORD_SCHEMAS` blijft in `vault.js` (de kluis kent geen domeinmodules).
Een nieuwe test controleert dat elk kind uit het register daar met
hetzelfde schema in staat.

### C. Kluis (`vault.js`), zonder formaatwijziging
| # | Wat | Staat nu in | Risico |
|---|---|---|---|
| C1 | De beginwaarden van `meta` bij een nieuwe installatie en na terugzetten (`last_backup_at`, `backup_confirmed_at`, `failed_unlocks`, …) | `createInstallation`, `restoreTx` | Een nieuw veld in `meta` (zoals `backup_confirmed_at` in 0.8.0) moet op twee plekken gelijk worden toegevoegd |
| C2 | Een auditregel op haar plek controleren (vorm, volgnummer) | `fullCheckInner`, `readAuditPage` | De controle loopt uit elkaar tussen volledig controleren en het logboek lezen |

### D. Schermen (`app.js`)
| # | Wat | Staat nu in | Risico |
|---|---|---|---|
| D1 | **Invoerveld met label, hint, foutmelding en `aria-invalid`** (`formField`) | `prescriberForm`, `patientInput`, `itemInput` | Een verbetering in toegankelijkheid of foutweergave komt maar op één scherm. F3 zou een vierde kopie maken |
| D2 | Fouttekst bij een sleutel | `errorText`, `patientErrorText`, `dossierError` | – |
| D3 | Waarde uit de werkstand, anders de beginwaarde | `patientField`, `itemField` | – |
| D4 | Na opslaan het eerste foute veld in beeld | `patientForm`, `itemForm` | – |
| D5 | **Bestandskiezer** met `armPicker`/`disarmPicker` (niet vergrendelen terwijl de kiezer open is) | back-up, handtekening, naslag geneesmiddelen, ICPC-naslag | **Beveiliging/gedrag**: het tijdelijk uitzetten van het vergrendelen gaat op één plek anders (review PR #47, 3) |
| D6 | **Nieuw wachtwoord en herhaling**, met de minimale lengte | 4×, met `{ min: 14 }` vast in de code, terwijl `crypto.js` `MIN_PASSWORD_LENGTH` heeft | Wordt de minimale lengte gewijzigd, dan zegt het scherm nog 14 |
| D7 | Wisselknop wachtwoord ↔ herstelsleutel | `secretField`, `lockedScreen`, wachtwoord wijzigen | – |
| D8 | Lijst met logregels | Dossier log, Logboek | – |
| D9 | Getallen weergeven (`new Intl.NumberFormat('nl-NL')` 6×, naast `number()`) en datums (`dateTime`, `standText`, `publishedText`) | `app.js` | Klein |
| D10 | Kaart om een naslagbestand in te laden (status, kiezer, uitleg) | naslag geneesmiddelen, ICPC-naslag | – |

### E. Teksten met getallen uit de code (`i18n/nl.js`)
| # | Wat | Voorstel |
|---|---|---|
| E1 | "256 MiB", "niet vóór 1900", "20 jaar" staan vast in teksten, terwijl de grens een constante in de code is | Als parameter uit de constante (`{mib}`, `{year}`, `{years}`), zoals `password.minimum` al doet. Dezelfde tekst op het scherm (I7) |

### F. Dezelfde regel in Python en JavaScript
| # | Wat | Voorstel |
|---|---|---|
| F1 | 11-proef voor een BSN: `tools/privacy_check.py` en `patient.js` | Code delen kan niet (twee talen, geen dependencies). Wel **gedeelde testgevallen**: één bestand `tests/fixtures/regels.json` met verzonnen gevallen, gelezen door de Python- en de Node-tests |
| F2 | ICPC-code: `tools/naslag_icpc.py` (`CODE`) en `dossier.js` (`ICPC_CODE_RE`) | Idem |

### G. Statuswissels en schermwissels (op verzoek van de gebruiker)
| # | Wat | Uitwerking |
|---|---|---|
| G1 | **De app uit en in beeld** (`visibilitychange`, `pagehide`, `pageshow`) | `appOutOfView()` en `appInView()` in `app.js`: één plek voor het afdekken en het wissen van geheime velden; vergrendelen en bewaren blijven in de controller (`hidden`, `pageClosed`). `pagehide` wist nu ook de geheime velden (was alleen bij `visibilitychange`) |
| G2 | **Opruimen bij vergrendelen, stoppen en alles wissen** | `forgetUnlocked()` en `emptyUnlocked()` in `controller.js`: sessie, sleutels, wachtende handelingen, tellers en alle gegevens in het geheugen; `lock`, `halt` en `eraseAll` gebruiken het alle drie. Test: na elk van de drie dezelfde lege toestand |
| G3 | **Naar een ander scherm** | `navigate()` in `controller.js` (de gebruiker kiest een scherm: melding weg); `go()` en `goSub()` in `app.js` vervangen zo'n 25 losse varianten. Na een handeling (opslaan, sluiten) blijft `showScreen` met de melding staan |

### R. Bronnen: afbeeldingen, bestanden en opslag (op verzoek van de gebruiker)
| # | Wat | Uitwerking |
|---|---|---|
| R1 | IndexedDB-verzoek als promise en database wissen (kluis en naslag geneesmiddelen) | `request()` en `deleteDatabase()` in `app/js/io.js` |
| R2 | Een gekozen bestand inlezen **na** de controle van de grootte (back-up, handtekening, beide naslagbestanden) | `readChosenFile()` en `isTooLarge()` in `io.js`. De naslagbestanden werden eerst helemaal ingelezen; nu wordt een veel te groot bestand vooraf geweigerd, met dezelfde melding |
| R3 | Afbeeldingen (varen, randen, galago) | Eén lijst `IMAGES` en `picture()` in `dom.js`; een test controleert dat elk bestand in `app/img/` erin staat en in de service worker zit |
| R4 | Laden van de app-bestanden zelf | Blijft in de service worker (`sw.js`, met hashes uit `release.py`): dat is al één plek |

### H. Herhaalde zoekrondes (op verzoek van de gebruiker)
Na A–R is de zoektocht herhaald tot er niets meer samen te voegen was
(ronde 2–4, dezelfde methode als in *Hoe er gezocht is*):
| # | Wat | Uitwerking |
|---|---|---|
| H1 | Formulier om een patiënt of dossiergegeven te bewaren | `editForm()` in `app.js` |
| H2 | Op het vergrendelscherm wisselen tussen ontgrendelen en een bestand controleren | `setLockedMode()` in `app.js` |
| H3 | Knop over de hele regel van een lijst (vijf plekken) | `rowButton()` in `app.js` |
| H4 | Velden van overgevoeligheid voor een geneesmiddel en voor iets anders (twee gelijke lijsten) | `HYPERSENSITIVITY_FIELDS` in `dossier.js` |
| H5 | Opslaan of afsluiten van een dossiergegeven geweigerd (vijf keer dezelfde drie regels) en een dossiergegeven opzoeken | `rejectItem()` en `itemById()` in `controller.js` |
| H6 | De vijf lezers in de medicatiecontrole | `take()` in de `Collector` van `medication.js` |
| H7 | Volgende versie van een record en "record bestaat" | `nextVersion()` en `existingVersions()` in `vault.js`, zonder ander resultaat |

Ronde 4 vond alleen nog stukjes van twee of drie regels in een andere
context, en formaatcode die bewust apart blijft; daar levert een helper
niets op.

### O. Dode code (op verzoek van de gebruiker)
Gezocht naar exports die nergens worden gebruikt, ongebruikte functies,
imports en controllermethoden, CSS-klassen en SVG-symbolen.
| # | Wat | Uitwerking |
|---|---|---|
| O1 | `NullWorkStore` in `controller.js` | Weg: sinds de werkstand in de kluis staat (`VaultWorkStore`) door niets meer gebruikt, ook niet door tests |
| O2 | `setLanguage` en de talentabel in `i18n.js` | Weg: er is één taal en niets roept het aan; een tweede taal krijgt de keuze terug |
| O3 | SVG-symbolen `i-rx` en `i-back` in `index.html` | Weg: vervangen door `i-capsule` en `i-arrow` |
| O4 | Eigen regel voor het patiëntnummer in `patientstore.js` | Gebruikt nu `isPatientNumber` uit `patient.js` |

Bewust gehouden:
| Wat | Waarom |
|---|---|
| `doseText`, `dailyAmount`, `quantityFor`, `effectivePeriods`, `treatmentState`, `currentAgreement`, `reasonCodes`, `unitCodes`, `UNIT_OTHER`, `TREATMENT_STATES`, `CHAIN_PROBLEMS` (`medication.js`) | Gegevensmodel van F2; de schermen van F3 en F4 gebruiken ze |
| SVG-symbolen `i-print` en `i-warn` | Voor het afdrukken en de waarschuwingen van F4 |
| `deleteRecordTx`, `destroyRecordTx`, `rotateKeysTx` (`vault.js`), `importHmacKey` (`crypto.js`), `MemoryBackend` (`store.js`) | Formaatbewerkingen en bouwstenen voor de tests en de vectoren (formaat §12); de tests blijven ongewijzigd |
| `otherEnding` (`wetlijsten.js`) | Controle van de wetlijsten tegen het CBG-bestand in de tests |
| `LISTS_SOURCES` (`wetlijsten.js`) | Bronvermelding van de wetteksten; nu zichtbaar onder *Meer → Over* met de versie van de lijsten (besluit gebruiker 2026-12-13, O5) |

## Wat bewust apart blijft
| Wat | Waarom |
|---|---|
| Tekenregel en opschonen in `medicines.js` | Het CBG-bestand bevat tabs; die worden spaties. De regel per bestandsregel staat tab en regeleinde toe, en `clean()` vervangt `$SEMICOLON$` en álle witruimte. De gedeelde regel zou geldige bestanden weigeren. **Wel**: een test legt vast dat de regel gelijk is aan `CONTROL` op tab en regeleinde na, en `sha256Hex` gebruikt `hex()` uit `crypto.js` |
| Opschonen in `naslag.js` | Een titel uit een ingelezen tabel is geen invoer: alleen trimmen, geen dubbele spaties samenvoegen. Wel de gedeelde `CONTROL` |
| `hex()` in `app/sw.js` | De service worker is een los script zonder modules; importeren zou het laden en de hashcontrole veranderen. Een test vergelijkt beide uitkomsten |
| Versleuteling, sleutelafleiding en back-upformaat (`crypto.js`, de rest van `vault.js`) | Contract met bestaande gegevens; alleen C1 en C2, zonder ander resultaat |
| Herhaalde controles `if (this.state.view !== 'ready') return false` (13×) | Eén regel, leest duidelijker dan een helper |
| `isPlainObject` in `crypto.js` | Strenger (controleert ook het prototype) en hoort bij het formaat. De ruimere regel in `fields.js` heet daarom `isDataObject` |

## Gevonden fout (geen refactor)
`medication.js` gebruikt voor een ongeldige ingangsdatum de tekst
`dossier.error.date`: *"niet in de toekomst"*. Een ingangsdatum mag juist
tot een jaar vooruit (P4). Er is nog geen scherm, dus niemand ziet het nu.
Voorstel: een eigen tekst `med.error.date`, in F3 (I8).

## Voorstellen ter beslissing
| # | Vraag | Voorstel |
|---|---|---|
| I1 | Plek | `app/js/fields.js` voor A; B in `patientstore.js` en `controller.js`; D als helpers bovenin `app.js` (geen nieuw bestand) |
| I2 | Foutmeldingen | Vaste foutcodes in `fields.js`, tekstsleutels per module; geen andere melding op het scherm |
| I3 | `medicines.js`, `naslag.js`, `sw.js` | Zoals in *Wat bewust apart blijft*: apart, maar met een test die het verschil vastlegt |
| I4 | Postcode, telefoon, e-mail (A9) | Meenemen |
| I5 | Versie en release | 0.9.2. Omdat de schermen (D) geraakt worden: **wel** uitbrengen, met een korte proef op de telefoon (voorschrijver wijzigen, patiënt aanmaken en wijzigen met een fout, dossiergegeven, back-up maken en een bestand controleren, beide naslagbestanden inladen, wachtwoord wijzigen). F3 wordt 0.9.3, F4 0.9.4 |
| I6 | Overdracht na F2 | In deze PR bijwerken (F2 uitgebracht als `v0.9.1`, proef in orde) |
| I7 | Teksten met getallen (E1) | Meenemen; de tekst op het scherm blijft letterlijk gelijk (test) |
| I8 | Fout bij de ingangsdatum | Niet in deze PR (die verandert niets zichtbaars); in F3 met het scherm, of nu een issue |

## Taken
Eén commit per groep, zodat de review per groep kan.
1. **A**: `app/js/fields.js`; `patient.js`, `prescriber.js`, `dossier.js`,
   `medication.js`, `naslag.js`, `wetlijsten.js` omzetten; `formatDate` en
   `fold` blijven ook vanuit hun oude module te importeren zolang `app.js`
   ze daar haalt, of `app.js` gaat mee over (geen dubbele definitie).
2. **B**: register in `patientstore.js`; `EMPTY_UNLOCKED`, `readSingle`,
   de gedeelde volledige controle en `patientById` in `controller.js`.
3. **C**: `newMeta` en de controle van een auditregel in `vault.js`.
4. **D**: helpers in `app.js` en de schermen erop omzetten.
5. **E**: teksten met parameters; `i18n.test.mjs` blijft slagen.
6. **F**: `tests/fixtures/regels.json` en de tests in Python en Node.
7. Tests (alleen verzonnen gegevens):
   - `tests/fields.test.mjs`: elke regel goed en fout (stuurtekens aan beide
     grenzen van elk bereik, tab midden in de tekst, NFD → NFC, spaties;
     datums inclusief 29 februari, `1899-12-31` en na vandaag; `1.000`,
     `0,0001`, `1e-10`; verwijzingen met hoofdletters of spaties);
     `formatDate` en `isoDate` heen en terug;
   - **dezelfde regel in elke module**: één lijst lastige invoer door de
     openbare functies van patiënt, voorschrijver, dossier en medicatie;
     uitkomst gelijk aan `fields.js`;
   - **geen nieuwe kopie**: een test leest de broncode en faalt bij een
     eigen tekenregel, `normalize('NFC')`, kalendercontrole, `fold`, of
     `{ min: 14 }` buiten de gedeelde plek;
   - register (B1): elk kind met `patient_id` staat in het register, in
     `RECORD_SCHEMAS` met hetzelfde schema, wordt ingelezen en telt mee in
     de bewaartermijn;
   - vergrendelen (B2): na vergrendelen, stoppen en alles wissen is elk
     veld uit `EMPTY_UNLOCKED` leeg, en geen sleutel van de toestand
     bevat nog patiëntgegevens;
   - `medicines.js` en `sw.js`: het vastgelegde verschil (I3);
   - de bestaande tests blijven **ongewijzigd** en slagen; de bevroren
     testbestanden en `vectoren.json` blijven gelijk en terug te zetten.
8. Buiten de repository, tijdens het werk:
   - vergelijking oud tegen nieuw: de modules van `main` en van de branch
     krijgen dezelfde duizenden (deels willekeurige, verzonnen) invoerwaarden;
     de uitkomsten moeten gelijk zijn;
   - schermen: met Playwright en een wegwerpprofiel elk scherm op `main` en
     op de branch tekenen (ook met foutmeldingen) en de DOM vergelijken.
     `app.js` heeft geen eigen unittests (E2b), dus dit is de controle
     voor groep D.
9. `python3 tools/release.py --versie 0.9.2` en alle controles uit
   `CLAUDE.md` §2.
10. Documentatie: `docs/overdracht.md` (code in het kort, volgende stap,
    I6), plan fase 3 (versienummers, I5), dit plan op *uitgevoerd*.
11. Na de merge: releasetekst en proeflijst (I5). Op het canvas verandert
    alleen *Over deze app* (kaart *Wetlijsten*, O5): dat scherm op
    *Productie* wordt vervangen (0.9.2).

## Vervolg (besluit gebruiker 2026-12-13)
Na deze PR volgt een tweede refactorstap, met een eigen plan:
1. `app.js` opsplitsen in schermmodules;
2. `controller.js` opsplitsen per onderwerp;
3. gedeelde testhulpen in `tests/helpers/`, en **kritisch nagaan welke
   tests nodig zijn** (dubbel getest, of iets wat een andere test al dekt);
4. de zoekscripts voor dubbele en dode code als `tools/dubbel.py`
   (standaardbibliotheek), eventueel als rapport in CI;
5. de PR-geschiedenis uit `docs/overdracht.md` naar een eigen document;
6. de ICPC-tabel naar `dahis-naslag` (#97), met dezelfde opslag- en
   kiezercode als de naslag geneesmiddelen;
7. het ontwerpcanvas efficiënter: onderdelen die op elk scherm staan (kop,
   lint, randen) één keer opnemen en hergebruiken.
8. het advies van de auditor (review PR #102): per PR één samenhangend
   gebied, elke tussencommit los te testen; de oud-tegen-nieuw-vergelijkingen
   als herhaalbare tests; gebeurtenissen in combinatie testen (bestandskiezer
   annuleren en dan naar de achtergrond, vergrendelen tijdens inlezen,
   `pageshow`); opslag en back-up bij onderbreking via de echte aanroepers;
9. commentaar opschonen volgens de nieuwe afspraak (`CLAUDE.md` §2,
   *Commentaar*), per scherm of sessieroute, met betere namen waar nodig
   (zoals `own()`).

Uitwerking (besluit gebruiker 2026-12-13, na de herbeoordeling door de
auditor): de tweede refactorstap is versmald tot de schermtoestand (punt 1,
2, 8 en 9 voor dat gebied). Punt 4 is #104, punt 7 is #105, punt 9 buiten
de schermtoestand is #106. Punt 6 (#97) gaat op besluit van de gebruiker van
2026-12-14 (B1) toch mee, samen met de NHG-tabellen en de wetlijsten als
tabelbestanden ([plan schermtoestand en naslag](2026-12-14-refactor-schermtoestand-naslag.md)). Punt 3 valt onder *tests saneren*
in de [faseafsluiting](../faseafsluiting.md). Punt 5 is gedaan
([geschiedenis](../geschiedenis.md)).

## Proef 0.9.2 (2026-12-13)
Op de OnePlus, via de *Dahis proeflijst*: 11 van de 12 stappen in orde.
- t8 (te groot naslagbestand): niet uitgevoerd. De bestandskiezer van de
  ICPC-naslag biedt alleen `.json` aan, dus een foto of video is niet te
  kiezen. Geen fout van de app; de grenscontrole blijft een vangnet en staat
  in de unittests. De proefstap was niet in het echte scherm geprobeerd;
  daarom voert Claude proefstappen voortaan eerst zelf uit
  ([releaseprocedure](../release.md), *Proeflijst*).
- t10 Snelheid meten: 5.000 patiënten inlezen 0,54 s, nieuwe patiënt 0,06 s
  (0.6.1: 0,59 en 0,10); naslag openen 0,11 s, zoeken 4,1 ms (0.9.0: 0,13 s
  en 4,6 ms).

Geen issues nodig.

## Review PR #102 (akkoord gebruiker 2026-12-13)
- **R1** De opruimtest gebruikt nu een vaste lijst (`CLEARED`) en een
  gevulde sessie; elk deel van de toestand moet in `CLEARED` of in de lijst
  `KEPT` staan. Daarnaast een test voor een leesactie die klaar is na
  vergrendelen of stoppen. De nieuwe tests vonden twee fouten, die zijn
  opgelost in de gedeelde opruimstap:
  - Alles wissen liet de klaargezette back-up en de werkstand in de
    toestand staan (zichtbaar als het wissen mislukt): `backup` en `work`
    staan nu in `emptyUnlocked()`.
  - Stoppen (`halt()`) verhoogde de generatie niet, zodat een ontgrendeling
    die nog liep de gegevens terugzette: `forgetUnlocked()` verhoogt nu de
    generatie, voor vergrendelen, stoppen en wissen.
- **R2** `latestOf()` is `eachLatestRecord()` geworden: een async generator
  die elk record doorgeeft zodra het ontsleuteld is, zonder tussenlijst.
- **Daarnaast** een test voor `mergeForm()` met een bewust leeg schermveld;
  de reden bij `onblocked` naast de handler in `io.js`; de afspraak over
  commentaar in `CLAUDE.md` §2 en `docs/refactor.md` (nu `docs/faseafsluiting.md`).

## Buiten de omvang
Nieuwe of andere teksten, velden of schermen; het formaat en de back-up;
de lezer van het CBG-bestand (behalve `hex`); F3; de fout bij de
ingangsdatum (I8).

## Risico's
| Risico | Maatregel |
|---|---|
| Ongemerkt ander gedrag | Bestaande tests ongewijzigd; *dezelfde regel in elke module*; vergelijking oud tegen nieuw (taak 8) |
| Schermen anders (D) | DOM-vergelijking van alle schermen op `main` en de branch; proef op de telefoon (I5) |
| Na vergrendelen blijft iets in het geheugen (B2) | Test over alle velden van `EMPTY_UNLOCKED`, na vergrendelen, stoppen en alles wissen |
| Vergrendelen tijdens de bestandskiezer verandert (D5) | Bestaande controllertests over `armPicker`; proef met elke kiezer |
| Opgeslagen gegevens anders gelezen | Lezers onder dezelfde tests; bevroren testbestanden terugzetten in Node en Chrome |
| Kringverwijzing tussen modules | `fields.js` importeert alleen `crypto.js`; `node --check` en de browsertests laden alles |
| Grote PR, lastig te reviewen | Eén commit per groep A–F; per groep in de PR-beschrijving wat er samenging en hoe het getest is |
| Nieuw bestand niet in de service worker | `release.py` neemt elk bestand in `app/` op; `release.py --check` en de `sw`-tests |

## Acceptatiecriteria
- Elke regel en elk onderdeel uit A–F staat één keer; wat apart blijft,
  staat in *Wat bewust apart blijft*, met een test.
- Geen zichtbare wijziging: dezelfde teksten en schermen (DOM-vergelijking),
  formaat 1 ongewijzigd, bevroren bestanden gelijk en terug te zetten.
- Bestaande tests ongewijzigd en groen. Nieuwe tests voor `fields.js`,
  dezelfde regel in elke module, het register, vergrendelen, gedeelde
  testgevallen Python/Node, en tegen nieuwe kopieën.
- Alle controles uit `CLAUDE.md` §2 slagen; `privacy_check.py` schoon.
