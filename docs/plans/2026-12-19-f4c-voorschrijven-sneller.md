# Plan F4c: sneller voorschrijven (ster, één regel, compacter formulier)

Status: **goedgekeurd** (2026-12-19, met P1)
Datum: 2026-12-19
Hoort bij: [#54](https://github.com/DrArts87/dahis/issues/54) (fase 3),
[plan fase 3](2026-12-12-fase-3-medicatie.md) stap F4c, vervolg op
[plan F4b](2026-12-18-f4b-gegevens-en-keten.md)
Soort: `feat`; release **0.9.8** samen met F4b, met één volledige testronde
Basis: `main` op `37a31b5` (F4b gemerged, app 0.9.7)

## Doel
Voorschrijven sneller maken, volgens de wensen uit proef 0.9.5:
- **vaak voorgeschreven middelen bovenaan, met een ster** (#127);
- **zoekresultaat op één regel**; na het kiezen een ander scherm (#129);
- **compacter formulier** *Schrijf voor* (#130).

## Omvang
| Onderdeel | Issue | Formaat |
|---|---|---|
| Telling en ster in *Generiek*, *Tellingen wissen* onder Instellingen | #127 | Nieuw: kind `prescribe_count` (P1) |
| Eén regel per resultaat; na het kiezen *Achtergrondinformatie* en *Wijzigen*; *Generiek \| Product* | #129 | Geen |
| Compacter formulier, getallen kiezen zonder toetsenbord, voorgevulde doseereenheid | #130 | Geen |

Niet in F4c: wisselen binnen een behandeling (#145), stappenplan (#143),
zelf gekozen favorieten (gevulde ster, later), Visiteprint (#142).

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#127](https://github.com/DrArts87/dahis/issues/127) ster | Gaat mee (`Closes #127`); formaatwijziging, zie P1 |
| [#129](https://github.com/DrArts87/dahis/issues/129) één regel | Gaat mee (`Closes #129`) |
| [#130](https://github.com/DrArts87/dahis/issues/130) compacter formulier | Gaat mee (`Closes #130`) |
| [#124](https://github.com/DrArts87/dahis/issues/124) tekst binnen het vak | Geraakt bij velden naast elkaar; gesloten issue, de regel blijft gelden |
| [#145](https://github.com/DrArts87/dahis/issues/145) wisselen binnen een behandeling | Geraakt (`Zie #145`): *Wijzigen* na het kiezen geldt alleen bij *Schrijf voor*, niet bij het wijzigen van een behandeling |
| [#143](https://github.com/DrArts87/dahis/issues/143) stappenplan | Niet geraakt; het compactere formulier is straks de basis per stap |
| [#147](https://github.com/DrArts87/dahis/issues/147), [#148](https://github.com/DrArts87/dahis/issues/148) generieke naam en synoniemen | Geraakt: de telling hangt aan de groepssleutel; verandert die, dan begint de telling van die groep opnieuw (risico R1) |
| [#92](https://github.com/DrArts87/dahis/issues/92), [#115](https://github.com/DrArts87/dahis/issues/115) dosering en tijdseenheden | Niet geraakt; de tijdseenheden blijven een keuzelijst |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt (`Zie #54`); sluit bij F6 |
| Overige open issues | Niet geraakt |

## 2. Referentiemodel nagelopen
Bron: NHG HIS-Referentiemodel, publieksversie
([Medicatieafspraak](https://referentiemodel.nhg.org/node/9)).

| Dossierdeel | Raakpunt | Voorstel ter beslissing |
|---|---|---|
| Medicatieafspraak | Het middel en de dosering | Ongewijzigd: F4c verandert alleen hoe de arts ze invult, niet wat er wordt vastgelegd |
| – (geen dossierdeel) | De telling per middel | Geen patiëntgegeven en geen onderdeel van het dossier: een voorkeur van de voorschrijver, zoals de instellingen. Wel in de versleutelde kluis en de back-up (P1), omdat ze iets zegt over wat de arts voorschrijft. Niet in het dossier log per patiënt, wel als eigen logregel bij wissen |
| Medicatieafspraak | Doseereenheid (NHG-Tabel 25) | Voorgevuld op grond van de vorm van het middel (P4); de arts kan haar wijzigen. De eenheid komt nog steeds uit NHG-Tabel 25 met tabelversie |

## 3. Hergebruik nagelopen
| Nodig | Bestaand | Gebruik |
|---|---|---|
| Zoeken in *Generiek* | `MedicineTable.searchGeneric`, `topOf` | Uitbreiden met een telling per groep die vóór de rangorde gaat; geen tweede zoekregel |
| Groepssleutel | `group` uit `derive`, `generic_key` in `productSnapshot` | De sleutel van de telling (P1); geen eigen sleutel |
| Opslaan van een afspraak | `saveAgreement` en de transactie in `controller/medication.js` | De telling in dezelfde transactie als de nieuwe behandeling, zodat een mislukte opslag niet telt |
| Een record per installatie | `settings`, `patient_counter` | Zelfde patroon voor `prescribe_count` (normaliseren bij inlezen, onbekend valt weg) |
| Keuzes naast elkaar | `segmented` (`views/common.js`), keuzes met *Anders* bij de instellingen (`PRESETS`, `isPreset`) | Variant A (knoppen) hergebruikt `segmented` met *anders*; het *Anders*-patroon van de instellingen wordt één gedeelde functie |
| Uitklapper | `<details>` bij Eerdere versies (`views/dossier.js`) | *Achtergrondinformatie*; wordt een gedeelde functie in `views/common.js` als er een tweede gebruiker is |
| Gevaarlijke actie met bevestiging | *Alles wissen* onder Meer | *Tellingen wissen* |

Nieuwe gedeelde functies krijgen een regel in `tests/hergebruik.test.mjs`.

## 4. Verwachtingen van de gebruiker
Letterlijk van de gebruiker (2026-12-19), bij het voorbeeld: *Proefstof
500 mg tablet* (generiek) 3× voorgeschreven, *Proefstof Merk 500 mg tablet*
(product) 1×, *Proefstof 250 mg tablet* nooit.

> 1. eerste proefstof 500mg met , dan merkproduct met ster en dan proefstof 250mg. Op de regels staat stofnaam, sterkte, type middel (hier steeds tablet)
>
> Route 1: de ster staat voor de stofnaam

> 2. dit is volgens mij eerder al verplaatst naar het voorschrijfscherm. Zie eerder in deze chat: onder het middel is een uitklapper Achtergrondinformatie, waar de info die eerder direct getoond werd staat. Overigens wil ik na selecteren van het middel dat het scherm wijzigt: zoeken in de nasalg wordt vervangen door: eerst uitklapper achtergrondinformatie en daaronder knop met label wijzigen. De tik leidt nu dus tot invullen van het middel in het voorschrijfscherm.

> 3. nee die service alleen voor generiek voorschrijven. Overigens wil ik de toggel hernoemen naar Generiek vs Product

> 4. Iedere keer dat een middel voorgeschreven wordt telt. een latere correctie oid verandert de telling niet. Tel pas op als het voorschrift ook echt opgeslagen wordt; kiezen in de lijst is onvoldoende.

> 5. ik kan de opbouw nu niet inzien, overslaan.
>
> Variant A zoals nu op het canvas
> Route 5: Cf optie A dus: Eerst het gekozen middel, daaronder per regel:
> * 3
> * daags
> * 1
> * tablet
> * zo nodig aan, bij pijn erachter
> * 3 kies je uit de lijst. 1,5 met de optie n en dan typen.

> 6. ik kan me geen scenario indenken waar het dusdanig smal is da andere keuzes nodig zijn.

Keuzes:

> a. generieke groep, passend bij hoe een arts werkt en geinformeerd wil worden
> b/c. vanaf 1x, de meest voorgeschreven eerst
> d. een rij knoppen 1-3 met anders erbij, anders kiezen dat mag een schrijf veld doen weergeven met cijfertoetsenbord (dus geen dropdown oid meer)
> e. optie tellingen wissen bij instellingen goed idee.

> 1. Knoppen: ik twijfel maak de 2 varianten op het canvas.
> 2. A. ik vind dat het statistiek altijd vindbaar moet zijn en heb liever een iets grotere database, dan meer rekenwerk.

Eerder, bij F4b (2026-12-18), voor F4c:

> 3. beiden hebben een ster (ongevuld), 1x telt al mee. Sortering eerst op frequentie en bij gelijke aantallen dan op alfabet. Onder de items met ster dan het gebruikelijek gedrag van de lijst.

> F4c: geen rij knoppen, liever 2 dropdowns naast elkaar (rij knoppen zal niet passen verwacht ik). Ook wil ik dat de doseereenheid standaard voorgevuld staat passend bij het gekozen middel.

Uitgewerkt (Claude, ter controle):
- V1. In *Generiek*: ★ Proefstof 500 mg tablet, ★ Proefstof Merk 500 mg
  tablet, Proefstof 250 mg tablet. De ster (omlijnd) staat vóór de naam. Bij
  een gelijk aantal op alfabet. Daaronder de rest in de gewone volgorde.
- V2. Eén regel: de naam (stof, sterkte, vorm). Een tik vult het middel in;
  het zoekvak verdwijnt. Daarvoor in de plaats: de uitklapper
  *Achtergrondinformatie* (de gegevens die nu in de lijst staan) en de knop
  *Wijzigen*, die het zoekvak terugbrengt.
- V2a. Besloten op het canvas (2026-12-19): elke regel heeft rechts een
  uitklapknop ⌄. Een tik op de naam kiest het middel; een tik op ⌄ klapt de
  regel open met de hele naam (over meerdere regels), daaronder
  *Achtergrondinformatie* over de volle breedte en de knop *Kiezen*. De
  gebruiker: "Het lang drukken vervalt."
- V3. In *Product* geen ster en geen andere volgorde. De keuze heet
  *Generiek | Product*.
- V4. Elke opgeslagen *Schrijf voor* telt 1 bij de groep van het middel, ook
  als het via *Product* is gekozen. Kiezen zonder opslaan, wijzigen,
  stoppen, corrigeren, annuleren en schrappen veranderen de telling niet.
  Een middel in vrije tekst telt niet.
- V5. Formulier (variant A): bovenaan het gekozen middel. Onder
  *Frequentie*: knop **3** uit 1 · 2 · 3 · 4 · n, daaronder **daags** uit
  daags · per week · anders. Onder *Hoeveelheid*: knop **1**, daaronder de
  eenheid **tablet** (voorgevuld). *Zo nodig* aan, met *bij pijn* erachter.
  Onder *Weergave*: zo nodig 3 maal daags 1 tablet, bij pijn. Voor 1,5 kies
  je **n** en typ je 1,5 (cijfertoetsenbord).
- V6. Geen aparte opmaak voor 360 px; niets valt buiten het vak.
- V7. *Tellingen wissen* onder Instellingen, met bevestiging. Daarna geen
  sterren meer tot er opnieuw wordt voorgeschreven.

## Voorstellen ter beslissing
**P1. Telling in de kluis (formaatwijziging).** Een nieuw record van kind
`prescribe_count` (schema 1), één per installatie, zoals `patient_counter`:
`data = {groups: {"<groepssleutel>": {n, last}}}`, met `n` een geheel getal
≥ 1 en `last` de datum van het laatste voorschrift (`jjjj-mm-dd`).
- De groepssleutel is `generic_key`; voor een product met een eigen regel
  in *Generiek* (zonder generieke naam) de sleutel van die regel
  (`product|<key>`), zodat ook *Proefstof Merk* een ster kan krijgen.
- Bijgewerkt in **dezelfde transactie** als de nieuwe behandeling.
- Gaat mee in de back-up. Een back-up zonder dit record (alle oude) geeft
  lege tellingen. Ongeldige of onbekende waarden vallen weg bij het inlezen.
- *Tellingen wissen* schrijft een lege versie, met logregel `update` en
  detail `cleared`.
- `formaat.md` §6.3 en §8 krijgen het nieuwe kind en de logregel.
- Een oudere app (0.9.7) leest een back-up met dit kind niet zonder meer;
  dat is zoals bij eerdere nieuwe kinds: terugzetten gaat van oud naar
  nieuw, niet andersom.

**P2. Volgorde in *Generiek*.** Eerst de groepen met een telling, op `n`
aflopend en dan op naam; daaronder de rest in de bestaande rangorde. Geen
grens aan het aantal met ster. Alleen groepen die bij de zoekterm passen
krijgen een ster; er staat niets bovenaan zonder zoekterm.

**P3. Getallen kiezen.** Besloten: **variant A**, zoals op het canvas
(2026-12-19): knoppen **1 · 2 · 3 · 4 · n** bij *Frequentie* en bij
*Hoeveelheid*, over de volle breedte; *n* toont een vak met het
cijfertoetsenbord. Onder het aantal bij *Frequentie* de knoppen **daags ·
per week · anders**; *anders* opent een keuzelijst met de overige
periodes (maand, jaar, dagdelen). De varianten zoals voorgelegd:
- A. Een rij knoppen **1 · 2 · 3 · anders**; *anders* toont een vak met het
  cijfertoetsenbord (`inputmode="decimal"`), ook voor 1,5.
- B. Twee keuzelijsten naast elkaar (aantal en eenheid), met *anders* als
  laatste keuze in de lijst.
De gebruiker kiest op het canvas. Geldt voor *aantal keer* en *aantal per
keer*.

**P4. Doseereenheid voorgevuld.** Bij het kiezen van een middel uit de
naslag zet de app de eenheid op grond van de vorm (tablet, capsule,
zetpil → de eenheid uit NHG-Tabel 25 die daarbij hoort; drank → ml), alleen
als de arts nog geen eenheid koos. Een vorm zonder duidelijke eenheid laat
het vak leeg. De koppeling vorm → eenheid staat in één tabel met tests; de
lijst met vormen legt Claude voor (geen medische kennis, alleen
eenheden).

*Besloten (gebruiker, 2026-12-19):* de lijst in `FORM_UNITS`
(`app/js/medication.js`); de eerste treffer in de vorm wint. Bruistablet →
bruistablet, oogdruppel → oogdruppel, druppel → druppel, tablet → tablet,
capsule → capsule, dragee → dragee, zetpil → zetpil, ovule → ovule, klysma
→ klysma, pleister → pleister, kauwgom → kauwgom, zalf → zalf, crème →
creme, gel → gel, lotion → lotion, shampoo → shampoo, strooipoeder →
strooipoeder, drank en stroop → milliliter, neusspray → verstuiving. Bij
een injectie, inhalatie of poeder blijft het vak leeg, ook als de vorm een
ander woord uit de lijst bevat (*Inhalatiepoeder in harde capsule*, *Poeder
voor drank*, *Gel voor injectie*: `FORM_NO_UNIT`); strooipoeder gaat voor.
Bij de overstap naar vrije tekst gaat een voorgevulde eenheid mee weg, een
zelf gekozen eenheid blijft.

**P5. Volgorde en opbouw van het formulier.** Besloten op het canvas
(variant A): het gekozen middel zonder label, met *Achtergrondinformatie*
en *Wijzigen*; het vak *Dosering* met de kopjes *Frequentie*,
*Hoeveelheid*, de regel *Zo nodig* + opmerking en *Weergave* (de
doseringstekst zonder "Op het overzicht:", niet vet), met een witregel
tussen de groepen; *Episode* zonder veldlabel (de toegankelijke naam blijft
"Episode (verplicht)"); dan *Datums*. In de zoeklijst kleinere letters
(15 px). Oorspronkelijk voorstel volgens #130: het
middel, de episode vóór de datums, *aantal keer* en tijdseenheid op één
regel, *aantal per keer* en eenheid op één regel, *zo nodig* en opmerking
op één regel, de knop *Vrije tekst middel voorschrijven* op één regel, de
opmerking als laatste deel van "Op het overzicht: …", de uitleg over het
CBG-bestand helemaal onderaan.

## Taken
| Taak | Inhoud |
|---|---|
| T0 | Canvas, pagina *Voorstellen*: zoeken met ster en één regel; het scherm na het kiezen; het formulier in variant A en B; *Tellingen wissen*. Gebruiker kiest A of B en vult V5 aan |
| T1 | `prescribe_count`: validatie, inlezen, opslaan in de transactie van *Schrijf voor*, back-up, `formaat.md` (P1), tests met oude back-ups |
| T2 | Volgorde en ster in `searchGeneric` (P2), *Generiek \| Product* |
| T3 | Eén regel en het scherm na het kiezen (V2) |
| T4 | Formulier: gekozen variant (P3), opbouw (P5), voorgevulde eenheid (P4) |
| T5 | *Tellingen wissen* onder Instellingen, met logregel |
| T6 | Canvas gelijk aan de code; docs (overdracht, faseplan, `faseafsluiting.md` gedeelde functies) |
| T7 | Volledige controleset, proefstappen zelf (wegwerpprofiel), PR |

Na de merge: release 0.9.8 (F4b en F4c) met releasetekst, proeflijst en één
volledige testronde op de telefoon; daarna het canvas *Productie*.

## Risico's
- R1. De telling hangt aan de groepssleutel. Verandert de afleiding (een
  nieuw CBG-bestand, een synoniem, `DERIVE_VERSION`), dan kan een groep een
  andere sleutel krijgen en verliest ze haar telling. Maatregel: de telling
  blijft bewaard; een sleutel die niet meer bestaat, toont gewoon geen ster.
  Een overzetting bij een nieuwe afleiding is buiten de omvang.
- R2. Formaatwijziging: oude back-ups moeten terug te zetten blijven (test
  met de testbestanden van formaat 1 en een back-up uit 0.9.7).
- R3. Velden naast elkaar op 360 px: lange eenheden (*internationale
  eenheid*) kunnen niet passen. Controle in de browsertest op 360 px breed.
- R4. Een tik vult direct in: een verkeerde tik is één tik op *Wijzigen*
  terug, er wordt niets opgeslagen.

## Acceptatiecriteria
- V1–V4, V6 en V7 kloppen in tests (Node en browser) en in de proefstappen.
- Opslaan van *Schrijf voor* telt 1; een mislukte opslag telt niet; wijzigen,
  stoppen, corrigeren, annuleren en schrappen tellen niet.
- De telling staat versleuteld in de kluis, gaat mee in de back-up en een
  back-up uit 0.9.7 is terug te zetten.
- In *Product* is er geen ster en geen andere volgorde.
- Het formulier volgt de gekozen variant en past op 360 px zonder tekst
  buiten het vak.
- Alle controles uit `CLAUDE.md` §2 slagen.

## Leerwaarde
- Afgeleid of opgeslagen (keuze 2): de gebruiker koos opgeslagen, omdat de
  statistiek altijd vindbaar moet zijn. Een goede afweging om in een team
  expliciet te maken.
- Twee varianten naast elkaar op het canvas laten beslissen in plaats van
  vooraf: vooral oefening in ontwerpen met een prototype; ook voor een team
  aan te raden.
