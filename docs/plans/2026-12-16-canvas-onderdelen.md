# Plan: kop, lint en randen één keer op het ontwerpcanvas

Status: **akkoord** (gebruiker 2026-12-16)
Datum: 2026-12-16
Hoort bij: [#105](https://github.com/DrArts87/dahis/issues/105)
Soort: `docs`; de app verandert niet, dus geen release
Basis: `main` op `04e8814` (0.9.4)

**Besluit van de gebruiker (2026-12-16):** richting A, vaste onderdelen op het
canvas die elk scherm inlaadt. Niet B (schermen opnieuw opnemen uit de app
bij elke wijziging). Reden van de gebruiker: schaalbaarheid, omdat een
wijziging met elk nieuw scherm duurder wordt, en geen verschillen tussen de
vaste delen van de schermen.

## 1. Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#105](https://github.com/DrArts87/dahis/issues/105) canvas: kop, lint en randen één keer | Mee (`Closes #105`) |
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt: de voorstellen voor F3 kunnen de onderdelen gebruiken (`Zie #54`) |
| [#77](https://github.com/DrArts87/dahis/issues/77) tekengrootte | Geraakt: een latere wijziging van de kop gaat dan via één onderdeel; niets te doen |
| #109, #93, #92, #73, #33, #30, #18 | Niet geraakt |

## 2. Referentiemodel nagelopen
Geen raakpunten: er verandert geen gegeven, veld of codestelsel, en de app
blijft gelijk. Het canvas toont alleen verzonnen gegevens.

## 3. Hergebruik nagelopen
De onderdelen volgen de functies die de app zelf gebruikt, met dezelfde
keuzes. Zo blijven canvas en code naast elkaar te leggen.

| In de app (`app/js/views/common.js`) | Op het canvas (nieuw) | Instellingen |
|---|---|---|
| `header({ title, sub, back, chip, tools })` | `Onderdeel-Kop.dc.html` | titel, regel eronder (patiëntregel of leeg), terugknop (geen, terug of sluiten, met tekst voor de schermlezer), loepje aan of uit, chip, groen scherm |
| `nav()` met de lijst `NAV` | `Onderdeel-Lint.dc.html` | actief tabblad; met of zonder patiënt (zonder: Dossier, SOEP en Medicatie vervaagd) |
| `page({ … })`: de randen `borderTop` en `borderBottom` | `Onderdeel-Randen.dc.html` | geen: boven en onder in de inhoud, ongeacht de schermhoogte |

Geen nieuwe gedeelde functie in de code; `tests/hergebruik.test.mjs` krijgt
dus niets.

## 4. Verwachtingen van de gebruiker
Letterlijk (2026-12-16):

> Efficiënter wijzigen: 1x wijzigen = overal effect en voor jou dus ook 1x
> werk.

Uitgewerkt als controleerbare route, met een verzonnen voorbeeld: verandert
het label *Medicatie* in het lint op `Onderdeel-Lint.dc.html` in
*Medicijnen*, dan staat *Medicijnen* op alle 33 schermen met een lint. Er
verandert niets aan een scherm zelf. Daarna wordt de wijziging teruggedraaid.

## In het kort
Op *Productie* staan 52 schermen (samen ca. 1,4 MB). 47 hebben een eigen
kopie van de kop (samen ca. 245 kB) en de randen, 33 ook van het lint (ca.
233 kB). Er zijn drie soorten kop: groen scherm, *Meer* en patiënt. Het lint
verschilt alleen in het actieve tabblad, of het vervaagd is. De vier
F1-schermen zijn eerder anders opgenomen en zijn dubbel zo groot.

## Taken
1. **Nulmeting.** Van elk scherm op *Productie* een schermafbeelding van het
   canvas (390 breed, de hoogte uit `canvas.json`). Ook de grootte per
   scherm noteren.
2. **Onderdelen maken.** Nieuwe pagina *Onderdelen* op het canvas, met `Kop`,
   `Lint` en `Randen`. Elk heeft een eigen artboard, zodat je het onderdeel
   los ziet en bewerkt. Kleuren, iconen en teksten komen uit `app.css`,
   `index.html` en `nl.js`; de varen en de randen zijn de bestaande
   afbeeldingen op het canvas.
3. **Proef op drie schermen.** Eén groen scherm (*Inrichten 2*), één
   *Meer*-scherm (*Logboek*) en één patiëntscherm (*Dossier*) omzetten.
   Vergelijken met de nulmeting. Eerst aan de gebruiker laten zien; daarna
   pas de rest.
4. **De rest omzetten.** Een script buiten de repository vervangt in de
   overige 43 schermen kop, lint en randen door het onderdeel met de
   juiste instellingen. Het script leidt die af uit het scherm zelf (titel,
   knoppen, actief tabblad, patiëntregel). Afwijkende schermen, zoals F1,
   doe ik met de hand. De zes schermen zonder kop (vergrendeld, opstarten,
   al geopend) blijven zoals ze zijn. *Voorstellen* en *Archief* blijven
   ook ongewijzigd.
5. **Vergelijken.** Van elk omgezet scherm een nieuwe schermafbeelding. Die
   moet gelijk zijn aan de nulmeting; een verschil wordt verklaard of
   hersteld.
6. **Werkwijze.** `docs/ui/ontwerpcanvas.md`:
   - de pagina *Onderdelen*;
   - een nieuw scherm laadt kop, lint en randen in, en kopieert ze niet;
   - een wijziging aan een onderdeel gaat via een voorstel op *Voorstellen*
     (een kopie van het onderdeel) en daarna naar *Onderdelen*;
   - de uitzondering met het hulpscript vervalt grotendeels.

   Ook `docs/overdracht.md` bijwerken.
7. **Verwachting toetsen.** Het voorbeeld uit blok 4 uitvoeren en
   terugdraaien, met de gebruiker.

De taken 1–5 en 7 zijn werk op het canvas, buiten de repository. Volgens
`CLAUDE.md` §1 vraagt dat een apart akkoord; dit plan is dat akkoord. Alleen
taak 6 en dit plan komen in de PR.

## Risico's
- **Een omgezet scherm ziet er net anders uit.** De schermen zijn opgenomen
  met de berekende stijl van elk element, de onderdelen worden met de hand
  geschreven. Opvang: de proef op drie schermen eerst, en daarna de
  vergelijking per scherm.
- **De vergelijking zelf.** Een schermafbeelding van het canvas vraagt het
  canvas in een browser. Lukt dat niet betrouwbaar, dan vergelijk ik de
  opbouw (titel, knoppen, tabblad) met een script, en loopt de gebruiker de
  drie proefschermen zelf na.
- **Bewerken in het scherm.** Een tekst in de kop pas je na de omzetting
  niet meer in het scherm aan, maar via de instellingen of in het
  onderdeel. Dat is de bedoeling, maar het is anders dan nu.
- **Grootte.** Het canvas wordt ongeveer 0,45 MB kleiner; de onderdelen zelf
  zijn klein.

## Acceptatiecriteria
- Op *Onderdelen* staan `Kop`, `Lint` en `Randen`. Geen scherm op *Productie*
  heeft nog een eigen kopie van kop, lint of randen.
- Elk omgezet scherm is gelijk aan de nulmeting, of het verschil staat
  hieronder verklaard.
- Het voorbeeld uit blok 4 werkt: één wijziging in `Lint` is te zien op alle
  33 schermen met een lint.
- `docs/ui/ontwerpcanvas.md` beschrijft de werkwijze met de onderdelen.
- `privacy_check.py` is schoon; alleen verzonnen gegevens op het canvas.

## Verloop (2026-12-16)
- **Taak 1.** Nulmeting van alle 79 artboards, plus een kopie van elk
  scherm (buiten de repository).
- **Taak 2.** De onderdelen heten `Onderdeel-Kop`, `Onderdeel-Lint` en
  `Onderdeel-Randen` en staan naast de schermen, niet in een map
  `Onderdelen/`: het canvas laadt een onderdeel alleen uit dezelfde map. Ze
  zijn gemaakt uit de opgenomen kop en het lint van bestaande schermen, dus
  met dezelfde stijlen.
- **Taak 3.** Proef op *Inrichten 2*, *Logboek* en *Dossier*; de gebruiker
  gaf akkoord om door te gaan.
- **Taak 4.** Omgezet: 47 schermen met een kop, waarvan 33 met een lint.
  Vijf schermen hebben geen kop (niet zes) en bleven ongewijzigd; bij het
  nalopen bleken er 47 schermen met een kop en 33 met een lint te zijn (niet
  46 en 31). De vier F1-schermen gingen met hetzelfde script en zijn nu
  gelijk aan de andere schermen. De omgezette schermen zijn samen
  1,40 MB → 0,90 MB.
- **Taak 5.** Alle omgezette schermen bekeken en vergeleken met de
  nulmeting: kop, lint en randen staan op dezelfde plek, met dezelfde
  kleuren en teksten. Verklaarde verschillen:
  - de ronde knoppen in de kop tonen hun halfdoorzichtige vulling over de
    varen; die stond al in de opgenomen stijl en zo staat het ook in de
    app;
  - de F1-schermen hadden een oudere opname en hebben nu de kop en het lint
    van de andere schermen.
- **Taak 7.** In `Onderdeel-Lint` *Medicatie* veranderd in *Medicijnen*:
  alle 33 lint-schermen laden dat onderdeel in, en de gebruiker zag
  *Medicijnen* in het canvas. Daarna teruggezet naar *Medicatie*.

## Leerwaarde
Dit is hetzelfde idee als de refactor in 0.9.4 (één onderdeel op één plek),
toegepast op ontwerp. In een team heet dat een ontwerpsysteem met gedeelde
componenten; daar zou ik het ook voor adviseren. Taak 1 en 5 (nulmeting en
vergelijking) zijn vooral oefening in "eerst meten, dan omzetten": dat is
hier nodig, omdat er geen tests voor het canvas zijn.
