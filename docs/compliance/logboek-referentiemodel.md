# Toets: logboek tegenover Toegangslog en Wijzigingslog (#53)

Status: besloten (2026-11-29): L9 naar stap E5b, vóór de audit (E6)
Hoort bij: [plan E4 en E5](../plans/2026-11-29-e4-overzicht.md), R12; issue #53
Bronnen: NHG HIS-Referentiemodel, publieksversie: *Toegangslog* (node 1149)
en *Wijzigingslog* (node 1151); [formaat](../formaat.md) §8.

## Kort
Dahis heeft één logboek (één hashketen, formaat §8) voor alle handelingen.
Het referentiemodel kent twee logs met elk een eigen doel. Bijna alles wat
het model vraagt, legt Dahis al vast; vanaf 0.7.2 is er ook het overzicht
per dossier (*Dossier log*). Twee punten wijken bewust af, omdat er één
gebruiker is; één punt (de oorspronkelijke stand bij corrigeren) ligt ter
beslissing voor.

## Wat het model vraagt

**Toegangslog.** "Bij iedere toegang tot een patiëntendossier wordt een
toegangslogregel geschreven", ook bij een export die niet geanonimiseerd is.
Vastgelegd wordt "wie gepoogd heeft toegang te krijgen tot welk dossier en
op welk moment". Drie overzichten: *inzage in een patiëntendossier* (wie,
wanneer), *dagoverzicht inzage via praktijk* en *overzicht inzage door
medewerker*. Een toegangslogverantwoordelijke houdt toezicht.

**Wijzigingslog.** Loggen is nodig bij *correcties* (fouten in definitief
opgeslagen gegevens herstellen; "de oorspronkelijke situatie van het
dossier-item is in te zien"), bij *vernietigen op verzoek van de patiënt*
("door wie en wanneer", niet de inhoud) en bij het *wijzigen van
toestemming* voor inzage van een dossier-item.

## Toets per raakpunt

| # | Raakpunt | Dahis (0.7.2) | Oordeel | Voorstel |
|---|---|---|---|---|
| L1 | Regel bij elke toegang tot een dossier | `view` bij elke keer dat een dossier wordt geopend (besluit 5 plan fase 2); mislukt het loggen, dan opent het dossier niet | Past | Geen wijziging |
| L2 | Ook bij een niet-geanonimiseerde export | `print` bij elke afdruk of PDF van het dossieroverzicht, vóór het afdrukvenster (E4); `export` bij een back-up (hele kluis, versleuteld) | Past | Geen wijziging |
| L3 | "Wie" | Er is één gebruiker; elke regel heeft het `device_id` van het toestel. De naam staat niet in de regel (formaat §8.2: geen namen) | Past deels, bewuste afwijking | Vastleggen als afwijking: één gebruiker, wie = de eigenaar van de kluis. Bij meer gebruikers (buiten de huidige scope) komt er een medewerker-id bij, als toevoeging aan §8.2 |
| L4 | Pogingen ("gepoogd") | Mislukte ontgrendelingen: `unlock_failed` met het aantal. Een geweigerde toegang tot één dossier bestaat niet (geen autorisatie per dossier) | Past | Geen wijziging |
| L5 | Overzicht inzage in een patiëntendossier | *Dossier → Dossier log*: alle regels over de patiënt en zijn gegevens, nieuwste eerst, per 50 (R10). Bekijken wordt zelf niet gelogd (besluit 3) | Past | Geen wijziging |
| L6 | Dagoverzicht en overzicht per medewerker | *Meer → Gegevens → Logboek*: alle regels, nieuwste eerst. Met één gebruiker vallen deze overzichten samen | Past deels, bewuste afwijking | Vastleggen als afwijking; geen apart dagoverzicht |
| L7 | Toegangslogverantwoordelijke | De gebruiker zelf | Past (één gebruiker) | Vastleggen in `nen7510.md` |
| L8 | Corrigeren apart van wijzigen | `update` met detail `correction` (E3, R7) | Past | Geen wijziging |
| L9 | Bij corrigeren is de oorspronkelijke situatie in te zien | Elke versie blijft bewaard (formaat §6.2, versies worden nooit overschreven) en de regel heeft de `vh` van de nieuwe versie. Er is nog **geen scherm** dat eerdere versies van een gegeven toont | Past deels | **Besluit (2026-11-29)**: een scherm *Eerdere versies* bij een gegeven (alleen lezen), vóór de audit, in stap E5b |
| L10 | Vernietigen: wie en wanneer, zonder inhoud | `destroy` per record (soort, record-id), zonder inhoud, in één transactie; het patiëntnummer komt niet terug | Past | Geen wijziging |
| L11 | Wijzigen van toestemming voor inzage | Bestaat niet: één gebruiker, geen afscherming per dossier-item | Niet van toepassing, bewuste afwijking | Vastleggen als afwijking |
| L12 | Twee aparte logs | Eén hashketen voor alles; een overzicht per soort is een filter | Past deels, bewuste afwijking | Zo laten: één keten is eenvoudiger te controleren (formaat §7 en §10); de overzichten filteren |
| L13 | NEN 7513 | Tijdstip, handeling, object (soort, record-id, versie), resultaat, toestel; integriteit via de hashketen. De formele toets aan NEN 7513 staat nog open (formaat §8.2) | Open | Toets bij E6 (keten-review), vóór formaat 1 |

## Gevolgen
- Geen nieuwe actie of detailcode nodig; formaat §8.2 blijft zoals het is.
- **L9**: besluit gebruiker 2026-11-29: zulke gaten worden vóór de audit
  (E6) opgelost, in een nieuwe stap E5b met een eigen plan.
- De bewuste afwijkingen L3, L6, L11 en L12 (één gebruiker) staan bij de
  logging in `nen7510.md`.
