# Plan E4 en E5: dossieroverzicht, inzage per dossier, bewaartermijn, toets aan het referentiemodel en Meer

Status: gemerged (#74) en uitgebracht als v0.7.2 (2026-11-29); proef in orde; besluiten 1–8 genomen 2026-11-29; E5 meegenomen (besluit 6); navigatie in een [deelplan](2026-11-29-navigatie.md). Toetsen: L9 naar E5b, V1 = A (2026-11-29)
Datum: 2026-11-29
Hoort bij: [plan fase 2](2026-11-26-fase-2-patientenbestand.md) taken E4 en E5 (besluit 6: samen in één PR, zodat alles tot de review van de keten (E6) in één release met één proef komt)
Soort: `feat`, één PR, versie **0.7.2** met release (besluit 5: voor de
gebruiker geen grote functionele verandering). De release bevat ook 0.7.1
(#71); de proef van 0.7.1 gaat mee in de proef van 0.7.2.

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#53](https://github.com/DrArts87/dahis/issues/53) logboek en referentiemodel | **Mee** (`Closes #53`): overzicht inzage per dossier (R10) en een toets van het logboek aan Toegangslog en Wijzigingslog in `docs/compliance/logboek-referentiemodel.md`, met per raakpunt een voorstel ter beslissing |
| [#52](https://github.com/DrArts87/dahis/issues/52) voorschrijver en referentiemodel | **Mee** (`Closes #52`): toets van `prescriber` en `signature` aan Medewerker, Medicatieproces 9 en de logs in `docs/compliance/voorschrijver-referentiemodel.md`, met per raakpunt een voorstel. Wat de gebruiker daaruit kiest, wordt in deze PR gebouwd (E5), vóór het vaststellen van formaat 1 (E6) |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 en Medicatieproces 9 | Geraakt (`Zie #54`): de toets van #52 is de eerste stap; fase 3 krijgt een eigen plan |
| [#24](https://github.com/DrArts87/dahis/issues/24), [#25](https://github.com/DrArts87/dahis/issues/25) | Niet geraakt (E6, vóór echte dossiers) |
| [#44](https://github.com/DrArts87/dahis/issues/44) Meer opsplitsen | **Mee** (`Closes #44`, E5): *Meer* als ingang naar *Gegevens* en *Ondersteuning*, eerst op het canvas |
| [#43](https://github.com/DrArts87/dahis/issues/43) back-up controleren vanuit Meer | **Mee** (`Closes #43`, E5): *Meer → Gegevens → Back-up controleren*, zelfde scherm en werkwijze als op het vergrendelscherm, zonder logregel (besluit 7) |
| Overige open issues | Niet geraakt |

## Referentiemodel nagelopen
Geraakt: [Medische samenvatting](https://referentiemodel.nhg.org/node/1466),
module [Printen](https://referentiemodel.nhg.org/node/1862),
[Toegangslog](https://referentiemodel.nhg.org/node/1149),
[Wijzigingslog](https://referentiemodel.nhg.org/node/1151),
[Medewerker](https://referentiemodel.nhg.org/node/1913) en
[Medicatieproces 9](https://referentiemodel.nhg.org/node/8) (voor de toets
van #52); WGBO art. 7:454 (bewaartermijn) en 7:456 (inzage en afschrift).

| Raakpunt | Voorstel |
|---|---|
| R8 Dossieroverzicht | Eén overzicht per patiënt, ingedeeld naar de medische samenvatting: persoonsgegevens (achternaam, roepnaam, geslacht, geboortedatum, telefoon, adres, BSN, verzekering, meerling), overgevoeligheden en episodes. Per onderdeel wat is vastgelegd, of de melding dat er niets is vastgelegd (besluit 2). Twee soorten (besluit 1): **Volledig dossier** (inzage of afschrift, WGBO 7:456: alles, ook afgesloten gegevens onder een eigen kop) en **Samenvatting** (zoals de medische samenvatting, voor bijvoorbeeld een waarnemer: actuele overgevoeligheden, open episodes met attentievlag bovenaan, afgesloten episodes alleen met attentievlag) |
| R9 Afdrukken | Knop *Afdrukken of PDF*: eerst de melding dat een afdruk of PDF niet versleuteld is (besluit 4), dan een regel `print` in het logboek (kind `patient`, record-id, zonder inhoud), dan het afdrukvenster van het toestel. Mislukt de logregel, dan geen afdruk. Afdruk zonder kop, lint en knoppen, met patiëntnummer, datum en "Vertrouwelijk – medisch dossier" |
| R10 Inzage en wijzigingen | Scherm bij het dossier met de regels uit het logboek van deze patiënt (patiëntrecord en alle gegevens met deze `patient_id`): geopend, aangemaakt, gewijzigd, gecorrigeerd, afgedrukt; datum, tijd en toestel. Nieuwste eerst, per 50, met *Meer laden*. Geen eigen logregel bij het bekijken (besluit 3) |
| R11 Bewaartermijn | Onder *Dossier acties*: "Bewaren tot ten minste dd-mm-jjjj (20 jaar na de laatste wijziging, WGBO art. 7:454)", uit het jongste `updated_at` van het patiëntrecord en zijn gegevens |
| R12 Toets logboek (#53) | Per punt uit #53 "past", "past deels" of "past niet": inzage per dossier (R10), corrigeren (`correction`, E3), vernietigen (`destroy` zonder inhoud), toestemming per dossier-item (bewuste afwijking: één gebruiker), verhouding tot NEN 7513. Voorstellen ter beslissing; een nieuwe actie of detailcode is alleen een toevoeging aan formaat §8.2 |
| R13 Toets voorschrijver (#52) | Per punt uit #52: beroep tegenover presentatierol en soort functie (NHG-Tabel 2), gegevens op het recept volgens Medicatieproces 9, handtekening bij de medewerker of het voorschrift, logging. Voorstellen ter beslissing; wat de gebruiker kiest, wordt in deze PR gebouwd (met schemaversie en migratie als het schema verandert, `CLAUDE.md` §5) |
| R14 Meer (#44) | *Meer* toont twee ingangen: **Gegevens** (back-up maken, back-up controleren, controle van de opslag, opslag, logboek; *Alles wissen* apart onderaan, als gevaarlijke actie) en **Ondersteuning** (over deze app, snelheid meten). Werkstand en terugknoppen met een extra niveau |
| R15 Back-up controleren (#43) | Vanuit *Meer → Gegevens* hetzelfde scherm als op het vergrendelscherm (bestand, wachtwoord of herstelsleutel van het bestand, uitslag). Op het vergrendelscherm blijft de controle staan (besluit 8). Precies dezelfde werkwijze als op het vergrendelscherm, ook zonder logregel (besluit 7); het maken van een back-up blijft gelogd (`export` en `verify_backup`) |

## Wat er voor de gebruiker bij komt (0.7.2)
- **Dossieroverzicht** bij elke patiënt: alles wat is vastgelegd op één
  pagina (persoonsgegevens, overgevoeligheden, episodes), of per onderdeel
  "niets vastgelegd".
- **Afdrukken of als PDF bewaren** van dat overzicht, voor inzage of een
  afschrift voor de patiënt; met een waarschuwing dat de afdruk niet
  versleuteld is, en een regel in het logboek.
- **Inzage en wijzigingen** per dossier: wanneer het dossier is geopend,
  gewijzigd, gecorrigeerd of afgedrukt, en op welk toestel.
- **Bewaartermijn** in het dossier: tot wanneer het dossier ten minste
  bewaard moet worden.
- **Meer opgeruimd** in *Gegevens* en *Ondersteuning*, en **back-up
  controleren** zonder eerst te vergrendelen (E5).
- Wat je kiest uit de toets van de **voorschrijvergegevens** (#52), zoals
  een presentatierol of soort functie.
- Achter de schermen twee toetsen (logboek, voorschrijver) als documenten
  met voorstellen; nieuwe velden alleen als je die bij #52 kiest.

## Taken
1. Canvas: voorstellen voor *Dossieroverzicht* (volledig en samenvatting,
   ook de afdrukweergave), *Inzage en wijzigingen*, de bewaartermijn in
   *Dossier acties*, *Meer*, *Gegevens*, *Ondersteuning* en *Back-up
   controleren* vanuit Meer.
2. Logica zonder DOM: indeling van het overzicht (R8), bewaartermijn (R11),
   selectie van logregels per patiënt (R10); getest.
3. Controller: `printDossier()` (R9), `readDossierLog(patientId, {before})`
   (R10), bewaartermijn.
4. Schermen en print-CSS; teksten in `i18n/nl.js`.
5. Toetsen R12 (#53) en R13 (#52) als documenten in `docs/compliance/`, met
   voorstellen ter beslissing; daarna de gekozen punten bouwen.
5b. *Meer* in subschermen (R14) en back-up controleren vanuit Meer (R15),
   met de werkstand voor het extra niveau.
6. Tests: indeling en volgorde, "niets vastgelegd", bewaartermijn (ook
   schrikkeljaar), logregel vóór afdrukken en geen afdruk bij een mislukte
   regel, inzage alleen van deze patiënt en zonder inhoud; alle controles
   uit `CLAUDE.md` §2.
7. `avg.md` (afschrift, PDF buiten de app), `nen7510.md` (inzage per
   dossier), overdracht.
8. Proeflijst voor 0.7.2, met de doorgeschoven punten van 0.7.1 (bijwerken
   vanaf het vergrendelscherm, tandwiel, zoekvak, bron bij *Overig*).

## Risico's
| Risico | Maatregel |
|---|---|
| Een afdruk of PDF staat buiten de versleutelde app | Melding vóór het afdrukvenster; regel `print`; vastleggen in `avg.md` |
| Afdrukken werkt anders in een geïnstalleerde app op Android | Proef op de OnePlus; *Opslaan als PDF* in het afdrukvenster |
| Inzage-overzicht traag bij een groot logboek | Pagina's van 50, achterwaarts, stoppen bij 50 treffers; meting met het grote nep-logboek |
| Inhoud in het logboek | `print` alleen met kind, record-id en tijd; test zonder inhoud |
| Toetsen leiden tot een schemawijziging | Alleen na besluit; met schemaversie en migratie, vóór formaat 1 (E6) |
| Grote PR | Commits per onderdeel (overzicht, inzage, bewaartermijn, toetsen, Meer); de review van Codex per onderdeel in de PR-beschrijving |
| Echte gegevens | Alleen testgegevens tot E6 |

## Acceptatiecriteria
- Het overzicht toont alle gegevens of "niets vastgelegd" per onderdeel en
  is af te drukken of als PDF te bewaren op de OnePlus; elke afdruk staat als
  `print` in het logboek.
- *Inzage en wijzigingen* toont alleen regels van deze patiënt, nieuwste
  eerst, zonder inhoud.
- De bewaartermijn klopt (20 jaar na de laatste wijziging).
- De toetsen van #52 en #53 liggen ter beslissing voor.
- Alle controles uit `CLAUDE.md` §2 slagen; proef op de OnePlus in orde.

## Beslispunten
| # | Vraag | Besluit |
|---|---|---|
| 1 | Afgesloten overgevoeligheden en episodes in het overzicht | Keuze bij het afdrukken: *Volledig dossier* (alles) of *Samenvatting* (zoals de medische samenvatting) (2026-11-29) |
| 2 | Medicatie-overgevoeligheden | Tonen wat is vastgelegd; anders de melding dat er niets is vastgelegd (2026-11-29) |
| 3 | Regel in het logboek bij het bekijken van *Inzage en wijzigingen* | Nee (2026-11-29) |
| 4 | Melding over de onversleutelde afdruk of PDF | Ja, vóór het afdrukvenster (2026-11-29) |
| 5 | Versie | 0.7.2 (2026-11-29) |
| 6 | E5 in dezelfde PR | Ja: één PR en één release met één proef tot de review van de keten (2026-11-29) |
| 7 | Logregel bij *Back-up controleren* vanuit Meer | Nee: precies dezelfde werkwijze als op het vergrendelscherm. Het maken van een back-up wordt wel gelogd (`export`, `verify_backup` met `equal`) (2026-11-29) |
| 8 | Controle op het vergrendelscherm laten staan | Ja (2026-11-29) |
| 9 | Naam van het scherm *Inzage en wijzigingen* | *Dossier log* (opmerking op het canvas, 2026-11-29) |
| 10 | Inhoud per soort overzicht (review PR #74, R2) | *Volledig dossier*: alle vastgelegde velden van persoonsgegevens, overgevoeligheden en episodes. *Samenvatting*: persoonsgegevens zonder naamgebruik, pseudoniem, roepnaam, meerling, relatie en e-mail; overgevoeligheden zonder bron en einddatum; episodes met code, eigen omschrijving, begin, einde en attentievlag. Vastgelegd in `OVERVIEW_ITEM_FIELDS` en `OVERVIEW_PERSONAL` (`dossier.js`). Ook de kop van de afdruk: bij de samenvatting de eigen naam, nooit het pseudoniem (review PR #74, R4; `overviewNameData`) (2026-11-29) |
| L9 | Scherm met eerdere versies van een gegeven ([toets #53](../compliance/logboek-referentiemodel.md)) | Vóór de audit: in een nieuwe stap E5b, vóór E6. Zulke gaten wil de gebruiker allemaal vóór de audit opgelost hebben; welke issues meegaan, kiezen we samen in het plan van E5b (2026-11-29) |
| V1 | *Beroep* op het scherm *Presentatierol* noemen ([toets #52](../compliance/voorschrijver-referentiemodel.md)) | A: ja, alleen de tekst, met de hint "Bijvoorbeeld huisarts of waarnemend huisarts."; veld `profession` in schema 1 blijft (2026-11-29) |

## Routekaart na E4 en E5
| Stap | Functionaliteit voor de gebruiker | Versie |
|---|---|---|
| E5b | Gaten uit de toetsen en open issues dichten vóór de audit (besluit gebruiker 2026-11-29): als eerste L9, een scherm *Eerdere versies* bij een gegeven (alleen lezen; [toets #53](../compliance/logboek-referentiemodel.md)). Welke andere issues meegaan, kiezen gebruiker en Claude samen in een eigen plan | 0.7.x |
| E6 | Geen nieuwe functies: volledige review van de keten; formaat 1 *vastgesteld*; bevestigde externe kopie van de back-up (#24); cloudopslag en art. 28 AVG (#25). Daarna mogen echte patiëntgegevens in de app (lijst *vóór echte dossiers*) | geen release, of een kleine |
| Fase 3 | Medicatie en recepten volgens Medicatieproces 9 (#54): naslag geneesmiddelen buiten de repository (zoals de ICPC-tabel), medicatieoverzicht per patiënt (medicatieafspraak met start, stop en reden), recept maken en afdrukken, herhaalrecept; geen doseeradvies of interactiecontrole (MDR) | 0.9.x en 1.0 |
| SOEP | Journaal: SOEP-verslag bij een contact, gekoppeld aan een episode (dossierdeel Deelcontacten); eigen plan na fase 3 ([deelplan navigatie](2026-11-29-navigatie.md), N3) | na 1.0 |
| Later | Ontgrendelen met biometrie (#18), delen via het deelmenu (#30), synchronisatie en laptop (projectplan §7) | – |

## Proef 0.7.2 (OnePlus, 2026-11-29)
Via de *Dahis proeflijst*, alleen testgegevens.

- **In orde (14):** release en publicatie; start zonder patiënt; kop; Meer;
  Meer → Patiënten (#68); Algemeen met tandwiel (#69), naslag en
  presentatierol; loepje met laatst geopend; dossier met bron bij overig
  (#70) en bewaartermijn; SOEP en Recept; dossieroverzicht volledig en
  samenvatting; afdrukken of PDF via de knop; Dossier log; back-up maken en
  controleren vanuit Meer (#43); Gegevens en DANGER ZONE.
- **Overgeslagen (2):** t1 bijwerken vanaf het vergrendelscherm (#67): door
  de gebruiker laten vervallen, gedekt door unit tests (`updateCheckDue`).
  t12 afdrukken via het menu van Chrome: niet gelukt en nu niet relevant;
  gedekt door de PDF-proeven in Chromium (review PR #74, R1).
- **Wens (t2):** na het ontgrendelen zoveel mogelijk terug naar het scherm
  waar je gebleven was; anders het zoekscherm, waar ook de terugknop op
  uitkomt. Issue #76, stap E5b.
