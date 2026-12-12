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
voorschrijfmodule: medicatieoverzicht, afspraken en een afgedrukt recept. De
conclusie blijft staan, omdat elke functie hieronder vastleggen, eenvoudig
zoeken, rekenen of een wettelijke eis is, en geen medische bewerking:

- **Naslag geneesmiddelen** (CBG-bestand, later mogelijk de G-Standaard):
  eenvoudig zoeken op naam en stof. Alleen productgegevens, geen
  contra-indicaties, interacties of doseringen.
- **Hoeveelheid** = dosering × duur (besluit 2026-12-12): een rekenkundige
  voorzet uit wat de arts zelf invult, zichtbaar en aan te passen. Ze kiest
  geen dosis en zegt niets over de juistheid van de dosering. Een berekening
  **van de dosis** blijft op de lijst hieronder.
- **Kenmerk *Opiumwetrecept (art. 3)*** (K2): volgt uit de werkzame stof van
  het product en bepaalt alleen hoe het recept eruitziet (eigen blad,
  hoeveelheid in letters, maximum per etmaal). Een wettelijke vormeis, geen
  oordeel over de patiënt of de behandeling.
- **Reden van voorschrijven bij 23 stoffen** (K4, Regeling
  Geneesmiddelenwet art. 6.11): bij zo'n stof staat het vinkje *reden op het
  recept* standaard aan. Een administratieve wettelijke eis; de app koppelt
  niets aan gegevens van de patiënt en geeft geen melding over de keuze van
  het middel.
- **Overgevoeligheden** staan bovenaan het overzicht en het receptscherm,
  zonder koppeling met het gekozen middel (M8): vastleggen en tonen.

Elk middel en elke dosering blijft de keuze van de arts.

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
