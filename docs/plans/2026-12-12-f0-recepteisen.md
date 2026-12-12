# Plan F0: toets recepteisen

Status: akkoord gebruiker 2026-12-12 (K1–K7, U6–U8); review (R1–R4)
verwerkt; uitgevoerd in PR #96
Datum: 2026-12-12
Hoort bij: [plan fase 3](2026-12-12-fase-3-medicatie.md) taak F0, issue
[#54](https://github.com/DrArts87/dahis/issues/54)
Soort: `docs`, één PR, alleen documentatie, geen release
Basis: `main` op `df0e986` (plan fase 3, #94)

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt (`Zie #54`); sluiten in F6 |
| [#52](https://github.com/DrArts87/dahis/issues/52) voorschrijver (gesloten) | V6 afgerond in de [toets voorschrijver](../compliance/voorschrijver-referentiemodel.md) (K6) |
| Overige open issues (#18, #30, #33, #73, #77, #92, #93) | Niet geraakt |

## Referentiemodel nagelopen
Geraakt: Verstrekkingsverzoek, Medicatievoorschrift-bericht, Medewerker en
Reden van voorschrijven (plan fase 3, M2, M5, M7). Geen nieuw raakpunt: F0
legt de wettelijke eisen vast. Waar die iets toevoegen aan de besluiten van
het plan fase 3, staat het als K1–K7 in de toets.

## In het kort
De gebruiker heeft voor U6 en U7 gevraagd de wetteksten zelf op te zoeken
(toestemming voor overheidswebsites) en U8 zelf beantwoord. Claude heeft de
geldende teksten gelezen via de open data van de Wettenbank en de eisen
vastgelegd in [`recept-eisen.md`](../compliance/recept-eisen.md), met per eis
de bron, het gegeven in Dahis en wat F4 bouwt en test. Nieuw tegenover het
plan fase 3: de eisen van Opiumwetbesluit art. 3 (met de uitzonderingen van
art. 8) en de verplichte reden van voorschrijven bij 23 stoffen (Regeling
Gmw art. 6.11).

## Besluiten (gebruiker, 2026-12-12)
| # | Besluit |
|---|---|
| K1 | Handtekening ook op een Opiumwetrecept volgens V6 (afgedrukt). De apotheker beoordeelt in F5 of dat voldoet; bij afwijzing wordt de lege regel de standaard (plan B) |
| K2 | Kenmerk *Opiumwetrecept (art. 3)*: lijst I en de tien stoffen van lijst II uit art. 8 lid 1, uit de naslag; bij die middelen altijd duidelijk, niet uit te zetten. Twijfelgevallen (art. 8 lid 2, vrije tekst) in het plan van F1 |
| K3 | Hoeveelheid in cijfers en letters, alleen een geheel getal; "Herhalingen: geen"; maximum per etmaal verplicht |
| K4 | De lijst van de 23 stoffen in de app; vinkje *reden op het recept* standaard uit en aan te vinken; bij de 23 stoffen altijd aan en niet uit te zetten, met "wettelijk verplicht" (na review R1); een Opiumwetrecept met een middel buiten de lijst volgt de standaard (na review R4) |
| K5 | Herdruk: "Herdruk, vervangt het recept van ‹datum›"; handtekening volgens K1 |
| K6 | Alle tien velden van de voorschrijver op het recept |
| K7 | Ontbreekt een verplicht patiëntgegeven (naam, voorletters bij Opiumwet, adres, woonplaats), dan een waarschuwing vóór het afdrukken; geen harde blokkade (review R2) |
| U8 | Dahis alleen voor recepten aan naasten, buiten de huisartsenpraktijk; geen HIS of EVS beschikbaar, zelfstandig bevoegd. Geen verder onderzoek |

## Taken
1. `docs/compliance/recept-eisen.md` (nieuw): wettelijke basis, checklist A
   (elk recept) en B (Opiumwetrecept), K1–K7, zachte normen met U8, bewuste
   afwijkingen, plek voor F5, bronnen met BWB-id en toestand.
2. [MDR-toets](../compliance/mdr.md): voorschrijfmodule, naslag, berekende
   hoeveelheid, afgedrukte handtekening, de kenmerken van K2 en K4 als
   wettelijke en administratieve eisen.
3. [Toets voorschrijver](../compliance/voorschrijver-referentiemodel.md): V6
   afgerond (K6).
4. [Projectplan](2026-11-25-projectplan.md) §5 *Recept* en *Opiumwetmiddelen*,
   §6 *Fase 3*.
5. [Vóór echte dossiers](../compliance/voor-echte-dossiers.md): bewijs bij
   *Eisen aan een recept* (blijft ☐ tot F6).
6. [Plan fase 3](2026-12-12-fase-3-medicatie.md): F0 klaar, U6–U8 en V11
   afgehandeld, M2, M3, M5 en F1/F4 bijgewerkt.
7. [Overdracht](../overdracht.md): volgende stap F1.
8. Canvas (buiten de repository): het Opiumwetblad op *Voorstellen*
   bijwerken volgens K3 en B7 (hoeveelheid in letters, maximum per etmaal,
   herhalingen), na akkoord van de gebruiker.

## Risico's
| Risico | Maatregel |
|---|---|
| Wet verkeerd gelezen | Letterlijke citaten en artikelnummers met BWB-id en toestand; "geen juridisch advies"; proef met een apotheker (F5) |
| Wet verandert vóór de afronding | Datum van lezen in de toets; opnieuw lezen in F6 |
| Afgedrukte handtekening afgewezen | Plan B in K1: lege regel als standaard |
| Koppeling van naslag aan art. 3 of de 23 stoffen mist een middel | Uitwerken in F1 met tests op verzonnen middelen; de arts blijft verantwoordelijk (art. 2 lid 1) |

## Acceptatiecriteria
- Elke eis in `recept-eisen.md` heeft een bron, een gegeven in Dahis en een
  taak of test in F4.
- K1–K7 en U8 zijn vastgelegd; behalve F5 staat er niets meer open.
- MDR-toets, toets voorschrijver, projectplan, plan fase 3, *vóór echte
  dossiers* en overdracht zijn bijgewerkt.
- `python3 tools/privacy_check.py` en `node --test tests/i18n.test.mjs`
  slagen; CI draait de selectie voor documentatie.
