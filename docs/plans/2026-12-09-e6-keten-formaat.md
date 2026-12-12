# Plan E6: review van de keten en formaat 1 vaststellen

Status: afgerond (2026-12-12). E6a–E6d op `main` (#80, #82, #84, #85, #86);
eindoordeel van de auditor: technisch akkoord voor echte dossiers
Datum: 2026-12-09
Hoort bij: [plan fase 2](2026-11-26-fase-2-patientenbestand.md), stap E6
Soort: `docs`, `test` en `fix`; geen nieuwe functies, geen release (behalve
een fix uit de review)

## Doel
Fase 2 afsluiten zodat er echte dossiers in Dahis mogen. Daarvoor moeten
drie open punten van de lijst
[vóór echte dossiers](../compliance/voor-echte-dossiers.md) dicht:
1. **Volledige review van de keten** door de auditor: formaat, crypto,
   opslag, logboek, back-up, sessies en de update-route, in hun samenhang.
2. **Formaat 1 *vastgesteld***: vanaf dan is `formaat.md` een contract.
   Elke wijziging kost dan een nieuw formaatnummer en een migratie
   (`CLAUDE.md` §5).
3. **#25 (cloudopslag, art. 28 AVG)**: dit beoordeelt de gebruiker zelf.

## Open issues nagelopen
| Issue | Wat | Advies | Waarom |
|---|---|---|---|
| [#79](https://github.com/DrArts87/dahis/issues/79) | Navigatietest over alle routes voor Dossier log en Logboek | **Mee, als eerste stap (fix 0.8.1)** | Hetzelfde soort fout als R2–R5 in #78. Beter vóór de review dicht, zodat de auditor niet opnieuw ronde na ronde op dit patroon stuit |
| [#25](https://github.com/DrArts87/dahis/issues/25) | Cloudopslag back-ups, art. 28 AVG | **Geraakt**; beoordeling door de gebruiker | Moet af vóór echte dossiers, maar is geen code. Claude zet in `avg.md` de vijf vragen uit het issue klaar als invulkader, zonder antwoorden (geen juridisch advies). De gebruiker vult in. Sluiten na het invullen (`Closes #25` in die PR) |
| [#77](https://github.com/DrArts87/dahis/issues/77) | Tekengrootte instellen | Niet in E6 | Wens, geen gat. Een instelling verandert het formaat niet (settings-record bestaat al). Na E6 |
| [#73](https://github.com/DrArts87/dahis/issues/73) | Alle patiënten sorteren | Niet in E6 | Alleen in het geheugen; na E6 |
| [#30](https://github.com/DrArts87/dahis/issues/30), [#33](https://github.com/DrArts87/dahis/issues/33) | Delen mislukt; Recente apps | Niet in E6 | Restrisico's die al zijn vastgelegd; de auditor ziet ze in de reviewgids |
| [#18](https://github.com/DrArts87/dahis/issues/18) | Biometrie (WebAuthn-PRF) | Niet in E6 | Komt later met een nieuw formaatnummer en een migratie. Formaat 1 laat daar ruimte voor (§14) |
| [#54](https://github.com/DrArts87/dahis/issues/54) | Fase 3 volgens Medicatieproces 9 | Niet in E6 | Eigen plan na E6 |

Ook nagelopen:
- **#24** is gebouwd in 0.8.0. Afvinken op de lijst *vóór echte dossiers*
  na de proef van 0.8.0 op de OnePlus.
- **Proef 0.8.0** staat nog open (overgeslagen, 2026-12-09). Formaat 1
  vaststellen pas na die proef: blijkt er dan iets aan de werkstand of de
  bevestigde back-up te moeten veranderen, dan kan dat nog zonder migratie.
- **`overdracht.md`**: de regel van E5b krijgt het echte PR-nummer #78.

## Referentiemodel nagelopen
E6 voegt geen gegevens toe. Het raakt het model op twee plekken:

| Raakpunt | Analyse en voorstel |
|---|---|
| R1, R2, R5, R6, R7 (gegevensmodel) | Volgens het plan fase 2 moeten die vaststaan vóór formaat 1. Ze zijn besloten en gebouwd in E1–E3. Voorstel: in de reviewgids per raakpunt het besluit en de plek in het formaat noemen, zodat de auditor het nagaat. Geen nieuwe besluiten, tenzij de review een gat vindt |
| L13: formele toets aan NEN 7513 ([`logboek-referentiemodel.md`](../compliance/logboek-referentiemodel.md)) | Hoort bij E6. Claude kan de tekst van NEN 7513 niet inzien (betaalde norm). **Voorstel:** Claude maakt een toetstabel per eis zoals die openbaar bekend is (wie, wat, wanneer, welk object, resultaat, integriteit, bewaartermijn, inzage in het log), met per eis waar Dahis het doet en welke test het aantoont. De gebruiker controleert die tabel tegen de eigen uitgave van de norm, of laat de auditor dat doen. Afwijkingen bij één gebruiker (L3, L6, L11, L12) staan er met hun reden bij |

## Omvang en taken
Vier kleine PR's achter elkaar, elk met een eigen review:

| Stap | PR | Wat | Versie |
|---|---|---|---|
| E6a | `fix/navigatie-logboeken` | #79: voor *Dossier log* en *Logboek* dezelfde vaste regel als voor *Eerdere versies* (R4): één toestand, één ingang, één uitgang. Een test over alle routes die na elke stap de regel controleert. Eerst onderzoeken; gaat een route al goed, dan alleen de test. Ook de regel in `overdracht.md` (#78) | 0.8.1 |
| E6b | `docs/reviewgids-keten` | **Reviewgids** `docs/reviews/2026-12-keten.md`: wat de keten is, welke beloften het formaat doet (§1), per belofte de code en de tests, de bewuste afwijkingen en restrisico's (§16, #30, #33), de raakpunten R1–R7, de NEN 7513-toetstabel (L13). Plus het invulkader voor #25 in `avg.md`. Daarna vraagt de gebruiker de review aan op een issue *Review van de keten (E6)* met het label `review-gevraagd` ([werkwijze](../codex-reviewworkflow.md)), op een vaste commit van `main` | geen release |
| E6c | `fix/...` per bevinding | Bevindingen van de auditor, zoals altijd: voorstel, akkoord, verwerken, herreview. Wat het formaat raakt, gaat erin vóór E6d | 0.8.x |
| E6d | `docs/formaat-1-vastgesteld` | Formaat 1 **vastgesteld**: zie hieronder | geen release, tenzij een test of `vault.js` verandert |

### E6d: wat "vaststellen" concreet is
- `formaat.md`: de status wordt *vastgesteld* met datum, de commit en de
  codehash. Het voorbehoud "kan nog zonder migratie wijzigen" gaat eruit.
  §17 blijft (wat na de alpha komt, krijgt een nieuw formaatnummer).
- **Nieuw testbestand van formaat 1.** Het huidige
  `tests/fixtures/testbestand-formaat-1.json` stamt uit fase 1 en bevat geen
  patiënten. Voorstel: het opnieuw maken met `tests/maak_testbestand.mjs`,
  aangevuld met verzonnen fase 2-gegevens: patiënten (BSN's die de 11-proef
  niet halen), overgevoeligheden, episodes, een correctie (meerdere
  versies), een vernietigd dossier, de teller van patiëntnummers en een
  bevestigde back-up. Het oude bestand blijft er ook in, als
  `testbestand-formaat-1-fase-1.json`, zodat ook die back-ups terug te
  zetten blijven.
- **Bevriezen.** Een test controleert de SHA-256 van beide testbestanden en
  van `vectoren.json`, zodat niemand ze later per ongeluk opnieuw maakt in
  plaats van een nieuw formaat te beginnen.
- Lijst *vóór echte dossiers*: review en formaat 1 op ☑, met bewijs.

## Risico's
| Risico | Maatregel |
|---|---|
| De review vindt iets dat het formaat raakt | Precies daarom vóór het vaststellen. Na E6d alleen nog met een nieuw formaatnummer |
| Reviewrondes blijven nieuwe fouten vinden, zoals in #78 | E6a eerst; in de gids staan de vaste regels per scherm, zodat de auditor gericht kan zoeken |
| Een te groot reviewverzoek geeft een oppervlakkige review | De gids deelt de keten op in delen (formaat en crypto, opslag en logboek, back-up, sessies en controller, update-route). Lukt het niet in één ronde, dan per deel een ronde |
| NEN 7513 niet echt getoetst | De tabel noemt per eis de bron. De gebruiker of de auditor toetst tegen de norm zelf |
| Echte gegevens vóór het einde van E6 | Alleen testgegevens tot alle punten op ☑ staan, ook #25 |

## Acceptatiecriteria
- #79: de routetest slaagt en faalt zonder de fix (of is alleen een test,
  als alles al goed ging); de volledige set uit `CLAUDE.md` §2 slaagt.
- De auditor heeft de keten gereviewd met het oordeel *mergen* of *akkoord
  voor echte dossiers*; elke bevinding is verwerkt, anders opgelost (Bn) of
  uitgesteld met een issue dat formaat 1 niet raakt.
- De NEN 7513-tabel is door de gebruiker of de auditor nagelopen.
- Formaat 1 staat op *vastgesteld*. Beide testbestanden zijn terug te zetten,
  in Node en in de browser, en hun hashes zijn bevroren.
- #25 is door de gebruiker ingevuld en gesloten.
- Op de lijst *vóór echte dossiers* staan alle punten van Techniek op ☑,
  behalve de recepteisen (fase 3).

## Uitkomst proeven op de OnePlus
- **0.8.0** (2026-12-09, *Dahis proeflijst*): stap 1–8 in orde, zonder
  opmerkingen; stap 9 (na 8 uur het zoekscherm) nog niet gedaan.
- **0.8.1** is niet apart uitgebracht; de stappen zitten in de proef van
  0.8.2.
- **0.8.2** (2026-12-11, release `v0.8.2`, codehash `25b3da3d…4961d`): stap
  r1, r2 en t1–t6, t8 en t9 in orde, zonder opmerkingen. Stap t7
  (vergrendelen op *Dossier log*) is niet gedaan; het gedrag is gedekt door
  de routetest uit #79 en kan bij een volgende proef mee.
- **0.8.2, aanvulling na de herreview** (2026-12-12): h1 (downloaden zonder
  bevestigen), h2 (direct sluiten), h3 (mislukte upload) en h4 (vergrendelen
  op *Dossier log*, alsnog t7) in orde. De herinnering blijft staan tot de
  gebruiker bevestigt.
- **NEN 7513:2024**: N7, N13 en N14 door de gebruiker getoetst aan de
  normtekst (2026-12-12): geen nieuwe bevindingen.

