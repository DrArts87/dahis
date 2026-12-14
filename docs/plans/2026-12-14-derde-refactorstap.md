# Plan: derde refactorstap: weergave en controller per onderdeel

Status: **akkoord** (gebruiker 2026-12-14: plan, C1 (a), verwachting als voorstel van Claude)
Datum: 2026-12-14
Hoort bij: *Volgende refactorstap* (V1–V8) in het
[plan schermtoestand en naslag](2026-12-14-refactor-schermtoestand-naslag.md), B3
Soort: `refactor`, **één PR**, release **0.9.4** (gebruiker 2026-12-14)
Basis: `main` op `aaff0dd` (0.9.3 uitgebracht, proef 9 van 9 in orde)

**Besluiten van de gebruiker (2026-12-14):**
- deze stap komt vóór F3;
- één PR en één release, 0.9.4. F3 wordt daardoor 0.9.5, F4 0.9.6, F5b 0.9.7 en F6 0.10.0;
- voor de verwachting (blok 4) en de manier van opknippen (C1) neemt de gebruiker de voorkeur van Claude over (zie hieronder).

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#104](https://github.com/DrArts87/dahis/issues/104) `tools/dubbel.py` | Mee (`Closes #104`), V1 |
| [#106](https://github.com/DrArts87/dahis/issues/106) commentaar opschonen | Mee (`Closes #106`), V6: de uitzonderingslijst van `tests/commentaar.test.mjs` wordt leeg |
| [#111](https://github.com/DrArts87/dahis/issues/111) overzetting van de ICPC weghalen | Mee (`Closes #111`), V8. De voorwaarde, een geslaagde proef van 0.9.3, is vervuld |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt: F3 bouwt in de nieuwe indeling (`Zie #54`) |
| [#105](https://github.com/DrArts87/dahis/issues/105) canvas | Niet geraakt; op het scherm verandert niets |
| #109, #18, #30, #33, #73, #77, #92, #93 | Niet geraakt |

## 2. Referentiemodel nagelopen
Er verandert geen gegeven, veld, record of codestelsel. Formaat 1, de
werkstand en `dahis-naslag` blijven gelijk. Er zijn geen raakpunten ter
beslissing. De indeling per onderdeel volgt wel de dossierdelen van het
referentiemodel: patiënt, dossier (episodes, overgevoeligheden) en
medicatie. Daar komt F3 straks in te staan.

## 3. Hergebruik nagelopen
| Wat | Gebruikt of uitgebreid | Nieuw |
|---|---|---|
| Schermhulpen in `app.js` (`page`, `header`, `backLink`, `field`, `form`, `button`, `rowButton`, `listItem`, `logList`, `kv`, `messageBox`, `filePicker`, `referenceCard` …) | Verhuizen ongewijzigd naar één module; alle schermen importeren ze daarvandaan | `app/js/views/common.js` (V2) |
| `guard`, `alive`, `set`, `say`, `forgetUnlocked`, `openLoaded`, `showScreen` (`controller.js`) | Blijven de kern van de controller; de delen per onderdeel gebruiken ze | – |
| Register `LOADED_SCREENS` (`screens.js`) | Ongewijzigd. Ook de weergave gaat via `openLoaded` (V5) | – |
| `tests/hergebruik.test.mjs` | Krijgt regels: een schermhulp alleen in `views/common.js`, een methode van de controller in precies één bestand, en geen import tussen de delen van de controller | – |
| Zoeken naar kopieën | Was een los script per refactorstap | `tools/dubbel.py` (V1) |

## 4. Verwachtingen van de gebruiker
De gebruiker heeft Claude gevraagd een voorstel te doen (2026-12-14). Dit is
dus geen onafhankelijke verwachting. Daarom toetsen de acceptatiecriteria het
vooral met tests die **niet veranderen**, en met een vergelijking van de
schermen met 0.9.3.

> *Voorstel Claude, ter goedkeuring:* Na deze stap werkt de app op de
> telefoon precies zoals 0.9.3: dezelfde schermen, teksten, knoppen en
> gegevens. Bij het begin van F3 is per onderdeel (patiënt, dossier,
> medicatie, meer) één plek voor de schermen en één plek voor de logica,
> zodat het medicatieoverzicht in de bestanden van medicatie komt en
> niet tussen de rest. In de code staan geen verwijzingen naar PR's, issues
> of reviews meer, en een script laat zien hoeveel kopieën en dode code er
> nog zijn.

Proefstappen na de update naar 0.9.4: ontgrendelen, een testpatiënt met
dossier, Eerdere versies, Dossier log, medicatie zoeken, Meer → Gegevens,
Over deze app en Logboek. Alles moet eruitzien zoals in 0.9.3. Een ingeladen
ICPC-tabel blijft staan; die staat sinds 0.9.3 al in `dahis-naslag`.

## In het kort
`app.js` (3197 regels, 196 functies) tekent alle schermen.
`controller.js` (2353 regels, ongeveer 130 methoden) bevat alle logica.
F3 voegt aan allebei veel toe. We delen ze op per onderdeel, zonder het
gedrag te veranderen, en ruimen tegelijk drie kleine dingen op: het
zoekscript (#104), het commentaar (#106) en de overzetting van de ICPC
(#111).

## Nulmeting (`main` op `aaff0dd`)
| Meting | Waarde |
|---|---|
| `app/js/app.js` | 3197 regels, 196 functies op het hoogste niveau |
| `app/js/controller.js` | 2353 regels, ongeveer 130 methoden in één klasse |
| Verwijzingen naar PR's, issues of reviews in commentaar van `app/` (`tests/commentaar.test.mjs`) | 233, in 16 bestanden |
| Testnamen met een issue-, PR- of review-ID | 144 |
| Kopieën en dode code | Volgt uit `tools/dubbel.py` als eerste stap (V1) en komt hier te staan |

## C1. Hoe de controller wordt opgedeeld (voorkeur Claude, overgenomen)
Er waren twee richtingen:
- **(a) delen van één klasse**: elk onderdeel komt in een eigen bestand met methoden, die aan dezelfde `Controller` worden toegevoegd;
- **(b) losse onderdelen met eigen afhankelijkheden**.

**Gekozen: (a), met een harde grens.** De reden: in één grote PR zijn de
bestaande tests het vangnet. Ze roepen de controller aan
(`app.createPatient`, `app.openLoaded` enz.) en blijven bij (a) bijna
ongewijzigd. Bij (b) zou ook een groot deel van de ruim 1200 aanroepen in
`controller.test.mjs` veranderen. Dan bewijst een groene test minder dat het
gedrag gelijk is gebleven.

De grens die (a) mist, komt in `hergebruik.test.mjs`:
- de delen importeren elkaar niet;
- elke methode staat in precies één bestand;
- de gedeelde kern staat in `controller.js`.

(b) blijft mogelijk voor een later onderdeel, als daar een reden voor is.

Indeling (voorstel; `dubbel.py` en het werk kunnen kleine verschuivingen geven):

| Bestand | Inhoud |
|---|---|
| `app/js/controller.js` | Kern: constructor, `set`, `say`, `guard`, `alive`, `forgetUnlocked`, `halt`, vergrendelen, achtergrond en inactiviteit, schermen (`showScreen`, `openLoaded`, `returnTo`, werkstand), `lock`, `eraseAll` |
| `app/js/controller/unlock.js` | Opstarten, inrichten, ontgrendelen, herstel, wachtwoord wijzigen |
| `app/js/controller/prescriber.js` | Voorschrijver en handtekening |
| `app/js/controller/patients.js` | Patiënten lezen, controleren, aanmaken, wijzigen, openen, zoeken, laatst geopend |
| `app/js/controller/dossier.js` | Gegevens, Eerdere versies, Dossier log, vernietigen, overzicht |
| `app/js/controller/naslag.js` | ICPC en naslag geneesmiddelen: inlezen, inladen, zoeken, meten |
| `app/js/controller/data.js` | Instellingen, controles, back-up, terugzetten, Logboek, opslag, metingen |

## Taken
| # | Wat |
|---|---|
| V1 | **`tools/dubbel.py`** (#104, alleen de standaardbibliotheek). Het zoekt functies met dezelfde naam in meer modules, reeksen van gelijke regels en exports die niet gebruikt worden, in `app/js/`, `app/sw.js`, `tools/` en `tests/helpers/`. Het geeft een rapport en is geen CI-controle. Test in `tests/test_dubbel.py` met verzonnen bronbestanden. Eerst draaien voor de nulmeting, aan het eind opnieuw |
| V2 | **Schermhulpen** naar `app/js/views/common.js`, ongewijzigd verplaatst. `app.js` en de schermen importeren ze. Regel in `hergebruik.test.mjs` |
| V3 | **Schermen per onderdeel** naar `app/js/views/`: `unlock.js` (opstarten, inrichten, vergrendeld, terugzetten), `patients.js` (zoeken, lijst, formulier), `dossier.js` (dossier, gegevens, Eerdere versies, Dossier log, vernietigen, overzicht), `medication.js`, `more.js` (Meer, Algemeen, Gegevens, back-up, Over, Logboek, metingen, wissen, voorschrijver). In `app.js` blijven het opstarten, de service worker, `render`, `readyScreen`, `LOADED_VIEWS` en het lint. De map heet `views/` en niet `screens/`, zoals eerder voorgesteld bij B3: `screens.js` is het register zonder DOM, en zo blijven tekenen en toestand gescheiden |
| V4 | **Controller per onderdeel** volgens C1, verplaatst zonder gedragswijziging. De controllertests blijven op een paar plekken na ongewijzigd; elke wijziging in een test staat in het verslag met de reden |
| V5 | **Eén ingang voor laadschermen**: de weergave roept `openLoaded(sub, target)` aan. `openVersions`, `openDossierLog` en `openAuditLog` vervallen. De tests gaan in één aparte commit mee, alleen met deze naamswijziging |
| V6 | **Commentaar** (#106) in elk verplaatst bestand volgens `CLAUDE.md` §2: een betere naam in plaats van uitleg, en het *waarom* bij de regel. De uitzonderingslijst van `tests/commentaar.test.mjs` wordt leeg |
| V7 | **Testnamen** zonder issue-, PR- of review-ID's (144). De controle op commentaar en namen gaat ook over `tests/` |
| V8 | **Overzetting van de ICPC weghalen** (#111): `readLegacyIcpc`, `hasLegacyIcpc`, `removeLegacyIcpc`, `defaultStorage`, `legacyStorage` en de tests die alleen daarover gaan. Laden, inladen en *Alles wissen* van `dahis-naslag` blijven, met hun tests. Een oude kopie in localStorage op een toestel dat 0.9.3 oversloeg, wordt niet meer gelezen. Opnieuw inladen herstelt dat |
| V9 | **Docs**: `faseafsluiting.md` (*Waar de gedeelde code staat*), de overdracht (code in het kort, de volgende stap F3 met 0.9.5), het verslag hieronder |
| V10 | **Release 0.9.4** (`tools/release.py --versie 0.9.4`) en zelf testen in de app (zie Acceptatiecriteria) |

Volgorde van de commits: V1 (nulmeting), V2, V3, V4, V5, V8, V6/V7 (per
bestand, mee met het verplaatsen waar dat kan), V9 en V10. Elke commit is
groen. Verplaatsen en veranderen staan in aparte commits, zodat de review
met `git diff --color-moved` het verplaatste deel kan overslaan.

## Risico's
| Risico | Maatregel |
|---|---|
| Een gedragswijziging die tussen het verplaatsen in valt | Verplaatsen en veranderen in aparte commits. Controllertests blijven ongewijzigd (afwijkingen in het verslag). Schermen vergelijken met 0.9.3: dezelfde DOM-tekst per route met Playwright, vaste klok en verzonnen gegevens |
| De PR wordt te groot om te reviewen | Commits per taak. Een leeswijzer in de PR-beschrijving: welke commits alleen verplaatsen, en waar de echte wijzigingen staan (V5, V8, commentaar) |
| Een kringverwijzing tussen modules (de app start niet) | De delen van de controller importeren elkaar niet (test). `views/*` importeren alleen `common.js` en modules zonder DOM. De browsertest start de app |
| De service worker mist een nieuw bestand (offline kapot) | `tools/release.py` neemt elk bestand in `app/` op. Er is een test dat elk geïmporteerd bestand in `FILES` staat, en ik controleer offline herladen in de browser |
| De ICPC is weg op een toestel dat 0.9.3 oversloeg | Bewust (B5, #111). Opnieuw inladen herstelt dat; de releasetekst noemt het |
| Commentaar opschonen verandert ongemerkt code | Commentaar in eigen commits, met de controle `node --check` en de volledige tests |

## Acceptatiecriteria
- Formaat 1, de testbestanden, `vectoren.json` en de werkstand zijn ongewijzigd. Oude back-ups zijn terug te zetten.
- Alle bestaande tests zijn groen. Elke gewijzigde test staat met de reden in het verslag.
- Elke route uit de routetests geeft dezelfde DOM-tekst als 0.9.3, behalve vensterdatums en vingerafdrukken.
- `app.js` bevat alleen opstarten, service worker, `render`, `readyScreen`, `LOADED_VIEWS` en het lint. Geen bestand in `app/js/views/` of `app/js/controller/` is groter dan ongeveer 900 regels.
- `hergebruik.test.mjs` bewaakt dat:
  - schermhulpen alleen in `views/common.js` staan;
  - elke methode van de controller in precies één bestand staat;
  - de delen van de controller elkaar niet importeren.
- `tests/commentaar.test.mjs` heeft een lege uitzonderingslijst en loopt ook over `tests/`.
- `tools/dubbel.py` draait. Het rapport van vóór en na staat in het verslag.
- In `app/` staat geen code meer die localStorage leest of schrijft voor de ICPC.
- Release 0.9.4. De proefstappen uit blok 4 zijn eerst door Claude in de echte app gedaan (wegwerpprofiel, verzonnen gegevens), op 0.9.3 en 0.9.4 naast elkaar.

## Versies
| Stap | Versie |
|---|---|
| Derde refactorstap | 0.9.4 |
| F3 overzicht en afspraken | 0.9.5 |
| F4 recept afdrukken en herhalen | 0.9.6 |
| F5b faseafsluiting fase 3 | 0.9.7 |
| F6 afronden | 0.10.0 |

## Besluiten (gebruiker 2026-12-14)
| # | Besluit |
|---|---|
| D1 | Deze refactorstap komt vóór F3 |
| D2 | Eén PR en één release, 0.9.4; F3 tot en met F6 schuiven een versie op |
| D3 | Blok 4 en C1 volgens de voorkeur van Claude: verwachting als voorstel ter goedkeuring, opdelen volgens (a) met een harde grens |

## Verslag
Volgt na het werk: de nulmeting en de eindmeting van `dubbel.py`, de regels
per bestand, de gewijzigde tests met hun reden, de vergelijking van de
schermen en de eigen test in de app.
