# Toets: voorschrijver tegenover Medewerker en Medicatieproces 9 (#52)

Status: besloten (2026-11-29): V1 = A, gebouwd in 0.7.2; V6 afgerond in fase 3, F0 (2026-12-12)
Hoort bij: [plan E4 en E5](../plans/2026-11-29-e4-overzicht.md), R13; issue #52
Bronnen: NHG HIS-Referentiemodel, publieksversie: *Medewerkeradministratie*
(node 1165), *Medewerker* (node 1913), thema *Medicatie* (node 8),
*Wijzigingslog* (node 1151) en *Toegangslog* (node 1149);
[plan D2](../plans/2026-11-26-d2-voorschrijver.md); `app/js/prescriber.js`
en `app/js/signature.js`.

## Kort
De voorschrijver in Dahis is één record `prescriber` (schema 1) met tien
verplichte velden, plus één record `signature` met de handtekening. In het
referentiemodel is de voorschrijver een *medewerker* van de praktijk. De
gegevens die nodig zijn voor een recept, zijn er. Wat ontbreekt, zijn de
codes van het model (soort functie, autorisatierol) en een *presentatierol*;
die hebben pas zin bij meer gebruikers of bij berichten naar de apotheek
(fase 3). Voorstel: het schema nu niet wijzigen, behalve als je bij V1 voor
een presentatierol kiest.

## Wat het model vraagt
- Een medewerker is "een gebruiker van het systeem"; alleen gegevens die met
  het HIS te maken hebben.
- Eén *primaire autorisatierol* (NHG-Tabel 71), eventueel extra rollen.
- Een *presentatierol* in vrije tekst, "bijvoorbeeld *huisarts* of
  *waarnemend huisarts*", bedoeld voor de communicatie met de patiënt,
  bijvoorbeeld in de toegangslog.
- Een *soort functie* (NHG-Tabel 2).
- Identificatie: UZI, AGB-Z of BIG-ID.
- Een medewerker wordt niet verwijderd; de systeembeheerder legt een datum
  *uit dienst* vast.

## Toets per raakpunt

| # | Raakpunt | Dahis (0.7.2) | Oordeel | Voorstel |
|---|---|---|---|---|
| V1 | Presentatierol | Veld *beroep* (`profession`, vrije tekst, bijvoorbeeld "arts") | Past deels | **V1 = A** (2026-11-29): op het scherm *Presentatierol*, alleen de tekst; geen schemawijziging |
| V2 | Soort functie (NHG-Tabel 2) | Ontbreekt | Past niet | Nu niet: zonder meer gebruikers en zonder berichten naar de apotheek heeft de code geen functie. Opnieuw bekijken in fase 3 (#54) |
| V3 | Primaire autorisatierol (NHG-Tabel 71) | Ontbreekt; één gebruiker met alle rechten | Niet van toepassing | Vastleggen als bewuste afwijking (één gebruiker) |
| V4 | Identificatie (BIG, AGB, UZI) | BIG (11 cijfers) en AGB (8 cijfers), allebei verplicht; geen UZI | Past | Geen wijziging; UZI pas bij elektronisch voorschrijven (fase 3 of later) |
| V5 | Niet verwijderen, datum uit dienst | Eén record dat met nieuwe versies wordt bijgewerkt; oude versies blijven bewaard (formaat §6.2). Geen datum uit dienst | Past deels | Geen wijziging zolang er één voorschrijver is; bij meer voorschrijvers een eigen plan |
| V6 | Gegevens op het recept (naam, BIG, AGB, praktijk, adres, contact) | Alle tien velden verplicht | Past, voorlopig | **Afgerond 2026-12-12** ([toets recepteisen](recept-eisen.md), K6): alle tien velden komen op het recept. Dat is meer dan de wet vraagt (Gmw art. 1 pp: naam en werkadres; Opiumwetbesluit art. 3: ook voorletters, woonplaats en telefoonnummer), zodat de apotheek alles kan vinden. Geen schemawijziging |
| V7 | Handtekening bij de medewerker of bij het voorschrift | Eén record `signature` bij de voorschrijver; komt in fase 3 op het afgedrukte recept | Past | Geen wijziging: de handtekening hoort bij de medewerker en wordt op elk voorschrift afgedrukt |
| V8 | Logging van wijzigingen | `create` of `update` van `prescriber` en `signature`, zonder inhoud; elke versie blijft bewaard | Past | Geen wijziging. De voorschrijver is geen dossier-item van een patiënt; de Wijzigingslog (correcties, vernietigen) geldt hier niet |

## Gevolgen
- Geen schemawijziging nodig. **V1 = A** (besluit gebruiker 2026-11-29): op
  het scherm heet het veld *Presentatierol*, met de hint "Bijvoorbeeld huisarts
  of waarnemend huisarts."; het veld blijft `profession` in schema 1. Het model
  zegt letterlijk: "Bij een medewerker **kan** een presentatierol worden
  vastgelegd. [...] De presentatierol is in vrije tekst"; het is dus geen
  harde eis.
- V2, V5 en V6 gaan mee naar het plan van fase 3 (`Zie #54`). V6 is afgerond in F0 (K6); V2 en V5 blijven *niet* (plan fase 3, M7).
