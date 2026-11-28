# Plan E2b: browsertest via de echte schermen (#27)

Status: akkoord gebruiker 2026-11-28; **gestopt** op 2026-11-28 (besluit gebruiker, zie *Uitkomst*)
Datum: 2026-11-28
Hoort bij: [plan fase 2](2026-11-26-fase-2-patientenbestand.md) taak E2b
Soort: `chore` (alleen `tests/`), één PR, geen release

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#27](https://github.com/DrArts87/dahis/issues/27) browsertest via de echte schermen | Mee (`Closes #27`) |
| [#62](https://github.com/DrArts87/dahis/issues/62) letters omgekeerd in het zoekveld (gesloten) | Geraakt: het scenario *zoeken* typt echt, zodat zo'n fout voortaan in CI opvalt |
| [#30](https://github.com/DrArts87/dahis/issues/30) delen via het deelmenu | Geraakt: delen is sinds 0.4.2 weg; het scenario *delen* uit #27 vervalt (`Zie #30`) |
| [#53](https://github.com/DrArts87/dahis/issues/53) logboek | Geraakt: het scenario controleert dat openen een regel `view` geeft en dat het logboek geen namen toont (`Zie #53`) |
| Overige open issues | Niet geraakt |

## Referentiemodel nagelopen
Geen raakpunten: deze taak verandert alleen tests, geen gegevens of functies.

## In het kort
Een browsertest die de echte app bedient zoals een gebruiker: invullen,
tikken, typen, van app wisselen. Hij draait in CI binnen de bestaande controle
*Browsertests (Chrome)*, zonder npm en zonder extra afhankelijkheden. Fouten in
de schermen (zoals #62) vallen dan op vóór de proef op de telefoon. Alleen
verzonnen gegevens.

## Aanpak
- **App in een eigen venster.** De app weigert te draaien in een frame. De
  nieuwe testpagina `tests/ui.html` opent `/app/` daarom met `window.open` in
  een eigen venster van dezelfde origin en bestuurt dat venster via de DOM.
  `run_browser.mjs` start Chrome met `--disable-popup-blocking` en draait eerst
  de bestaande tests (`browser.html`), daarna `ui.html`. Uitvoer en exitcode
  zoals nu.
- **Geen testhaken in de app.** De app krijgt geen testmodus of extra
  ingangen; de test gebruikt alleen wat een gebruiker ook ziet. De app
  gebruikt dus ook in de test de standaard van 2.000.000 PBKDF2-rondes
  (`CLAUDE.md` §2).
- **Echt typen.** Tekst gaat via `insertText` op de plek van de cursor, net als
  een toetsenbord, in plaats van de waarde in één keer te zetten (daardoor
  bleef #62 eerder onopgemerkt).
- **Schone opslag.** Voor en na de scenario's wist de test de database van de
  app; het venster sluit aan het eind.

## Scenario's
| # | Scenario | Wat wordt gecontroleerd |
|---|---|---|
| 1 | Onboarding | Wachtwoord, herstelsleutel aflezen van het scherm, twee groepen controleren, naar ontgrendelen |
| 2 | Eerste ontgrendeling en vaste stap | *Jouw gegevens* met een getekende lijn (pointer-events op het tekenvak); zonder handtekening niet verder |
| 3 | Vergrendelen en ontgrendelen | Wisselen naar de herstelsleutel zet het wachtwoord nooit in het tekstveld; *Back-up controleren* neemt geen invoer mee |
| 4 | Wisselen van app | Wachttijd *Direct*: verbergen vergrendelt; lange wachttijd: verbergen en terugkomen laat alles staan, geheime velden zijn gewist (`visibilitychange` nagebootst) |
| 5 | Nieuwe patiënt | Formulier, BSN dat de 11-proef niet haalt, *Toch opslaan*, melding met DH000001 |
| 6 | Meerling | Waarschuwing, paneel verdwijnt na typen, *Meerling: beide markeren*, vlag in de lijst |
| 7 | Zoeken | Echt typen in het zoekveld: de letters in de goede volgorde, de lijst filtert |
| 8 | Openen en wijzigen | Persoonsgegevens, *Wijzigen* van alleen de telefoon houdt de relatie |
| 9 | Logboek | Regels voor aanmaken, wijzigen en inzien; geen naam of geboortedatum in de tekst |
| 10 | Back-up | Back-up maken en controleren tot de knop *Downloaden*; waarschuwing bij verlaten zonder downloaden (niet echt downloaden) |

Niet in deze test (blijft in de controllertests): de exacte tijden van de
wachttijd en de inactiviteit (de test heeft geen nagebootste klok, want dat
vraagt een testhaak in de app), en delen (#30).

## Taken
1. `tests/ui.html` en `tests/ui.mjs`: hulpfuncties (wachten op tekst, tikken,
   typen op de cursor, tekenen) en de scenario's; uitslag in
   `window.dahisResults`, zoals `browser.html`.
2. `tests/run_browser.mjs`: `--disable-popup-blocking`; beide pagina's na
   elkaar; samengevoegde uitslag en exitcode. Geen wijziging aan de workflow
   (`controle.yml`).
3. Lokaal en in CI laten slagen; duur meten (verwachting: één tot twee minuten
   extra, vooral de sleutelafleiding).
4. Documenten: `CLAUDE.md` §2 (de browsertests omvatten nu de schermen),
   overdracht, plan fase 2.

## Risico's
| Risico | Maatregel |
|---|---|
| Wankele test (timing) | Wachten op zichtbare tekst of toestand in plaats van vaste pauzes; ruime tijdgrens per stap; bij een fout de laatste schermtekst in de uitvoer |
| CI duurt langer | Meten; tijdgrens `DAHIS_TIMEOUT_S` zo nodig ruimer (geen workflowwijziging) |
| Pop-up geblokkeerd | `--disable-popup-blocking`; duidelijke foutmelding als het venster niet opent |
| De test gebruikt de opslag van de echte app op dezelfde origin | Wegwerpprofiel (zoals nu), database gewist voor en na |
| Echte gegevens | Alleen verzonnen gegevens; BSN's halen de 11-proef niet |

## Acceptatiecriteria
- De scenario's 1–10 slagen lokaal (`node tests/run_browser.mjs`) en in CI,
  binnen de bestaande controle *Browsertests (Chrome)*.
- Met de fout van #62 teruggezet faalt scenario 7 (eenmalig gecontroleerd).
- Geen wijziging in `app/`, geen nieuwe afhankelijkheden, geen
  workflowwijziging.

## Beslispunten
1. Aanpak: app in een eigen venster, geen testhaken in de app.
2. Geen nagebootste klok: de exacte wachttijden blijven in de controllertests.
3. Scenario's 1–10 zoals hierboven (delen vervalt).

## Uitkomst (2026-11-28): gestopt
Besluit gebruiker: dood spoor. Te veel tijd en kosten, en door de vele
barrières twijfel aan de waarde van de bevindingen, ook bij een werkende
versie. We vallen terug op de bestaande browsertests (`tests/browser.html`,
opslag en cryptografie op echte IndexedDB), de controllertests en de proef
op de telefoon. Er komt geen code van E2b op `main`.

### Post-mortem
**Wat werkte**
- De app in een eigen venster openen (`window.open`) en via de DOM besturen,
  zonder testhaken in de app en met de standaard sleutelafleiding.
- Scenario's 1–5 slaagden lokaal: onboarding met de herstelsleutel van het
  scherm, de vaste stap (niet verder zonder handtekening; een lijn tekenen met
  nagebootste pointer-events), vergrendelen en de herstelsleutel zonder
  meegenomen wachtwoord, wisselen van app (*Direct* vergrendelt, een lange
  wachttijd laat alles staan, *Wachtwoord wijzigen* vergrendelt direct) en een
  nieuwe patiënt met een BSN-waarschuwing. Duur per scenario ongeveer 1–1,5 s.

**Barrières**
- De app weigert een frame; een venster openen en besturen lukte niet vanuit
  het frame van de bestaande testpagina, dus de testpagina moest een eigen
  pagina worden met een eigen terugmelding.
- De app stuurt `Cross-Origin-Opener-Policy: same-origin`; de testserver moest
  dezelfde regel meesturen, anders verloor de testpagina het venster.
- De testserver gaf voor `/app/` geen `index.html`, waardoor het venster een
  404 kreeg (en opnieuw de isolatie brak).
- Nagebootst typen hangt af van waar de test de cursor zet: `focus()` zet de
  cursor aan het begin, waardoor de test zelf letters in de verkeerde volgorde
  typte. Een fout van de test is dan niet te onderscheiden van een fout in de
  app; dat ondermijnt de waarde van zo'n bevinding.
- Van app wisselen is nagebootst (`visibilityState` overschreven); het echte
  gedrag van Android (Recente apps, #33) is zo niet te testen. Geen klok,
  geen echt downloaden of delen.

**Wat blijft**
- Bij een wijziging aan de schermen: in de cloudsessie een gerichte controle
  in Chromium met Playwright en echt toetsenbordgebruik (`keyboard.type`);
  zo werd #62 nagebootst en de fix gecontroleerd. Die scripts staan niet in de
  repository.
- #27 gesloten als *not planned* met verwijzing naar deze post-mortem
  (akkoord gebruiker 2026-11-28). De testbestanden zijn niet bewaard.
