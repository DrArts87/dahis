# Vóór echte dossiers

Wat af moet zijn voordat er echte **patiëntgegevens** in Dahis komen. Hoort
bij plan fase 1 §7 (*Voorwaarde voor echte dossiers*) en het
[vervolgplan](../plans/2026-11-26-vervolgplan.md). Bijgewerkt in de
compliance-toets van 2026-11-26. Vink af in de PR waarin het gebeurt, met
bewijs.

**Eigen gegevens van de voorschrijver** (de gebruiker zelf) mogen na stap D2,
ook voordat deze lijst af is (besluit gebruiker 2026-11-26). Stap D2 zit in
versie 0.5.0: vanaf die release mogen de eigen gegevens in de app.

## Techniek
| | Punt | Wie | Bewijs of stap |
|---|---|---|---|
| ☑ | Back-up gemaakt en op een lege opslag teruggezet, met wachtwoord én herstelsleutel, op de OnePlus | Gebruiker | Taak 10 stap F, G |
| ☑ | Na herstel met een nieuw wachtwoord opent de app normaal | Gebruiker | Taak 10 stap F |
| ☑ | Tests bij onderbreking (onboarding, schrijfactie, terugzetten) | Claude, CI | Taak 10 stap K; `tests/browser.mjs` in CI (Browsertests (Chrome)) |
| ☑ | Verschuldigde volledige controle met schade laat de opslag ongewijzigd | CI | `tests/browser.mjs` |
| ☑ | Limieten in `formaat.md` §2.4 gemeten en vastgesteld | Gebruiker | Taak 5–7 |
| ☑ | PBKDF2 standaard 2.000.000 en wachttijd na wisselen van app | Claude | Stap D1, versie 0.4.0 ([plan D1](../plans/2026-11-26-d1-vergrendelen.md)); `tests/controller.test.mjs`, `tests/vault.test.mjs` |
| ☑ | Patiëntenbestand met logging van inzage en wijziging (NEN 7513) | Claude | Stap E (fase 2): E1–E4, 0.6.0–0.7.2; per dossier *Dossier log*. De formele toets aan NEN 7513 hoort bij de review (E6) |
| ☑ | Volledige review van de keten door de auditor | Gebruiker, auditor | [#83](https://github.com/DrArts87/dahis/issues/83), [reviewgids](../reviews/2026-12-keten.md): eerste ronde en herreview (2026-12-11), R1–R5 afgehandeld (#84), NEN-tabel getoetst. Eindoordeel van de auditor op #86 (2026-12-12): *technisch akkoord voor echte dossiers*; vervolgpunt R1 (P3) is [#87](https://github.com/DrArts87/dahis/issues/87) |
| ☑ | Formaat 1 *vastgesteld* (eigen PR, na de review) | Claude, gebruiker | 2026-12-12, plan E6 stap E6d: `formaat.md` *vastgesteld* (commit `e006744`, app 0.8.2); twee testbestanden en `vectoren.json` bevroren (`tests/testbestand.test.mjs`), terugzetten in Node en Chrome |
| ☑ | Back-upstatus met een bevestigde externe kopie: de herinnering mag niet wegvallen als het bestand de telefoon niet heeft verlaten (direct vergrendelen, app sluiten, mislukte upload) | Claude, gebruiker | [#24](https://github.com/DrArts87/dahis/issues/24); review PR #23. Gebouwd in 0.8.0 (plan E5b): vinkje na downloaden, regel `verify_backup` `confirmed`, `backup_confirmed_at` (`formaat.md` §11.3 stap 6); `tests/controller.test.mjs`, `tests/vault.test.mjs`, `tests/browser.mjs`. Proef 0.8.0 op de OnePlus in orde (2026-12-09); vanaf 0.8.2 telt de herinnering vanaf de beveiligde regel (review keten R2), proef 0.8.2 in orde (2026-12-11) |
| ☐ | Eisen aan een recept nagelopen (Geneesmiddelenwet, Opiumwet) | Claude, gebruiker | Toets in F0 klaar: [recept-eisen.md](recept-eisen.md) (2026-12-12). Nog: gebouwd volgens de checklist (F4), proef met een apotheker (F5), afvinken in F6 |

## Organisatie
| | Punt | Wie | Bewijs of stap |
|---|---|---|---|
| ☑ | Private vulnerability reporting en secret scanning aan | Gebruiker | 2026-11-26 |
| ☑ | Branchbescherming met vier verplichte controles | Gebruiker | 2026-11-26 |
| ☑ | Onderhoud in de agenda (hersteltest, updates, jaarlijkse herziening) | Claude | Agenda *App onderhoud*: updates elke maand vanaf 5 december 2026, hersteltest elk kwartaal vanaf 9 januari 2027, herziening elk jaar vanaf 27 november 2027 |
| ☑ | Tweestapsverificatie op het GitHub-account (een release is code die de telefoon na akkoord draait) | Gebruiker | Bevestigd 2026-11-26; [DPIA](dpia.md) §6 |
| ☑ | DPIA aangevuld (punten **Open**) en het besluit ondertekend | Gebruiker | 2026-11-26; open punten ingevuld in het besluit (lokaal op de laptop; aanvulling over de back-ups 2026-12-12), [`dpia.md`](dpia.md) |
| ☑ | Incidentenregister aangelegd (alleen patiëntnummers) | Gebruiker | 2026-11-26; sinds 2026-12-12 lokaal op de laptop |
| ☑ | Checklist apparaten ingevuld (telefoon en laptop: biometrische vergrendeling, versleuteling, updates, wissen op afstand) | Gebruiker | 2026-11-26; lokaal op de laptop |
| ☑ | Herstelsleutel op papier op een veilige plek, niet bij de telefoon | Gebruiker | 2026-11-26, besluitenlog (alleen "gedaan", niet de plek) |
| ☐ | Eerste hersteltest volgens de [herstelprocedure](herstelprocedure.md) §6 | Gebruiker | Januari 2027, of eerder |
| ☑ | Cloudopslag van back-ups beoordeeld: toegestane bestemmingen, rol van de aanbieder, art. 28 AVG, doorgifte buiten de EER, verwijderen inclusief prullenbak en versiegeschiedenis | Gebruiker | [#25](https://github.com/DrArts87/dahis/issues/25), 2026-12-12: geen cloudopslag; back-ups alleen op telefoon, laptop en USB-stick ([`avg.md`](avg.md) C1–C5); app-teksten in 0.8.3 |
| ☑ | Praktijkproef sessies op de OnePlus (stap D1) | Gebruiker | 2026-11-26, versie 0.4.0, [plan D1](../plans/2026-11-26-d1-vergrendelen.md); delen mislukt (knop verwijderd in 0.4.2, [#30](https://github.com/DrArts87/dahis/issues/30)) |
| ☑ | Voorbeeld in Recente apps zonder gegevens, of restrisico vastgelegd | Gebruiker | Proef 0.4.2: voorbeeld toont gegevens; restrisico geaccepteerd 2026-11-26 (`nen7510.md`, [DPIA](dpia.md) §6); [#33](https://github.com/DrArts87/dahis/issues/33) |
| ☐ | Betrokkenen informeren dat er een dossier wordt bijgehouden (`avg.md`) | Gebruiker | Bij elk nieuw dossier, vastgelegd in het dossier |
