# Plan F1: naslag geneesmiddelen

Status: akkoord gebruiker 2026-12-12 en 2026-12-13 (N1–N4, N1b, O1–O6);
O1b en O6 besloten 2026-12-13; uitgevoerd op `feat/f1-naslag-geneesmiddelen`,
versie 0.9.0
Datum: 2026-12-13
Hoort bij: [plan fase 3](2026-12-12-fase-3-medicatie.md) taak F1 (M3, K2,
K4, U2); issue [#54](https://github.com/DrArts87/dahis/issues/54)
Soort: `feat`, één PR, versie 0.9.0
Basis: `main` op `8b39797` (F0, #96)

## Open issues nagelopen
| Issue | Verwerking |
|---|---|
| [#54](https://github.com/DrArts87/dahis/issues/54) fase 3 | Geraakt (`Zie #54`); sluiten in F6 |
| [#93](https://github.com/DrArts87/dahis/issues/93) verpakkingen | Geraakt: het naslagdocument heeft een `format_version`, zodat er later een verpakkingsgrootte bij kan (`Zie #93`) |
| [#77](https://github.com/DrArts87/dahis/issues/77) tekengrootte | Geraakt: de nieuwe kaart en het tabblad gebruiken de bestaande tekststijlen (`Zie #77`) |
| #18, #30, #33, #73, #92 | Niet geraakt |

## Referentiemodel nagelopen
- **M3, identificatie op voorschrijfniveau.** Het CBG-bestand heeft één rij
  per product en geen PRK of GPK. Elk product krijgt een groepssleutel uit
  werkzame stoffen, vorm en sterkte, zodat F3 op dat niveau kan tonen en een
  latere G-Standaard (PRK) erop aansluit. Of er op stofnaam of op product
  wordt voorgeschreven, besluit F3.
- **Reden van voorschrijven.** In het model komt de wettelijke plicht uit een
  kenmerk in de G-Standaard; Dahis leidt haar af uit de wettekst (K4). Bewuste
  afwijking.
- Records en formaat van de kluis: niet geraakt (F2).

## In het kort
De gebruiker downloadt het databestand van het CBG (`metadata.csv`) en kiest
het onder *Meer → Algemeen → Naslag*. De app leest het strikt, laat de
homeopathische middelen (RVH) weg, leidt de sterkte en twee kenmerken af
(*Opiumwetrecept (art. 3)* en *Reden verplicht (art. 6.11)*) en bewaart alles
in een eigen IndexedDB-database `dahis-naslag`, buiten de kluis en de
back-up. Op het tabblad *Medicatie* (voorheen *Recept*) zoek je op naam of
werkzame stof; het medicatieoverzicht komt in F3.

## Besluiten (gebruiker)
| # | Vraag | Besluit |
|---|---|---|
| N1 | Hoe komt de lijst in de app | De app leest `metadata.csv` zelf; geen omzetscript, niet meegeleverd. Snelheid gaat boven grootte |
| N1b | Opslag | Eigen IndexedDB-database `dahis-naslag` (apart akkoord, `CLAUDE.md` §1). `localStorage` heeft een vaste grens van ruim 5 miljoen tekens per site; de naslag zonder compressie is 3,5 miljoen. Afgeleide velden worden bij het inladen berekend en bewaard |
| – | Velden | Mee: registratienummer, soort, productnaam, vorm, toedieningsweg, ATC (code en naam), werkzame stoffen, hulpstoffen, afleverstatus, handelsvergunninghouder, aanvullende monitoring. Weg: links, bestandsnamen, procedurenummer, referentie, nieuws, potentie. Datums alleen voor de *stand* |
| N2 | Wetlijsten | In de app (`app/js/wetlijsten.js`), openbare wettekst; jaarlijks nalopen met Claude |
| N3 | Homeopathische middelen (RVH) | Niet opnemen |
| N4 | Zoeken | Op het tabblad *Medicatie* van de geopende patiënt (optie a); het tabblad blijft alleen werken met een patiënt |
| O1 | Art. 8 lid 2 onder a (codeïnegroep) | De app past de uitzondering toe als die zeker uit de gegevens volgt: alleen stoffen van art. 8 lid 2 onder a, een andere werkzame stof, en ten hoogste 100 mg per doseringseenheid (of ten hoogste 2,5 % in een onverdeeld preparaat). Anders het kenmerk |
| O2 | Welke namen tellen | Gelijk, of alleen de uitgang anders (zout of watergehalte, bijvoorbeeld *oxycodonhydrochloride*). Een voorvoegsel telt niet (*esketamine*, *lisdexamfetamine*, *apomorfine*). Sativex (*cannabis sativa*) telt als hennep |
| O3 | Zouten bij de 23 stoffen | Tellen mee, ook natriumvalproaat bij valproïnezuur |
| O4 | Toedieningsweg bij de 23 stoffen | Maakt niet uit: ook een crème met metronidazol krijgt het kenmerk |
| O5 | "Ribafutine" in de bijlage | Rifabutine telt mee |
| – | Vrije tekst (F3/F4) | Geen controle; de arts vinkt zelf *Opiumwetrecept* en *reden op het recept* aan |
| Q1 | ICPC naar dezelfde database | Logisch, maar een eigen stap (verhuizen van wat al in `localStorage` staat); voorstel voor een issue |

| O1b | Wat is een *ander bestanddeel* in art. 8 lid 2 onder a | Alleen een andere **werkzame stof**; hulpstoffen tellen niet. Tabletten met alleen codeïne krijgen dus het kenmerk |
| O6 | Een stof van lijst I onder een andere naam (natriumoxybaat: *natriumhydroxybutyraat*, GHB) | **Een stof van lijst I telt altijd**; dat gaat boven de regel over namen (O2). Natriumhydroxybutyraat telt als GHB (5 producten). Een stof die zelf een andere stof is (*lisdexamfetamine*, *esketamine*) staat niet op de lijst en telt niet, ook al zit er een naam van de lijst in |

## Uitvoering
- `app/js/wetlijsten.js`: lijst I (259 regels uit de wet), de tien van lijst
  II (art. 8 lid 1), art. 8 lid 2 onder a, de 23 stoffen; namen per regel,
  `sameSubstance` (gelijk, of de hele rest na de naam bestaat uit uitgangen
  uit `SALT_ENDINGS`, eventueel met "x-", een watergehalte en een vaste
  omschrijving na een komma uit `COMMA_DESCRIPTIONS`, nu alleen "tinctuur";
  extra tekst telt niet, review PR #98 R2),
  aliassen (Sativex als plantmateriaal: elk preparaat na een spatie of
  komma; natriumoxybaat, natriumvalproaat, rifabutine), `LISTS_VERSION` 2.
- `app/js/medicines.js`: lezer van `metadata.csv` (kopregel van 27 velden
  exact, BOM, CRLF, veld over meer regels, `$SEMICOLON$`, regels met
  stuurtekens geweigerd); sleutel registratienummer + productnaam (een
  EU-nummer dekt meer sterktes), dubbele regels één keer; sterkte uit de
  naam (een punt met groepen van drie cijfers is een duizendtal als het
  getal met 1–9 begint, elke andere punt of komma een decimaalteken; review
  PR #98 R1 en R5, besluit B1); kenmerken;
  groepssleutel; zoeken op naam, stof en ATC-code of -naam (R3); `MedicineStore` op IndexedDB
  `dahis-naslag` (openen, lezen of schrijven, sluiten; wissen met
  `deleteDatabase`, pas klaar als IndexedDB het bevestigt; R4). Bij een nieuwere `LISTS_VERSION` worden de kenmerken
  bij het opstarten opnieuw afgeleid.
- Controller: `loadMedicines` bij het opstarten (blokkeert niets),
  `importMedicines` (alleen ontgrendeld; fout of mislukte opslag verandert
  niets), `searchMedicines`, `measureMedicines`, *Alles wissen* wist ook de
  naslag-database.
- Schermen: lint *Medicatie* (intern nog `recept`, zodat een bewaarde
  werkstand blijft werken); zoeken met kenmerken en details;
  kaart *Geneesmiddelen (CBG)* onder *Naslag*; *Snelheid meten → Naslag
  geneesmiddelen*.
- Tests: `wetlijsten.test.mjs`, `medicines.test.mjs` (verzonnen
  CBG-bestand in `tests/helpers/geneesmiddelen.mjs` met stofnamen uit de
  wet), controllertests, browsertest op echte IndexedDB.

## Metingen
Op de pc (Chromium in de cloudsessie, CBG-bestand van 2026-12-13, stand
2026-12-08): 18.137 producten (1.411 RVH weggelaten, 10 dubbele regels);
inladen 0,75 s; openen uit de database 0,09 s; zoeken gemiddeld 5–6 ms.
Sterkte afgeleid bij 17.348 producten. Kenmerk Opiumwetrecept bij 592 (met natriumoxybaat, O6),
uitgezonderd volgens art. 8 lid 2 bij 3, reden verplicht bij 477. Op de
OnePlus (proef 0.9.0, hieronder): hetzelfde aantal, openen 0,13 s, zoeken
4,6 ms.

## Proef 0.9.0 op de OnePlus
Uitgebracht als `v0.9.0` (codehash `c6617db4…aae0170b`, PR #98). Uitkomst
van de *Dahis proeflijst* op 2026-12-13: alle 11 stappen in orde, geen
afwijkingen.

| Stap | Uitkomst |
|---|---|
| r1 Release maken, r2 publicatie controleren | In orde |
| t1 Bijwerken (0.9.0, lint *Medicatie*) | In orde |
| t2 Medicatie zonder naslag | In orde |
| t3 CBG-bestand downloaden | In orde |
| t4 Naslag inladen | In orde: stand 8 december, 18.137 geneesmiddelen (gelijk aan de pc) |
| t5 Zoeken en kenmerken (naam, stof, ATC) | In orde |
| t6 Details en sterkte met een punt | In orde |
| t7 Na opnieuw openen nog aanwezig | In orde |
| t8 Snelheid meten | In orde: openen 0,13 s, zoeken 4,6 ms (pc 0,09 s en 3–6 ms) |
| t9 Niet in de back-up | In orde |

## Risico's
| Risico | Maatregel |
|---|---|
| Een middel wordt gemist of ten onrechte gemarkeerd | Rapport met alle treffers en bijna-treffers (buiten de repository) nagelopen door de gebruiker; de arts blijft verantwoordelijk (art. 2 lid 1 Opiumwetbesluit) |
| Sterkte verkeerd afgeleid | Op het scherm "afgeleid, controleer"; aanpasbaar in F3 |
| Het CBG verandert de opbouw | Strikte kopregel; melding met het veld; de vorige lijst blijft |
| Opslag vol of IndexedDB faalt | Melding; de vorige lijst blijft; de app werkt verder zonder naslag |
| Wetlijsten verouderen | `LISTS_VERSION`, jaarlijkse controle |

## Acceptatiecriteria
- `metadata.csv` is in te laden; zoeken op naam en stof werkt; meting in de
  proef op de OnePlus.
- Een bestand met een andere opbouw wordt geweigerd en de vorige lijst blijft.
- De kenmerken kloppen voor de testgevallen en het rapport is nagelopen.
- Geen CBG-gegevens in de repository of op de Pages-site; alle controles uit
  `CLAUDE.md` §2 groen.
