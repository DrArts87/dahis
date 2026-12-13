# Overdracht: stand van zaken

Bijgewerkt: 2026-12-13, na fase 2 (E0–E6, formaat 1 vastgesteld), #25
(0.8.3) en fix 0.8.4 (#87, #81; uitgebracht als `v0.8.4`, proef in orde),
het [plan fase 3](plans/2026-12-12-fase-3-medicatie.md) (bron van
geneesmiddelen in #95, het hele plan in PR #94), taak F0
([toets recepteisen](compliance/recept-eisen.md), K1–K7) en taak F1
([naslag geneesmiddelen](plans/2026-12-13-f1-naslag-geneesmiddelen.md),
0.9.0; uitgebracht als `v0.9.0`, proef in orde) en taak F2
([gegevensmodel medicatie](plans/2026-12-13-f2-gegevensmodel.md), 0.9.1;
uitgebracht als `v0.9.1`, proef in orde) en de refactorstap
([dubbele code samenvoegen](plans/2026-12-13-invoerregels.md), #101, 0.9.2;
PR #102 gemerged, uitgebracht als `v0.9.2`, proef op de telefoon nog te doen).
Volgende stap: de uitkomst van proef 0.9.2 teruglezen en daarna het plan
voor de **tweede refactorstap** (vóór F3, zie *Volgende stap*). Daarna taak
**F3** van fase 3 (medicatieoverzicht en afspraken, #54). Dit document is het
startpunt voor een nieuwe chat of sessie. Houd het bij aan het eind van elke
taak.

## Waar staan we

Fase 1 (fundament, alpha met **alleen testgegevens**). Afgerond:

| PR | Inhoud |
|---|---|
| #1, #2 | Projectinrichting, werkafspraken, branchbescherming |
| #3, #4 | Projectplan en plan fase 1; origin `drarts87.github.io/dahis/` zonder andere Pages-sites |
| #5, #7 | `docs/formaat.md` (formaat 1, **concept**) na vier reviewrondes; CI-uitbreiding en pre-commit-hook (taak 8) |
| #6 | App-shell: manifest, service worker met handmatige updates en hashcontrole, strikte CSP met trusted types, iconen (taak 2) |
| #8 | `app/js/crypto.js` en `app/js/vault.js` met tests en testvectoren (taak 3) |
| #9 | `app/js/store.js`: IndexedDB, schrijfwachtrij, Web Lock; audit A1 (deels), A2, A4 (taak 4) |
| #10 | UI-opbouw en voorbeeldschermen; schermen voor inrichten, ontgrendelen, vergrendelen, herstel, wachtwoord wijzigen, alles wissen en afwijking; instellingen in de kluis; teksten in `i18n/nl.js`; logo, varen en randen van de gebruiker; logo als app-icoon (taak 5); review P1, P2 verwerkt |
| #11 | `pages.yml`: publiceren van `app/` op GitHub Pages bij een versietag; releaseprocedure in `docs/release.md` (taak 9) |
| #12 | Logboek onder Meer, controle zichtbaar met duur, meting van de controles bij een groot nep-logboek, tests op een gemanipuleerd log; PBKDF2-metingen in formaat §2.4 (taak 6). Daarbij de review van PR #12 en van de hele codebase: geblokkeerd wissen wacht met het slot vast, de back-upschrijver controleert de grens van 256 MiB, en een update wordt alleen actief na Bijwerken (ook als Chrome de worker zelf activeert); versie 0.2.0 |
| #13 | Metingen van de controles op de OnePlus in formaat §9.4; termijn van 7 dagen bevestigd |
| #14 | Taak 7: back-up maken (export, direct gecontroleerd tegen de export, dan `verify_backup` `equal` en `last_backup_at`), delen of downloaden, ouder bestand controleren vanaf het vergrendelscherm (zonder logregel), terugzetten op een lege opslag met wachtwoord of herstelsleutel, herinnering na 7 dagen, lezer per formaatnummer, testbestand formaat 1, meting grote back-up; base64 zonder geheugenpiek; audit A3 verwerkt; versie 0.3.0. Release `v0.3.0` (codehash `da223701…`) |
| #15 | Werkafspraak: na elke merge die `app/` wijzigt de releasetekst met codehash en het verzoek om een release |
| #16 | Proef op de OnePlus met 0.3.0 (plan taak 7); herstelronde 0.3.1: alleen downloaden (delen vergrendelde de app), duidelijke bestandskeuze, grens van 256 MiB vastgesteld. Release `v0.3.1` |
| #17 | Taak 10: acceptatietest op de OnePlus met versie 0.3.1, checklist A–K alle in orde (onder meer terugzetten met de herstelsleutel en een nieuw wachtwoord, van telefoon naar pc, testbestand via beide routes, geen leesbare testwaarde); punten die de tests dekken en afwijkingen van plan fase 1 §7 vastgelegd. Fase 1 **alpha geaccepteerd** |
| #20 | Vervolgplan na fase 1 (stap A–E, besluiten 2026-11-26); stap A: formulieren voor issues (fout, wens, schermpunt), PR-sjabloon, werkafspraken voor issues in `CLAUDE.md` §1, §4 en §7. Issues #18 (biometrie) en #19 (back-ups opruimen) aangemaakt |
| #21 | Stap B: browsertests (`tests/browser.html`, 16 tests op echte IndexedDB) in CI met de Chrome van de runner en `tests/run_browser.mjs` (alleen Node-standaardmodules); ook lokaal te draaien |
| #22 | Stap C: compliance-toets. `nen7510.md` met bewijs per maatregel; nieuw: DPIA (concept), MDR-toets, herstelprocedure, *vóór echte dossiers*; `avg.md` met verwerkers (OneDrive privé, restrisico geaccepteerd) en incidentenregister met patiëntnummers; projectplan fase 0 en 1 afgevinkt. Sjablonen voor OneDrive (Word, Excel) buiten de repository aangeleverd. Daarna door de gebruiker: sjablonen ingevuld, DPIA-besluit ondertekend, incidentenregister, checklist apparaten, tweestapsverificatie, herstelsleutel opgeborgen; agenda *App onderhoud* met drie terugkerende afspraken |
| #23 | Stap D1 ([plan](plans/2026-11-26-d1-vergrendelen.md)), versie 0.4.0: instelling *Vergrendelen na wisselen van app* (0–15 min, standaard 5) alleen ontgrendeld zonder handeling, anders direct; terugkomen telt als activiteit; logica in de controller (`hidden`, `visible`, `pageClosed`, `idleTick`). PBKDF2-standaard 2.000.000 met KDF-upgrade bij ontgrendelen in dezelfde transactie als `unlock` (`unlockTx`, formaat §12.2 stap 6). Werkstand (`state.work`, `NullWorkStore`, opslag hooguit 1 s). Delen terug naast Downloaden (alleen met wachttijd > 0 en een deelbaar bestand; proef op de OnePlus). Herinnering om op te ruimen na downloaden of delen (#19). Review van de auditor verwerkt: geen wachttijd op *Wachtwoord wijzigen*, geheime velden gewist bij verbergen en nooit in een gewoon tekstveld (`dom.js`), waarschuwing bij een niet opgeslagen back-up, melding over de nieuwe wachttijd; issues #24 (bevestigde externe kopie) en #25 (cloud en art. 28). `nen7510.md` (Sessies ◐ tot de proef), `dpia.md` (besluit ondertekend), `voor-echte-dossiers.md`, `avg.md`, `SECURITY.md` bijgewerkt |
| #28 | Tests sneller ([plan](plans/2026-11-26-tests-sneller.md), #26), versie 0.4.1: optie `iterations` in `vault.js` en `deps.kdfIterations`/`deps.workStoreMs` in de controller (de app gebruikt altijd de standaard); testhulp `tests/helpers/kluis.mjs` (600.000 rondes); voorbereide testkluis in de controllertests; twee dubbele tests samengevoegd; Node-tests van ongeveer 57 naar 15 s. CI: job *Selectie* (`tools/ci_selectie.py`) slaat bij een PR met alleen documentatie de Node- en browsertests over. `CLAUDE.md` §2: wat je tussendoor draait. Issue #27 (UI-browsertest) aangemaakt |
| #31 | Fix 0.4.2 na de proef van D1 op de OnePlus (0.4.0: stap 1, 3–7 en 9 in orde; stap 2 melding gemist, verklaarbaar; stap 8 delen mislukt; stap 10 Recente apps toont gegevens): knop Delen verwijderd (alleen downloaden, issue #30); de app dekt de inhoud af bij verbergen (`body.covered`), de proef van 0.4.2 toonde dat het voorbeeld in Recente apps ook dan gegevens laat zien: restrisico geaccepteerd (#37, #33). *Sessies* in `nen7510.md` ☑ |
| #34 | Versie 0.4.3 (#32): kop en lint staan vast, alleen het middendeel scrolt; smalle donkergroene scrollbalk; scrollpositie blijft bij opnieuw tekenen (`collectScroll`/`restoreScroll` in `dom.js`). Proef op de OnePlus in orde |
| #35 | Versie 0.4.4 (#29, [plan](plans/2026-11-26-instellingen-knoppen.md)): instellingen met vaste keuzes en *Anders*, waarschuwing alleen bij *Direct*, *Opslag* naar *Meer → Gegevens*. Ontworpen op het ontwerpcanvas. Release gemaakt, proef in orde |
| #37 | Restrisico voorbeeld in Recente apps vastgelegd (`nen7510.md`, DPIA §6), issue #33; eerste PR met alleen documentatie (CI-selectie) |
| #39 | Stap D2 ([plan](plans/2026-11-26-d2-voorschrijver.md)), versie 0.5.0: record `prescriber` (formaat §6.3), `app/js/prescriber.js` met regels per veld, alle velden verplicht, praktijknaam "vrij gevestigd"; vaste stap na de eerste ontgrendeling (weergave `prescriber`), wijzigen onder Instellingen; tests en verzonnen testvoorschrijver. Waarschuwing bij "Direct" zonder deelmenu. Voorstellen op het canvas (Voorstellen, `#39`): Jouw gegevens, Voorschrijver, Instellingen, Inrichten 5 – Klaar |
| #45 | Fix 0.5.1 na de review van #39: geen `maxlength` meer op de velden van de voorschrijver (een geplakt te lang BIG-nummer werd ingekort en goedgekeurd); voorschrijver en instellingen pas na `alive(gen)` in de toestand (`readPrescriber`/`readSettings`). Proef D2 op de OnePlus (0.5.0) in orde. Issues #40–#44 aangemaakt |
| #47 | Versie 0.5.2: handtekening van de voorschrijver (record `signature`, formaat §6.3; `app/js/signature.js`; tekenen of afbeelding, wit transparant, verplicht in de vaste stap, samen met de gegevens in één transactie via `putRecordsTx`; tonen op canvas zonder ruimere CSP) en stapnummers uit één lijst (#40). Ontworpen op het canvas. 0.5.1 is niet apart uitgebracht. Proef op de OnePlus in orde; opslaan zonder handtekening tijdens de onboarding in de cloudsessie gecontroleerd |
| #49 | Uitkomst proef 0.5.2 vastgelegd; werkwijze na de merge (#48): eerst releasetekst en teststappen, daarna het canvas (`CLAUDE.md` §3, [ontwerpcanvas](ui/ontwerpcanvas.md) stap 5) |
| #50 | [Plan fase 2](plans/2026-11-26-fase-2-patientenbestand.md) (stap E): taken E0–E6 en de besluiten over velden, relatie, BSN (waarschuwen), patiëntnummer `DH000001`, inzage loggen, vernietigen en allergieën; *referentiemodel-ready* (NHG HIS-Referentiemodel), fair use, KNMP Kennisbank als kennisbron (`CLAUDE.md` §4); issues #52–#55 |
| #51 | Versie 0.5.3, stap E0 van het [plan fase 2](plans/2026-11-26-fase-2-patientenbestand.md): de banner over een nieuwe versie is leesbaar op de groene schermen (eigen tekstkleur, vaste kleuren op `.shell.green`; #41) en het icoon *Snelheid meten* (`i-gauge`) staat in het midden en is even groot als de andere iconen (#42). Nog niet uitgebracht: de gebruiker wacht met de release en de proef op de OnePlus tot een grotere wijziging |
| #57 | Reviewformaat voor Codex in `AGENTS.md` (vaste ID's R1, R2, … per PR, prioriteit P1–P3, aparte blokken voor herreview en compliance); PR-sjabloon met *Voor de review* (focus, buiten de review, besloten, basis); reacties van Claude per ID (`CLAUDE.md` §6); alles wat Claude of Codex op GitHub schrijft, begint met de naam van de AI-agent |
| #56 | E1, versie 0.6.0 ([plan](plans/2026-11-28-e1-patient.md)): gegevensmodel patiënt (`app/js/patient.js`, records `patient` en `patient_counter`, formaat §6.3), R1 optie B en R2 zonder afwijking van het NHG; uitgifte van patiëntnummers met tellerhistorie, vangnet en logboek (twee reviewrondes van Codex); niet uitgebracht. Vervolgissue #58 |
| #59 | E2, versie 0.6.1 ([plan](plans/2026-11-28-e2-patientenlijst.md)): lijst, zoeken (alleen in het geheugen), nieuwe patiënt met controle op BSN en meerling (vlag `multiple_birth`, R3), patiënt openen met `view` in het logboek en wijzigen; galago bij lege lijsten (#46); patiëntnummer sneller (#58, besluit B1); Meer → Snelheid meten → Patiënten. Eerste release van fase 2 (met 0.5.3 en 0.6.0); twee reviewrondes van Codex (R1 bewaarde velden bij wijzigen, R2 bevestigen alleen bij een actieve waarschuwing). Uitgebracht als `v0.6.1`; proef op de OnePlus in orde, behalve zoeken (#62) |
| #63 | Fix 0.6.2 (#62): cursor blijft op zijn plek bij opnieuw tekenen (`collectCaret`/`restoreCaret` in `dom.js`); getypte letters in het zoekveld kwamen in omgekeerde volgorde |
| #64 | E2b gestopt ([post-mortem](plans/2026-11-28-e2b-ui-browsertest.md), #27 *not planned*); [plan E3](plans/2026-11-28-e3-dossier.md) (overgevoeligheden, episodes met ICPC uit NHG-Tabel 24, corrigeren, vernietigen; één PR, 0.7.0) |
| #65 | E3, versie 0.7.0 ([plan](plans/2026-11-28-e3-dossier.md)): dossier per patiënt met overgevoeligheden (`med_hypersensitivity`, `other_hypersensitivity`) en episodes (`episode`, ICPC verplicht, titel en tabelversie mee), wijzigen, corrigeren (`correction`), afsluiten, heropenen (episode), dossier vernietigen (`destroyRecordsTx`, teller blijft); ICPC-tabel als naslag die de gebruiker zelf inlaadt (`app/js/naslag.js`, `localStorage`, buiten kluis en back-up; `CLAUDE.md` §4 *Inzage alleen onder fair use*); kop van patiëntschermen met schermtitel en geslacht · naam · geboortedatum · nummer. Ontworpen op het canvas |
| #71 | Fix 0.7.1 na de proef van 0.7.0 (uitkomst in [plan E3](plans/2026-11-28-e3-dossier.md)): het vergrendelscherm zoekt zelf naar een nieuwe versie (#67), ruimte tussen *Nieuwe patiënt* en het zoekvak (#68), tandwiel als icoon voor *Instellingen* (#69), *Bron* ook bij een overige overgevoeligheid (#70). Proeven gaan voortaan via de *Dahis proeflijst* (#66). Niet uitgebracht; de proefpunten schuiven door naar 0.7.2 |
| #74 | E4, E5 en #72, versie 0.7.2 ([plan E4 en E5](plans/2026-11-29-e4-overzicht.md), [deelplan navigatie](plans/2026-11-29-navigatie.md)): lint *Dossier*, *SOEP*, *Recept*, *Meer* (vervaagd zonder geopende patiënt); kop met vaste hoogte, terug-icoon en loepje rechtsboven; zoekscherm met laatst geopende patiënten (uit de regels `view`, alleen in het geheugen); *Meer* met Acties (Vergrendelen, Patiënten), Instellingen (Algemeen, Gegevens) en Ondersteuning; *Gegevens* met back-up controleren (#43, zonder logregel) en DANGER ZONE; dossieroverzicht volledig of samenvatting met afdrukken of PDF (eerst melding en regel `print`); *Dossier log* per patiënt; bewaartermijn; toetsen #52 en #53 in `docs/compliance/` |
| #78 | E5b, versie 0.8.0 ([plan E5b](plans/2026-11-29-e5b-gaten.md)): *Eerdere versies* bij elk gegeven en bij de persoonsgegevens, met de soort wijziging en wat er anders is, zonder logregel (#75); terug waar je was na ontgrendelen binnen 8 uur (werkstand versleuteld in `meta.work_state`, formaat §5.4; eerst een nieuwe regel `view`; anders het zoekscherm, dat nu het startpunt is; #76); vinkje *Het bestand staat op de afgesproken plek* na downloaden (`verify_backup` `confirmed`, `backup_confirmed_at`, formaat §11.3 stap 6; herinnering telt vanaf de bevestiging; #24). Ontworpen op het canvas |
| #80 | E6a, versie 0.8.1 ([plan E6](plans/2026-12-09-e6-keten-formaat.md)): *Dossier log* en *Logboek* volgen dezelfde vaste regel als *Eerdere versies* (één toestand, één ingang via de open-functie, één uitgang; `showScreen` weigert deze schermen en laat hun inhoud los bij verlaten). Lost op: na loepje → *Terug* bleven beide op "Bezig" staan; bij een leesfout terug naar het dossier of Gegevens met de melding. Routetest over alle routes (#79) |
| #82 | E6b: [reviewgids](reviews/2026-12-keten.md) voor de review van de keten en invulkader C1–C5 voor #25 in `avg.md`. Review op #83: *eerst oplossen* (R1–R3, NEN-tabel) |
| #84 | E6c, versie 0.8.2 (review keten #83): `patient_id` in elke logregel over een patiënt of dossiergegeven, ook na vernietigen (R3, formaat §8.2; oude regels zonder het veld blijven geldig); een bekend kind met een hoger `schema` wordt niet gelezen en de app blijft vergrendeld met de melding *eerst bijwerken* (R1, formaat §14, `V.RECORD_SCHEMAS`); de back-upherinnering gaat uit van de laatste `verify_backup` `confirmed` na de laatste `import` (R2, `V.lastConfirmedBackup`); bewaarbeleid van het log in `avg.md` (N10); NEN-tabel bijgewerkt (2024, N13, N14). Review PR #84: alle records en de teller worden vóór de regel `unlock` gelezen, het logboek erna (R4, R5) |
| #85 | Uitkomst proef 0.8.0 en 0.8.2 (in orde); #24 op ☑ |
| #86 | E6d ([plan E6](plans/2026-12-09-e6-keten-formaat.md)): formaat 1 **vastgesteld** (2026-12-12, `e006744`, app 0.8.2). Testbestand fase 2 (`tests/maak_testbestand.mjs`: voorschrijver, patiënten, dossiergegevens, correctie, vernietigd dossier, bevestigde back-up) naast het testbestand van fase 1 (hernoemd naar `testbestand-formaat-1-fase-1.json`); beide en `vectoren.json` bevroren met een SHA-256-test; terugzetten van beide in Node en Chrome. NEN-toets N7, N13, N14 en de aanvullende proef (h1–h4) in orde. Eindoordeel auditor: technisch akkoord voor echte dossiers; R1 (P3) is #87 |
| #88 | Ketenreview afgevinkt na het eindoordeel van de auditor: **E6 en fase 2 afgerond**; #83 gesloten |
| #89 | Versie 0.8.3 (#25): back-ups en compliance-documenten alleen op eigen apparaten (telefoon, laptopmap zonder synchronisatie, USB-stick); geen OneDrive meer, ook niet voor de registers. App-teksten bij de back-up aangepast; C1–C5 in `avg.md`; DPIA, NEN 7510, herstelprocedure en *vóór echte dossiers* bijgewerkt. Niet apart uitgebracht |
| #96 | Toets recepteisen ([plan F0](plans/2026-12-12-f0-recepteisen.md)): [`recept-eisen.md`](compliance/recept-eisen.md) met de geldende wetteksten (Gmw art. 1 pp en 61, Besluit Gmw art. 6, Regeling Gmw art. 6.11 met 23 stoffen, Opiumwetbesluit art. 3 en 8), checklists A en B en besluiten K1–K7; MDR-toets (voorschrijfmodule), #52 V6, projectplan §5 en §6, plan fase 3 bijgewerkt. Alleen documentatie |
| F1 | Naslag geneesmiddelen, versie 0.9.0 ([plan F1](plans/2026-12-13-f1-naslag-geneesmiddelen.md)): de app leest het CBG-bestand (`metadata.csv`) zelf en bewaart het in een eigen IndexedDB-database `dahis-naslag` (buiten de kluis en de back-up, besluit N1b); RVH weggelaten; sterkte uit de naam; kenmerken *Opiumwetrecept (art. 3)* en *Reden verplicht (art. 6.11)* uit `app/js/wetlijsten.js` (wettekst; O1–O6); kaart onder *Naslag*, zoeken op het tabblad *Medicatie* (voorheen *Recept*), meting onder *Snelheid meten*. Twee reviewrondes van Codex (R1–R5, besluit B1). Uitgebracht als `v0.9.0`; proef op de OnePlus in orde (openen 0,13 s, zoeken 4,6 ms) |
| F2 | Gegevensmodel medicatie, versie 0.9.1 ([plan F2](plans/2026-12-13-f2-gegevensmodel.md)), nog zonder scherm: `app/js/medication.js` met de kinds `med_agreement` en `dispense_request` (formaat §6.3, `RECORD_SCHEMAS`), regels per veld, product als momentopname (P1), dosering met eenheden uit NHG-Tabel 25 versie 12 (P5, restgroep `SK` stuk), reden uit NHG-Tabel 54 versie 5 (P6, P7), gebruiksvoorschrift als zin, hoeveelheid niet afgerond (V2), keten via `previous_id` met effectieve periode en toestand (P3, P4); *Dossier vernietigen* zoekt in de opslag zelf en wist elk kind met het `patient_id` (`storedPatientRecordIds`, R1, A2); bewaartermijn en dossierlog tellen de medicatie mee (A1). Uitgebracht als `v0.9.1`; proef in orde |
| F2b | Dubbele code samenvoegen, versie 0.9.2 ([plan invoerregels](plans/2026-12-13-invoerregels.md), #101, I1–I8): gedeelde invoerregels in `app/js/fields.js`, opslag en gekozen bestanden in `app/js/io.js`, register `PATIENT_DATA`, één opruiming bij vergrendelen, stoppen en wissen (`forgetUnlocked`), één navigatie (`navigate`, `go`, `goSub`), gedeelde schermonderdelen en afbeeldingen, grenzen in teksten uit constanten, gedeelde testgevallen Python/JavaScript; `tests/hergebruik.test.mjs` bewaakt tegen nieuwe kopieën. Nieuwe afspraak: *Hergebruik* in `CLAUDE.md` §2 en §4, en een refactorstap aan het eind van elke fase ([`docs/refactor.md`](refactor.md)). Review Codex (PR #102, R1, R2): de opruimtest met een vaste lijst vond twee fouten (*Alles wissen* liet back-up en werkstand staan; `halt()` hield een lopende ontgrendeling niet tegen), opgelost in `emptyUnlocked`/`forgetUnlocked`; `eachLatestRecord()` leest records één voor één. Nieuwe harde afspraak *Commentaar* in `CLAUDE.md` §2 (code legt het wat uit, commentaar het waarom; geen PR-nummers of review-ID's in code en testnamen). Uitgebracht als `v0.9.2`; proef nog te doen |
| #90 | Fix 0.8.4: `maak_testbestand.mjs` en `maak_vectoren.mjs` weigeren een bevroren bestand te overschrijven (`tests/helpers/bevroren.mjs`, #87); *Eerdere versies*, *Dossier log* en *Logboek* zetten scherm en inhoud in één `set()` bij openen, verlaten, herstel na ontgrendelen en `halt()` (#81, review R1, besluit B1); routetests toetsen de vaste regel bij iedere melding (`watchRule`). Uitgebracht als `v0.8.4` (met 0.8.3); proef op de OnePlus (7 stappen) in orde |

**Live**: Pages is ingericht; release `v0.9.2` (codehash
`a412efdaa3766242b560d953a401dc07638f3d814e5564776baac060deb52c9a`) staat op
`https://drarts87.github.io/dahis/` (controleer met `sw.js` op de site). De
proef van 0.9.2 (r1–r2, t1–t10) staat op de *Dahis proeflijst*; Claude leest
de uitkomsten zelf terug (`proeven/0.9.2` in de db van de lijst). Daarvoor
`v0.9.1` en `v0.9.0`, beide met de proef in orde.
Daarvoor `v0.7.2` met 0.6.2, 0.7.0 en 0.7.1 erin. De gebruiker heeft 0.7.2 op de OnePlus nagelopen
via de *Dahis proeflijst*: in orde (uitkomst in het
[plan E4 en E5](plans/2026-11-29-e4-overzicht.md)). Meting patiënten op de
OnePlus (0.6.1): 5.000 patiënten inlezen 0,59 s, nieuwe patiënt 0,10 s. Sinds 0.5.0
mogen de **eigen gegevens van de voorschrijver** in de app; verder **alleen
testgegevens**. Eerdere proeven (D1, 0.4.2) staan in de plannen; het voorbeeld
in Recente apps is een geaccepteerd restrisico (#33).

**Metingen op de OnePlus 13R**: PBKDF2 600.000 rondes 0,1 s, 10.000.000
rondes 1,4 s (versie 0.2.0). Controles (formaat §9.4): 20.000 regels
volledig 0,8 s, snel 0,04 s; 100.000 regels volledig 4,6 s, snel 0,14 s;
termijn van 7 dagen bevestigd. Grote back-up (versie 0.3.0): 253,3 MiB maken
2,6 s, openen 6,2 s. Alle grenzen in formaat §2.4 zijn vastgesteld.

Taakstatus volgens het [plan fase 1](plans/2026-11-25-fase-1-fundament.md) §5:
taak 1–10 klaar. De acceptatietest
([plan taak 10](plans/2026-11-26-taak-10-acceptatie.md)) is op 2026-11-26
met versie 0.3.1 uitgevoerd: alle stappen in orde. Fase 1 is **alpha
geaccepteerd**. Verder volgens het
[vervolgplan](plans/2026-11-26-vervolgplan.md): stap A–D2 en stap E (fase 2,
patiëntenbestand, E0–E6) zijn klaar; formaat 1 is vastgesteld. Nog steeds
**alleen testgegevens** (en de eigen gegevens van de voorschrijver) tot de
laatste punten van [vóór echte dossiers](compliance/voor-echte-dossiers.md)
rond zijn: de eerste hersteltest (januari 2027 of eerder) en, voor recepten,
de eisen aan een recept (fase 3). Nu: **fase 3**, volgens het
[plan fase 3](plans/2026-12-12-fase-3-medicatie.md).

## Belangrijkste documenten

- [`CLAUDE.md`](../CLAUDE.md): werkafspraken (goedkeuring, nooit-regels,
  workflows, issues). Gaat altijd voor.
- [Vervolgplan](plans/2026-11-26-vervolgplan.md): routekaart na fase 1
  (stap A–E) en de besluiten van 2026-11-26.
- [Projectplan](plans/2026-11-25-projectplan.md) en
  [plan fase 1](plans/2026-11-25-fase-1-fundament.md): besluiten, taken met
  testeisen, acceptatiecriteria, **voorwaarde voor echte dossiers**.
- [Plan fase 3](plans/2026-12-12-fase-3-medicatie.md): medicatie en
  recepten; besluiten M1–M12 en V1–V11, taken F0–F6, onderzoekspunten
  U1–U10. [Plan F1](plans/2026-12-13-f1-naslag-geneesmiddelen.md): naslag
  geneesmiddelen, besluiten N1–N4 en O1–O6. [Toets recepteisen](compliance/recept-eisen.md) (F0): wat er op
  een recept en een Opiumwetrecept moet, met bron en besluiten K1–K7.
- [`docs/formaat.md`](formaat.md): het versleutelings- en opslagformaat.
  Formaat 1 is **vastgesteld** (E6d, 2026-12-12); wijzigen alleen met een
  nieuw formaatnummer en migratie (§14).
- [Reviews](reviews/2026-11-25-reviews.md): bevindingen van de auditor en de
  afspraken daarover; A1–A4 verwerkt.
- [`docs/compliance/`](compliance/): AVG (verwerkers, bewaarbeleid
  back-ups, incidentenregister), NEN 7510 (maatregelen met bewijs,
  restrisico's van sessies), DPIA (concept), MDR-toets, herstelprocedure en
  [vóór echte dossiers](compliance/voor-echte-dossiers.md) (wat nog af moet,
  met eigenaar).
- [Ontwerpcanvas](ui/ontwerpcanvas.md): werkwijze om schermen samen te
  ontwerpen op het privé-canvas *Dahis – Schermen* (Productie, Voorstellen,
  Archief).
- [UI-opbouw](plans/2026-11-25-ui-opbouw.md) en
  [voorbeeldschermen](ui/voorbeelden.html): geraamte, stijl, logo, teksten,
  instellingen; [plan taak 5](plans/2026-11-25-taak-5-ontgrendelen.md),
  [plan taak 6](plans/2026-11-25-taak-6-auditlog.md),
  [plan taak 7](plans/2026-11-25-taak-7-backup.md),
  [plan taak 10](plans/2026-11-26-taak-10-acceptatie.md) (checklist).

## Besluiten in het kort

| Onderwerp | Besluit |
|---|---|
| Hosting | GitHub Pages op `drarts87.github.io/dahis/`; geen andere Pages-site op het account |
| Toestel | Android, Chrome; referentie OnePlus 13R |
| Techniek | Platte HTML/CSS/JS + Web Crypto; Python-stdlib voor hulpscripts; Node zonder npm voor tests |
| Enige uitzondering op dependencies | `cryptography` (Python), alleen voor de latere noodontsleutelaar |
| Updates | Nieuwe versie pas actief na eigen tik; `tools/release.py` zet hashes in `sw.js` |
| Publiceren | Alleen bij een versietag `vX.Y.Z` op `main` (release op GitHub), via `pages.yml`; zie [`docs/release.md`](release.md) |
| Formaat | Formaat 1, concept. Afwijking accepteren en forensisch bestand pas na de alpha |
| Back-ups | Wekelijks; bewaar de laatste vier, met een herinnering na downloaden (#19). Herinnering na 7 dagen. Alleen downloaden, daarna naar de laptop of USB-stick (geen clouddienst, #25): Delen via het deelmenu mislukte op de OnePlus (0.4.0), uitzoeken in #30. `last_backup_at` en `verify_backup` vóór het downloaden; daarna een vinkje voor de bevestigde externe kopie (`verify_backup` `confirmed`, `backup_confirmed_at`; 0.8.0, #24), waar de herinnering van uitgaat; een ouder bestand controleren vanaf het vergrendelscherm, zonder logregel |
| UI | Groene kopregel met varen, lint onderaan (Dossier, SOEP, Medicatie, Meer; #72, F1), hoofdscherm geheel groen; logo, varen en randen van de gebruiker, vormen ongewijzigd |
| Teksten | Los van de code in `app/js/i18n/nl.js`; geen namen, ook geen verzonnen, in de repository |
| Instellingen | Versleuteld in de kluis (kind `settings`), vaste lijst met grenzen; vóór ontgrendelen niets opgeslagen |
| Auditlog | Alleen ontgrendelingen, geen regel bij vergrendelen; inzien onder Meer → Gegevens → Logboek en per dossier onder Dossier log (0.7.2) (met technische regel voor debugging en forensisch onderzoek), het inzien zelf wordt niet gelogd |
| Realistisch log | 0–10 regels per dag (≈ 18.000 in 5 jaar); meten bij 20.000 en 100.000 regels |
| PBKDF2 | Grens 600.000–10.000.000 vastgesteld na meting; standaard 2.000.000 vanaf 0.4.0, met KDF-upgrade van oudere wraps bij ontgrendelen met het wachtwoord (besluit 2026-11-26) |
| Vergrendelen | Na inactiviteit (1–15 min, standaard 3) en na wisselen van app met wachttijd (0–15 min, standaard 5), alleen ontgrendeld zonder lopende handeling; bij een handeling, de herstelsleutel, het nieuwe wachtwoord na herstel en het stopscherm direct; terugkomen telt als activiteit (besluit 2026-11-26) |
| Werkstand | Scherm en aangemerkte formuliervelden in `state.work` van de controller. Vanaf 0.8.0 (#76) bewaart `VaultWorkStore` bij vergrendelen scherm en id's versleuteld in `meta.work_state` (formaat §5.4), zonder logregel en buiten de back-up; terug binnen 8 uur, alleen met het wachtwoord, met eerst een regel `view`. Nooit formuliervelden, wachtwoord of herstelsleutel |
| Issues | Formulieren voor fout, wens en schermpunt; labels `bug`, `enhancement`, `ui`, `compliance`, `documentation`; elk plan loopt eerst de open issues na; Claude stelt issues voor en maakt ze aan na toestemming (`CLAUDE.md` §1, §4, §7). Geen aparte UI-ronde |
| Documenten buiten de repository | Lokaal op de laptop (geen clouddienst, #25), aangeleverd door Claude; agenda *App onderhoud* in Google Calendar; zie het vervolgplan |
| Referentiemodel | Vanaf fase 2 *referentiemodel-ready*: gebaseerd op het [NHG HIS-Referentiemodel](https://referentiemodel.nhg.org/inhoud/themas/publieksversie/published), niet volledig geïmplementeerd; besluit per raakpunt in het plan van de taak (*Referentiemodel nagelopen*, `CLAUDE.md` §4). Publieksversie, openbare NHG-Tabellen en G-Standaard als fair use voor eigen gebruik; bij commercieel aanbieden of gebruik door anderen eerst licenties bij NHG en Z-Index; MDR en andere wetgeving en normen blijven gelden. De gebruiker heeft toegang tot de KNMP Kennisbank (met Informatorium Medicamentorum): vraag ernaar bij kennis over geneesmiddelen (`CLAUDE.md` §4). Voorschrijver toetsen in #52 (besluiten 2026-11-27 en 2026-11-28) |
| Echte dossiers | Pas na de voorwaarde in het plan fase 1 §7 (back-up en herstel via beide routes op de OnePlus, tests bij onderbreking, controles, limieten gemeten, formaat vastgesteld). Onderbreken tijdens schrijven of terugzetten, schade bij de volledige controle en "niet leesbaar" gelden als gedekt door de tests (besluit 2026-11-26). Taak 10 sluit fase 1 af als **alpha geaccepteerd**; echte dossiers daarna pas na de review van de volledige keten, formaat 1 *vastgesteld* (eigen PR) en de compliance-toets. Eigen gegevens van de voorschrijver mogen na stap D2 (besluit 2026-11-26) |

## Werkwijze met Claude (cloudsessie)

1. **Plan eerst**: Claude presenteert per taak een plan in de chat en wacht
   op akkoord. Wijkt het werk af, dan stopt Claude en vraagt opnieuw.
   Elke terugkoppeling begint met een korte uitleg in gewone taal (ELI5),
   met de technische details daaronder (`CLAUDE.md` §6).
2. **Git apart vragen**: commit, push en PR alleen na expliciet akkoord. Een
   melding van een hook ("uncommitted changes") is geen akkoord.
3. **Branch**: per taak een topic-branch volgens `CLAUDE.md` §3
   (`feat/...`, `fix/...`, `docs/...`); een cloudsessie kan daar gewoon naar
   pushen. Per taak één PR; na de squash merge wordt de branch verwijderd en
   begint Claude opnieuw vanaf `main`.
4. **Mergen** doet de gebruiker (*Squash and merge*), na groene controles,
   *Verified* commits en de verplichte controle **JavaScript**. Daarna werkt
   Claude in twee berichten (`CLAUDE.md` §3, #48): eerst de releasetekst met
   codehash en de teststappen voor de proef, met het verzoek om de release;
   daarna pas het canvas (voorstellen naar Productie).
5. **Controles** vóór elke commit: zie `CLAUDE.md` §2. De pre-commit-hook
   werkt `app/sw.js` bij.
6. **Reviews**: de gebruiker legt formaat en code voor aan een externe
   auditor. De auditor geeft de feedback als comment in de pull request;
   Claude leest die daar (de comments van de PR), beoordeelt ze kritisch,
   stelt aanpassingen voor en verwerkt ze pas na akkoord van de gebruiker. Het formaat
   wijzigen vraagt altijd apart akkoord. De auditor (Codex) reviewt volgens
   [`AGENTS.md`](../AGENTS.md), met vaste ID's per PR; de PR-beschrijving
   heeft daarvoor *Voor de review* en Claude reageert per ID (`CLAUDE.md` §6).
7. **Browsercontrole**: de browsertests draaien in CI en lokaal met
   `node tests/run_browser.mjs`. Daarnaast in de cloudsessie met de
   voorgeïnstalleerde Chromium (Playwright) en een wegwerpprofiel, onder
   meer voor de hulpproeven (`?alleen=hulp`); die Playwright-scripts staan
   niet in de repository.
8. **Issues**: fouten, wensen en schermpunten als issue via de formulieren.
   Claude stelt issues voor die het tegenkomt maar niet direct oppakt, en
   maakt ze aan na toestemming. Een PR sluit issues met `Closes #n`
   (`CLAUDE.md` §7).
9. **Ontwerpen**: grotere UI-wijzigingen eerst op het ontwerpcanvas
   *Dahis – Schermen*; opmerkingen van de gebruiker op het canvas verwerkt
   Claude daar en beantwoordt ze in de draad. In een PR die de UI raakt,
   houdt Claude het voorstel gelijk aan de code; na de merge vervangt het
   voorstel het scherm op *Productie* ([werkwijze](ui/ontwerpcanvas.md)).

## Code in het kort

| Pad | Wat |
|---|---|
| `app/index.html`, `app/js/app.js`, `app/js/dom.js`, `app/css/app.css` | Schermen (alleen tekenen), logo en iconen als SVG-symbolen in `index.html`, DOM zonder `innerHTML` |
| `app/js/controller.js` | Toestand van de app zonder DOM: opstarten, onboarding, ontgrendelen (met KDF-upgrade), herstel, wachtwoord, instellingen, controle (met duur en soort bij een afwijking), logboek, metingen, vergrendelen (herladen) bij verbergen met wachttijd en bij inactiviteit, werkstand, alles wissen, stoppen bij een afwijking |
| `app/js/benchmark.js` | Meting van de controles en van grote back-ups op een nep-opslag in het geheugen (wegwerpsleutels, niets opgeslagen) |
| `app/js/settings.js`, `app/js/i18n.js`, `app/js/i18n/nl.js` | Vaste lijst instellingen; teksten met vaste sleutels |
| `app/img/` | Randen (SVG) en varen (PNG) van de gebruiker |
| `app/sw.js` | Service worker; blok tussen `BEGIN RELEASE` en `EINDE RELEASE` alleen via `tools/release.py`. Serveert de goedgekeurde versie (cache `dahis-akkoord`), ook als Chrome een nieuwere worker zelf heeft geactiveerd |
| `app/js/crypto.js` | Bouwstenen formaat 1 (Web Crypto) |
| `app/js/fields.js` | Gedeelde invoerregels: tekens, tekst, datum, verwijzing, getallen, veldtabellen (`checkSpec`), formulierwaarden (`formStart`, `mergeForm`); foutcodes die elke module naar eigen teksten vertaalt |
| `app/js/io.js` | IndexedDB-verzoek en database wissen; een gekozen bestand inlezen na de controle van de grootte |
| `app/js/patient.js`, `prescriber.js`, `dossier.js`, `medication.js`, `patientstore.js` | Velden en regels per gegeven (op `fields.js`); `patientstore.js` met het register `PATIENT_DATA` van alle gegevens bij een patiënt |
| `app/js/wetlijsten.js`, `app/js/medicines.js` | Wetlijsten (Opiumwet lijst I, tien van lijst II, art. 8 lid 2 onder a, 23 stoffen art. 6.11) en de naslag geneesmiddelen: CBG-bestand lezen, sterkte en kenmerken afleiden, zoeken, opslag in IndexedDB `dahis-naslag` (F1) |
| `app/js/vault.js` | Bewerkingen op een opslag in het geheugen; schrijfacties als voorbereide transacties. Bewaakt zelf de termijn van de volledige controle, de reservering en een nieuwe schrijfsleutel na een ongeldige reservering (`nextPrelude`). Logboek lezen met `readAuditPage`. Back-up: `exportTx`, `buildBackupFile`, `verifyExportedBackup`, `verifyBackupTx`, `checkBackupFile`, `restoreTx`; lezer per formaatnummer |
| `app/js/store.js` | IndexedDB (`IdbBackend`, schema v1, `durability: 'strict'`), `WriteQueue` (alle schrijfacties één voor één, met eerst wat de kluis nodig heeft; meldt een verschuldigde controle via `onCheck`), Web Lock (`openStorage`), opslagstatus |
| `tools/` | `release.py`, `iconen.py`, `privacy_check.py` |
| `tests/` | Node: `*.test.mjs` (o.a. `controller`, `settings`, `i18n`, `benchmark`, `sw` met nagebootste Cache-API); Python: `test_*.py`; vectoren in `tests/fixtures/vectoren.json` (`maak_vectoren.mjs` alleen bij een bewuste formaatwijziging); testbestanden formaat 1 in `tests/fixtures/testbestand-formaat-1-fase-1.json` en `testbestand-formaat-1.json` (fase 2, `maak_testbestand.mjs`); beide en `vectoren.json` bevroren met een SHA-256-test (E6d); `dom` (invoer bewaren en geheime velden wissen); browser: `browser.html` en `browser.mjs` (echte IndexedDB, 16 tests), in CI en lokaal via `run_browser.mjs` (Chrome zonder scherm, wegwerpprofiel, alleen Node-standaardmodules) |
| `.github/workflows/controle.yml` | Verplichte controles: Python 3.9 en 3.12, JavaScript, Browsertests (Chrome), privacy |
| `.github/workflows/pages.yml` | Publiceren van `app/` op Pages bij een versietag, na dezelfde controles en een controle van tag en versie |

## Volgende stap

**Fase 3: medicatie en recepten**
([plan fase 3](plans/2026-12-12-fase-3-medicatie.md),
[#54](https://github.com/DrArts87/dahis/issues/54)). Het plan is besloten
(M1–M12, V1–V11, grenzen; PR #94). Elke taak
F0–F6 krijgt een eigen plan en PR; pas bouwen na akkoord.

1. **F0, toets en besluiten**: klaar (2026-12-12,
   [toets recepteisen](compliance/recept-eisen.md)). Besluiten K1–K7: een
   apotheker beoordeelt in F5 of de afgedrukte handtekening volstaat (anders
   de lege regel); kenmerk *Opiumwetrecept (art. 3)* bij lijst I en tien
   stoffen van lijst II, niet uit te zetten; hoeveelheid in letters, maximum
   per etmaal en "Herhalingen: geen"; reden van voorschrijven altijd op
   het recept bij 23 stoffen en een Opiumwetrecept (anders standaard uit);
   herdruk "vervangt het recept van" met de herdrukdatum als datum van
   ondertekening; alle velden van de voorschrijver op het recept;
   waarschuwing (geen blokkade) bij een ontbrekend patiëntgegeven (K7).
2. **F1, naslag geneesmiddelen** (0.9.0): klaar, uitgebracht en getest
   ([plan F1](plans/2026-12-13-f1-naslag-geneesmiddelen.md)); de gebruiker
   laadt `metadata.csv` zelf in; besluiten N1–N4, O1–O6.
3. **F2, gegevensmodel** (0.9.1): klaar, uitgebracht en getest.
4. **F2b, dubbele code samenvoegen** (0.9.2, #101): klaar en uitgebracht
   (PR #102); proef op de telefoon nog te doen.
5. **Tweede refactorstap** (volgende taak, vóór F3), met een eigen plan in
   `docs/plans/` volgens [`docs/refactor.md`](refactor.md). Omvang uit het
   [plan invoerregels](plans/2026-12-13-invoerregels.md), *Vervolg* 1–9:
   1. `app.js` opsplitsen in schermmodules;
   2. `controller.js` opsplitsen per onderwerp;
   3. gedeelde testhulpen in `tests/helpers/`, en kritisch nagaan welke
      tests nodig zijn;
   4. `tools/dubbel.py` (zoekscripts voor dubbele en dode code);
   5. de PR-geschiedenis uit dit document naar een eigen document;
   6. ICPC naar `dahis-naslag` (#97);
   7. het ontwerpcanvas efficiënter: kop, lint en randen één keer opnemen;
   8. het advies van de auditor: per PR één samenhangend gebied, elke
      tussencommit los te testen (ook de `sw.js`-hashes), oud-tegen-nieuw
      als herhaalbare tests, gebeurtenissen in combinatie testen
      (bestandskiezer annuleren en naar de achtergrond, vergrendelen
      tijdens inlezen, `pageshow`), opslag en back-up bij onderbreking;
   9. commentaar opschonen volgens `CLAUDE.md` §2 *Commentaar*, met betere
      namen waar nodig (zoals `own()`).
   Het plan stelt ook de versienummers van F3 en verder opnieuw voor;
   misschien in meer dan één PR (advies auditor).
6. Daarna F3 overzicht en afspraken (met de datumfout bij de
   ingangsdatum, I8), F4 recept afdrukken en herhalen, F5 proef met
   een apotheker, F5b refactorstap ([`docs/refactor.md`](refactor.md))
   en F6 afronden (0.10.0, `Closes #54`).

Uit te zoeken door de gebruiker (plan, *Uit te zoeken*):
- vóór F5: U10 (een apotheker voor de proef).

Netwerk van de cloudomgeving: naast het referentiemodel en het CBG ook de
open data van de Wettenbank (`zoekservice.overheid.nl`,
`repository.officiele-overheidspublicaties.nl`); wetten.overheid.nl zelf
weigert automatische bezoekers.

Grenzen blijven: geen medicatiebewaking, interactiecontrole of doseeradvies
(MDR, `CLAUDE.md` §1); een hoeveelheid uit dosering × duur mag als voorzet.
Achtergrondkennis over geneesmiddelen vraagt Claude aan de gebruiker (KNMP
Kennisbank, `CLAUDE.md` §4). Nieuwe schermen eerst op het
[ontwerpcanvas](ui/ontwerpcanvas.md); de afdrukvoorbeelden van het recept
(V5: één middel, meerdere middelen, Opiumwet) staan daar op Voorstellen.

Jaarlijks (Claude, op verzoek van de gebruiker): de wetlijsten in
`app/js/wetlijsten.js` nalopen tegen de geldende Opiumwet, het
Opiumwetbesluit en de Regeling Geneesmiddelenwet (open data van de
Wettenbank); bij een wijziging `LISTS_VERSION` ophogen.

Daarnaast, buiten fase 3 (de gebruiker):
- eerste hersteltest volgens de [herstelprocedure](compliance/herstelprocedure.md)
  §6 (januari 2027 of eerder; in de agenda);
- de aanvulling op het DPIA-besluit voor #25 (concept buiten de repository)
  invullen en ondertekenen.

Open issues (2026-12-13):
[#18](https://github.com/DrArts87/dahis/issues/18) (biometrie, later),
[#30](https://github.com/DrArts87/dahis/issues/30) (delen via het deelmenu
mislukt; uitzoeken met de foutnaam),
[#33](https://github.com/DrArts87/dahis/issues/33) (voorbeeld in Recente
apps; restrisico geaccepteerd),
[#54](https://github.com/DrArts87/dahis/issues/54) (fase 3 volgens
Medicatieproces 9),
[#73](https://github.com/DrArts87/dahis/issues/73) (alle patiënten sorteren),
[#97](https://github.com/DrArts87/dahis/issues/97) (ICPC-tabel naar
`dahis-naslag`, in de tweede refactorstap),
[#77](https://github.com/DrArts87/dahis/issues/77) (tekengrootte),
[#92](https://github.com/DrArts87/dahis/issues/92) (dosering met NHG-Tabel
25, na fase 3) en
[#93](https://github.com/DrArts87/dahis/issues/93) (hoeveelheid afronden op
hele verpakkingen, na fase 3).

Ontwerpcanvas *Dahis – Schermen*: op Productie staan alle schermen, met
in de titel de versie waarin ze voor het laatst veranderden (meest 0.9.0;
*Over deze app* met de kaart Wetlijsten 0.9.2). Ze zijn met kop en lint uit
de app gehaald met een hulpscript (wegwerpprofiel, verzonnen gegevens;
buiten de repository); alleen de groene schermen (opstarten, vergrendeld,
al geopend) zijn nagebouwd en ongewijzigd sinds 0.4.4. Kop en lint staan
nog in elk scherm apart (punt 7 van de tweede refactorstap). De voorstellen van E3, #72 en E4 staan met hun opmerkingsdraden op
Archief. Op Voorstellen staan de afdrukvoorbeelden van het recept (fase 3,
V5; [werkwijze](ui/ontwerpcanvas.md)).

Browsercontrole: `node tests/run_browser.mjs` (Chrome via `CHROME`), of de
repository serveren met `python3 -m http.server` en `/app/` (de app) of
`/tests/browser.html` (IndexedDB-tests) openen in een wegwerpprofiel; in de
cloudsessie ook met Playwright (stuurscripts niet in de repository).

## Openstaande beslissingen

- De versienummers van de tweede refactorstap en van F3–F6 (voorstel in het
  plan van de tweede refactorstap).
- Of de tweede refactorstap één PR wordt of meerdere (per gebied).

## Een nieuwe chat starten

Voorbeeld van een eerste bericht voor de tweede refactorstap:

> Lees `CLAUDE.md` en `docs/overdracht.md`. Lees de uitkomst van proef 0.9.2
> op de *Dahis proeflijst* terug en stel issues voor bij een afwijking.
> Lees daarna [`docs/refactor.md`](refactor.md) en het
> [plan invoerregels](plans/2026-12-13-invoerregels.md) (*Vervolg* 1–9 en
> *Review PR #102*). Maak op een `refactor/...`-branch vanaf `main` het plan
> voor de tweede refactorstap en wacht op mijn akkoord.

Daarna, voor taak F3: lees het [plan fase 3](plans/2026-12-12-fase-3-medicatie.md)
en het [plan F2](plans/2026-12-13-f2-gegevensmodel.md), maak het plan voor F3
(medicatieoverzicht en afspraken; eerst op het canvas) en wacht op akkoord.
