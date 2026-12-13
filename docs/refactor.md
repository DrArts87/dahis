# Refactorstap: dubbele code samenvoegen

Aan het eind van elke fase (vóór de afronding van die fase) en na een grote
module volgt één refactorstap: een eigen PR die de hele codebase naloopt op
dubbele of overlappende code en die samenvoegt in gedeelde functies. Het gedrag
van de app blijft gelijk. De eerste keer was het
[plan invoerregels](plans/2026-12-13-invoerregels.md) (0.9.2).

Waarom: een regel die op twee plekken staat, loopt uiteen zodra er één plek
wordt aangepast. Dat merk je pas als een tekst iets anders zegt dan de
controle, of als een module iets aanneemt dat een andere weigert.

## Waar de gedeelde code staat

| Wat | Waar |
|---|---|
| Invoerregels: tekens, tekst, datum, verwijzing, getallen, veldtabellen, formulierwaarden | `app/js/fields.js` |
| IndexedDB-verzoeken, database wissen, gekozen bestanden inlezen met een grenscontrole | `app/js/io.js` |
| DOM-hulpen, afbeeldingen (`IMAGES`, `picture`) | `app/js/dom.js` |
| Formuliervelden, hints en fouten, bestandskiezers, nieuw wachtwoord, logboeklijst, getallen, naslagkaart | `app/js/app.js` (`formInput`, `hintFor`, `knownError`, `workValue`, `focusFirstError`, `editForm`, `rowButton`, `filePicker`, `newPasswordFields`, `secretModeToggle`, `setLockedMode`, `logList`, `count`, `referenceCard`) |
| Schermwissels | `go` en `goSub` in `app.js`, `navigate` en `showScreen` in `controller.js` |
| De app uit en in beeld | `appOutOfView` en `appInView` in `app.js` |
| Opruimen bij vergrendelen, stoppen en wissen | `forgetUnlocked` en `emptyUnlocked` in `controller.js` |
| Opzoeken en weigeren in de controller | `patientById`, `itemById`, `rejectItem`, `readSingle`, `reloadAndCheck` in `controller.js` |
| Gegevens bij een patiënt (kinds, schema, lezer) | het register `PATIENT_DATA` in `app/js/patientstore.js` |
| Grenzen in teksten | constanten als parameter in de tekst (`TEXT_LIMITS` in `app.js`) |
| Regels in Python én JavaScript | gedeelde testgevallen in `tests/fixtures/regels.json` |

`tests/hergebruik.test.mjs` bewaakt dit: een tweede kopie van een gedeelde
regel laat die test omvallen.

## Werkwijze

1. **Inventaris.** Zoek naar functies en patronen die op meer plekken
   staan: dezelfde naam, dezelfde regex, dezelfde opbouw van een scherm of
   formulier, hetzelfde getal in code en tekst, hetzelfde gedrag bij een
   statuswissel (vergrendelen, verbergen, terugkomen) of schermwissel.
   Kijk ook naar Python en JavaScript naast elkaar. Herhaal de zoektocht
   na het samenvoegen, tot een ronde niets meer oplevert dat een helper
   waard is.
   Loop ook het commentaar na volgens de afspraak in `CLAUDE.md` §2
   (*Commentaar*): uitleg van het *wat* wordt een betere naam of een test,
   PR-nummers, review-ID's en geschiedenis gaan naar plan of commit, en wat
   overblijft is het *waarom*. Toets per scherm of sessieroute of een lezer
   vanaf de aanroep kan voorspellen wat er gebeurt.
2. **Plan** in `docs/plans/JJJJ-MM-DD-refactor-<fase>.md` met per groep wat
   samengaat, wat **bewust apart** blijft (met de reden en een test die het
   verschil vastlegt), en de besluiten voor de gebruiker. Wacht op akkoord.
3. **Bouwen** per groep, met na elke groep de tests.
   - Bestaande tests blijven ongewijzigd; er komen alleen tests bij.
   - Nieuwe gedeelde functies krijgen eigen tests en een regel in
     `tests/hergebruik.test.mjs`.
4. **Gedrag gelijk aantonen.**
   - Vergelijk de oude modules (een worktree van `main`) met de nieuwe op
     duizenden verzonnen invoerwaarden.
   - Leg de schermen van oud en nieuw vast (Playwright, vaste klok en vaste
     willekeur) en vergelijk ze.
   - Elk verschil staat in de PR, met de reden.
5. **Verslag**: hoeveel regels er weg zijn (`git diff --stat main` voor
   `app/` en `tools/`; tests apart), welke kopieën zijn opgeruimd, en wat
   bewust apart bleef.
6. **Release** met een eigen versie en de proef op de telefoon, zoals elke
   wijziging in `app/`.
