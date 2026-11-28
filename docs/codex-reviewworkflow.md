# Codex-reviews aanvragen, nakijken en plaatsen

GitHub start automatisch een concept als iemand **DrArts87** als reviewer
aanvraagt op een PR naar `main`, of als **DrArts87** het label
`review-gevraagd` zet op een open PR naar `main` of een open issue.
Op een eigen PR gebruik je het label. Voor een volgende ronde haal je het
label weg en voeg je het opnieuw toe.

Het concept staat versleuteld bij de run in **Actions**. Als jij het nakijkt
en de publicatieworkflow start, zet GitHub Actions het als één comment
in dezelfde PR of hetzelfde issue. De kop noemt Codex als auteur. Jouw
akkoord op de tekst is geen akkoord om de PR te mergen.

## Eenmalig instellen

1. Laat de workflowbestanden, het hulpscript en deze handleiding via een
   afzonderlijke, ondertekende PR naar `main` gaan. Controleer de PR en
   merge zelf volgens `CLAUDE.md`.
2. Maak in **Issues → Labels** het label `review-gevraagd`. Geef het label
   bijvoorbeeld de omschrijving *Maak een Codex-concept ter goedkeuring*.
3. Open **Settings → Secrets and variables → Actions**. Voeg deze twee
   *repository secrets* toe.
   - `CODEX_OPENAI_API_KEY` bevat de sleutel van een OpenAI API-project.
     Beperk de sleutel waar mogelijk tot de Responses API en kies een
     passend API-budget. API-gebruik wordt apart gerekend.
   - `CODEX_REVIEW_PASSPHRASE` bevat een unieke, willekeurige wachtzin van
     minstens 32 tekens. Bewaar dezelfde waarde in je wachtwoordmanager.
     Oude concepten zijn na rotatie niet meer te publiceren. Vraag ze dan
     opnieuw aan.
4. Voeg op het tabblad **Variables** `CODEX_REVIEW_MODEL` toe, bijvoorbeeld
   `gpt-6.2-sol` als je API-project toegang heeft. De workflow gebruikt de
   Responses API voor tekstbeoordeling. De Python-code draait op de
   GitHub-runner. De webapp laadt hierdoor geen externe code.
5. Controleer onder **Settings → Actions → General** of de gepinde officiële
   action `actions/upload-artifact` is toegestaan. Publicatie gebruikt het
   ingebouwde `GITHUB_TOKEN` met rechten voor issue- en PR-comments. Laat
   de standaardrechten van de repository op alleen lezen staan. Een eigen
   GitHub-token en *Allow GitHub Actions to create and approve pull
   requests* zijn hiervoor overbodig.
6. Installeer op Windows [Gpg4win](https://www.gpg4win.org/) als `gpg` nog
   ontbreekt. Open daarna een nieuwe PowerShell en controleer
   `gpg --version`.

[Modelcatalogus](https://developers.openai.com/api/docs/models) ·
[GitHub Actions-instellingen](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)

## Concept nakijken en publiceren

1. Open op GitHub **Actions → Codex reviewconcept** en kies de geslaagde
   run voor jouw PR of issue. Het nummer achter `/actions/runs/` is de
   `run_id`. Schakel desgewenst GitHub Actions-meldingen in voor runs die
   je zelf start. Voor een reviewverzoek dat iemand anders start vind je
   het concept in **Actions**.
2. Download het artifact `codex-review-…` en pak de zip uit in een nieuwe
   map per run. Het artifact bevat `concept.json.gpg` en blijft zeven
   dagen bewaard. Ontsleutel het in die map in PowerShell. GPG vraagt om
   de wachtzin.

   ```powershell
   gpg --output concept.json --decrypt concept.json.gpg
   $concept = Get-Content -Raw -Encoding UTF8 .\concept.json | ConvertFrom-Json
   $concept | Select-Object repository, kind, number, run_id, attempt
   $concept.body
   (Get-FileHash .\concept.json -Algorithm SHA256).Hash
   ```

3. Controleer de bestemming en de tekst. Ben je akkoord, open **Actions →
   Codex review publiceren → Run workflow**, kies `main` en vul
   `run_id` en de SHA-256 uit PowerShell in. Met **Run workflow** geef je
   akkoord voor die exacte versie. Bij een gewenste tekstwijziging kun je
   de reactie zelf plaatsen of een nieuw concept aanvragen.
4. Open de publicatierun. In de laatste stap staat de link naar het
   commentaar. Als de PR commit, basistak, titel of omschrijving intussen
   is veranderd, of het issue een gewijzigde titel of omschrijving heeft,
   vraagt de workflow om een nieuw concept. Een intussen geplaatste
   Codex-review vraagt ook om een nieuw concept. Verwijder het
   ontsleutelde lokale bestand na beoordeling.

[GitHub Actions-meldingen](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)

## Eerste proef

Gebruik een openbaar testissue met uitsluitend verzonnen tekst. Zet het
label, controleer dat er vóór akkoord geen botcomment is, en probeer
publicatie met een onjuiste SHA-256. Die run moet stoppen. Publiceer daarna
met de juiste hash en controleer dat precies één comment verschijnt. Start
publicatie van dezelfde run nog een keer en controleer dat die geen tweede
comment oplevert. Herhaal met een test-PR en wijzig de PR-beschrijving
tussen concept en publicatie. De oude versie moet worden geweigerd.

Bij een OpenAI-fout controleer je het model, de API-sleutel en het budget.
Bij geweigerde plaatsing controleer je account, tak en GitHub Actions-beleid.
Bij een verlopen artifact vraag je een nieuw concept aan.

## Overdracht aan Claude Code

> Lees `CLAUDE.md` §1 en §6, `AGENTS.md` en deze handleiding. Codex maakt
> nu een concept na een reviewverzoek aan DrArts87 of wanneer DrArts87 het
> label `review-gevraagd` zet. Alleen DrArts87 kan via de workflow op
> `main` de exacte nagelezen versie laten plaatsen.
>
> Vul *Voor de review* in zoals gebruikelijk. Reageer op de verschenen
> publieke botcomment met ELI5, de bestaande R-ID's, de uitkomst per ID,
> genomen besluiten en de volledige commit-SHA's. Laat de gebruiker een
> volgende ronde starten. Een Codex-comment en een publicatieakkoord
> gelden allebei als feedback. De gebruiker beslist over verwerken en
> mergen.
>
> Neem deze werkwijze bij het volgende goedgekeurde documentatiemoment op
> in `CLAUDE.md` §6 en verwijs in `AGENTS.md` naar deze handleiding.
> Documenteer dat de workflow de menselijke controle expliciet in de
> Codex-voettekst meldt en dat de automatische review zelf geen tests
> draait. Houd de bestaande workflow voor handmatige reviews beschikbaar.
> Vraag apart akkoord voor documentatie- of workflowwijzigingen zoals
> `CLAUDE.md` voorschrijft.

### Technische grenzen

- De conceptworkflow leest vertrouwde regels van `main`, de PR- of
  issuetekst, geselecteerde eerdere publieke reacties en bij een PR
  een begrensde diff. Tests en code op de PR-tak worden niet uitgevoerd.
  Zet alleen materiaal dat openbaar mag zijn in de PR of het issue.
  Bestanden onder `data/` vallen buiten de diffselectie.
- De Responses API krijgt geen GitHub-token, uitvoertools of
  patiëntendatabase. De conceptworkflow heeft geen GitHub-schrijfrechten.
  De publicatieworkflow roept geen model aan.
- De publicatieworkflow vergelijkt de SHA-256, de run van herkomst,
  de bestemming, de versie en eerdere Codex-feedback. GitHub biedt voor
  een gewone comment geen atomische controle op de actuele commit.
  De tweede versiecontrole vindt daarom onmiddellijk voor plaatsing plaats.
- De huidige triggers komen uit GitHub. Voor een andere bron is een
  webhook en een afzonderlijke publicatiestap voor die bron nodig.
