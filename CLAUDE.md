# Dahis: werkafspraken

De gebruiker heeft het laatste woord; is een regel onduidelijk, vraag dan in
plaats van te gokken. De actuele stand staat in
[`docs/overdracht.md`](docs/overdracht.md); dit bestand bevat alleen de
afspraken.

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
- Een issue aanmaken, sluiten of labelen. Claude stelt issues voor voor wat
  het tegenkomt maar niet direct oppakt; aanmaken pas na toestemming (één
  akkoord mag meerdere issues dekken). Sluiten via `Closes #n` bij een
  gemergede PR valt onder het akkoord op die PR.

### Nooit
- Direct op `main` committen.
- Echte persoons- of medische gegevens lezen, tonen of committen: de
  database in `data/`, back-ups, exports, recepten, BSN's, namen,
  geboortedata, diagnoses. Ook niet als voorbeeld in code, tests, issues of
  documentatie. De repository en de Pages-site zijn **public**; ook de naam
  en werkgever van de gebruiker horen er niet in.
- Patiëntgegevens onversleuteld opslaan, loggen of over het netwerk sturen.
- Externe scripts, CDN's, analytics of fonts laden, of andere
  netwerkverbindingen dan het ophalen van de eigen app-code.
- Doseeradvies of interactiecontrole bouwen zonder apart besluit (MDR).

## 2. Workflows

Commando's voor de gebruiker zijn voor Windows met PowerShell: `python3`
(of `py`), geen `&&`-ketens, geen Unix-only commando's als `grep`, `sed` of
`rm -rf`. Paden met `/` werken in git en Python ook op Windows. Commando's
die Claude zelf in een cloudsessie uitvoert, draaien op Linux.

Begin van een sessie
1. `git switch main` en daarna `git pull`.
2. Eenmalig per checkout: `git config core.hooksPath .githooks`. De
   pre-commit-hook werkt `app/sw.js` bij met `tools/release.py` en stopt de
   commit als er iets veranderd is.
3. Lees [`docs/overdracht.md`](docs/overdracht.md).

UI-ontwerp
- Grotere UI-wijzigingen en nieuwe schermen eerst op het ontwerpcanvas
  *Dahis – Schermen*, volgens [`docs/ui/ontwerpcanvas.md`](docs/ui/ontwerpcanvas.md).
  In een PR die de UI raakt, houdt Claude het voorstel op het canvas gelijk
  aan de code; na de merge vervangt het voorstel het scherm op *Productie*.

Hergebruik: één regel op één plek
- Kijk vóór je iets schrijft of er al een gedeelde functie voor is (overzicht
  in [`docs/faseafsluiting.md`](docs/faseafsluiting.md)). Lijkt het bijna:
  breid de gedeelde functie uit, maak geen kopie.
- Samenvoegen alleen als het andere domein om **dezelfde inhoudelijke
  reden** mee moet veranderen. Wijkt iets bewust af, zet de reden erbij en
  leg het verschil vast in een test.
- Een getal dat ook in een tekst staat (grens, jaartal, termijn), komt als
  parameter uit dezelfde constante als de controle.
- Een regel die zowel in Python als in JavaScript staat, krijgt gedeelde
  testgevallen in `tests/fixtures/regels.json`.
- Een nieuwe gedeelde functie krijgt een regel in
  `tests/hergebruik.test.mjs`.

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

Afspraken met een controle
- Een afspraak die automatisch te controleren is, krijgt een controle
  (test, hook of script), zodat ze niet van geheugen afhangt.

Na een codewijziging
1. `python3 tools/release.py` na elke wijziging in `app/` (anders weigert de
   service worker de nieuwe bestanden), `python3 -m py_compile tools/*.py`,
   `python3 -m unittest discover -s tests`, `node --check` op de
   JS-bestanden, `node --test tests/*.test.mjs` en de browsertests
   (`node tests/run_browser.mjs`, Chrome via `CHROME`). CI (`controle.yml`)
   controleert hetzelfde; een PR die alleen `docs/**` of `*.md` in de
   hoofdmap wijzigt, slaat daar de Node- en browsertests over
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

Einde van een fase
- Een faseafsluiting volgens [`docs/faseafsluiting.md`](docs/faseafsluiting.md):
  tests saneren, refactorstap, aannames herbeoordelen en reflectie.

## 3. Branches, commits en releases
- `main` is beschermd: alleen via pull request, met groene controles uit
  `controle.yml`, ondertekende commits en lineaire geschiedenis. Alleen
  squash merge; de branch wordt daarna automatisch verwijderd.
- Mergen doet de gebruiker op GitHub (*Squash and merge*), nooit Claude.
  Claude maakt ook geen tags of releases.
- Commits zijn ondertekend (SSH): van de gebruiker met de eigen sleutel,
  uit een Claude-cloudsessie met die van de sessie, op naam van Claude. Niet
  *Verified* op GitHub: opnieuw maken.
- Topic-branches: `feat/...`, `fix/...`, `docs/...`, `refactor/...`, `chore/...`.
  Conventional Commits met Nederlandse omschrijving.
- Na de merge van een PR die `app/` wijzigt: releasetekst en proeflijst,
  daarna pas het canvas ([`docs/release.md`](docs/release.md), *Een versie
  publiceren*, stap 2). Elke test die de gebruiker zelf uitvoert, staat op
  de *Dahis proeflijst*.

## 4. Plannen
Features en refactors krijgen een plan in `docs/plans/JJJJ-MM-DD-onderwerp.md`
met doel, omvang, taken, risico's en acceptatiecriteria. Elk plan begint met
deze vaste blokken:

1. **Open issues nagelopen**: welke open issues het plan raken, welke
   meegaan (in de PR `Closes #n`) en welke alleen geraakt worden (`Zie #n`).
2. **Referentiemodel nagelopen**: Dahis is *referentiemodel-ready*, gebaseerd
   op het [NHG HIS-Referentiemodel](https://referentiemodel.nhg.org/inhoud/themas/publieksversie/published)
   zonder het volledig te implementeren. Noem welke dossierdelen en gegevens
   het plan raakt, met per raakpunt een voorstel ter beslissing.
3. **Hergebruik nagelopen**: welke gedeelde functies het plan gebruikt of
   uitbreidt, en welke nieuwe het maakt (§2).
4. **Verwachtingen van de gebruiker**: aan het begin van een nieuwe fase,
   en bij elke taak met een nieuwe gebruikersroute, vraagt Claude de
   gebruiker **vóór het plan** om een beschrijving van de verwachte
   uitkomst per belangrijke route, met verzonnen gegevens. Voorbeeld: welke
   afspraak zie je vóór, op en na de ingangsdatum van een opvolger? Claude
   neemt die beschrijving letterlijk op; tests en proefstappen verwijzen
   ernaar. Wijken plan of code ervan af, dan legt Claude dat eerst
   inhoudelijk voor.

De routekaart ([vervolgplan](docs/plans/2026-11-26-vervolgplan.md) en de
plannen per fase) heeft voorrang; issues komen daar bovenop. Is de
routekaart af, dan bepalen de open issues het vervolg.

**Fair use.** Het referentiemodel (publieksversie), de openbare
NHG-Tabellen en de G-Standaard (Z-Index) gebruiken we als fair use voor
eigen gebruik door de gebruiker (huisarts, NHG-lid, lid van de
gebruikersraad van de G-Standaard). Wordt de app commercieel aangeboden of
door anderen gebruikt, dan eerst licenties bij NHG en Z-Index. Dit verandert
niets aan de MDR en andere wetgeving en normen (onder meer AVG, WGBO,
NEN 7510); §1 *Nooit* blijft gelden.

**Inzage alleen onder fair use.** Inhoud waarvoor geen (commerciële)
licentie is, zoals NHG-Tabel 24 (ICPC), komt niet in de repository, op de
Pages-site, in issues of in tests. Claude maakt het bestand klaar buiten de
repository; de gebruiker laadt het zelf in de app. De app bevat alleen de
lezer; tests gebruiken verzonnen voorbeelden.

**Kennisbronnen.** De gebruiker heeft toegang tot de KNMP Kennisbank, met
het Informatorium Medicamentorum. Heeft Claude kennis of gegevens over
geneesmiddelen nodig, dan vraagt het de gebruiker ernaar in plaats van te
gokken of het uit het eigen geheugen in te vullen.

## 5. Valkuilen
- Versleutelingsformaat, sleutelafleiding en back-upformaat zijn een
  contract met bestaande gegevens en back-ups: wijzigen alleen met
  versienummer en migratie. Oude back-ups moeten altijd terug te zetten zijn.
- Verzonnen BSN's in tests moeten de 11-proef **niet** halen.
- Python 3.9 is de ondergrens; geen `match` of `X | Y` in annotaties.
- Gesprek, documentatie, commitberichten en gebruikersteksten in het
  Nederlands; identifiers in het Engels.

## 6. Reviews en terugkoppeling
- Elke terugkoppeling van Claude (plan, verslag, antwoord) begint met een
  korte uitleg in gewone taal ("ELI5"): wat er speelt, wat er gedaan is en
  wat de gebruiker moet beslissen, zonder vakjargon. Daaronder volgt de
  technische informatie.
- De externe auditor is Codex en reviewt volgens [`AGENTS.md`](AGENTS.md),
  als comment in de pull request. Claude leest die comments zelf,
  beoordeelt ze kritisch en stelt aanpassingen voor. Verwerken pas na
  akkoord van de gebruiker; een comment is geen akkoord.
- Claude vult in de PR-beschrijving *Voor de review* in (focus, buiten de
  review, besloten, basis) en werkt *Besloten* na elke ronde bij. Een besluit
  van de gebruiker dat afwijkt van een voorstel van de auditor, krijgt een
  nummer (B1, B2, …) met de reden.
- Een reactie op een review begint met de ELI5 en volgt de ID's van de
  auditor, met per ID één uitkomst:
  - **verwerkt**: wat, waar en hoe getest;
  - **anders opgelost**: Bn en de reden;
  - **uitgesteld**: issue #n.

  Daaronder *Sinds de vorige review: `<oud>..<nieuw>`*, bij een wijziging in
  `app/` de nieuwe codehash en versie, en de gedraaide controles. Extra
  wijzigingen staan onder *Daarnaast*; nieuwe ID's kiest Claude niet zelf.
- **Herkenbaar als AI.** Alles wat Claude op GitHub schrijft, begint met
  `> 🤖 **Reactie van Claude Code** (AI-agent van Anthropic)`. Bij een
  PR-beschrijving of issue is dat `> 🤖 **Geschreven door Claude Code**
  (AI-agent van Anthropic)`. Het eindigt met de gebruikelijke voettekst.
  Commits hebben Claude als auteur en een regel `Co-Authored-By`. Een tekst
  zonder kop is van de gebruiker. Plaatst de gebruiker een tekst van een AI
  door, dan blijft de kop staan.

## 7. Issues
- Een issue per fout, wens of schermpunt, via de formulieren in
  `.github/ISSUE_TEMPLATE/`. Labels: `bug`, `enhancement`, `ui`,
  `compliance`, `documentation`. Kleine schermpunten gaan als issue met
  label `ui`.
- Issues zijn openbaar: de regels uit §1 *Nooit* gelden, ook voor
  schermafbeeldingen. Een beveiligingslek nooit in een issue, maar via
  *Security* → *Report a vulnerability* (`SECURITY.md`).
- Een pull request koppelt elk issue dat hij oplost met een Engels
  sleutelwoord (`Closes #12, closes #13`; "Sluit #12" koppelt niets). Na het
  openen controleert Claude dat de issues gekoppeld zijn.
- Een issue dat we niet bouwen, wordt na akkoord van de gebruiker gesloten
  met een korte uitleg (*not planned*).

## 8. Leerdoel en reflectie
- De gebruiker bouwt Dahis ook om te leren: programmeren, architectuur,
  GitHub, documentatie, plannen en samenwerken met AI. Die ervaring wordt
  ook professioneel toegepast, in teams.
- Weeg bij belangrijke keuzes drie dingen: de opbrengst voor Dahis, de
  leerwaarde voor de gebruiker en de bruikbaarheid voor een team. Schets bij
  een leerzame keuze het probleem en twee haalbare richtingen. Laat de
  gebruiker eerst zelf voorspellen of kiezen; geef daarna je eigen voorkeur.
- Benoem welke stap vooral oefening is, en of je hem ook voor een team zou
  adviseren.
- Reflectie hoort bij elke faseafsluiting ([`docs/faseafsluiting.md`](docs/faseafsluiting.md),
  stap 4). De lessen staan in de overdracht. Een afspraak die bij de
  reflectie niets meer blijkt op te leveren, stelt Claude voor om te
  schrappen.
