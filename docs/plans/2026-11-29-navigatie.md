# Deelplan: navigatie rond de patiënt (zoeken rechtsboven; Dossier, SOEP, Recept)

Status: besluiten genomen 2026-11-29; canvas akkoord; gebouwd in de PR van E4 en E5 (0.7.2)
Datum: 2026-11-29
Hoort bij: [plan E4 en E5](2026-11-29-e4-overzicht.md) (zelfde PR en
release, besluit N1) en issue #72 (label `ui`)
Soort: `feat` (UI); eerst op het canvas (Voorstellen)

## Wens van de gebruiker (2026-11-29)
- Rechtsboven in de kop **zoeken naar een patiënt** (loepje) in plaats van
  *Vergrendel*.
- In het lint onderaan: **Dossier**, **SOEP**, **Recept** (en **Meer**).
- **Instellingen** verhuist naar *Meer*.

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#72](https://github.com/DrArts87/dahis/issues/72) navigatie rond de patiënt (`ui`) | Mee (`Closes #72`) |
| [#44](https://github.com/DrArts87/dahis/issues/44) Meer opsplitsen | Geraakt en meegenomen in E5: *Meer* krijgt er *Instellingen* bij |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3, Medicatieproces 9 | Geraakt: het tabblad *Recept* is de plek voor fase 3 (`Zie #54`) |
| [#33](https://github.com/DrArts87/dahis/issues/33) voorbeeld in Recente apps | Geraakt: een snelle vergrendelknop is daar de maatregel naast het afdekken; zie N2 |
| Overige open issues | Niet geraakt |

## Referentiemodel nagelopen
| Raakpunt | Analyse en voorstel |
|---|---|
| Patiënt in context | Een HIS werkt met één *geopende* patiënt; dossier, journaal en medicatie horen bij die patiënt. Dat past: het lint wordt patiëntgebonden. De regel `view` blijft bij elke keer dat je een patiënt opent (besluit 5 plan fase 2) |
| SOEP | In het model het SOEP-verslag bij een (deel)contact, gekoppeld aan een episode (dossierdeel Deelcontacten). Dat staat nog niet op de routekaart (projectplan §7 *Toekomst*: journaal). Zie N3 |
| Recept | Medicatieproces 9 (medicatieafspraak, verstrekkingsverzoek), fase 3 (#54) |

## Analyse en besluiten (gebruiker, 2026-11-29)
1. **Vergrendelen** wordt een actie in *Meer* (bovenaan). Automatisch
   vergrendelen (niets doen, wisselen van app) blijft. Restrisico: de knop is
   een tik verder; vastleggen bij *Sessies* in `nen7510.md` en bij #33.
2. **Het loepje rechtsboven** opent het zoekscherm: het oude vak
   *Patiënten*, met de **laatst ingeziene dossiers eerst** (volgorde van de
   laatste regel `view` in het logboek) en **hooguit 10 zichtbaar**. Typ je
   een zoekterm, dan zoekt het in alle patiënten (aanname, ter controle op
   het canvas). Kies je een patiënt, dan opent zijn *Dossier* (met `view`).
   De volledige lijst op naam, met *Nieuwe patiënt*, staat onder
   *Meer → Patiënten*.
3. **Het lint** heeft *Dossier*, *SOEP*, *Recept* en *Meer*. Zonder geopende
   patiënt zijn *Dossier*, *SOEP* en *Recept* vervaagd en werken ze niet;
   *Meer* werkt altijd.
4. **Kop** (canvas, 2026-11-29): de schermtitel links, rechts naast elkaar
   een rond **terug-icoon** (pijl, zonder tekst; `aria-label` zegt waarheen,
   bijvoorbeeld "Terug naar Meer") en het **loepje**. Beide knoppen staan er
   altijd; waar ze niet van toepassing zijn, zijn ze vervaagd en
   uitgeschakeld, net als het lint. Op het eerste scherm van de patiënt
   (*Dossier*) betekent terug: **de patiënt sluiten** (`aria-label`
   "Patiënt sluiten"). Onder de titel de patiëntregel, of een lege regel:
   alle koppen zijn even hoog. Vergrendelen sluit de patiënt ook.
5. **Zonder geopende patiënt** toont de app een lege pagina met de galago,
   "Zoek eerst een patiënt" en een knop *Patiënt zoeken*. Dat geldt voor alle
   tabs die over de geopende patiënt gaan (N4).
6. **SOEP** krijgt een lege pagina met de galago ("Komt later"), zoals
   *Recept* nu. SOEP komt op de routekaart als stap na de receptenmodule
   (fase 3).
7. **Gevolgen**: de nieuwe kop en het nieuwe lint gelden voor **alle
   schermen** met een kop of een lint, niet alleen voor de schermen van deze
   ronde (besluit gebruiker 2026-11-29). Ook de E3-voorstellen zijn daarop
   bijgewerkt; *Instellingen* heet onder *Meer* voortaan *Algemeen*. Op het
   canvas worden na de merge alle schermen op *Productie* bijgewerkt
   (uitzondering in `docs/ui/ontwerpcanvas.md`). `WORK_TABS` wordt
   `dossier`, `soep`, `recept`, `more`; het zoekscherm en
   *Meer → Patiënten* worden subschermen.
8. **Volgorde "laatst ingezien"**: na het ontgrendelen leest de app het
   logboek achterwaarts tot de laatste 10 verschillende patiënten met een
   regel `view` gevonden zijn (meestal een paar pagina's), en houdt die
   volgorde in het geheugen bij; er komt niets bij in de kluis.
9. **Toegankelijkheid**: het loepje heeft een `aria-label`; een vervaagde
   knop is `disabled` met een tekst voor schermlezers; doelen minstens
   44 × 44 px.

## Taken
1. Issue #72 (`ui`), aangemaakt 2026-11-29.
2. Canvas: voorstellen voor de kop (loepje, en slotje volgens N2), het
   zoekscherm, het lint, *Dossier*, *SOEP* en *Recept* zonder patiënt en met
   patiënt, en *Meer* met *Instellingen*, *Gegevens* en *Ondersteuning*.
3. Na akkoord op het canvas: bouwen in de PR van E4 en E5 (N1), met tests
   van controller en werkstand, en de proef op de OnePlus.

## Risico's
| Risico | Maatregel |
|---|---|
| Vergrendelen minder snel bereikbaar | Bovenaan *Meer*; automatisch vergrendelen blijft; restrisico in `nen7510.md` |
| Per ongeluk in het dossier van een andere patiënt werken | Patiëntregel altijd in de kop; wisselen alleen via het zoekscherm |
| Lege tabs (SOEP, Recept) wekken verwachtingen | Lege pagina met "Komt later" en een plek op de routekaart |
| Grote PR | Eigen commit voor de navigatie; canvas eerst |

## Beslispunten
| # | Vraag | Besluit (2026-11-29) |
|---|---|---|
| N1 | In dezelfde PR en release als E4 en E5 (0.7.2)? | Ja |
| N2 | Waar blijft *Vergrendel*? | Als actie in *Meer* (analyse 1) |
| N3 | Tab *SOEP* nu al? | Ja, als lege pagina "Komt later"; SOEP op de routekaart na fase 3 |
| N4 | Tabs over de patiënt zonder geopende patiënt | Lege pagina met de galago en *Patiënt zoeken*; de knoppen in het lint zijn vervaagd |
| N5 | Patiënt sluiten | Het terug-icoon op *Dossier* (analyse 4) |
