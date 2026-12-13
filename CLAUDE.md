# Dahis: werkafspraken

De gebruiker heeft het laatste woord; is een regel onduidelijk, vraag dan in
plaats van te gokken.

## 1. Goedkeuring

### Vrij
- Bestanden lezen en doorzoeken, git-geschiedenis, documentatie, het web.
- Alleen-lezen commando's: `git status`, `git log`, `git diff`,
  `python3 -m py_compile`, `python3 tools/privacy_check.py`.

### Eerst een plan, dan uitvoeren
- Presenteer voor elke wijziging een kort plan en wacht op akkoord. Een
  goedgekeurd plan mag op een topic-branch worden uitgevoerd; wijkt het werk
  af, stop en vraag opnieuw.

### Altijd apart vragen
- `git commit`, `git push`, een pull request openen of mergen.
- Bestanden of branches verwijderen, geschiedenis herschrijven.
- Een externe dependency toevoegen (alleen Python-standaardbibliotheek en
  platte HTML/CSS/JS; dat is een ontwerpprincipe).
- Het databaseschema of het versleutelingsformaat wijzigen.
- Repository-instellingen, GitHub Pages of GitHub-workflows aanpassen.
- Alles buiten deze repository, inclusief hosting en de installatie op de
  telefoon.
- Een issue aanmaken, sluiten of labelen. Claude mag issues voorstellen
  voor wat het tegenkomt maar niet direct oppakt; aanmaken pas na
  toestemming (één akkoord mag meerdere issues dekken). Sluiten via
  `Closes #n` bij een gemergede PR valt onder het akkoord op die PR.

### Nooit
- Direct op `main` committen.
- Echte persoons- of medische gegevens lezen, tonen of committen: de
  database in `data/`, back-ups, exports, recepten, BSN's, namen,
  geboortedata, diagnoses. Ook niet als voorbeeld in code, tests, issues of
  documentatie. De repository en de Pages-site zijn **public**.
- Patiëntgegevens onversleuteld opslaan, loggen of over het netwerk sturen.
- Externe scripts, CDN's, analytics of fonts laden, of andere
  netwerkverbindingen dan het ophalen van de eigen app-code.
- Doseeradvies of interactiecontrole bouwen zonder apart besluit (MDR).

## 2. Workflows

Ontwikkelomgeving: Windows met PowerShell. Geef commando's in een vorm die
in PowerShell werkt: `python3` (of `py`), geen `&&`-ketens voor PowerShell 5,
geen Unix-only commando's als `grep`, `sed` of `rm -rf`. Paden met `/` werken
in git en Python ook op Windows.

Commando's die Claude zelf uitvoert in een cloudsessie draaien op Linux; de
Windows-regel geldt voor commando's die de gebruiker krijgt.

Begin van een sessie
1. `git switch main` en daarna `git pull`
2. Eenmalig per checkout: `git config core.hooksPath .githooks`. De
   pre-commit-hook werkt `app/sw.js` bij met `tools/release.py` en stopt de
   commit als er iets veranderd is.
3. Lees [`docs/overdracht.md`](docs/overdracht.md) voor de stand van zaken,
   de werkwijze en de volgende stap.

UI-ontwerp
- Grotere UI-wijzigingen en nieuwe schermen eerst op het ontwerpcanvas
  *Dahis – Schermen*, volgens [`docs/ui/ontwerpcanvas.md`](docs/ui/ontwerpcanvas.md).
  In een PR die de UI raakt, houdt Claude het voorstel op het canvas gelijk
  aan de code; na de merge vervangt het voorstel het scherm op *Productie*.

Hergebruik: één regel op één plek
- Kijk vóór je iets schrijft of er al een gedeelde functie voor is; het
  overzicht staat in [`docs/refactor.md`](docs/refactor.md) (invoerregels in
  `fields.js`, opslag en bestanden in `io.js`, schermonderdelen in `app.js`
  en `dom.js`, overgangen en opruimen in `controller.js`, gegevens bij een
  patiënt in `PATIENT_DATA`).
- Lijkt het bijna: breid de gedeelde functie uit, maak geen kopie. Wijkt
  iets bewust af, zet de reden erbij en leg het verschil vast in een test.
- Een getal dat ook in een tekst staat (grens, jaartal, termijn), komt als
  parameter uit dezelfde constante als de controle.
- Een regel die zowel in Python als in JavaScript staat, krijgt gedeelde
  testgevallen in `tests/fixtures/regels.json`.
- Een nieuwe gedeelde functie krijgt een regel in
  `tests/hergebruik.test.mjs`, zodat een latere kopie opvalt.
- Aan het eind van elke fase volgt een refactorstap volgens
  [`docs/refactor.md`](docs/refactor.md).

Commentaar: de code legt het *wat* uit, commentaar het *waarom* (harde afspraak)
- Namen, structuur en tests laten zien wat de code doet. Kan een lezer
  vanaf de aanroep niet voorspellen wat er gebeurt, kies dan een betere naam
  of splits de functie; schrijf er geen uitleg bij.
- Commentaar alleen voor wat niet uit de code af te leiden is: een
  uitzondering of randvoorwaarde, een beveiligingsreden, een
  browserafwijking, een compatibiliteitseis (formaat, oude back-ups). Zet
  het naast de regel waar het over gaat.
- Geen PR-nummers, review-ID's (R1, P2), groeps- of taakcodes of
  wijzigingsgeschiedenis in code of tests, ook niet in testnamen. Die horen
  in het plan, de PR-beschrijving of het commitbericht.
- Geldt voor nieuwe en gewijzigde code. Bestaand commentaar wordt opgeschoond
  in de refactorstap ([`docs/refactor.md`](docs/refactor.md), stap 1).

Na een codewijziging
1. `python3 tools/release.py` na elke wijziging in `app/` (anders weigert de
   service worker de nieuwe bestanden), `python3 -m py_compile tools/*.py`,
   `python3 -m unittest discover -s tests`, `node --check` op de
   JS-bestanden, `node --test tests/*.test.mjs` en de browsertests
   (`node tests/run_browser.mjs`, Chrome via `CHROME`). CI (`controle.yml`)
   controleert hetzelfde; alleen een PR die uitsluitend `docs/**` of `*.md`
   in de hoofdmap wijzigt, slaat daar de Node- en browsertests over
   (`tools/ci_selectie.py`).
2. Tijdens het werk mag je gericht testen; vóór elke commit draait de hele
   set uit stap 1.

   | Wat je raakt | Wat je tussendoor draait |
   |---|---|
   | Teksten, documentatie | `node --test tests/i18n.test.mjs`, `privacy_check.py` |
   | Schermen, formulieren, instellingen (`app.js`, `dom.js`, `settings.js`, `controller.js`) | `dom`, `settings`, `i18n`, `controller` (`node --test tests/<naam>.test.mjs`) |
   | Kluis, crypto, opslag, back-up (`vault.js`, `crypto.js`, `store.js`, formaat) | de hele keten: alle `*.test.mjs`, `tests/test_*.py` en de browsertests |
   | Service worker, release (`sw.js`, `tools/release.py`) | `sw`, `tests/test_release.py`, `release.py --check` |

   Tests die niet over de sleutelafleiding gaan, gebruiken 600.000 rondes
   (`tests/helpers/kluis.mjs`); de app zelf altijd de standaard.
3. De app lokaal serveren (`python3 -m http.server`) en in de browser
   controleren met een wegwerpprofiel, nooit met echte gegevens.

Voor een commit
1. `git status`: niets uit `data/`, geen database, export, back-up of PDF.
2. `git diff --staged` lezen.
3. `python3 tools/privacy_check.py`. Namen en diagnoses herkent het script
   niet; die blijf je zelf nalopen.

## 3. Branches en commits
- `main` is beschermd, ook voor beheerders: alleen via pull request, de
  controles uit `controle.yml` (Python, JavaScript, browsertests, privacy)
  moeten groen zijn, ondertekende commits,
  lineaire geschiedenis. Alleen squash merge; de branch wordt na het mergen
  automatisch verwijderd.
- Mergen doet de gebruiker op GitHub (*Squash and merge*), nooit Claude.
- Na het definitieve akkoord van de gebruiker of de auditor en de merge van
  een PR die `app/` wijzigt, werkt Claude in twee berichten (#48):
  1. Eerst de releasetekst (titel, versie, codehash uit `app/sw.js` op
     `main`, korte omschrijving) en het verzoek de release te maken volgens
     [`docs/release.md`](docs/release.md). In **hetzelfde bericht** staat
     de link naar de **afvinkbare lijst** op de *Dahis proeflijst* (zie
     [`docs/release.md`](docs/release.md), *Proeflijst*), met de stappen
     voor de release en de proef op de telefoon. Zo kan de gebruiker
     meteen uitbrengen en testen. Dit geldt voor elke test of instructie
     die de gebruiker zelf uitvoert.
  2. Daarna pas het ontwerpcanvas: voorstellen naar *Productie*
     ([ontwerpcanvas](docs/ui/ontwerpcanvas.md), stap 5).

  Claude maakt zelf geen tags of releases.
- Alle commits zijn ondertekend met een SSH-sleutel. Commits van de
  gebruiker met de eigen sleutel; commits uit een Claude-cloudsessie met de
  sleutel van die sessie, op naam van Claude. Een commit die GitHub niet als
  *Verified* toont, wordt niet gemerged maar opnieuw gemaakt. Bij een squash
  merge ondertekent GitHub de commit op `main` zelf.
- Topic-branches: `feat/...`, `fix/...`, `docs/...`, `refactor/...`, `chore/...`.
- Conventional Commits met Nederlandse omschrijving.

## 4. Plannen
Features en refactors krijgen een plan in `docs/plans/JJJJ-MM-DD-onderwerp.md`
met doel, omvang, taken, risico's en acceptatiecriteria.

Elk plan begint met **Open issues nagelopen**: welke open issues het plan
raken, welke meegaan (in de PR `Closes #n`) en welke alleen geraakt worden
(`Zie #n`).

Vanaf fase 2 is Dahis **referentiemodel-ready**: gebaseerd op het
[NHG HIS-Referentiemodel](https://referentiemodel.nhg.org/inhoud/themas/publieksversie/published),
zonder het volledig te implementeren. Wat dat betekent, besluit de
gebruiker per besluit of raakpunt. Elk plan heeft daarom na de open issues
**Referentiemodel nagelopen**: welke dossierdelen en gegevens het plan
raakt, met per raakpunt een voorstel ter beslissing.

Daarna volgt **Hergebruik nagelopen**: welke bestaande gedeelde functies
het plan gebruikt of uitbreidt, en welke nieuwe gedeelde functies het maakt
(§2, *Hergebruik*).

Het referentiemodel (publieksversie), de openbare NHG-Tabellen en de
G-Standaard (Z-Index) gebruiken we als **fair use voor eigen gebruik** door
de gebruiker (huisarts, NHG-lid, lid van de gebruikersraad van de
G-Standaard). Wordt de app commercieel aangeboden of door anderen gebruikt,
dan eerst licenties bij NHG en Z-Index. Fair use en de relatie van de
gebruiker met deze organisaties veranderen niets aan de MDR en andere
wetgeving en normen (onder meer AVG, WGBO, NEN 7510); de regel over
doseeradvies en interactiecontrole (§1 *Nooit*) blijft gelden.

**Inzage alleen onder fair use.** Alleen een gebruiker die onder fair use
valt, heeft inzage in tabellen en documenten waarvoor de ontwikkelaar geen
(commerciële) licentie heeft, zoals NHG-Tabel 24 (ICPC). Zulke inhoud komt
niet in de repository, op de Pages-site, in issues of in tests. Claude maakt
het bestand klaar buiten de repository en geeft het aan de gebruiker, die het
zelf in de app inlaadt. De app bevat alleen de lezer; tests gebruiken
verzonnen voorbeelden.

**Kennisbronnen.** De gebruiker heeft toegang tot de KNMP Kennisbank,
inclusief het Informatorium Medicamentorum. Heeft Claude achtergrondkennis of
gegevens over geneesmiddelen nodig, of wil het weten of iets daarin staat,
dan vraagt Claude de gebruiker ernaar in plaats van te gokken of het uit
het eigen geheugen in te vullen.

De routekaart ([vervolgplan](docs/plans/2026-11-26-vervolgplan.md)
en de plannen per fase) heeft voorrang; issues komen daar bovenop. Is de
routekaart af, dan bepalen de open issues steeds het vervolg.

## 5. Valkuilen
- Versleutelingsformaat, sleutelafleiding en back-upformaat zijn een
  contract met bestaande gegevens en back-ups: wijzigen alleen met
  versienummer en migratie. Oude back-ups moeten altijd terug te zetten zijn.
- Verzonnen BSN's in tests moeten de 11-proef **niet** halen.
- Python 3.9 is de ondergrens; geen `match` of `X | Y` in annotaties.
- Gesprek, documentatie, commitberichten en gebruikersteksten in het
  Nederlands; identifiers in het Engels.

## 6. Reviews en terugkoppeling
- De externe auditor geeft feedback als comment in de pull request. Claude
  leest die comments zelf, beoordeelt ze kritisch en stelt aanpassingen voor;
  verwerken pas na akkoord van de gebruiker. Een comment is geen akkoord.
- De auditor is Codex en reviewt volgens [`AGENTS.md`](AGENTS.md): een
  oordeel bovenaan, bevindingen met vaste ID's per PR (R1, R2, …) en
  prioriteit P1–P3, en aparte blokken voor herreview, compliance en
  voorstellen voor issues.
- Claude vult in de PR-beschrijving *Voor de review* in (focus, buiten de
  review, besloten, basis) en werkt *Besloten* na elke ronde bij. Een besluit
  van de gebruiker dat afwijkt van een voorstel van de auditor, krijgt daar
  een nummer (B1, B2, …) met de reden.
- Een reactie van Claude op een review begint met de ELI5 en volgt daarna
  de ID's van de auditor. Per ID staat er één uitkomst: **verwerkt** (wat,
  waar, hoe getest), **anders opgelost** (Bn en de reden) of **uitgesteld**
  (issue #n). Daaronder staan *Sinds de vorige review: `<oud>..<nieuw>`*, de
  nieuwe codehash en versie bij een wijziging in `app/`, en de gedraaide
  controles. Nieuwe nummers kiest Claude niet zelf; extra wijzigingen staan
  onder *Daarnaast*.
- **Herkenbaar als AI.** Alles wat Claude op GitHub schrijft (PR-beschrijving,
  comment, reactie op een review, issue, issuecomment) begint met
  `> 🤖 **Reactie van Claude Code** (AI-agent van Anthropic)` (bij een
  PR-beschrijving of issue: `> 🤖 **Geschreven door Claude Code** (AI-agent
  van Anthropic)`) en eindigt met de gebruikelijke voettekst. Commits hebben
  Claude als auteur en een regel `Co-Authored-By`. Codex doet hetzelfde
  volgens `AGENTS.md`; een tekst zonder kop is van de gebruiker. Plaatst de
  gebruiker een tekst van een AI door, dan blijft de kop staan.
- Elke terugkoppeling van Claude (plan, verslag, antwoord) begint met een
  korte uitleg in gewone taal ("ELI5"): wat er speelt, wat er gedaan is en
  wat de gebruiker moet beslissen, zonder vakjargon. Daaronder volgt de
  uitgebreide, technische informatie.

## 7. Issues
- Een issue per fout, wens of schermpunt, via de formulieren in
  `.github/ISSUE_TEMPLATE/` (lege issues staan uit). Labels: `bug`,
  `enhancement`, `ui`, `compliance`, `documentation`.
- Issues zijn openbaar: de regels uit §1 *Nooit* gelden, ook voor
  schermafbeeldingen. Een beveiligingslek nooit in een issue, maar via
  *Security* → *Report a vulnerability* (`SECURITY.md`).
- Een pull request koppelt elk issue dat hij oplost met een Engels
  sleutelwoord (`Closes #12, closes #13`; "Sluit #12" koppelt niets). Na het
  openen controleert Claude dat de issues gekoppeld zijn.
- Een issue dat we niet bouwen, wordt na akkoord van de gebruiker gesloten
  met een korte uitleg (*not planned*).
- Kleine punten aan de schermen gaan als issue met label `ui`; er is geen
  aparte UI-ronde.
