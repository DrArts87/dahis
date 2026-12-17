# Plan F3b: kleine punten uit proef 0.9.5

Status: **uitgebracht** als 0.9.6 (PR #135, 2026-12-17); akkoord gebruiker 2026-12-17
Datum: 2026-12-17
Hoort bij: [#54](https://github.com/DrArts87/dahis/issues/54) (fase 3),
[plan fase 3](2026-12-12-fase-3-medicatie.md) stap F3b (nieuw, tussen F3 en F4)
Soort: `fix`; release **0.9.6**
Basis: `main` op `06d4c35` (app 0.9.5)

## Doel
De kleine fouten en schermpunten uit proef 0.9.5 oplossen in een eigen
versie, vóór het recept (F4). De grotere wensen uit de proef (de keten,
voorschrijven) bepalen mee hoe het recept eruitziet en gaan naar het plan
van F4. In dezelfde PR de documentatie van F3 afronden: de uitkomsten van de
proef en de nieuwe volgorde in het faseplan.

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#125](https://github.com/DrArts87/dahis/issues/125) voorvertoning "null maal daags" | Gaat mee (`Closes #125`) |
| [#119](https://github.com/DrArts87/dahis/issues/119) stopdatum heet "ingangsdatum" | Gaat mee (`Closes #119`) |
| [#121](https://github.com/DrArts87/dahis/issues/121) "sinds" bij een latere datum | Gaat mee (`Closes #121`) |
| [#123](https://github.com/DrArts87/dahis/issues/123) Stoppen bij een geplande stop | Gaat mee (`Closes #123`), richting *Stopdatum wijzigen* (G1) |
| [#133](https://github.com/DrArts87/dahis/issues/133) begindatum overgevoeligheid vandaag | Gaat mee (`Closes #133`) |
| [#124](https://github.com/DrArts87/dahis/issues/124) tekst binnen het vak | Gaat mee (`Closes #124`), met de regel uit G2 |
| [#122](https://github.com/DrArts87/dahis/issues/122), [#132](https://github.com/DrArts87/dahis/issues/132) | Geraakt (`Zie`): een geplande stop krijgt een andere knop; de groep *Gepland* volgt later |
| [#120](https://github.com/DrArts87/dahis/issues/120), [#134](https://github.com/DrArts87/dahis/issues/134) | Niet in F3b; naar het plan van F4 (wat telt als *verstuurd*) |
| [#127](https://github.com/DrArts87/dahis/issues/127)–[#131](https://github.com/DrArts87/dahis/issues/131) | Niet in F3b; bepalen wat op het recept komt, dus in het plan van F4 |
| [#77](https://github.com/DrArts87/dahis/issues/77) tekengrootte | Geraakt: de regel van G2 moet ook bij grotere tekst werken |
| #54, #92, #93, #109, #115–#117, #126, #73, #33, #30, #18 | Niet geraakt |

## 2. Referentiemodel nagelopen
| Dossierdeel | Raakpunt | Voorstel ter beslissing |
|---|---|---|
| Overgevoeligheid | Begindatum vooraf op vandaag (#133) | Alleen een voorinvulling in het formulier; het gegeven en de controle blijven gelijk. Besloten: gebruiksgemak gaat voor (gebruiker 2026-12-17) |
| Medicatieafspraak, stop | Een geplande stop verzetten (#123) | Geen nieuw veld: de geplande stop vervalt (`cancelled`, B5) en er komt een nieuwe stopafspraak. Logregels zoals bij B5 |
| Overige punten | Teksten en weergave | Geen raakpunt |

Geen wijziging van het formaat of het databaseschema.

## 3. Hergebruik nagelopen
| Nodig | Bestaand | Gebruik |
|---|---|---|
| "sinds" of "vanaf" bij een datum (#121) | `t('dossier.since', …)` op drie plekken (`views/dossier.js`, twee keer `views/medication.js`), `med.fromDate` | Eén gedeelde functie die op *vandaag* kiest tussen "sinds" en "vanaf"; alle drie de plekken gebruiken hem. Nieuwe regel in `tests/hergebruik.test.mjs` |
| Waarschuwing bij een latere datum (#119) | `startAhead` (`medication.js`), `aheadPart` en `confirmCheck` (`views/medication.js`) | Dezelfde berekening en hetzelfde vinkje; alleen de teksten volgen het formulier (ingangsdatum of stopdatum) |
| Foutmelding stopdatum vóór de ingang (#119) | `MED_ERR.beforePrevious` uit `validateAgreement` | Zelfde controle; in het stopformulier een eigen tekst bij dezelfde code |
| Voorvertoning dosering (#125) | `updatePreview`, `doseText` | `doseText` geeft niets bij een onvolledige dosering; `updatePreview` toont dan niets. De regel komt in `doseText`, zodat ook andere plekken geen "null" kunnen tonen |
| Geplande stop verzetten (#123) | `planSuccessor` (B5), `confirm_cancel`, het stopformulier | Het bestaande stopformulier met de huidige stopdatum en reden voorgevuld; de geplande stop vervalt via B5 |
| Begindatum vooraf (#133) | `itemFormScreen` vult *vandaag* al in voor een episode | Dezelfde voorinvulling voor elk nieuw dossiergegeven met een begindatum; geen aparte tak voor overgevoeligheden |
| Tekst binnen het vak (#124) | Losse regels in `app/css/app.css` (`overflow-wrap: anywhere` op een aantal lijsten) | Eén gedeelde regel (G2) die de losse regels vervangt |

## 4. Verwachtingen van de gebruiker
De gebruiker heeft deze stap overgeslagen (2026-12-17): het gaat om kleine
punten uit de eigen proef, met de gewenste uitkomst al in de issues. De
proefstappen verwijzen daarom naar de issues.

## Besluiten van de gebruiker (2026-12-17)
- **G1 (#123).** Bij een behandeling met een geplande stop heet de knop
  *Stopdatum wijzigen*. Die opent het stopformulier met de huidige stopdatum
  en reden. Opslaan met een andere datum laat de geplande stop vervallen
  (na bevestiging, zoals B5) en legt een nieuwe stop vast.
- **G2 (#124).** Tekst blijft altijd binnen zijn vak. Keuzelijsten, koppen
  en korte regels: één regel, afgekort met "…". Lijsten en detailschermen:
  de tekst loopt door op een volgende regel, binnen het vak. Een
  schermafbeelding van de telefoon is alleen nodig als de fix daar niet
  werkt.
- **G3.** Volgorde in fase 3: eerst F3b (0.9.6), dan F4 (0.9.7), F5b
  (0.9.8) en F6 (0.10.0). De documentatie van F3 gaat mee in de PR van F3b.

## Taken
1. **Voorvertoning (#125).** `doseText` geeft een lege tekst zolang aantal,
   per keer of eenheid ontbreekt; `updatePreview` toont dan niets. Tests:
   een onvolledige dosering geeft geen tekst (Node) en het lege formulier
   toont geen "null" (browser).
2. **Stopdatum in de teksten (#119).** Eigen teksten voor het stopformulier
   bij de waarschuwing, het vinkje en de foutmelding; de regels blijven
   gelijk. Test: het stopformulier noemt nergens "ingangsdatum".
3. **Sinds of vanaf (#121).** Gedeelde functie voor "sinds" (vandaag of
   eerder) en "vanaf" (later); de drie plekken gebruiken hem. Tests met
   *vandaag* vast: gisteren, vandaag, morgen.
4. **Stopdatum wijzigen (#123, G1).** Bij een geplande stop vervangt de knop
   *Stopdatum wijzigen* de knop *Stoppen*. Het formulier is voorgevuld; bij
   opslaan met een andere datum vervalt de geplande stop (bevestiging) en
   komt er een nieuwe. Dezelfde datum opslaan verandert niets. Tests in
   model, controller en browser: verzetten naar later en naar eerder, met en
   zonder een geplande wijziging ertussen.
5. **Begindatum vooraf (#133).** Elk nieuw dossiergegeven met een begindatum
   krijgt *vandaag* vooraf, ook vanuit *Overgevoeligheid vastleggen*. Test
   in de browser.
6. **Tekst binnen het vak (#124, G2).** Eén gedeelde CSS-regel; de losse
   regels per lijst eruit. Browsertest op 360 px breed met lange verzonnen
   teksten (episode, overgevoeligheid, middel, keuzelijst Episode): geen
   element komt buiten zijn vak. Daarna de schermen vergelijken met het
   canvas, zodat er verder niets verschuift.
7. **Documentatie.**
   - F3-plan: de uitkomsten van proef 0.9.5 en de issues die eruit kwamen;
     bij B5 en B6 een verwijzing naar #134.
   - Faseplan: statusregel bijgewerkt, F3b toegevoegd, de nieuwe nummers
     (G3), en de spanning tussen #131 en K3 (maximum per etmaal op een
     Opiumwetrecept) als punt voor het plan van F4.
   - Overdracht: 0.9.5 live, de proef, de nieuwe issues en de volgende stap.
8. **Release 0.9.6** na de merge: releasetekst, proeflijst en het canvas
   waar een scherm zichtbaar verandert (stopformulier, behandeling met een
   geplande stop).

## Uitvoering (2026-12-17)
- **G4 (besluit gebruiker, bij #123).** Bij *Stopdatum wijzigen* telt de
  reden mee: dezelfde datum met een andere reden laat de geplande stop
  vervallen en legt een nieuwe vast, zodat *Verloop* laat zien wat er
  veranderde. Dezelfde datum en reden opslaan verandert niets; zolang datum
  en reden gelijk zijn, toont het formulier ook geen waarschuwing en niets
  dat vervalt (gevonden bij het canvasvoorstel, akkoord gebruiker).
- **Nieuwe gedeelde functies**: `sinceOrFrom` (`views/common.js`),
  `plannedStop` en `sameStop` (`medication.js`); `planSuccessor` kreeg de optie
  `stopping`. Elk met een regel in `tests/hergebruik.test.mjs`, net als de
  ene afbreekregel in `app.css`.
- **Tekst binnen het vak**: de browsertest op 360 px vond met de oude CSS
  drie plekken (regel in het Dossier, kaart van een episode, kop van het
  stopformulier), met de nieuwe geen. Tien schermen op 360 en 390 px met
  gewone teksten zijn vóór en na gelijk tot op de pixel; alleen de
  keuzelijst met een lange episode toont nu "…". Chrome op Android volgt
  in de proef van 0.9.6.

## Buiten de omvang
- De keten: #120, #122, #132, #134.
- Voorschrijven: #127–#131.
- Navigatie met de schermgeschiedenis (#126).

## Risico's
- **De CSS-regel geldt overal (#124).** Afkorten kan ook iets verbergen dat
  de arts moet zien. Daarom afkorten alleen waar één regel past en de
  volledige tekst elders te zien is (keuzelijst, kop, korte regel); in
  lijsten en detailschermen loopt de tekst door. De browsertest en de
  vergelijking met het canvas moeten laten zien dat er verder niets
  verschuift.
- **Chrome op Android** tekent keuzelijsten anders dan op de pc. De test
  draait in Chromium; de proef op de telefoon controleert het echte scherm.
- **Stopdatum wijzigen (#123)** gebruikt B5. Een fout daarin raakt de keten;
  de tests van B5 blijven ongewijzigd groen, en er komen tests bij voor
  verzetten.
- **Een vooringevulde datum (#133)** wordt makkelijk ongemerkt bewaard.
  Besloten als acceptabel (gebruiker 2026-12-17).

## Proef 0.9.6 (2026-12-17)
De gebruiker deed de proef op de telefoon met verzonnen gegevens
(*Dahis proeflijst*, stappen r1, r2 en t1–t10). r1–t8 in orde; t9 (stap
t10 van proef 0.9.5) en t10 volgen na de datums. Claude liep de stappen
deze keer niet vooraf zelf na in de app (zie *Lessen* in de overdracht);
de onduidelijke volgorde in t5 kwam daardoor pas in de proef naar voren.

| Uit de proef | Uitkomst | Waar |
|---|---|---|
| t4: bij een geplande stop toont de actuele afspraak nog *Einddatum onbepaald* | Wens | [#136](https://github.com/DrArts87/dahis/issues/136), F4b |
| t5: de vinkjes moesten bij de laatste wijziging opnieuw | In orde: zo bedoeld (G4), de volgorde in de proefstap was onhandig | – |
| t7: lange tekst loopt door naar de volgende regel, geen "…" | In orde: zo bedoeld (G2) | – |

## Acceptatiecriteria
- Het lege formulier *Schrijf voor* toont geen voorvertoning en nergens
  "null".
- Het stopformulier zegt overal *stopdatum*.
- "sinds" alleen bij een datum van vandaag of eerder, anders "vanaf".
- Bij een geplande stop staat *Stopdatum wijzigen*; verzetten werkt zoals
  in G1 en is te zien in het Verloop.
- Een nieuwe overgevoeligheid heeft vooraf de datum van vandaag.
- Op 360 px komt geen tekst buiten zijn vak (browsertest).
- Alle controles uit `CLAUDE.md` §2 slagen; `privacy_check.py` schoon;
  alleen verzonnen gegevens.

## Leerwaarde
Een proef levert vaak meer wensen op dan fouten. Kleine punten apart
uitbrengen houdt de grote versie (F4) overzichtelijk, en de keuze is aan de
gebruiker. In een team zou ik dit standaard zo doen: een korte versie met
fixes, en de wensen eerst laten landen in het volgende plan.
