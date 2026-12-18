# MDR: is Dahis een medisch hulpmiddel?

Eigen toets van 2026-11-26, bijgewerkt op 2026-12-12 voor fase 3 (taak F0,
voorschrijfmodule), **geen juridisch advies**. Opnieuw toetsen bij elke
uitbreiding die richting beslisondersteuning gaat (projectplan §8).

## Conclusie
Zolang Dahis alleen gegevens vastlegt, bewaart, toont en afdrukt, valt het
vermoedelijk **niet** onder de Medical Device Regulation (EU 2017/745). Er
zit geen functie in die uit gegevens van een patiënt een uitkomst afleidt
voor diagnose of behandeling. Het oordeel over een recept blijft volledig bij
de arts.

## Toetsing volgens MDCG 2019-11 (beslisboom)
De leidraad MDCG 2019-11 (*Qualification and classification of software*)
stelt een paar vragen achter elkaar:

1. **Is het software?** Ja.
2. **Is het een accessoire van een hulpmiddel, of stuurt het er een aan?**
   Nee.
3. **Voert het een bewerking op gegevens uit die verder gaat dan opslag,
   archivering, communicatie, eenvoudig zoeken of verliesvrije compressie?**
   Nee, in de huidige opzet:
   - het dossier legt vast wat de arts invoert (persoon, voorgeschiedenis,
     allergieën, medicatie);
   - zoeken en een lijst zijn eenvoudig zoeken;
   - het recept zet wat de arts kiest in een afdrukbaar formaat, met de
     handtekening die de arts zelf heeft vastgelegd (`signature`) of een
     lege regel om met de hand te tekenen ([toets recepteisen](recept-eisen.md),
     K1);
   - het auditlog, de versleuteling en de back-up zijn beveiliging, geen
     medische bewerking.

   Bij "nee" stopt de beslisboom: geen medisch hulpmiddel.

Volgens de leidraad is een elektronisch patiëntendossier dat alleen
vastlegt en ontsluit in de regel geen hulpmiddel; losse modules met een
medische bewerking kunnen dat wel zijn en worden dan apart getoetst.

## Fase 3: voorschrijfmodule (2026-12-12)
Met fase 3 ([plan](../plans/2026-12-12-fase-3-medicatie.md)) wordt Dahis een
voorschrijfmodule: medicatieoverzicht, afspraken en een afgedrukt recept.

**Beoogd gebruik.** Dahis is een dossier en receptmodule voor één
voorschrijver (de gebruiker), voor recepten aan naasten buiten de eigen
huisartsenpraktijk ([toets recepteisen](recept-eisen.md), *Zachte normen*).
De app legt vast wat de arts invoert, toont het en zet het op een afdrukbaar
recept. Ze is niet bedoeld om een diagnose te stellen, een behandeling te
kiezen of een dosis te bepalen.

**Beslisboom per nieuwe functie.** Stap 1 en 2 blijven: software, geen
accessoire. Stap 3 (een bewerking die verder gaat dan opslag, archivering,
communicatie of eenvoudig zoeken, ten behoeve van de individuele patiënt)
per functie:

- **Naslag geneesmiddelen** (CBG-bestand, later mogelijk de G-Standaard):
  eenvoudig zoeken op naam en stof. Alleen productgegevens, geen
  contra-indicaties, interacties of doseringen. De sterkte wordt uit de
  productnaam gehaald om hem te tonen; de hulpstoffen worden alleen getoond,
  nergens aan gekoppeld (F1).
- **Hoeveelheid** = dosering × duur (besluit 2026-12-12): een
  vermenigvuldiging van twee getallen die de arts zelf heeft gekozen (de
  dosering en de gebruiksduur). Er gaan geen patiëntkenmerken in (gewicht,
  leeftijd, nierfunctie, diagnose) en geen kennis over het middel; de
  uitkomst zegt alleen hoeveel eenheden de apotheek meegeeft om de gekozen
  behandeling uit te voeren, niet welke dosis passend is. Het is dezelfde
  rekensom die de arts anders zelf op het recept zet. Daarom geen bewerking
  ten behoeve van een diagnose of behandelkeuze. Dat de arts de uitkomst kan
  aanpassen, is een extra waarborg, niet de reden voor deze conclusie. Een
  berekening **van de dosis** blijft op de lijst hieronder.
- **Kenmerk *Opiumwetrecept (art. 3)*** (K2): volgt uit de werkzame stof van
  het product en bepaalt alleen hoe het recept eruitziet (eigen blad,
  hoeveelheid in letters, maximum per etmaal). Een wettelijke vormeis, geen
  oordeel over de patiënt of de behandeling. De koppeling staat in
  `app/js/wetlijsten.js` (wettekst, besluiten O1–O6 in het
  [plan F1](../plans/2026-12-13-f1-naslag-geneesmiddelen.md)).
- **Reden van voorschrijven bij 23 stoffen** (K4, Regeling
  Geneesmiddelenwet art. 6.11): bij zo'n stof, ook op een Opiumwetrecept,
  staat de reden altijd op het recept. Een administratieve wettelijke eis;
  de app koppelt niets aan gegevens van de patiënt en geeft geen melding over
  de keuze van het middel.
- **Blokkade bij een ontbrekend verplicht gegeven** (K7, in F4 een harde
  blokkade): controleert of naam, voorletters, geboortedatum, adres,
  postcode en woonplaats van de patiënt en de gegevens van de voorschrijver
  zijn ingevuld; een volledigheidscontrole, geen medische bewerking.
- **Maximum per etmaal op het recept** (#131, F4): aantal keer × per keer
  uit de dosering die de arts koos, als vormeis van het Opiumwetrecept
  (art. 3) of op verzoek van de arts bij zo nodig. Dezelfde soort rekensom
  als de hoeveelheid hierboven; geen controle van de dosering tegen een
  maximum.
- **Overgevoeligheden** staan bovenaan het overzicht en het receptscherm,
  zonder koppeling met het gekozen middel (M8): vastleggen en tonen.

Bij geen van deze functies is het antwoord op stap 3 "ja": de conclusie
(vermoedelijk geen medisch hulpmiddel) blijft staan. Elk middel en elke
dosering blijft de keuze van de arts.

## Wat de conclusie verandert
Een functie uit deze lijst vraagt een nieuwe toets en een apart besluit
(`CLAUDE.md` §1, *Nooit*):

- doseeradvies, een berekening van de dosis (bijvoorbeeld op gewicht of
  nierfunctie), of een controle van de dosering tegen een maximum; de
  hoeveelheid uit dosering × duur valt hier niet onder (zie *Fase 3*);
- een waarschuwing voor interacties, contra-indicaties of allergieën die de
  app zelf afleidt;
- een suggestie voor diagnose of behandeling op basis van ingevoerde
  gegevens;
- het gebruik van NHG-Prescriptor of de G-Standaard (licentie, projectplan
  §8).

Het tonen van een allergie die de arts zelf heeft ingevoerd, naast het
recept, is vastleggen en tonen; een melding die de app zelf koppelt aan een
gekozen middel is beslisondersteuning.

## Bronnen
- Verordening (EU) 2017/745 (MDR), artikel 2 lid 1 en bijlage VIII regel 11.
- [Toets recepteisen](recept-eisen.md) (fase 3, F0).
- MDCG 2019-11, *Guidance on Qualification and Classification of Software
  in Regulation (EU) 2017/745 – MDR and Regulation (EU) 2017/746 – IVDR*.
