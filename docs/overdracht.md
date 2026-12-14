# Overdracht: stand van zaken

Bijgewerkt: 2026-12-13. Dit document is de enige plek voor de actuele stand
en het startpunt voor een nieuwe chat of sessie. Houd het bij aan het eind
van elke taak. Wat er eerder is gebouwd, staat in de
[geschiedenis](geschiedenis.md); de afspraken staan in
[`CLAUDE.md`](../CLAUDE.md).

## Waar staan we

| Fase | Stand |
|---|---|
| 1 Fundament ([plan](plans/2026-11-25-fase-1-fundament.md)) | Klaar: **alpha geaccepteerd** (2026-11-26, 0.3.1) |
| Vervolgstappen A–D2 ([vervolgplan](plans/2026-11-26-vervolgplan.md)) | Klaar |
| 2 Patiëntenbestand (E0–E6, [plan](plans/2026-11-26-fase-2-patientenbestand.md)) | Klaar; formaat 1 **vastgesteld** (2026-12-12) |
| 3 Medicatie en recepten ([plan](plans/2026-12-12-fase-3-medicatie.md), #54) | **Bezig**: F0, F1 (0.9.0), F2 (0.9.1) en de eerste refactorstap (0.9.2, #101) klaar, uitgebracht en getest |

**Live**: release `v0.9.2` (codehash
`a412efdaa3766242b560d953a401dc07638f3d814e5564776baac060deb52c9a`) op
`https://drarts87.github.io/dahis/`. Proef 0.9.2 op de OnePlus: 11 van 12
stappen in orde. Stap t8 was niet uit te voeren, omdat de kiezer zo'n
bestand niet aanbiedt; dat is geen fout van de app.

**Gegevens**: nog steeds **alleen testgegevens**, plus de eigen gegevens van
de voorschrijver (sinds 0.5.0). Echte dossiers pas als
[vóór echte dossiers](compliance/voor-echte-dossiers.md) rond is. Open zijn
nog de eerste hersteltest (januari 2027 of eerder) en, voor recepten, de
eisen aan een recept (fase 3).

**Referentiemetingen op de OnePlus 13R** (om een proef mee te vergelijken):

| Wat | Duur |
|---|---|
| PBKDF2 600.000 / 10.000.000 rondes | 0,1 s / 1,4 s |
| Controles 20.000 regels, volledig / snel | 0,8 s / 0,04 s |
| Controles 100.000 regels, volledig / snel | 4,6 s / 0,14 s |
| Grote back-up 253,3 MiB maken / openen | 2,6 s / 6,2 s |
| 5.000 patiënten inlezen / nieuwe patiënt | 0,54 s / 0,06 s (0.9.2) |
| Naslag geneesmiddelen openen / zoeken | 0,11 s / 4,1 ms (0.9.2) |

De grenzen staan in [formaat](formaat.md) §2.4 en §9.4.

## Belangrijkste documenten

- [`CLAUDE.md`](../CLAUDE.md): werkafspraken. Gaat altijd voor.
- [Faseafsluiting](faseafsluiting.md): tests saneren, refactorstap,
  aannames en reflectie aan het eind van elke fase, met het overzicht van
  de gedeelde code.
- [Vervolgplan](plans/2026-11-26-vervolgplan.md) (routekaart),
  [projectplan](plans/2026-11-25-projectplan.md) en
  [plan fase 1](plans/2026-11-25-fase-1-fundament.md) (met de **voorwaarde
  voor echte dossiers**, §7).
- [Plan fase 3](plans/2026-12-12-fase-3-medicatie.md): besluiten M1–M12 en
  V1–V11, taken F0–F6, onderzoekspunten U1–U10. Daarbij
  [toets recepteisen](compliance/recept-eisen.md) (K1–K7),
  [plan F1](plans/2026-12-13-f1-naslag-geneesmiddelen.md) (N1–N4, O1–O6),
  [plan F2](plans/2026-12-13-f2-gegevensmodel.md) en
  [plan invoerregels](plans/2026-12-13-invoerregels.md) (I1–I8).
- [`docs/formaat.md`](formaat.md): versleutelings- en opslagformaat, formaat
  1 **vastgesteld**. Wijzigen alleen met een nieuw formaatnummer en
  migratie (§14).
- [`docs/release.md`](release.md): releaseprocedure en de *Dahis
  proeflijst*.
- [`docs/compliance/`](compliance/): AVG, NEN 7510, DPIA, MDR-toets,
  herstelprocedure, [vóór echte dossiers](compliance/voor-echte-dossiers.md).
- [Reviews](reviews/2026-11-25-reviews.md),
  [reviewgids keten](reviews/2026-12-keten.md),
  [`AGENTS.md`](../AGENTS.md) (instructies voor de auditor) en
  [Codex-reviewworkflow](codex-reviewworkflow.md).
- [Ontwerpcanvas](ui/ontwerpcanvas.md): werkwijze voor het privé-canvas
  *Dahis – Schermen* (Productie, Voorstellen, Archief).

## Besluiten in het kort

| Onderwerp | Besluit |
|---|---|
| Hosting | GitHub Pages op `drarts87.github.io/dahis/`; geen andere Pages-site op het account |
| Toestel | Android, Chrome; referentie OnePlus 13R |
| Techniek | Platte HTML/CSS/JS + Web Crypto; Python-stdlib voor hulpscripts; Node zonder npm voor tests |
| Enige uitzondering op dependencies | `cryptography` (Python), alleen voor de latere noodontsleutelaar |
| Updates | Nieuwe versie pas actief na eigen tik; `tools/release.py` zet hashes in `sw.js` |
| Publiceren | Alleen bij een versietag `vX.Y.Z` op `main` (release op GitHub), via `pages.yml`; zie [`docs/release.md`](release.md) |
| Formaat | Formaat 1, vastgesteld (2026-12-12). Afwijking accepteren en forensisch bestand pas na de alpha |
| Back-ups | Wekelijks; bewaar de laatste vier, met een herinnering na downloaden (#19). Herinnering na 7 dagen, gerekend vanaf de bevestigde externe kopie (vinkje, `verify_backup` `confirmed`, #24). Alleen downloaden, daarna naar de laptop of USB-stick; geen clouddienst (#25). Delen via het deelmenu mislukte op de OnePlus (#30). Een ouder bestand controleren kan vanaf het vergrendelscherm, zonder logregel |
| UI | Groene kopregel met varen, lint onderaan (Dossier, SOEP, Medicatie, Meer), hoofdscherm geheel groen; logo, varen en randen van de gebruiker |
| Teksten | Los van de code in `app/js/i18n/nl.js`; geen namen, ook geen verzonnen, in de repository |
| Instellingen | Versleuteld in de kluis (kind `settings`), vaste lijst met grenzen; vóór ontgrendelen niets opgeslagen |
| Auditlog | Alleen ontgrendelingen, geen regel bij vergrendelen; inzien onder Meer → Gegevens → Logboek en per dossier onder Dossier log; het inzien zelf wordt niet gelogd |
| Realistisch log | 0–10 regels per dag (≈ 18.000 in 5 jaar); gemeten bij 20.000 en 100.000 regels |
| PBKDF2 | Grens 600.000–10.000.000; standaard 2.000.000 sinds 0.4.0, met KDF-upgrade van oudere wraps bij ontgrendelen met het wachtwoord |
| Vergrendelen | Na inactiviteit (1–15 min, standaard 3) en na wisselen van app met wachttijd (0–15 min, standaard 5), alleen ontgrendeld zonder lopende handeling. Direct bij een handeling, de herstelsleutel, het nieuwe wachtwoord na herstel en het stopscherm. Terugkomen telt als activiteit |
| Werkstand | Scherm en id's versleuteld in `meta.work_state` (formaat §5.4), zonder logregel en buiten de back-up. Terug binnen 8 uur, alleen met het wachtwoord, met eerst een regel `view`. Nooit formuliervelden, wachtwoord of herstelsleutel |
| Issues | Formulieren voor fout, wens en schermpunt; Claude stelt issues voor en maakt ze aan na toestemming (`CLAUDE.md` §1, §7) |
| Documenten buiten de repository | Lokaal op de laptop (geen clouddienst, #25), aangeleverd door Claude; agenda *App onderhoud* in Google Calendar |
| Referentiemodel | *Referentiemodel-ready*: besluit per raakpunt in het plan van de taak. Fair use, licenties en de KNMP Kennisbank: `CLAUDE.md` §4. Voorschrijver getoetst in #52 |
| Echte dossiers | Pas na de voorwaarde in het plan fase 1 §7 en [vóór echte dossiers](compliance/voor-echte-dossiers.md). Onderbreken tijdens schrijven of terugzetten, schade bij de volledige controle en "niet leesbaar" gelden als gedekt door de tests (besluit 2026-11-26) |
| Werkwijze | Leerdoel en reflectie (`CLAUDE.md` §8); verwachtingen van de gebruiker vóór het plan van een nieuwe fase of gebruikersroute (§4); faseafsluiting aan het eind van elke fase (besluit 2026-12-13, na de herbeoordeling door de auditor) |

## Werkwijze in de cloudsessie

De afspraken staan in `CLAUDE.md`. Wat daar niet staat:
- Een cloudsessie pusht naar een topic-branch; per taak één PR. Na de
  squash merge begint Claude opnieuw vanaf `main`.
- Een melding van een hook ("uncommitted changes") is geen akkoord om te
  committen.
- Browsercontrole: `node tests/run_browser.mjs`, of de repository serveren
  met `python3 -m http.server` en `/app/` of `/tests/browser.html` openen in
  een wegwerpprofiel. In de cloudsessie ook met de voorgeïnstalleerde
  Chromium (Playwright); die stuurscripts staan niet in de repository.
- Proeflijst en ontwerpcanvas zijn privé-artifacts; Claude vindt ze op naam.
  De uitkomsten van een proef leest Claude zelf terug (`proeven/<versie>/stappen`
  in de database van de lijst).
- Netwerk van de cloudomgeving: naast de gewone bronnen ook het
  referentiemodel, het CBG en de open data van de Wettenbank
  (`zoekservice.overheid.nl`, `repository.officiele-overheidspublicaties.nl`).
  wetten.overheid.nl zelf weigert automatische bezoekers.

## Code in het kort

| Pad | Wat |
|---|---|
| `app/index.html`, `app/js/app.js`, `app/js/dom.js`, `app/css/app.css` | Schermen (alleen tekenen), logo en iconen als SVG-symbolen in `index.html`, DOM zonder `innerHTML` |
| `app/js/controller.js` | Toestand van de app zonder DOM: opstarten, onboarding, ontgrendelen (met KDF-upgrade), herstel, wachtwoord, instellingen, controle, logboek, metingen, vergrendelen, werkstand, alles wissen, stoppen bij een afwijking |
| `app/js/benchmark.js` | Metingen op een nep-opslag in het geheugen (wegwerpsleutels, niets opgeslagen) |
| `app/js/settings.js`, `app/js/i18n.js`, `app/js/i18n/nl.js` | Vaste lijst instellingen; teksten met vaste sleutels |
| `app/img/` | Randen (SVG) en varen (PNG) van de gebruiker |
| `app/sw.js` | Service worker; blok tussen `BEGIN RELEASE` en `EINDE RELEASE` alleen via `tools/release.py`. Serveert de goedgekeurde versie (cache `dahis-akkoord`) |
| `app/js/crypto.js` | Bouwstenen formaat 1 (Web Crypto) |
| `app/js/fields.js` | Gedeelde invoerregels en foutcodes |
| `app/js/io.js` | IndexedDB-verzoek en database wissen; een gekozen bestand inlezen na de controle van de grootte |
| `app/js/patient.js`, `prescriber.js`, `dossier.js`, `medication.js`, `patientstore.js` | Velden en regels per gegeven (op `fields.js`); `patientstore.js` met het register `PATIENT_DATA` |
| `app/js/naslag.js`, `app/naslag/` | De enige ingang voor naslag: meegeleverde NHG-tabellen (4, 25, 42, 54, 55) en wetlijsten, één bestand per tabelversie, bevroren met een SHA-256-test; `NaslagStore` voor IndexedDB `dahis-naslag` |
| `app/js/icpc.js`, `app/js/medicines.js`, `app/js/wetlijsten.js` | ICPC-lezer (de tabel laadt de gebruiker zelf in); naslag geneesmiddelen uit het CBG-bestand; vergelijken met de wetlijsten |
| `app/js/screens.js` | Register van de werkschermen en de laadschermen |
| `app/js/vault.js` | Bewerkingen op de opslag als voorbereide transacties; termijn van de volledige controle; logboek; back-up maken, controleren en terugzetten, lezer per formaatnummer |
| `app/js/store.js` | IndexedDB (`IdbBackend`, `durability: 'strict'`), `WriteQueue`, Web Lock, opslagstatus |
| `tools/` | `release.py`, `iconen.py`, `privacy_check.py`, `ci_selectie.py`, `naslag_icpc.py`, `codex_review.py` |
| `tests/` | Node `*.test.mjs`, Python `test_*.py`, browsertests (`browser.html`, `run_browser.mjs`); vectoren en testbestanden formaat 1 in `tests/fixtures/`, **bevroren** met een SHA-256-test |
| `.github/workflows/` | `controle.yml` (verplichte controles), `pages.yml` (publiceren bij een versietag), Codex-reviewworkflow |

## Volgende stap

1. **Tweede refactorstap** (vóór F3), volgens het
   [plan schermtoestand en naslag](plans/2026-12-14-refactor-schermtoestand-naslag.md)
   (akkoord 2026-12-14), in twee PR's:
   - **S, de schermtoestand op één plek** (D4): een register van de
     schermen die hun inhoud zelf inlezen. Een nieuw laadscherm raakt dan
     drie plekken in plaats van zestien. Ook een controle op verwijzingen
     naar reviews in de code. Uit *Vervolg* in het
     [plan invoerregels](plans/2026-12-13-invoerregels.md) gaan punt 1, 2, 8
     en 9 mee voor dat gebied. Geen release; Claude test S zelf in de app.
   - **N, de naslag op één plek** (B1, 2026-12-14): de NHG-tabellen 4, 25,
     42, 54 en 55 en de wetlijsten als meegeleverde tabelbestanden in
     `app/naslag/`, toegang via één module `naslag`, en de ICPC naar
     `dahis-naslag` (#97, punt 6 van *Vervolg*). Daarna één release, 0.9.3.

   De rest staat in issues: #104 (`tools/dubbel.py`), #105 (canvas), #106
   (commentaar elders). Punt 5 (geschiedenis) is gedaan.

   S is gebouwd en door Claude in de app getest. De weergave naar
   `app/js/screens/` (S4) is uitgesteld (B3). Ze wordt de volgende
   refactorstap, samen met #104, #106, het opdelen van `app.js` en
   `controller.js` en testnamen zonder review-ID's; zie *Volgende
   refactorstap* in het plan. Het moment wordt nog besloten.
2. **F3** medicatieoverzicht en afspraken (#54), met de datumfout bij de
   ingangsdatum (I8). Vóór het plan vraagt Claude de gebruiker de
   verwachtingen per gebruikersroute (`CLAUDE.md` §4), bijvoorbeeld welke
   afspraak zichtbaar is vóór, op en na de ingangsdatum van een opvolger.
   Eerst op het canvas.
3. Daarna F4 (recept afdrukken en herhalen), F5 (proef met een apotheker; U10
   door de gebruiker), F5b **faseafsluiting fase 3**
   ([faseafsluiting](faseafsluiting.md)) en F6 afronden (0.10.0,
   `Closes #54`).

Grenzen blijven: geen medicatiebewaking, interactiecontrole of doseeradvies
(MDR, `CLAUDE.md` §1); een hoeveelheid uit dosering × duur mag als voorzet.
De afdrukvoorbeelden van het recept (V5) staan op het canvas onder
Voorstellen.

Terugkerend en buiten fase 3:
- Jaarlijks (Claude, op verzoek): de wetlijsten in `app/js/wetlijsten.js`
  nalopen tegen de geldende Opiumwet, het Opiumwetbesluit en de Regeling
  Geneesmiddelenwet; bij een wijziging `LISTS_VERSION` ophogen.
- De gebruiker: eerste hersteltest volgens de
  [herstelprocedure](compliance/herstelprocedure.md) §6 (januari 2027 of
  eerder; in de agenda), en de aanvulling op het DPIA-besluit voor #25
  (concept buiten de repository) invullen en ondertekenen.

Open issues (2026-12-13): #18 (biometrie, later), #30 (delen via het
deelmenu), #33 (Recente apps, restrisico geaccepteerd), #54 (fase 3), #73
(alle patiënten sorteren), #77 (tekengrootte), #92 (dosering met NHG-Tabel
25, na fase 3), #93 (hele verpakkingen, na fase 3), #97 (ICPC naar
`dahis-naslag`, in de tweede refactorstap), #104 (`tools/dubbel.py`), #105 (canvas: kop, lint en randen
één keer), #106 (commentaar buiten de schermtoestand).

Ontwerpcanvas: op Productie staan alle schermen, met in de titel de versie
waarin ze voor het laatst veranderden. Ze zijn met een hulpscript uit de app
gehaald (wegwerpprofiel, verzonnen gegevens; buiten de repository). Kop en
lint staan nog in elk scherm apart (#105).

## Openstaande beslissingen

Geen. De versienummers zijn besloten (2026-12-14): tweede refactorstap
0.9.3 (S en N samen), F3 0.9.4, F4 0.9.5, F5b 0.9.6, F6 0.10.0.

## Lessen

Bij elke faseafsluiting komen hier de drie tot vijf belangrijkste lessen
bij ([faseafsluiting](faseafsluiting.md), stap 4).

**Herbeoordeling door de auditor (2026-12-13, vóór de tweede refactorstap)**
- Een refactor meten we aan wat er later eenvoudiger wordt, niet aan het
  aantal regels: `app.js` werd na de eerste refactorstap groter.
- Een afspraak zonder controle wordt niet betrouwbaar nageleefd: er stonden
  nog 177 verwijzingen naar issues en reviews in `app/js`.
- Verwachtingen die alleen uit het plan van Claude komen, toetsen niets
  onafhankelijk. Proefstap t8 van 0.9.2 was niet uit te voeren, omdat hij
  niet in het echte scherm was geprobeerd. Daarom stelt de gebruiker nu
  vooraf de verwachtingen op, en voert Claude proefstappen eerst zelf uit.

## Een nieuwe chat starten

Voorbeeld van een eerste bericht:

> Lees `CLAUDE.md` en `docs/overdracht.md`. Ga verder met de volgende stap.

Bij een proef: "Lees de uitkomst van proef X.Y.Z op de *Dahis proeflijst*
terug en stel issues voor bij een afwijking."
