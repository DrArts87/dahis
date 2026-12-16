# Ontwerpcanvas: schermen samen ontwerpen

Grotere UI-wijzigingen en nieuwe schermen ontwerpen we eerst op een
ontwerpcanvas (een Design-artifact op claude.ai). Daar kan de gebruiker zelf
teksten aanpassen, blokken verschuiven en opmerkingen plaatsen, zonder alles
in woorden te beschrijven. Het canvas is een **referentie, geen code**: de app
blijft platte HTML/CSS/JS en wordt pas na een issue, een plan en een pull
request aangepast.

Eerste keer gebruikt bij #29 (instellingen met vaste keuzes) en #32 (vaste
kop en lint).

## Het canvas

- Naam: **Dahis – Schermen**. Er is één canvas voor het hele project.
- Het staat buiten de repository, op het account van de gebruiker, en is
  **privé**. De link staat bewust niet in deze (openbare) repository; Claude
  vindt het canvas op naam in de lijst met artifacts van de gebruiker.
- Pagina's:
  - **Productie**: alle schermen zoals ze op `main` staan, gegroepeerd per
    onderdeel (lint-tabbladen, subschermen van Meer, groene schermen). Elk
    scherm heeft in de titel de versie waarin het voor het laatst veranderde,
    bijvoorbeeld *Instellingen – 0.4.4*; schermen die niet veranderen,
    houden hun versie. Zo is per release te zien wat er anders is.
  - **Voorstellen**: ontwerpen in uitvoering, met het issuenummer in de
    titel, bijvoorbeeld *#29 Instellingen – voorstel*.
  - **Onderdelen**: de vaste delen die elk scherm inlaadt (zie
    *Gedeelde onderdelen*).
  - **Archief**: de opmerkingsdraden van afgeronde of afgewezen voorstellen,
    met een korte notitie. Oude versies van schermen worden niet bewaard (het
    canvas houdt zelf een versiegeschiedenis bij).
- Maat: telefoon 390 × 844; een klein toestel 360 × 640 waar lengte of
  scrollen ertoe doet.
- Stijl: kleuren uit `app/css/app.css`, teksten uit `app/js/i18n/nl.js`,
  iconen uit `app/index.html`, varen en randen uit `app/img/`.

## Gedeelde onderdelen

Kop, lint en randen staan één keer op het canvas, op de pagina
*Onderdelen*. Een scherm kopieert ze niet, maar laadt ze in en geeft alleen
door wat bij dat scherm hoort. Wijzig je een onderdeel, dan verandert het
op alle schermen tegelijk. De onderdelen volgen de functies in
`app/js/views/common.js`, zodat canvas en code naast elkaar te leggen zijn.

| Onderdeel | In de app | Instellingen |
|---|---|---|
| `Onderdeel-Kop.dc.html` | `header()` | `titel`; `terug` (`actief`, `uit` of `geen`) met `terug-label` voor de schermlezer; `zoeken` (`actief`, `uit` of `geen`); `chip`; `regel` met `regel-stijl` (`groot` voor de hoogte van een patiëntregel); of de patiëntregel: `patient-naam`, `patient-rest`, `patient-teken` en `patient-geslacht` |
| `Onderdeel-Lint.dc.html` | `nav()` | `actief` (`dossier`, `soep`, `medicatie`, `meer` of `geen`); `patient` (zonder patiënt zijn Dossier, SOEP en Medicatie vervaagd) |
| `Onderdeel-Randen.dc.html` | de randen in `page()` | geen: boven en onder in de inhoud |

De bestanden staan naast de schermen en niet in een eigen map: het canvas
laadt een onderdeel alleen uit dezelfde map als het scherm.

Een scherm gebruikt ze zo (verzonnen voorbeeld):

```html
<dc-import name="Onderdeel-Kop" titel="Logboek" terug="actief"
  terug-label="Terug naar Gegevens" zoeken="actief"
  hint-size="390px,112px"></dc-import>
<main …><dc-import name="Onderdeel-Randen" hint-size="100%,100%"></dc-import>…</main>
<dc-import name="Onderdeel-Lint" actief="meer" patient="{{ false }}"
  hint-size="390px,78px"></dc-import>
```

- Een **nieuw scherm** laadt kop, lint en randen in en kopieert ze nooit.
- Een **wijziging aan een onderdeel** (een knop, een kleur, een label) gaat
  als voorstel: een kopie van het onderdeel op *Voorstellen*, met het
  issuenummer in de titel. Na de merge komt de wijziging in het onderdeel
  op *Onderdelen*, en daarmee op alle schermen.
- Schermen zonder kop (opstarten, vergrendeld, al geopend) en de pagina's
  *Voorstellen* en *Archief* gebruiken de onderdelen niet.

## Regels

- **Alleen verzonnen gegevens**, net als in tests en issues (`CLAUDE.md` §1
  *Nooit*). Geen namen, BSN's, diagnoses of recepten, ook niet als
  voorbeeld. Ook schermafbeeldingen van het canvas in issues volgen die regel.
- Het canvas verandert niets aan de app. Wat er in de app komt, gaat via
  issue, plan, PR en review, zoals altijd.
- In de app komen geen fonts, scripts of andere verbindingen van buiten, ook
  als een ontwerp daar om lijkt te vragen; het ontwerp past zich aan de app
  aan.
- Kleine punten (een tekst, een knop) gaan gewoon als issue met label `ui`;
  daarvoor is geen canvas nodig.

## De ronde

1. **Voorstel**: Claude kopieert het huidige scherm van Productie naar
   Voorstellen en ontwerpt daar, met het issuenummer in de titel. Een nieuw
   scherm begint direct op Voorstellen.
2. **Opmerkingen**: de gebruiker past zelf aan of plaatst een opmerking op
   een onderdeel en stuurt die naar Claude. Claude verwerkt de opmerking op
   het canvas en antwoordt in de draad; de gebruiker sluit de draad.
3. **Vastleggen**: is het ontwerp klaar, dan beschrijft Claude het in een
   issue (label `ui`, met plan, risico's en acceptatiecriteria) of in het
   bestaande issue. Afwijkingen van het ontwerp die bij het bouwen nodig
   blijken, vraagt Claude eerst aan de gebruiker.
4. **Bouwen en bijhouden**: op een topic-branch, volgens `CLAUDE.md` §2–§4.
   In een PR die de UI raakt, houdt Claude het voorstel op het canvas gelijk
   aan de code: wijkt de bouw af van het ontwerp (een tekst, een melding),
   dan past Claude het voorstel aan. De PR-beschrijving noemt de geraakte
   schermen op het canvas.
5. **Na de merge**: eerst geeft Claude in een eigen bericht de releasetekst
   en de teststappen (`CLAUDE.md` §3), zodat de gebruiker meteen kan
   uitbrengen en testen. Daarna, in een tweede bericht, het canvas: het
   voorstel vervangt het scherm op Productie (zelfde plek, nieuwe versie in
   de titel); het oude scherm wordt weggehaald. Alleen de geraakte schermen
   veranderen. De opmerkingsdraden van het voorstel gaan met een korte
   notitie naar Archief (#48).

**Uitzondering**: raakt een PR kop, lint of randen, dan verandert alleen het
onderdeel op *Onderdelen*; de schermen volgen vanzelf. Raakt een PR iets
anders wat op alle schermen staat (zoals de kleuren van de inhoud), dan
werkt Claude alle schermen op Productie in één keer bij met een hulpscript
dat de schermen uit de echte app haalt (wegwerpprofiel, verzonnen gegevens;
buiten de repository, zoals de andere Playwright-scripts). Dat script laat
kop, lint en randen als onderdeel staan. De PR noemt dat.

Het canvas is een kopie van de app en kan dus achterlopen. Twijfel je,
vergelijk dan de versie in de titel met *Meer → Over deze app*.

## Beginnen in een nieuwe chat

Voorbeeld van een eerste bericht:

> Lees `CLAUDE.md` en `docs/ui/ontwerpcanvas.md`. Open het canvas
> *Dahis – Schermen* en maak op Voorstellen een voorstel voor #nn.
