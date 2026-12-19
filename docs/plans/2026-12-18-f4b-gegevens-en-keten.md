# Plan F4b: gegevens en keten (generiek voorschrijven, annuleren en schrappen, kiezen in de keten, einddatum)

Status: **goedgekeurd** (2026-12-18, met P1 en P2); gebouwd in T0–T6, besluiten K1–K12
Datum: 2026-12-18
Hoort bij: [#54](https://github.com/DrArts87/dahis/issues/54) (fase 3),
[plan fase 3](2026-12-12-fase-3-medicatie.md) stap F4b
Soort: `feat`; geen eigen release: samen met F4c in **0.9.8** (wens gebruiker 2026-12-18)
Basis: `main` op `a773e64` (app 0.9.7)

## Doel
De wensen uit de proeven die raken aan wat er wordt opgeslagen en hoe de keten
van afspraken rekent:
- **generiek voorschrijven** (#128): zoeken en voorschrijven op stof, sterkte
  en vorm, zonder fabrikant;
- **annuleren en schrappen** (#120 en de extra wens): een geplande afspraak
  annuleren, en een afspraak waarvoor nog geen recept is gemaakt schrappen;
- **kiezen in de keten** (#134): een stap kiezen en die wijzigen, annuleren,
  schrappen of stoppen, met meeschuiven van de stappen erna;
- **einddatum met reden** (#136): bij elke einddatum staat waar hij vandaan komt.

## Termen
Besluit van de gebruiker (2026-12-18): aansluiten bij de woorden van MP9
(3.0.0, §2.4.3 en §5.2.2). Op het scherm, in de knoppen en in de documentatie:

| Term | Wanneer | Gevolg |
|---|---|---|
| **Annuleren** | Een afspraak of stap die nog niet is ingegaan (gepland) | De patiënt heeft het middel volgens die afspraak nooit gebruikt (MP9: stoptype *geannuleerd*). Zonder recept staat ze nergens meer in de lijsten; met recept blijft ze zichtbaar als *geannuleerd* |
| **Schrappen** | Een afspraak die al is ingegaan, zonder recept | Een vergissing die nog niet gedeeld is (MP9: "aanpassen of schrappen"); staat nergens meer in de lijsten |
| **Stoppen** | Een afspraak die al is ingegaan, met of zonder recept (zonder recept staat *Schrappen* ernaast; besloten 2026-12-18 op het canvas) | Zoals nu; staat daarna onder *Gestopt of afgelopen* (MP9: stoptype *stopgezet*) |
| **Behandeling** en **stap** | De afspraken over één middel na elkaar | MP9: de medicamenteuze behandeling met de huidige en de toekomstige afspraken. *Afbouwschema* bewaren we voor #143 |

Het woord *vervallen* verdwijnt van het scherm; het heet voortaan *geannuleerd*.
In het dossier log en bij Eerdere versies blijft alles staan.

## Omvang
Besluit van de gebruiker (2026-12-18): de wensen van F4b splitsen, eerst de
gegevens en de keten, daarna het scherm.

| Stap | Issues | Versie |
|---|---|---|
| **F4b** gegevens en keten (dit plan) | #128, #134, #120, #136 | 0.9.8, samen met F4c |
| **F4c** scherm | #127 ster, #129 één regel en het scherm na het kiezen, #130 compacter formulier | 0.9.8 |
| F5b faseafsluiting fase 3 | – | 0.9.9 |
| F6 fase 3 afronden | #54 | 0.9.10 |

*Bijgesteld 2026-12-18:* F4b krijgt geen eigen release; F4b en F4c komen samen
in 0.9.8, met één volledige testronde. De versies erna schuiven één op.

F4b bouwt alleen het scherm dat nodig is om de nieuwe gegevens te gebruiken:
de keuze *Generiek | Fabrikant* bij het zoeken, de knop *Schrappen*, de
vragen bij wijzigen, annuleren en schrappen in de keten, de melding *mogelijk tekort* en
het label bij de einddatum.

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#128](https://github.com/DrArts87/dahis/issues/128) generiek voorschrijven | Gaat mee (`Closes #128`); formaatwijziging, zie P2 |
| [#134](https://github.com/DrArts87/dahis/issues/134) een afspraak in de keten kiezen | Gaat mee (`Closes #134`); vervangt B5 en B6 uit het F3-plan, zie P4 |
| [#120](https://github.com/DrArts87/dahis/issues/120) een behandeling laten vervallen vóór de start | Gaat mee (`Closes #120`) als *annuleren*, verbreed met *schrappen* zolang er geen recept is; formaatwijziging, zie P1 |
| [#136](https://github.com/DrArts87/dahis/issues/136) einddatum bij een geplande stop | Gaat mee (`Closes #136`), uitgebreid met de labels *tijdelijk*, *stopdatum* en *wijziging* (P6) |
| [#127](https://github.com/DrArts87/dahis/issues/127), [#129](https://github.com/DrArts87/dahis/issues/129), [#130](https://github.com/DrArts87/dahis/issues/130) | Niet in F4b: F4c (0.9.9). #127 telt dan per generieke regel (stof, sterkte, vorm) |
| [#143](https://github.com/DrArts87/dahis/issues/143) stappenplan in één keer | Geraakt (`Zie #143`): F4b maakt het invoegen en meeschuiven; de aparte workflow volgt later, af te wegen tegen het MP9-model (één afspraak met genummerde doseerstappen) |
| [#141](https://github.com/DrArts87/dahis/issues/141) receptblad: middelen verdelen op wat past | Niet geraakt; de naam op het blad wordt bij generiek korter |
| [#138](https://github.com/DrArts87/dahis/issues/138) tabbladen als vast onderdeel | Niet geraakt |
| [#142](https://github.com/DrArts87/dahis/issues/142) Visiteprint, medicatie op het scherm Dossier | Niet geraakt; het blok Medicatie toont de generieke naam vanzelf |
| [#92](https://github.com/DrArts87/dahis/issues/92), [#93](https://github.com/DrArts87/dahis/issues/93), [#115](https://github.com/DrArts87/dahis/issues/115) | Niet in F4b |
| [#145](https://github.com/DrArts87/dahis/issues/145) wisselen binnen een behandeling | Geraakt (`Zie #145`): de gegevenskant (P3) zit in F4b, het scherm niet; geaccepteerd verschil met MP9 |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt (`Zie #54`); sluit bij F6 |
| #18, #30, #33, #73, #77, #109, #122, #126, #132, #137 | Niet geraakt |

## 2. Referentiemodel nagelopen
Bron: NHG HIS-Referentiemodel, publieksversie, gelezen op 2026-12-18:
[Medicamenteuze behandeling](https://referentiemodel.nhg.org/node/12),
[Medicatieafspraak](https://referentiemodel.nhg.org/node/9) en
[Verstrekkingsverzoek](https://referentiemodel.nhg.org/node/10).
- *Medicamenteuze behandeling*: "De medicatieafspraken binnen een
  medicamenteuze behandeling gaan over hetzelfde voorschrijfproduct. Bij een
  aanpassing van het geneesmiddel naar een andere werkzame stof,
  toedieningsweg of sterkte is sprake van het staken van de vorige
  medicamenteuze behandeling, gevolgd door het starten van een nieuwe."
- *Medicatieafspraak*: "De einddatum is niet een logistieke einddatum … maar
  geeft aan tot wanneer er afgesproken is om het geneesmiddel te gebruiken."
- *Effectieve einddatum*: "Het moment vanaf wanneer een afspraak uiteindelijk
  niet meer van toepassing is. Deze datum kan in de loop van de tijd worden
  gewijzigd, als gevolg van een opvolgende afspraak (een wijziging of het
  staken van medicatie)."
- Het voorschrijfproduct komt in het model uit de G-Standaard (niet openbaar).
  Dahis gebruikt het CBG-bestand (M3 in het fase 3-plan).
- Een term voor een afspraak die ten onrechte is vastgelegd, staat niet in de
  publieksversie.

| Dossierdeel | Raakpunt | Voorstel ter beslissing |
|---|---|---|
| Medicamenteuze behandeling | Het voorschrijfproduct is stof, weg en sterkte | De generieke regel (stof, sterkte, vorm) komt het dichtst bij het voorschrijfproduct. De vorm hoort erbij omdat het CBG geen voorschrijfproduct kent en de apotheek de vorm nodig heeft (P2) |
| Medicamenteuze behandeling | Binnen één behandeling hetzelfde voorschrijfproduct | Wisselen tussen een generiek middel en een product uit dezelfde groep mag binnen één behandeling; een andere stof, sterkte of vorm blijft een nieuwe behandeling (P3, besluit 2026-12-18) |
| Medicatieafspraak | Effectieve einddatum | De einddatum bij de actuele afspraak is de effectieve einddatum uit de keten, met de reden als label (P6). Niet opgeslagen |
| Medicatieafspraak | Wijzigen en staken zijn een nieuwe afspraak | Blijft. Meeschuiven van geplande stappen is een nieuwe versie van die stappen, zolang er geen recept voor is (P4) |
| Medicatieafspraak | Ten onrechte vastgelegd | Annuleren en schrappen met het bestaande `cancelled: true`, verbreed (P1). In het dossier log en bij Eerdere versies blijft alles staan |
| Verstrekkingsverzoek | Hoeveelheid en duur | Ongewijzigd. Nieuw is alleen de melding *mogelijk tekort* als een stap langer gaat duren dan het recept dekt (P5) |

### Medicatieproces 9 (MP9) nagelopen
Bron: Nictiz, [Ontwerp Medicatieproces 9 versie 3.0.0](https://informatiestandaarden.nictiz.nl/wiki/mp:V3.0.0-Ontwerp_medicatieproces_9),
met de [voorbeelden van doseringen](https://informatiestandaarden.nictiz.nl/wiki/mp:V9.2.0.0beta_Voorbeelden_doseringen)
en ter vergelijking het ontwerp van versie 2.0.0, gelezen op 2026-12-18. Het
referentiemodel kent de woorden *afbouwschema*, *opbouwschema*,
*medicatieschema*, *doseerschema* en *stappenplan* niet en verwijst voor de
details naar MP9.

| Begrip in MP9 | Wat MP9 zegt | In Dahis |
|---|---|---|
| Medicamenteuze behandeling (MBH) | De afspraken over één PRK. "Als een verandering resulteert in een andere PRK stopt de voorschrijver de MA en legt een nieuwe MA vast in een nieuwe MBH" | De behandeling; de generieke regel staat voor de PRK (P2, P3) |
| Huidige en toekomstige afspraak | "Binnen een MBH kunnen meerdere bouwstenen van hetzelfde type gelijktijdig actueel zijn, bijvoorbeeld een huidige en een toekomstige MA." Niet overlappend | De keten van stappen |
| Op- en afbouwschema | "Parallelle MA's zijn niet toegestaan binnen dezelfde MBH. Ook complexe op- en afbouwschema's moeten in 1 MA vastgelegd worden." De voorbeelden tonen één afspraak met *doseerinstructies met volgnummer*, en ook vier afspraken na elkaar in één MBH. Versie 2.0.0 stond parallelle afspraken voor schema's nog toe | F4b houdt de keten (niet parallel); #143 weegt één afspraak met stappen af |
| Wisselend doseerschema | Een aparte bouwsteen voor een dosering die een ander bepaalt (trombosedienst) | Niet van toepassing |
| Wijzigen | Technische stop-MA plus nieuwe MA; bij een toekomstige MA een technische annuleer-TMA plus nieuwe TMA | Opvolger, of een nieuwe versie van een geplande stap (P4) |
| Annuleren | "Het stoppen van een MA met startDatumTijd in de toekomst (TMA) heet annuleren … De annuleer-TMA laat zien dat de patiënt de betreffende medicatie nooit volgens die TMA heeft gebruikt" | *Annuleren* (P1) |
| Schrappen | "Als de foutieve MA nog niet gedeeld is met andere zorgverleners, kan de voorschrijver deze in het eigen informatiesysteem aanpassen of schrappen" | *Schrappen*: nog niet gedeeld = nog geen recept (P1) |
| Effectieve periode | Een afgeleid gegeven, geen onderdeel van de dataset | P6: berekend, niet opgeslagen |
| Verstrekkingsverzoek | Kan bij meer dan één afspraak horen (versie 2.0.0: bij een tussentijdse doseringsverhoging) | Een recept hoort bij één stap; buiten de omvang |

## 3. Hergebruik nagelopen
| Nodig | Bestaand | Gebruik |
|---|---|---|
| Groeperen op stof, sterkte en vorm | `derive` (`medicines.js`) maakt al `group` | Uitbreiden met een nette generieke naam; geen tweede groepering |
| Sterkte uit de naam | `parseStrength`, `STRENGTH_RE` | Uitbreiden met IU, *internationale eenheden*, SQ-T en vergelijkbare eenheden (P7), met tests |
| Zoeken | `MedicineTable.search` | Een tweede weergave op groepen, met dezelfde rangorde; geen kopie van de zoekregel |
| Momentopname van het middel | `productSnapshot` | Uitbreiden met een generieke momentopname (`source: 'generic'`, P2) |
| Controle van de afspraak | `validateAgreement`, `PRODUCT_SOURCES` | `generic` erbij, met de verplichte velden |
| Opium en reden op het recept | `opiumAssessment`, `reasonAssessment` | Per generieke regel: aan als het voor één product van de groep aan staat (P2) |
| De keten | `effectivePeriods`, `planSuccessor`, `hasSuccessor`, `plannedStop`, `CHAIN_PROBLEMS` | Uitbreiden met invoegen en meeschuiven; één nieuwe functie `planShift` voor alle scenario's (P4; gebouwd in T4, met `shiftedData` en `selectableStep`) |
| Vervallen | `cancelled: true`, `after_cancelled`, `treatmentState` (`cancelled`) | Verbreden tot annuleren en schrappen (P1) |
| Recept bij een stap | `firstRequestFor`, `lastRequestFor`, `correctionBlocker`, `canCorrect` | Dezelfde regel "recept gemaakt" voor corrigeren, schrappen en verschuiven; één functie `hasRequest` |
| Welke knop | Bestaat niet | Eén functie `endActions(entry, today, withRequest)` die *annuleren*, *stoppen* of *stoppen en schrappen* teruggeeft volgens de tabel in *Termen* (gebouwd in T3) |
| Wat mee geannuleerd wordt | B5 in `planSuccessor` | `cancelPlan(group, agreementId, today)`: de afspraak en de geplande afspraken erna; `cancelledWithRequest(group, items)`: welke geannuleerde zichtbaar blijven (gebouwd in T3; T4 voegt de keuzes *Naar voren schuiven* en *Laten staan* toe) |
| Wat een recept dekt | `prescriptionStart`, `lastUseDay`, `durationLimit` | Voor de melding *mogelijk tekort* (P5). Gebouwd in T5: die functies rekenen een voorstel uit, niet wat een gemaakt recept dekt; daarvoor kwam `coveredUntil` (receptdatum of ingangsdatum, plus de duur), met `shortages` en `chainAfterPlan` (de keten na een plan, ook voor de voorvertoning) |
| Einddatum | `lastUseDay(group, agreement)` | Geeft de effectieve einddatum; uitbreiden met de reden (P6). Gebouwd in T6 als `endReason(group, entry)` naast `lastUseDay`, met `lastRequestOf` (het laatste recept van één stap; ook gebruikt door `shortages`) |
| Bevestigen | `confirmCheck` (`views/medication.js`) | Voor annuleren, schrappen en de vragen in de keten |

Nieuwe gedeelde functies (`planShift`, `hasRequest`, `endAction`,
`endReason`, `genericOf`) krijgen een regel in `tests/hergebruik.test.mjs`.

## 4. Verwachtingen van de gebruiker
Letterlijk van de gebruiker (2026-12-18), op de routes 1–7. Routes 3, 4 en 5
horen bij F4c en staan hier om ze vast te houden.

> 1. als er een recept gestuurd is, dan is het middel gestopt via stoppen en blijft het in gestopt staan. Als het recept niet gestuurd is is er een alternatief namelijk schrappen. Dat kan als knop naast stoppen, net als met wijzigen/corrigeren. Dan wordt het middel echtstaat het nergens meer.

> 2. De einddatum staat op dezelfde datum als wanneer het middel direct met de passende duur was voorgeschreven. Wellicht goed om dan een label weer te geven bij einddatum (stopdatum).

> 3. beiden hebben een ster (ongevuld), 1x telt al mee. Sortering eerst op frequentie en bij gelijke aantallen dan op alfabet. Onder de items met ster dan het gebruikelijek gedrag van de lijst.

> 4. Ik verwacht stofnaam sterkte toedieninsvorm op 1 regel. Na het tikken ga je direct naar het middel. Bij het middel is een uitklapper Achtergrondinformatie, waar de info die eerder direct getoond werd staat. Overigens wil ik na selecteren van het middel dat het scherm wijzigt: zoeken in de nasalg wordt vervangen door: eerst uitklapper achtergrondinformatie en daaronder knop met label wijzigen.

> 5. verder uit te werken, graag meer context/uitleg en voorbeelden.

> 6. ik wil standaard alleen generieke namen zien, zonder fabrikant (Dus de besproken groepering). Bij keuze komt de fabrikant ook niet op Rx. Geef een toggle generiek/fabrikant net onder het type vak. Dit bepaalt de weergave wijze van de lijst.

> 7. je kiest het van 2x daags en wijzigt deze. de checkvraag snap ik niet goed, wellicht bedoel je: wat te doen met opvolgende stappen, handhaven met opschuiven, of stoppen? standaard dan handhaven met opschuiven. Echter: als je dan stoppen kiest wat dan? Ik stel voordat je dan weer een keuze krijgt: 1. alle toekomst ook stoppen. 2. alle toekomstige stappen schuiven op, zodat er geen gat in doseerketen komt.

Aanvullingen van de gebruiker op de controlevragen (2026-12-18):

> 2. ja met aanvulling dat een recept direct met einddatum (tijdelijk recept) het label tijdelijk krijgt. Dus ieder medicijn dat een einddatum heeft laat de reden zien: tijdelijk/stopdatum/gewijzigd

> 2. label gewijzigd moet dan wijziging zijn.

> 4. dit moet nog verder uitgewerkt worden; wat doen we inderdaad als de stap niet gestopt maar verschoven wordt? Mijn uitwerking ging alleen over stoppen. Bij schuiven naar toekomst dan ontstaat er vermoedelijk een tekort bij de patiënt bij de vorige stap, als reeds een recept verstuurd was. Bij terug schuiven is er geen probleem in de zin van tekort bij vorige stap. Let op dat terugschuiven niet verder kan dan 'vandaag'. In beide scenario's schuiven toekomstige stappen (en een evt einddatum) mee op.

> extra wens: bij ieder recept de schrappen optie mits nog geen Rx.

> F4c: geen rij knoppen, liever 2 dropdowns naast elkaar (rij knoppen zal niet passen verwacht ik). Ook wil ik dat de doseereenheid standaard voorgevuld staat passend bij het gekozen middel.

Keuzes van de gebruiker op de scenario's (2026-12-18):
- K1: *latere stappen blijven staan* (S3) komt erbij als derde keuze.
- K2: bij een mogelijk tekort is een melding voldoende; de voorschrijver beslist.
- K3: een stap kan niet eerder ingaan dan vandaag en niet eerder dan de dag na
  de start van de stap ervoor.
- K4: een geschrapte stap staat nergens meer in de lijsten, wel in het dossier
  log en bij Eerdere versies.
- K7: de woorden van MP9: een geplande afspraak of stap stopzetten heet
  *annuleren*, en zo heet ook de knop (zie *Termen*).
- K8 (scherm uitgesteld, #145): wisselen tussen generiek en product binnen dezelfde groep mag binnen één
  behandeling (P3); bij het annuleren en schrappen wordt vastgelegd welke van
  de twee het was (P1).
- K5: een product zonder herkende sterkte krijgt een eigen regel in de lijst
  *Generiek* (richting B), en de app leert extra eenheden herkennen.
- K6: de keten bouw je op met *Wijzigen* op een gekozen stap; geen aparte
  knop *Stap toevoegen*. Een aparte workflow voor een stappenplan is #143.
- *Schrappen* (extra wens) geldt bij elke afspraak zonder recept, ook bij een
  lopende behandeling.
- K9 (T4): *Wijzigen* van een geplande stap volgt MP9: de stap wordt technisch
  geannuleerd en er komt een nieuwe afspraak met de nieuwe dosering of datum.
  Een afspraak wordt nooit overschreven door een wijziging.
- K10 (T4): kiest de arts bij een geplande stap een latere ingangsdatum, dan
  vraagt het formulier *Stap verplaatsen* (W2) of *Na deze stap invoegen* (N1),
  zonder voorkeuze. Bij een ingegane stap is het altijd invoegen.
- K11 (T4): de derde keuze bij *De stappen hierna* in het wijzigformulier heet
  *Annuleren* (niet *Stoppen*) en annuleert alle stappen hierna. *Naar voren
  schuiven* hoort alleen bij de knop *Annuleren* (S1–S3).
- K12 (T4): een latere stap met recept mag een technische nieuwe versie krijgen
  waarin alleen de voorganger (`previous_id`) verandert; datum, dosering en
  recept blijven gelijk.
- Canvas (akkoord 2026-12-18): bij een ingegane afspraak zonder recept staan
  *Stoppen* en *Schrappen* naast elkaar (stoppen: de patiënt gebruikte het
  middel wel; schrappen: een vergissing). Bij de vraag na *Annuleren* is
  vooraf niets gekozen, en de keuzes heten *Annuleren*, *Naar voren schuiven*
  en *Laten staan* (zonder a/b/c).

## 5. Scenario's in de keten
Verzonnen voorbeeld, vandaag is 05-01-2027:

| Stap | Dosering | Periode | Recept |
|---|---|---|---|
| A | 4 maal daags 1 | 01-01 – 07-01 | ja |
| B | 3 maal daags 1 | 08-01 – 14-01 | ja, dekt tot 14-01 |
| C | 2 maal daags 1 | 15-01 – 21-01 | nee |
| D | 1 maal daags 1 | 22-01 – 28-01 (einddatum, *tijdelijk*) | nee |

Een stap loopt tot de volgende begint; er ontstaat dus nooit een gat. De vraag
is steeds welke stap een vrijgekomen periode opvult.

*Wijzigen van stap C.* Na een wijziging die de datum van C verplaatst, of na
een ingevoegde stap, vraagt de app: "De stappen hierna: **meeschuiven**
(standaard), **laten staan** of **stoppen**?"

| # | Wat je doet | B (ervoor) | D (erna, bij *meeschuiven*) |
|---|---|---|---|
| W1 | Alleen de dosering van C (2 maal daags ½) | Niets | Niets (geen vraag) |
| W2 | C later laten ingaan: 22-01 | Loopt tot 21-01; **melding mogelijk tekort** (recept tot 14-01) | 29-01 – 04-02; einddatum schuift mee |
| W3 | C eerder laten ingaan: 11-01 | Stopt op 10-01; geen melding | 18-01 – 24-01 |
| W4 | C vóór vandaag of vóór 09-01 (dag na de start van B) | Kan niet: melding (K3) | – |
| N1 | Nieuwe stap "2 maal daags ½" na C, vanaf 22-01, voor 7 dagen | Niets | 29-01 – 04-02 |

Bij *laten staan* houden de latere stappen hun datum. Bij W2 wordt dan een
stap die binnen de nieuwe periode van C zou beginnen, na bevestiging
geannuleerd. Bij *stoppen* volgt de vraag bij S1/S2 hieronder.

*Annuleren van stap C* (C is gepland, dus de knop heet *Annuleren*, K7). De
app vraagt: "De stappen hierna: a. **annuleren**, b. **naar voren
schuiven**, c. **laten staan**?" (a/b/c alleen in dit plan; op het scherm
zonder letters en zonder vooraf gekozen keuze)

| # | Keuze | B | D |
|---|---|---|---|
| S1 | a. C en alles daarna annuleren: de behandeling stopt per 15-01 | Eindigt 14-01 (*stopdatum*) | Geannuleerd |
| S2 | b. C annuleren, latere stappen naar voren | Niets | 15-01 – 21-01 |
| S3 | c. C annuleren, latere stappen laten staan (K1) | Loopt tot 21-01; **melding mogelijk tekort** | Niets |

Bij de lopende stap A (ingegaan) staan zonder recept *Stoppen* en
*Schrappen*, met recept alleen *Stoppen*; de vraag over de stappen erna is dezelfde.

Grenzen:
- Is voor een stap zelf een recept gemaakt, dan kan die stap niet worden
  gecorrigeerd, geschrapt of verschoven. Wijzigen (een nieuwe stap), stoppen
  en, als de stap nog niet is ingegaan, annuleren kunnen wel; een geannuleerde
  stap met recept blijft zichtbaar als *geannuleerd*.
- Moet een latere stap meeschuiven terwijl daar al een recept voor is, dan kan
  *meeschuiven* niet; de app zegt welke stap het tegenhoudt en biedt *laten
  staan* of *stoppen*.
- De actuele stap A werkt zoals nu: wijzigen gaat in vanaf een datum; voor de
  stappen erna geldt dezelfde vraag.

*Na de review (R3–R5).*
- De eerste stap van een behandeling die nog niet is ingegaan, later laten
  ingaan: de app vraagt ook hier *verplaatsen* of *invoegen*. Bij
  verplaatsen wordt de nieuwe stap de eerste afspraak, zonder voorganger en
  zonder reden van wijzigen.
- Een nieuwe vraag over annuleren of schrappen begint leeg: geen keuze of
  reden van een eerdere vraag over een andere stap.
- De eerste stap annuleren of schrappen terwijl erna alleen een geplande
  stop staat: de stop gaat mee, zonder vraag; zonder de stap valt er niets
  te stoppen. Staat er een doseerstap tussen, dan blijft de vraag.

## 6. Hoe de app weet bij welke keten een recept hoort
Uitleg aan de gebruiker (2026-12-18), vastgelegd voor de review:
- Alle stappen van één middel delen `treatment_id`; elke stap wijst met
  `previous_id` naar de stap ervoor.
- Een recept (`dispense_request`) hoort bij één stap (`agreement_id`) en
  onthoudt de behandeling (`treatment_id`).
- Een recept dekt vanaf de start van het recept tot en met het einde van de
  verstrekkingsduur, en sinds 0.9.7 niet voorbij het einde van de stap.
- "Verstuurd" betekent in Dahis: er is een recept gemaakt (Dahis verstuurt
  niets elektronisch).

## Voorstellen ter beslissing
**P1. Annuleren en schrappen (formaat).** Het bestaande `cancelled: true`
geldt voortaan voor:
- **annuleren**: elke afspraak die nog niet is ingegaan, ook de eerste en ook
  met recept;
- **schrappen**: een afspraak die al is ingegaan, zonder recept.

Nieuw veld `cancel_type`: `annulled` (MP9 *geannuleerd*) of `erased`
(geschrapt). Een oud record zonder dit veld is `annulled`. Een geannuleerde of
geschrapte afspraak zonder recept:
- staat niet onder *Actueel*, *Gestopt of afgelopen*, in het Verloop of het
  blok Medicatie (nu staat *vervallen* doorgestreept in het Verloop; dat
  vervalt);
- staat wel in het dossier log (regel `update`, detail `cancelled`, zoals nu)
  en bij Eerdere versies;
- is geen voorganger. Een stap erna wijst daarna naar de stap vóór de
  geannuleerde (nieuwe versie met een andere `previous_id`, P4).

Een geannuleerde afspraak mét recept blijft in het Verloop staan als
*geannuleerd*, zodat zichtbaar blijft waar het recept bij hoort. Wordt de
eerste en enige afspraak geannuleerd of geschrapt zonder recept, dan verdwijnt
de behandeling. Oude gegevens met *vervallen* blijven geldig en heten op het
scherm *geannuleerd*. `docs/formaat.md` krijgt de nieuwe betekenis; het schema
blijft 1.

**P2. Generiek middel (formaat).** Een nieuwe waarde `generic` voor
`product.source`, met:
- `name`: stof, sterkte en vorm, bijvoorbeeld "Proefstof 500 mg tablet"
  (stofnamen in kleine letters met een hoofdletter vooraan, een combinatie met
  "/");
- `substances`, `strength`, `form`, `route`, `atc`, `atc_name` zoals bij `cbg`;
- `generic_key`: de groepssleutel uit `derive`, en `source_version` (stand van
  het CBG-bestand);
- `opium: true` en `reason_required: true` als dat voor één product in de
  groep geldt (de veilige kant);
- geen `registration` en geen fabrikant.

Op het recept en in de lijsten staat de `name`. Bestaande afspraken met `cbg`
of `free` blijven ongewijzigd.

**P3. Wisselen binnen een behandeling (besloten 2026-12-18).** MP9 koppelt de
behandeling aan de PRK, niet aan de fabrikant. Een generiek middel en een
product uit dezelfde groep (gelijke `generic_key`) gelden daarom als hetzelfde
middel: wisselen kan met *Wijzigen* binnen de behandeling. Een andere stof,
sterkte of vorm blijft stoppen en een nieuwe behandeling. `sameProduct` krijgt
daarvoor één regel naast de exacte vergelijking; een middel in vrije tekst
blijft exact.

*Bijgesteld bij T2 (2026-12-18):* alleen de gegevenskant is gebouwd
(`generic_key` en de regel in `sameProduct`). Het wisselen op het scherm wordt
niet in F4b gebouwd; of het komt, is open (#145). Dat is een bewust
geaccepteerd verschil met MP9, mee te nemen in de toets van #144. Tot dan
staat het middel bij *Wijzigen* vast, zoals in 0.9.7.

**P4. Kiezen in de keten.** Eén functie `planShift(group, action, today)` die
voor W1–W4, N1 en S1–S3 de nieuwe versies teruggeeft:
- een andere `start_date` of `end_date` van latere stappen;
- een andere `previous_id` bij invoegen, annuleren of schrappen;
- de stappen die vervallen.

Alleen stappen zonder recept krijgen een nieuwe versie. Een fout of grens
(W4, een stap met recept) komt terug als melding. `planSuccessor` gebruikt
haar; B5 (latere geplande stappen vervallen) en B6 (middel niet te corrigeren
met een opvolger) uit het F3-plan worden vervangen. Het middel corrigeren kan
alleen als niets in de behandeling een recept heeft; dan gaat het mee in alle
stappen (besluit in #134).

*Gebouwd in T4 (2026-12-18), met K9–K12:*
- `planShift(group, action, today, { withRequest })` geeft voor wijzigen
  (verplaatsen of invoegen) en voor annuleren of schrappen het plan:
  `previous`, `cancel`, `updates` (nieuwe versies van latere stappen, detail
  `chain` in het log), `stopAt`/`stopAfter` (bij *alles hierna annuleren*),
  de beschikbare keuzes en `blocked` (de stap met recept die meeschuiven
  tegenhoudt). `shiftedData` past een update toe; `selectableStep` zegt welke
  stappen in het Verloop te kiezen zijn (lopend of gepland).
- Meeschuiven is de standaard; kan het niet (een latere stap met recept, of
  invoegen zonder einddatum), dan *laten staan*. Alleen de dosering van een
  geplande stap wijzigen geeft geen vraag.
- Wordt een latere stap de eerste (de eerste stap geannuleerd, de rest blijft),
  dan vervallen haar voorganger en reden van wijzigen.
- `cancelPlan` uit T3 en `hasSuccessor` zijn vervangen en verwijderd. B6 is
  vervangen: het middel corrigeren kan zolang in de behandeling geen recept
  is, en gaat dan mee in alle stappen. B5 blijft alleen bij *Stoppen*
  (`planSuccessor`): een stop annuleert alles wat erna gepland stond.
- Een stap kan niet eerder ingaan dan vandaag; dat gold in 0.9.7 niet voor
  wijzigen van de lopende afspraak.

**P5. Melding mogelijk tekort.** Gaat een stap na een wijziging langer duren
dan het laatste recept van die stap dekt, dan toont de app vóór het opslaan:
"Het recept van stap 3 maal daags 1 dekt tot 14-01; deze stap loopt nu tot
21-01. Mogelijk tekort." Alleen een melding (K2); geen knop.

*Gebouwd in T5 (2026-12-18):*
- `coveredUntil(request, agreement)`: het recept dekt vanaf de receptdatum,
  of de ingangsdatum als die later is, `duration_days` dagen. Het laatste
  recept van de stap telt (`compareRequests`).
- `shortages(group, after, items)`: een stap met recept die na het plan
  later eindigt dan voorheen én later dan haar recept dekt. Ook een stap die
  door het annuleren van de laatste geplande stap open gaat lopen. Een stap
  die al open liep, krijgt geen melding: die wordt niet langer.
- De melding staat boven *Zo wordt het* bij wijzigen en annuleren, en bij
  annuleren zonder stappen hierna los.

**P6. Einddatum met reden.** Bij de actuele en geplande afspraken staat de
effectieve einddatum met een label:
- **tijdelijk**: een zelf ingevulde einddatum;
- **stopdatum**: de dag vóór een geplande stop;
- **wijziging**: de dag vóór een geplande wijziging.

Gelden er twee, dan de vroegste. Zonder einde blijft het *onbepaald*. Berekend
uit de keten, niet opgeslagen.

*Gebouwd in T6 (2026-12-18), volgens het canvas (Stap gekozen):*
- `endReason(group, entry)` geeft `temporary`, `stop`, `change` of null. Valt
  de eigen einddatum op de dag vóór de volgende stap, dan telt *tijdelijk*:
  die datum koos de voorschrijver zelf.
- In de behandeling staat de effectieve einddatum met het label. Het
  overzicht en het Verloop tonen alleen *tijdelijk* (in het overzicht
  "tot 28-01-2027 (tijdelijk)", in het Verloop "einde: tijdelijk"): een stop
  of wijziging staat daar al als eigen regel.
- *Laatste recept* in de behandeling is het laatste recept van de getoonde
  stap, of "nog geen recept"; daarvoor was het dat van de hele behandeling,
  ook bij een gekozen stap. Het Verloop toont per stap met recept "recept
  01-03-2027, dekt t/m 14-03-2027" (`coveredUntil`).

**P7. Meer eenheden herkennen.** `parseStrength` herkent ook IU, *internationale
eenheden*, *eenheden*, SQ-T, SQ-HDM en SQ-E, met tests. Gemeten op het CBG-bestand
van 2026-12-18: 789 van de 18.137 producten (4%) hebben geen herkende sterkte;
met de nieuwe eenheden 664. Daarnaast hebben 1.635 combinatieproducten wel een
sterkte, maar zegt de naam niet welke sterkte bij welke stof hoort (een
merknaam met twee stoffen); die krijgen geen generieke naam en blijven, net
als een product zonder sterkte, een eigen regel (de veilige kant, ter
beslissing bij T1). Samen 2.299 productregels naast 5.745 generieke regels.
Een document krijgt `derive_version`; is die ouder of ontbreekt hij, dan
wordt het bij het openen opnieuw afgeleid.
De app leidt de groepen af bij het inlezen. Een ingelezen bestand krijgt de
nieuwe herkenning door bij het openen opnieuw af te leiden (zoals nu bij een
nieuwe `LISTS_VERSION`), zonder dat de gebruiker het bestand opnieuw kiest.

*Na de review (R1, R2).* Bij een combinatie staat de eenheid vaak alleen
achter het laatste getal ("50/12,5 mg", "25 + 25 mg/g"); volgens de
conventie geldt ze dan voor elk getal. `parseStrength` leest zo'n reeks als
één sterkte per getal, en "4 g/0,5 g" als twee hoeveelheden (geen g per g).
De groep bestaat uit paren van stof en sterkte, op stof gesorteerd
(`substancePairs`), zodat alleen omgedraaide stoffen een ander middel zijn.
Heeft een combinatie niet voor elke stof precies één sterkte, dan geen
generieke naam: een eigen regel onder de productnaam. Gemeten op het
CBG-bestand van 2026-12-19: vóór de aanpassing 218 combinatieproducten met
een generieke naam waarin een sterkte ontbrak, erna 0; de beoordeling
Opiumwet en reden verplicht verandert bij geen enkel product.
`DERIVE_VERSION` 3 (na de herreview 4).

Ook bij een combinatie (alleen daar):
- een noemer achter de laatste sterkte geldt voor de hele reeks
  ("0,5/2,5 mg per 2,5 ml", "(60 mg + 7,5 mg)/ml", "1 en 5 mg/ml",
  "250 microgram / 10 microgram / dosis"); de generieke sterkte wordt dan
  "20 mg/ml + 5 mg/ml";
- de noemer na een haakje is geen eigen sterkte ("(30 mg)/5 ml" is één
  sterkte), en "en" verbindt ook uitgeschreven sterktes ("(10 mg en 20 mg)/ml"
  is gelijk aan "(10 mg + 20 mg)/ml"). Na de herreview (R6, R7);
  `DERIVE_VERSION` 4, geen verschil op het CBG-bestand van 2026-12-19;
- noemt de naam ook een totale sterkte ("125 mg, tabletten 100/25 mg"),
  dan telt de reeks met één sterkte per stof; staat alleen de totale
  sterkte in de naam, dan een eigen regel.

Andere namen voor een stof (`SUBSTANCE_SYNONYMS`), vastgesteld met de
gebruiker, geen uitputtende lijst en niet voor infusievloeistoffen:
hydrochloorthiazide (HCT, HCTZ), clavulaanzuur (kaliumclavulanaat),
alendroninezuur (natriumalendronaat), vitamine C (ascorbinezuur), losartan
(losartan kalium, kaliumlosartan: kalium is voor een voorschrijver
overbodig) en vitamine D (cholecalciferol en cholecalciferol concentraat;
"vitamine D" zonder getal is cholecalciferol, vitamine D3;
ergocalciferol, vitamine D2, blijft apart). Twee
vormen in de stoflijst worden één stof bij sitagliptine, donepezil,
metoclopramide, nitrofurantoïne, vancomycine, lidocaïne en amiloride.
Geen synoniem: mengsels van insuline, natriumvalproaat met valproïnezuur,
lisdexamfetamine met dexamfetamine (echt twee onderdelen), en een
typfout in een productnaam (die verbeteren we niet zelf). De
generieke naam en de groep gebruiken de herkenbare naam; twee vormen van
dezelfde stof in de stoflijst tellen als één stof. De afleiding gebeurt
eenmalig bij het inlezen van het CBG-bestand (en bij een nieuwe
`DERIVE_VERSION`).

**P8. Generiek of Fabrikant.** Een keuze **Generiek | Fabrikant** direct onder
het zoekvak, standaard *Generiek*. De keuze blijft staan tot vergrendelen, en
wordt niet opgeslagen. In *Generiek* staat een product zonder herkende
sterkte als eigen regel met het label *product* (K5).

## Taken
- **T0 Canvas.** Voorstellen op *Dahis – Schermen*:
  - de keuze Generiek | Fabrikant;
  - de knop Schrappen;
  - de vragen bij wijzigen, annuleren en schrappen;
  - de melding *mogelijk tekort*;
  - de einddatum met label.

  Eerst akkoord van de gebruiker.
- **T1 Sterkte en groepen.** P7 en de generieke naam in `derive`, met tests op
  verzonnen namen. Opnieuw afleiden bij openen.
- **T2 Generiek zoeken en voorschrijven.** P2 en P8:
  - `genericOf`, de zoekweergave op groepen en `productSnapshot` voor `generic`;
  - `validateAgreement`;
  - `formaat.md`;
  - het recept toont de generieke naam.
- **T3 Annuleren en schrappen.** P1:
  - `hasRequest` als één regel voor corrigeren, schrappen en verschuiven;
  - `endActions` voor de juiste knop: *Annuleren*, *Schrappen* of *Stoppen*;
  - `cancel_type`, verbergen in alle lijsten, *vervallen* wordt *geannuleerd*;
  - de logregel;
  - `formaat.md`.
- **T4 Keten.** P4 met `planShift`:
  - de scenario's W1–W4, N1 en S1–S3 als gedeelde testgevallen;
  - de vragen op het scherm;
  - controller (`saveAgreement`, `canCorrectProduct`).
- **T5 Tekort.** P5 met `coveredUntil`, `shortages` en `chainAfterPlan`.
- **T6 Einddatum.** P6 met `endReason`, in de behandeling, het overzicht en het
  Verloop. Erbij (akkoord 2026-12-18): *Laatste recept* volgt de getoonde stap.
- **T7 Documentatie.**
  - `formaat.md`;
  - het fase 3-plan (F4b/F4c, versies 0.9.8–0.9.10, B5/B6 vervangen);
  - `docs/overdracht.md`;
  - `faseafsluiting.md` (nieuwe gedeelde functies).
- **T8 Afronden (zonder release).**
  - `tools/release.py` (codehash; de versie blijft 0.9.7);
  - alle controles uit CLAUDE.md §2;
  - de proefstappen zelf doorlopen met een wegwerpprofiel;
  - het canvas gelijk aan de code.

  *Bijgesteld 2026-12-18 (wens van de gebruiker):* geen release en geen proef
  op de telefoon na F4b. Die komen samen in één release met een volledige
  testronde na F4c; de conceptproef hieronder gaat daarin op.

## Buiten de omvang
- F4c: ster (#127), één regel en het scherm na het kiezen (#129), compacter
  formulier en voorgevulde doseereenheid (#130).
- Een stappenplan in één formulier (#143).
- Eén recept voor meerdere stappen van een keten.
- Medicatiebewaking, interactiecontrole of doseeradvies (MDR, CLAUDE.md §1).
  De melding *mogelijk tekort* gaat alleen over de hoeveelheid uit het eigen
  recept, niet over de dosering.

## Risico's
- **Formaat (P1, P2).** Oude back-ups moeten terug te zetten zijn. De nieuwe
  waarden zijn uitbreidingen; oude records blijven geldig. Een oudere app
  (0.9.7) leest een afspraak met `source: 'generic'` niet. Dat geldt voor elke
  nieuwe waarde; terugzetten op een oudere versie is niet ondersteund. Tests
  met de testbestanden van formaat 1.
- **Keten (P4).** Meeschuiven maakt meerdere nieuwe versies in één keer. Dat
  moet in één transactie, met een logregel per afspraak. Een fout halverwege
  mag de keten niet half achterlaten. `CHAIN_PROBLEMS` blijft de vangnetcontrole.
- **Generieke naam.** Een stof met een lange naam of een combinatie van drie
  stoffen kan te lang worden voor het blad (#141); test met een lange
  verzonnen naam.
- **Groepering.** Een groep met producten die in werkelijkheid verschillen
  zonder dat de naam het zegt (andere hulpstoffen, andere toedieningsweg).
  De vorm en de toedieningsweg horen bij de sleutel; P2 zet opium en reden aan
  als één product ze heeft.
- **Omvang.** Vier issues met formaat, keten en scherm. Valt het werk groter
  uit, dan eerst P4 (de keten) afmaken en vragen of P2 naar een eigen PR gaat.

## Proef (concept, voor de release na F4c)
Stappen voor de proeflijst, met verzonnen gegevens, verwijzend naar §4 en §5:
1. Zoeken "proefstof" in *Generiek*: één regel per stof, sterkte en vorm.
   *Fabrikant*: de producten (route 6).
2. Een generiek middel voorschrijven met recept: op het blad geen fabrikant.
3. Een gepland middel: de knop heet *Annuleren*; zonder recept is het daarna
   nergens meer te zien, wel in het dossier log (route 1, K7).
4. Een lopend middel zonder recept: de knop heet *Schrappen*; daarna nergens
   meer te zien. Met recept: alleen *Stoppen*; het middel staat daarna onder
   *Gestopt of afgelopen* (route 1).
5. Afbouwschema A–D aanmaken met *Wijzigen* (K6), daarna W2, W3, W4, N1, S1, S2
   en S3 elk op een nieuwe patiënt (§5).
6. Einddatum met label: *tijdelijk*, *stopdatum* en *wijziging* (route 2).
7. Een back-up van 0.9.7 terugzetten: alles leesbaar, *vervallen* afspraken
   uit het Verloop.

## Acceptatiecriteria
- Alle routes uit §4 (1, 2, 6, 7) en de scenario's uit §5 gedragen zich zoals
  beschreven; elk scenario heeft een test.
- `planShift` en de andere nieuwe gedeelde functies staan in
  `tests/hergebruik.test.mjs`.
- De knoppen heten *Annuleren*, *Schrappen* en *Stoppen* volgens *Termen*; het
  woord *vervallen* staat niet meer op het scherm.
- `formaat.md` beschrijft `generic`, `cancel_type` en de nieuwe betekenis van
  `cancelled`.
  Oude back-ups (testbestanden formaat 1) zijn terug te zetten.
- Geen afspraak met een recept kan worden gecorrigeerd, geschrapt of
  verschoven.
- Alle controles uit CLAUDE.md §2 zijn groen. Het canvas is gelijk aan de
  code.

## Leerwaarde
- **Keten als functie zonder scherm** (`planShift`): alle scenario's als
  gedeelde testgevallen vóór het scherm. Dat is ook voor een team de aan te
  raden volgorde: eerst de regels vastleggen, dan de knoppen.
- **Formaat uitbreiden zonder versiesprong**: nieuwe waarden toevoegen in
  plaats van bestaande velden te veranderen. Oefening in het denken over
  oude back-ups.
- **Meten vóór beslissen** (P7): een vraag over risico beantwoorden met de
  echte openbare gegevens in plaats van een schatting.
