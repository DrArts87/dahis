# Plan E2: patiëntenlijst, zoeken en nieuwe patiënt

Status: akkoord gebruiker 2026-11-28 (besluiten hieronder)
Datum: 2026-11-28
Hoort bij: [plan fase 2](2026-11-26-fase-2-patientenbestand.md) taak E2
Soort: `feat`, één PR; eerste release met UI van fase 2 (0.5.3 en 0.6.0 gaan
mee)

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#46](https://github.com/DrArts87/dahis/issues/46) galago op lege schermen | Mee (`Closes #46`): de lege lijst met patiënten en het lege scherm Recepten |
| [#58](https://github.com/DrArts87/dahis/issues/58) patiëntnummer zonder de hele dossierhistorie | Mee (`Closes #58`): beslispunt 4 |
| [#27](https://github.com/DrArts87/dahis/issues/27) browsertest via de echte schermen | Niet in deze PR; direct daarna als E2b, vóór E3 (`Zie #27`) |
| [#53](https://github.com/DrArts87/dahis/issues/53) logboek en referentiemodel | Geraakt: E2 opent nog geen dossier, dus nog geen `view` (`Zie #53`) |
| [#43](https://github.com/DrArts87/dahis/issues/43), [#44](https://github.com/DrArts87/dahis/issues/44) | Niet geraakt (E5) |
| [#18](https://github.com/DrArts87/dahis/issues/18), [#24](https://github.com/DrArts87/dahis/issues/24), [#25](https://github.com/DrArts87/dahis/issues/25), [#30](https://github.com/DrArts87/dahis/issues/30), [#33](https://github.com/DrArts87/dahis/issues/33), [#52](https://github.com/DrArts87/dahis/issues/52), [#54](https://github.com/DrArts87/dahis/issues/54), [#55](https://github.com/DrArts87/dahis/issues/55) | Niet geraakt |

## Referentiemodel nagelopen
Geraakt: praktijkdossierdeel
[Patiëntenadministratie](https://referentiemodel.nhg.org/node/1846) (zoeken,
dossier openen, in- en uitschrijven, samenvoegen) en medisch gegeven
[Patiënt](https://referentiemodel.nhg.org/node/1677) (melding bij gelijke
achternaam en geboortedatum, meerling).

| Raakpunt | Voorstel ter beslissing |
|---|---|
| R3 Meerling | **Besloten 2026-11-28: zoals het model, met de vlag.** Bij een patiënt met dezelfde geslachtsnaam en geboortedatum als een bestaand dossier (zonder verschil in hoofdletters en accenten) een waarschuwing met nummer en naam. Keuzes: *Meerling: beide markeren en opslaan* (veld `multiple_birth` bij beide dossiers, in één transactie), *Geen meerling, toch opslaan*, of *Terug*. De vlag is ook in het formulier aan of uit te zetten en staat in de lijst en bij de persoonsgegevens |
| R4 In- en uitschrijven, samenvoegen | **Besloten 2026-11-28:** niet in E2. Alle patiënten zijn actief. Uitschrijven (inactief, reden volgens NHG-Tabel 9) en samenvoegen van dubbele dossiers komen later, na E3; de waarschuwing van R3 voorkomt dubbele dossiers zoveel mogelijk |
| Zoeken | Zoals het model: zoeken in de patiënten van de praktijk om een dossier te openen. Op naam, geboortedatum (dd-mm-jjjj of jjjj-mm-dd) of patiëntnummer; alleen in het geheugen |

## In het kort
Het tabblad Patiënten werkt: een lijst op naam, zoeken, een formulier om
een patiënt toe te voegen met de controle op het BSN en op een mogelijke
meerling, en een patiënt openen: de persoonsgegevens bekijken (met een regel
`view` in het logboek) en wijzigen. Bij een lege lijst staat de galago op de
achtergrond. De rest van het dossier (overgevoeligheden, episodes,
vernietigen) komt in E3. Ontworpen op
het canvas (Voorstellen, `E2 …`). Daarna de eerste release van fase 2, met
een proef op de OnePlus; nog steeds alleen testgegevens.

## Taken
1. **Lijst** (`app.js`, tabblad Patiënten):
   - knop *Nieuwe patiënt*; zoekveld (alleen bij één of meer patiënten);
     aantal; rijen met naam (`displayName`), geboortedatum (dd-mm-jjjj),
     nummer en relatie;
   - zoeken in het geheugen; de zoektekst wordt niet bewaard (niet in de
     werkstand) en is weg na vergrendelen;
   - geen resultaat: melding met voorbeeld;
   - een rij opent de patiënt (taak 3b).
2. **Lege toestand (#46)**: de galago (`app/img/galago-open.svg`) gedempt op
   de achtergrond, decoratief (`alt=""`), contrast van de tekst ≥ 4,5:1 in
   licht en donker; ook op Recepten.
3. **Nieuwe patiënt** (subscherm `patient-new`, met terug naar de lijst):
   - velden uit `patient.js` in groepen (naam, geboorte en geslacht,
     relatie, identificatie, adres en contact, zorg), keuzes volgens de
     NHG-Tabellen 42 en 4, de naam van de echtgenoot of het pseudoniem
     alleen bij dat naamgebruik, voorbeeld "In de lijst: …";
   - fout per veld in rood, invoer blijft staan; velden als werkvelden;
   - **controle bij opslaan**: waarschuwingen (BSN, meerling) op een
     eigen scherm met *Terug naar het formulier* en *Toch opslaan*;
   - na opslaan terug naar de lijst met "Patiënt DH… opgeslagen".
3b. **Patiënt openen** (subscherm `patient`): eerst een regel `view` in het
   logboek (formaat §8.2: `kind`, `record_id`, `version`, zonder inhoud), pas
   daarna de persoonsgegevens op het scherm; mislukt het loggen, dan opent
   het dossier niet. Eén regel per keer dat de gebruiker het dossier opent;
   opnieuw tekenen, terugkomen in de app binnen de wachttijd of terug uit
   *Wijzigen* geeft geen nieuwe regel (besluit 5 van het plan fase 2).
   *Wijzigen* opent hetzelfde formulier met de bewaarde gegevens
   (`updatePatient`, nummer blijft).
4. **Meerling (R3)**: controle in de controller (vergelijkt met de lijst in
   het geheugen), waarschuwing `patient.warn.twin` met nummer en naam.
5. **#58** (optie A, besluit B1): het hoogste nummer van de bestaande
   patiënten wordt één keer bepaald bij het inlezen na ontgrendelen en in
   het geheugen bijgehouden; per registratie leest de schrijfwachtrij alleen
   de teller (met historie) en zo nodig het logboek. De controles van #56
   blijven; hun tests blijven slagen.
6. **Snelheid meten**: patiënten inlezen na ontgrendelen en een nieuwe
   patiënt opslaan, bij 100, 1.000 en 5.000 verzonnen dossiers (nep-opslag in
   het geheugen, zoals de andere metingen); uitslag in `formaat.md` §2.4 of
   het plan.
7. **Teksten** in `i18n/nl.js` (labels, hints, fouten, waarschuwingen,
   meldingen).
8. **Tests**: controller (meerling, zoeken als functie, #58 met de bestaande
   tests van #56), `dom`/`i18n`, browsertests waar zinvol; alle controles uit
   `CLAUDE.md` §2.
9. **Canvas**: de voorstellen gelijk houden aan de code; na de merge naar
   Productie (tweede bericht).
10. **Documenten**: plan fase 2, overdracht, `avg.md` (zoeken alleen in het
    geheugen), `nen7510.md` waar nodig.

## Risico's
| Risico | Maatregel |
|---|---|
| Namen in de werkstand of op schijf via het zoekveld | Zoektekst niet in de werkstand; formulier van de nieuwe patiënt alleen in het geheugen (`NullWorkStore`); test |
| Patiëntgegevens zichtbaar in Recente apps | Bestaand restrisico #33; geen nieuwe maatregel |
| Te traag bij veel dossiers | Meting bij 100, 1.000 en 5.000 (taak 6); #58 |
| Echte gegevens in de proef | Releasetekst en proef: alleen testgegevens tot de review van de keten |
| Werk van de E3-schermen nu al ontwerpen | Rijen openen nog niets; E3 krijgt een eigen plan en canvas |

## Acceptatiecriteria
- Lijst, zoeken, lege toestand en *Nieuwe patiënt* werken zoals op het
  canvas, op 360 × 640 en 390 × 844, in licht en donker.
- Een BSN dat de 11-proef niet haalt en een mogelijke meerling geven een
  waarschuwing; opslaan pas na *Toch opslaan*.
- Na vergrendelen staan er geen patiëntgegevens of zoektekst meer in het
  geheugen of de werkstand.
- Registreren blijft vlot bij 5.000 dossiers (meting in het plan).
- Alle controles uit `CLAUDE.md` §2 slagen; proef op de OnePlus in orde.

## Beslispunten (besloten 2026-11-28)
| # | Besluit |
|---|---|
| 1 | R3 met de vlag *meerling* al in E2 |
| 2 | R4 later (na E3) |
| 3 | Rijen openen de patiënt al in E2, met `view` in het logboek |
| 4 | #58 optie A. **B1**: het vangnet (hoogste bestaande nummer) komt uit het geheugen, opgebouwd uit dezelfde opslag bij het ontgrendelen, in plaats van per registratie uit de opslag (voorstel Codex in #56). Reden: registreren blijft vlot bij duizenden dossiers; de tellerhistorie en het logboek worden wel per registratie op de opslag van de transactie gecontroleerd |
| 5 | Versie 0.6.1 met release; de releasetekst noemt ook 0.5.3 en 0.6.0 |

### Oorspronkelijke voorstellen
1. R3: waarschuwing bij gelijke geslachtsnaam en geboortedatum, zonder vlag
   "meerling" in E2.
2. R4: in- en uitschrijven en samenvoegen niet in E2, maar na E3.
3. Rijen in de lijst openen in E2 nog geen dossier; openen (met `view` in het
   logboek) komt in E3. Alternatief: nu al openen met alleen de
   persoonsgegevens en `view`, waardoor E3 kleiner wordt.
4. #58, de uitgifte van het patiëntnummer:
   - **A (advies)**: het hoogste uitgegeven nummer één keer bepalen bij het
     inlezen na ontgrendelen (dat ontsleutelt toch alle dossiers), in het
     geheugen bijhouden en binnen de schrijfwachtrij bijwerken; per
     registratie alleen de tellerhistorie (een paar versies) lezen.
     Registreren wordt weer ongeveer even snel als vóór de herreview. Dit
     wijkt af van "alles op de opslag van de transactie" (Codex): het vangnet
     komt dan uit het geheugen, dat uit dezelfde opslag is opgebouwd.
   - **B**: per registratie de opslag in één doorgang groeperen en per
     dossier alleen de nieuwste versie ontsleutelen (het nummer verandert
     nooit); bij een verwijderde nieuwste versie de vorige. Blijft op de
     opslag van de transactie, maar ontsleutelt nog steeds één versie per
     dossier per registratie.
5. Versie: 0.6.1 met een release; de releasetekst noemt ook 0.5.3 (#41, #42)
   en 0.6.0 (E1).

## Uitvoering (2026-11-28)
- `app/js/patientstore.js` (nieuw): `readAllPatients`, `safeLastNumber` en
  `auditShowsPatients`, gedeeld door de controller en de meting.
- Controller: `openPatient` (eerst `view`, dan tonen), `closePatient`,
  `showPatientForm`, meerling (`possibleTwins`, keuze *Meerling* markeert
  beide in één transactie), het hoogste nummer in het geheugen (B1).
- Schermen: lijst met zoeken, lege toestand met galago (ook Recepten),
  formulier in groepen met de NHG-keuzes, controlepaneel bovenaan het
  formulier (BSN, meerling) met *Meerling: beide markeren en opslaan*,
  *Geen meerling, toch opslaan* of *Toch opslaan*, en *Terug naar het
  formulier*; persoonsgegevens bekijken en *Wijzigen*.
- Meting in Node (ontwikkelmachine, nep-opslag in het geheugen):

  | Patiënten | Inlezen na ontgrendelen | Nieuwe patiënt voorbereiden |
  |---|---|---|
  | 100 | 0,02 s | 0,01 s |
  | 1.000 | 0,14 s | 0,05 s |
  | 5.000 | 0,74 s | 0,29 s |

  Bij 5.000 patiënten mat Codex in de review van #56 1,2 s per registratie;
  nu 0,29 s, waarvan het grootste deel de toestandsdigest over alle records
  is (§7, ook vóór E1). Meting op de OnePlus: Meer → Snelheid meten →
  Patiënten, in de proef.

## Review van PR #59 (Codex, 2026-11-28)
| ID | Verwerking |
|---|---|
| R1 [P2] Bij wijzigen gingen relatie en verborgen naamvelden verloren | `readPatientForm` (`patient.js`): per veld het invoerveld, anders de werkstand, anders het bewaarde dossier; `app.js` gebruikt het bij nieuw en wijzigen. Getest: alleen de telefoon wijzigen houdt relatie, naam echtgenoot en pseudoniem; een nieuwe patiënt heeft geen terugval |
| R2 [P2] Een oude meerlingwaarschuwing kon een ander dossier markeren | Bevestigen (*Meerling*, *Toch opslaan*) geldt alleen voor de getoonde waarschuwing: vingerafdruk van invoer, waarschuwingen en kandidaten; anders eerst een nieuwe waarschuwing en niets opgeslagen. Een wijziging in het formulier laat het paneel vervallen. Getest voor meerling en BSN |

Herreview (Codex, 2026-11-28): R1 opgelost; R2 deels. Een bevestiging werd
nog geaccepteerd als er geen actieve waarschuwing meer was (na het wissen
door een wijziging in het formulier). Verwerkt: *Toch opslaan* en *Meerling*
gelden alleen bij een actieve waarschuwing met dezelfde vingerafdruk; zonder
passende waarschuwing wordt niets opgeslagen of gemarkeerd (opnieuw
waarschuwen, of de melding dat de invoer is veranderd), en de vlag meerling
wordt alleen gezet als er kandidaten zijn. Getest voor invoer die bij een
ander dossier past en voor invoer zonder kandidaat.

## Uitkomst proef (2026-11-28, versie 0.6.1, OnePlus)
| Stap | Uitkomst |
|---|---|
| 1. Bijwerken, banner leesbaar (#41) | In orde |
| 2. Lege lijst met galago (#46) | In orde |
| 3. Nieuwe patiënt, waarschuwing BSN | In orde |
| 4. Meerling | In orde |
| 5. Naamgebruik met voorvoegsels | In orde |
| 6. Zoeken | **Afwijking**: getypte letters in omgekeerde volgorde (`err` werd `rre`), #62. Opgelost in 0.6.2 |
| 7. Openen en wijzigen | In orde |
| 8. Logboek | In orde |
| 9. Icoon Snelheid meten (#42) | In orde |
| 10. Meting | 1.000 patiënten: inlezen 0,11 s, nieuwe 0,06 s; 5.000: inlezen 0,59 s, nieuwe 0,10 s |
| 11. Vergrendelen, ontgrendelen, back-up maken en controleren | In orde |

## Fix 0.6.2 (#62)
Bij elke letter in het zoekveld tekent de app opnieuw; `render()` zette de
focus terug, maar niet de cursor, die naar het begin sprong. Nu bewaart
`render()` de cursor en selectie van het veld met focus en zet die terug
(`collectCaret`/`restoreCaret` in `dom.js`); geldt voor alle tekstvelden, ook
het formulier als het controlepaneel verdwijnt. Getest in `dom.test.mjs` en
in Chromium met echt typen (`keyboard.type`), in het zoekveld en in het
formulier.
