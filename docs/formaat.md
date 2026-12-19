# Formaat: versleuteling, opslag en back-up

Formaat: **1**
Status: **vastgesteld** op 2026-12-12 (plan E6, stap E6d), op `main`
`e006744`, met de app 0.8.2 (codehash
`25b3da3d9276800df14c932a1688073918702379b2e1218199a80c057ff4961d`).
Voorgeschiedenis: concept voor de alpha, herzien na vier reviewrondes
(2026-11-25); tekst van §3.8, §9.1, §9.2 en §9.4 verduidelijkt na de
code-audit en de review van taak 4; metingen in §2.4 en §9.4 (taak 6);
aangevuld na de review van de keten (issue #83, 2026-12-11): §5.1, §8.2
(`patient_id`), §11.3, §14.
Hoort bij: [plan fase 1](plans/2026-11-25-fase-1-fundament.md),
[plan E6](plans/2026-12-09-e6-keten-formaat.md)

Dit document is een **contract** met alle gegevens en back-ups die met
Dahis zijn gemaakt. Een implementatie houdt zich er byte voor
byte aan. Wijzigen kan dan alleen met een nieuw formaatnummer en een migratie
(§14).

Testvectoren, ook negatieve, staan in `tests/fixtures/vectoren.json` (gemaakt
met `tests/maak_vectoren.mjs`). Ze worden gecontroleerd tegen de
implementatie (`app/js/crypto.js`, in Node en in de browser) en onafhankelijk
in Python (`tests/test_vectoren.py`). Wat bewust na de alpha komt, staat in
§17.

## 1. Dreigingsmodel en garanties

Aanvaller: iemand die de opslag van de telefoon of een back-upbestand kan
lezen en wijzigen, maar het wachtwoord en de herstelsleutel niet kent.

**Gegarandeerd**
- **Vertrouwelijkheid**: geen inhoud van records of auditregels leesbaar.
- **Integriteit**: elke wijziging aan een versleuteld stuk of aan de
  metadata in de AAD wordt gedetecteerd zodra dat stuk wordt gelezen.
- **Bij elke ontgrendeling** (§9.2): een ontbrekende, toegevoegde, vervangen
  of teruggezette recordversie, een gewijzigde laatste auditregel, een
  teruggezet of ingekort auditlog, en een gewijzigde lijst van schrijfsleutels
  of sleutelring worden gedetecteerd, zolang het controlepunt niet mee wordt
  teruggezet.
- **Bij de volledige controle** (§9.3, §9.4): ook een wijziging aan of het
  ontbreken van een **oudere** auditregel, en een recordversie die niet meer
  te ontsleutelen is.
- **Na sleutelvernieuwing** (§12.5): gegevens die daarna zijn geschreven, zijn
  niet te lezen met oude wachtwoorden, oude herstelsleutels of een gelekte
  oude datasleutel.

**Niet gegarandeerd**
- **Volledige rollback**: worden records, auditlog, `meta` en controlepunt
  samen teruggezet naar een eerdere, consistente toestand, dan is dat lokaal
  niet te detecteren; dat vraagt een vertrouwd extern referentiepunt (later de
  synchronisatieserver). Het is gelijkwaardig aan het terugzetten van een
  oudere back-up.
- **Oudere auditregels tussen twee volledige controles**: een wijziging
  daaraan valt pas bij de volgende volledige controle op (§9.4).
- **Herstel ter plekke na een afwijking**: de app stopt met normaal gebruik;
  herstel gaat via een back-up, en wijzigingen sinds die back-up gaan
  verloren (§10).
- **Oude kopieën**: een back-up of opslagkopie die al bestond, blijft leesbaar
  met de geheimen van toen, ook na wachtwoordwijziging of sleutelvernieuwing.
- **Vernietiging in bestaande back-ups** (§13).
- **Raden van het wachtwoord**: met een buitgemaakte wrap kan offline worden
  geraden; PBKDF2 maakt dat duur, niet onmogelijk. Wie IndexedDB kan lezen,
  kan de wraps al kopiëren. `failed_unlocks` telt alleen pogingen in de app
  zelf en is door de aanvaller te wijzigen.
- **Exacte telling van het IV-budget onder aanval** (§3.8).
- Iemand die de ontgrendelde app bedient of gewijzigde app-code laat draaien
  (zie service worker en CSP in het plan voor fase 1).

**Zichtbaar zonder sleutel**
- IndexedDB: `format`, `created_at`, `device_id`, `epoch`, KDF-parameters,
  de salts van de schrijfsleutels, de reservering, `last_backup_at`,
  `backup_confirmed_at`, `failed_unlocks`, en of er een werkstand is
  (§5.4; vaste grootte); per recordversie `id`, `version`, `kid`, `kind`,
  `updated_at` en de grootte in blokken van 512 bytes; per auditregel `seq`,
  `kid` en de grootte in blokken van 128 bytes. Daaruit volgen aantallen en
  het tijdpatroon van wijzigingen.
- Back-upbestand: de header (`magic`, `format`, `epoch`, bestandssalt,
  KDF-parameters, gewrapte sleutels), de grootte in blokken van 4096 bytes,
  de bestandsnaam (lokale datum en tijd) en de tijdstempels van het
  bestandssysteem.

## 2. Bouwstenen en notatie

| Bouwsteen | Gebruik |
|---|---|
| AES-GCM-256 | Alle versleuteling; IV van 12 bytes, tag van 16 bytes |
| PBKDF2-HMAC-SHA256 | Sleutel uit het wachtwoord |
| HKDF-SHA256 | Sleutel uit de herstelsleutel; subsleutels; bestandssleutels |
| HMAC-SHA256 | Reservering van het IV-budget (§3.8) |
| SHA-256 | Hashketen, versiehashes, toestandsdigest, registerdigests, controlegroep |
| Willekeur | `crypto.getRandomValues` / `crypto.randomUUID` |

Notatie:
- `‖` is aaneenschakelen van bytes; `UTF8(s)` de UTF-8-codering van `s`.
- `B64(x)` is base64url **zonder** opvulling, RFC 4648 §5 (§2.3).
- `be32(n)`, `be64(n)`: het getal `n` als 4 of 8 bytes big-endian.
- Tijdstippen: UTC, `JJJJ-MM-DDTUU:MM:SS.sssZ`, precies zoals
  `Date.prototype.toISOString()` (24 tekens).
- In IndexedDB worden bytes opgeslagen als `Uint8Array`; in JSON als `B64`.
- Elke IV is 12 willekeurige bytes, per versleuteling opnieuw gegenereerd.

### 2.1 AAD
Alle AAD is `UTF8` van een JSON-array zonder spaties. Het eerste element
noemt domein en formaat (`dahis/1/…`). Elementen zijn uitsluitend:
- tekst uit de tekens `A–Z a–z 0–9 - _ . : /`;
- gehele getallen 0 … 2⁵³ − 1 als **tekst** in decimale notatie zonder
  voorloopnullen (`"2"`, niet `2`).

Dan geven `JSON.stringify(arr)` en
`json.dumps(arr, separators=(",", ":"))` exact dezelfde bytes. Een
implementatie weigert een element dat niet aan deze regels voldoet.

### 2.2 Opvulling
`opgevuld(json, n)`: `UTF8(json)`, aangevuld met spaties (`0x20`) tot de
lengte een veelvoud van `n` is (geen spaties als dat al zo is). JSON-parsers
negeren spaties aan het eind. Blokgroottes: records 512, auditregels 128,
inhoud van een back-up 4096.

### 2.3 Strikt inlezen
Gegevens van buiten (bestanden) en onversleutelde velden uit IndexedDB worden
gecontroleerd vóór ze worden gebruikt; welke velden wanneer, staat in §12.2
en §11.5.
- **UTF-8**: eerst de ruwe bytes controleren: beginnen ze met `EF BB BF`
  (BOM), dan is dat een fout. Daarna streng decoderen (`TextDecoder` met
  `fatal: true` en `ignoreBOM: true`); ongeldige bytes of een `\r` zijn een
  fout.
- **base64url**: alleen `A–Z a–z 0–9 - _`, lengte mod 4 ≠ 1, en decoderen en
  opnieuw coderen geeft exact dezelfde tekst (geen niet-nul restbits).
- **Getallen**: gehele getallen binnen de grenzen van §2.4.
- **Objecten**: precies de velden die dit document noemt, met de juiste
  types; onbekende of ontbrekende velden zijn een fout.
- **Canoniek** (de header van een back-up, §11.1): na inlezen opnieuw
  serialiseren in de volgorde van dit document moet exact dezelfde bytes
  geven. Dat sluit dubbele sleutels, extra witruimte en een andere volgorde
  uit, ook in JavaScript waar `JSON.parse` dubbele sleutels stilzwijgend
  accepteert.

### 2.4 Grenzen

| Veld | Grens |
|---|---|
| `kdf.alg` | exact `PBKDF2-SHA256` |
| `recovery.alg` | exact `HKDF-SHA256` |
| `kdf.iterations` | 600.000 t/m 10.000.000 |
| salt (alle soorten) | 16 bytes |
| IV | 12 bytes |
| gewrapte sleutel (`ct`) | 48 bytes |
| `epoch` | 1 t/m 65.535 |
| `kid` | 1 t/m 65.535, uniek, oplopend in `write_keys` |
| `seq` | 1 t/m 2⁵³ − 1 |
| `version` | 1 t/m 2³¹ − 1 |
| record | opgevulde inhoud 512·k bytes, 1 ≤ k ≤ 2048 (≤ 1 MiB); `ct` = inhoud + 16 |
| auditregel | opgevulde inhoud 128·k bytes, 1 ≤ k ≤ 32; `ct` = inhoud + 16 |
| header van een back-up (regel 1) | ≤ 4096 bytes |
| back-upbestand | ≤ 256 MiB voor het hele tekstbestand, gecontroleerd vóór inlezen |

Alle grenzen zijn vastgesteld: de grenzen van `kdf.iterations` en van het
back-upbestand na metingen op het referentietoestel (hieronder).

**Gemeten** op het referentietoestel (OnePlus 13R, Chrome; Meer → Snelheid
meten, 2026-11-25): PBKDF2-SHA256 met 600.000 rondes 0,1 s, met 10.000.000
rondes 1,5 s, bij een tweede meting (versie 0.2.0) 0,1 s en 1,4 s. Het
maximum is dus werkbaar en de grens van `kdf.iterations`
is vastgesteld. De standaardwaarde is vanaf app-versie 0.4.0 **2.000.000**
(besluit gebruiker 2026-11-26, stap D1; op het referentietoestel ongeveer
0,3 s). Dat is geen formaatwijziging: de grenzen blijven 600.000 t/m
10.000.000, en een bestaande wrap met minder rondes wordt bij ontgrendelen
opnieuw gewrapt (§12.2 stap 6).

**Back-upbestand** (taak 7): Meer → Snelheid meten → Grote back-up maakt en
opent een nep-back-up van ongeveer 64, 128 en 250 MiB in het geheugen. In
Node op een ontwikkelmachine: een bestand van 253 MiB is te maken (2,6 s) en
te openen (6,2 s), bij ongeveer 1,4 GB procesgeheugen. Daarvoor is de
base64-codering in `crypto.js` herschreven (zelfde uitvoer, getest); de oude
versie gebruikte bij 64 MiB al 2,5 GB en liep bij 250 MiB vast. Het
piekgeheugen is vanuit de pagina in Chrome op Android niet betrouwbaar te
meten (de API daarvoor vraagt cross-origin isolation); de meting op de
OnePlus toetst dus of het lukt en hoe lang het duurt.

| Toestel | ≈ 64 MiB: maken / openen | ≈ 128 MiB | ≈ 250 MiB (bestand 253,3 MiB) |
|---|---|---|---|
| OnePlus 13R (versie 0.3.0, 2026-11-25, gemeten door de gebruiker) | 0,6 s / 2,7 s | 1,4 s / 2,7 s | 2,6 s / 6,2 s |

Conclusie: ook net onder de grens is een back-up op het referentietoestel te
maken en te openen. De grens van 256 MiB is daarmee vastgesteld
(2026-11-25).

## 3. Sleutels

```
hoofdwachtwoord ──PBKDF2──► KEK_w ──┐
                                    ├─ wrap ─► datasleutel DK_e ─┬─ HKDF(salt_k) ─► K_k,record / audit / checkpoint / keyring / reserve
herstelsleutel ───HKDF────► KEK_h ──┘                            └─ HKDF(salt_bestand) ─► sleutel voor één back-up
                                                        K_k,keyring ─ wrap ─► DK_1 … DK_e−1
```

### 3.1 Datasleutel en epoch
- Elke datasleutel `DK_e` is 32 willekeurige bytes en hoort bij een
  `epoch` `e`. Onboarding maakt `DK_1`; sleutelvernieuwing (§12.5) maakt de
  volgende.
- `DK_e` wordt nooit direct gebruikt om te versleutelen, alleen als bron voor
  subsleutels (§3.2, §3.3).

### 3.2 Schrijfsleutels en subsleutels
Een **schrijfsleutel** is een item `{kid, epoch, salt}` in `meta.write_keys`.
```
K_k,d = HKDF-SHA256(ikm = DK_epoch(k), salt = salt_k, info = UTF8("dahis/1/sub/" + d), 32 bytes)
d ∈ { record, audit, checkpoint, keyring, reserve }
```
`reserve` is een HMAC-sleutel (§3.8); de andere zijn AES-GCM-sleutels.

**Samenhang** (gecontroleerd bij elke ontgrendeling en bij terugzetten):
- `kid`'s in `write_keys` zijn uniek en strikt oplopend; elk item voldoet aan
  §2.4.
- De **actuele** schrijfsleutel is de `kid` van het controlepunt
  (`meta.checkpoint.kid`). Die staat in `write_keys` en hoort bij
  `meta.epoch`; `meta.epoch` is ook de epoch in de AAD van beide wraps.
- Elke `kid` waarnaar een record, auditregel, sleutelringitem of de
  reservering verwijst, staat in `write_keys`.
- De registerdigests in het controlepunt (§9) kloppen:
  ```
  write_keys_digest = SHA-256( UTF8("dahis/1/write_keys") ‖ be32(n) ‖ (be32(kid) ‖ be32(epoch) ‖ salt)… )   gesorteerd op kid
  keyring_digest    = SHA-256( UTF8("dahis/1/keyring") ‖ be32(n) ‖ (be32(epoch) ‖ be32(kid) ‖ iv ‖ ct)… ) gesorteerd op epoch
  ```
  Alle velden hebben na de controle van §2.4 een vaste lengte, dus deze
  aaneenschakeling is eenduidig.

**Nieuwe schrijfsleutel** (nieuwe salt, hoogste `kid` + 1, actuele epoch): bij
onboarding, bij elk herstel uit een back-up, bij sleutelvernieuwing, en zodra
het budget van de actuele op is (§3.8). Twee installaties die uit dezelfde
back-up voortkomen, versleutelen zo nooit met dezelfde subsleutel. De volgorde
van vastleggen staat in §3.8.

### 3.3 Bestandssleutels
Elke back-up krijgt een eigen sleutel:
```
K_bestand = HKDF-SHA256(ikm = DK_e, salt = salt_bestand, info = UTF8("dahis/1/sub/backup"), 32 bytes)
salt_bestand: 16 willekeurige bytes, in de header
```
Met die sleutel wordt precies één keer versleuteld.

### 3.4 Wachtwoordsleutel
- Wachtwoord: Unicode-normaliseren naar **NFC**, dan `UTF8`. Geen andere
  bewerking.
- Minimaal 14 Unicode-codepunten na NFC. De app geeft daarnaast advies (een
  wachtzin van minstens 5 willekeurige woorden) en weigert evident zwakke
  wachtwoorden; die controle hoort bij de app, niet bij het formaat.
- `KEK_w = PBKDF2-HMAC-SHA256(wachtwoord, salt_w, iterations, 32 bytes)`.
- `salt_w`: 16 willekeurige bytes. Standaard `iterations`: 2.000.000 (tot
  app-versie 0.3.1: 600.000; zie §2.4). De duur
  wordt bij onboarding gemeten en getoond.

### 3.5 Herstelsleutel-KEK
`KEK_h = HKDF-SHA256(ikm = herstelsleutel (32 bytes), salt = salt_h,
info = UTF8("dahis/1/kek/herstel"), 32 bytes)`, met `salt_h` 16 willekeurige
bytes.

### 3.6 Wrappen
De actuele datasleutel wordt gewrapt met beide KEK's:
```
iv = 12 willekeurige bytes
ct = AES-GCM(KEK, iv, DK_e (32 bytes), aad)        → 48 bytes
```

| | AAD |
|---|---|
| Wachtwoord | `["dahis/1/wrap","password","PBKDF2-SHA256","<iterations>","<B64(salt_w)>","<e>"]` |
| Herstelsleutel | `["dahis/1/wrap","recovery","HKDF-SHA256","<B64(salt_h)>","<e>"]` |

**Sleutelring.** Oudere datasleutels staan in `meta.keyring`:
```
aad = ["dahis/1/keyring", "<kid>", "<oude epoch>", "<epoch van kid>"]
ct  = AES-GCM(K_kid,keyring, iv, DK_oud, aad)     → 48 bytes
```
De sleutelring wordt alleen bij sleutelvernieuwing (§12.5) opgebouwd, onder
de eerste schrijfsleutel van de nieuwe epoch. Een latere nieuwe schrijfsleutel
binnen dezelfde epoch wrapt de sleutelring **niet** opnieuw; lezen gebeurt met
de `kid` die bij elk item staat, en die hoort bij de actuele epoch. De
sleutelring bevat precies één item per epoch 1 … actuele − 1.

Mislukt het unwrappen van een wrap, dan is de melding: "Wachtwoord (of
herstelsleutel) onjuist, of de gegevens zijn beschadigd of gewijzigd."

### 3.7 Omgaan met ruwe sleutelbytes
- **Unwrappen** is AES-GCM-ontsleutelen naar een tijdelijke `Uint8Array`. Die
  wordt direct geïmporteerd als **niet-exporteerbare** HKDF-`CryptoKey` en
  daarna met nullen overschreven.
- Een niet-exporteerbare sleutel levert zijn bytes niet terug. Waar de ruwe
  `DK` opnieuw nodig is (wachtwoord wijzigen, herstel, KDF-upgrade,
  sleutelvernieuwing, terugzetten), wordt hij **binnen die handeling opnieuw
  ontsleuteld**:
  - de actuele `DK` uit `wrapped_password` of `recovery`, met een KEK die in
    dezelfde handeling is afgeleid uit het wachtwoord of de herstelsleutel die
    de gebruiker net heeft ingevoerd;
  - een oude `DK` uit `keyring`, met `K_kid,keyring`.
- Bij de **KDF-upgrade** tijdens het ontgrendelen (§12.2) is dat een
  `KEK_w` die in dezelfde handeling opnieuw wordt afgeleid uit het net
  ingevoerde wachtwoord en de huidige `kdf` (de sleutel uit stap 2 van
  §12.2 is dan al gewist).
- KEK's en ruwe bytes bestaan alleen binnen de handeling; buffers worden na
  gebruik met nullen overschreven. JavaScript garandeert niet dat er geen
  kopieën in het geheugen achterblijven (§16).

### 3.8 IV-budget en reservering
Met willekeurige IV's geldt per sleutel een maximum van 2³² versleutelingen.
Dahis telt per schrijfsleutel **één gezamenlijke teller** voor alle
AES-GCM-subsleutels en stopt bij 2³¹; elke afzonderlijke subsleutel blijft dan
ruim onder de grens.

Een **reservering** legt vast tot welke tellerstand versleutelen mag:
```
meta.reservation = {kid, until, mac}
mac = HMAC-SHA256(K_kid,reserve, AAD-bytes van ["dahis/1/reserve", "<kid>", "<until>"])
```
Elke handeling bepaalt vóór de eerste versleuteling hoeveel versleutelingen ze
nodig heeft: recordversies, auditregels (inclusief een uitgestelde
`unlock_failed`), sleutelringitems en het controlepunt. Het controlepunt slaat
in `counter` de stand na de handeling op.

**Twee gevallen, één regel**: een schrijfsleutel wordt pas gebruikt als hij,
met een reservering die het gebruik dekt, duurzaam is vastgelegd, óf in
dezelfde transactie wordt vastgelegd als alles wat ermee is versleuteld.

1. **Nieuwe schrijfsleutel** (onboarding, terugzetten, sleutelvernieuwing,
   budget op): verse salt; het nieuwe item in `write_keys`, de reservering
   (`until` = stand na de handeling + 2¹⁶) en alles wat met de sleutel is
   versleuteld, gaan in **één** transactie. Wordt die afgebroken of crasht de
   app, dan is niets vastgelegd: de salt en alle ciphertext worden weggegooid
   en de volgende poging begint met een nieuwe salt. Een salt die nooit is
   vastgelegd, wordt nooit opnieuw gebruikt; een crash laat geen half
   ingerichte installatie achter.
2. **Bestaande schrijfsleutel** (na ontgrendelen): de teller begint bij
   `max(checkpoint.counter, reservation.until)`, waarbij alleen een
   reservering met geldige `mac` voor de actuele `kid` telt. Alles daaronder
   geldt als verbruikt. Vóór de eerste versleuteling schrijft de app in een
   eigen transactie een nieuwe reservering `until = teller + 2¹⁶`. Past een
   handeling niet meer in de reservering, dan eerst een nieuwe reservering;
   past ze niet meer onder 2³¹, dan geval 1.

   **Ongeldige reservering.** Ontbreekt de reservering, hoort ze bij een
   oudere schrijfsleutel dan het controlepunt, of faalt haar structuur of
   `mac`, dan is niet aan te tonen hoeveel versleutelingen er al zijn
   gedaan. De app versleutelt dan niets meer met de actuele schrijfsleutel:
   de eerste schrijfactie is een nieuwe schrijfsleutel (geval 1). Verwijst de
   reservering naar een `kid` die niet in `write_keys` staat, dan is dat een
   afwijking (`keys`, §10).

Een gewone crash verliest zo hooguit de rest van één reservering; die geldt
als verbruikt. Een geldige `mac` bewijst dat een reservering echt is, maar
niet dat ze de nieuwste is: zet een aanvaller herhaald een oudere reservering
terug en crasht de app telkens, dan is er geen cumulatieve bovengrens op het
aantal ongetelde versleutelingen. Bij het verwachte volume en willekeurige
IV's is dat aanvaardbaar (§16).

Bestandssleutels (§3.3) worden één keer gebruikt en vallen hierbuiten. Bij
`kid` of `epoch` 65.535 weigert de app nieuwe schrijfsleutels of epochs; dat
vraagt een nieuw formaat.

## 4. Herstelsleutel op papier
- Alfabet (Crockford base32): `0123456789ABCDEFGHJKMNPQRSTVWXYZ`.
- De 32 bytes worden van links naar rechts in groepen van 5 bits omgezet; het
  laatste teken bevat 1 databit en 4 nulbits: 52 tekens.
- Controle: de eerste 20 bits van
  `SHA-256(UTF8("dahis/1/herstelcontrole") ‖ herstelsleutel)`, als 4 tekens.
- Weergave: 14 groepen van 4 tekens met `-`; de laatste groep is de controle.

Invoer: hoofd- en kleine letters gelijk; spaties en `-` genegeerd; `I` en
`L` gelden als `1`, `O` als `0`; `U` en andere tekens zijn ongeldig. Precies
56 tekens, nulbits nul, controle klopt; anders "tikfout in de herstelsleutel"
zonder ontsleutelpoging.

## 5. Opslag in IndexedDB

Database `dahis`, IndexedDB-versie 1.

### 5.1 `meta` (sleutel = naam)

| Sleutel | Waarde | Beschermd |
|---|---|---|
| `format` | `1` | nee |
| `created_at` | tijdstip onboarding | nee |
| `device_id` | UUIDv4 van deze installatie | nee |
| `epoch` | actuele epoch | via AAD van wraps en controlepunt |
| `kdf` | `{alg, iterations, salt}` | via AAD van de wrap |
| `wrapped_password` | `{iv, ct}` (§3.6) | ja |
| `recovery` | `{alg, salt, iv, ct}` (§3.6) | ja |
| `write_keys` | `[{kid, epoch, salt}]` (§3.2) | via `write_keys_digest` |
| `keyring` | `[{epoch, kid, iv, ct}]` (§3.6) | ja, en via `keyring_digest` |
| `checkpoint` | `{kid, iv, ct}` (§9) | ja |
| `reservation` | `{kid, until, mac}` (§3.8) | HMAC |
| `last_backup_at` | tijdstip of `null` | nee |
| `backup_confirmed_at` | tijdstip of `null` (§11.3 stap 6; app 0.8.0). Alleen een hint: de herinnering gaat uit van de regel (§11.3 stap 6) | nee; de regel `verify_backup` `confirmed` wel |
| `failed_unlocks` | `{count, last_at}` | nee |
| `work_state` | `{kid, iv, ct}` (§5.4; app 0.8.0) | ja |

`backup_confirmed_at` en `work_state` kunnen ontbreken in een opslag van vóór
app 0.8.0; ontbreken geldt als `null`. Beide gaan **niet** mee in de back-up.

### 5.2 `records`
keyPath `["id", "version"]`, index `kind`. Zie §6.

### 5.3 `audit`
keyPath `seq`. Zie §8.

### 5.4 Werkstand (`meta.work_state`)
Bij vergrendelen bewaart de app waar de gebruiker was, zodat ontgrendelen
binnen 8 uur daar terugkomt (issue #76). Alleen het scherm en de id's, nooit
formuliervelden:
```
inhoud = {saved_at, tab, sub, patient_id, item_id}   (velden in deze volgorde)
pt     = UTF8(JSON(inhoud)), opgevuld tot 256 bytes (§2.2)
aad    = ["dahis/1/work_state", "<kid>", "<epoch van kid>"]
ct     = AES-256-GCM(K_kid,record, iv, pt, aad)
meta.work_state = {kid, iv, ct}
```
- `saved_at` is een tijdstip; `tab` is tekst en `sub` `null` of tekst, volgens
  `^[a-z][a-z-]{0,31}$`; `patient_id` en `item_id` zijn `null` of een UUIDv4.
  Andere velden worden geweigerd.
- Schrijven: alleen met de actuele schrijfsleutel binnen de reservering (één
  tellerplaats, §3.8); nooit een nieuwe schrijfsleutel alleen hiervoor. De
  sleutel `work_state` wordt overschreven, zonder auditregel en zonder nieuw
  controlepunt: de werkstand is geen dossiergegeven en valt buiten de
  toestandsdigest (§7). De transactie controleert wel dat het controlepunt
  ongewijzigd is (§9.1).
- Lezen: lukt ontsleutelen of strikt inlezen niet, of bestaat de `kid` niet,
  dan geldt de werkstand als afwezig. Dat is **geen** afwijking (§10): het
  ergste gevolg is het startscherm.
- Na het lezen beslist de app: ouder dan 8 uur, in de toekomst, ontgrendeld
  met de herstelsleutel, een onbekende patiënt of een onvolledige registratie
  van de voorschrijver geeft het zoekscherm. Een hersteld patiëntscherm
  schrijft eerst een nieuwe regel `view`; lukt dat niet, dan het zoekscherm.
- Terugzetten (§11.5) en alles wissen laten geen werkstand achter.

## 6. Records

| Veld | Type | Regel |
|---|---|---|
| `id` | tekst | UUIDv4 in kleine letters |
| `version` | geheel getal | 1, 2, 3, …; elke wijziging is een nieuwe versie |
| `kid` | geheel getal | schrijfsleutel |
| `kind` | tekst | `^[a-z][a-z_]{0,31}$` |
| `updated_at` | tekst | tijdstip van deze versie |
| `iv`, `ct` | bytes | §2.4 |

```
aad = ["dahis/1/record", "<kid>", "<epoch van kid>", id, "<version>", kind, updated_at]
ct  = AES-GCM(K_kid,record, iv, opgevuld(inhoud, 512), aad)
vh  = SHA-256(aad ‖ iv ‖ ct)                   (versiehash)
```

### 6.1 Inhoud
- `{"schema": n, "data": {...}}` voor een gewone versie;
  `{"schema": n, "deleted": true}` voor een verwijderde versie.
- `schema` is de versie van de inhoud per kind, los van het formaat.

### 6.2 Versies, verwijderen, vernietigen
- Een versie wordt nooit overschreven; de actuele versie is de hoogste.
- **Verwijderen**: nieuwe versie met `deleted: true`.
- **Vernietigen**: alle versies van het `id` worden gewist; zie §13 voor de
  reikwijdte.

### 6.3 Kinds

| kind | schema | Sinds | Omschrijving |
|---|---|---|---|
| `settings` | 1 | app 0.1.0 (taak 5) | Instellingen van de app: `data` is een object met vaste sleutels uit `app/js/settings.js`; onbekende sleutels en ongeldige waarden gelden als de standaard. Eén record per installatie |
| `prescriber` | 1 | app 0.5.0 (stap D2) | Gegevens van de voorschrijver (de gebruiker zelf): `data` is een object met tekstvelden uit `app/js/prescriber.js` (`name`, `profession`, `big`, `agb`, `practice`, `address`, `postcode`, `city`, `phone`, `email`), alle verplicht; onbekende velden vallen weg, een ongeldig veld geldt als ontbrekend. Eén record per installatie |
| `signature` | 1 | app 0.5.2 | Handtekening van de voorschrijver: `data` = `{type: "image/png", width, height, png}` met `png` in base64, een PNG zwart op transparant van hooguit 600 × 240 pixels en 200 KiB, waarvan breedte en hoogte in de IHDR gelijk zijn aan `width` en `height` (`app/js/signature.js`). Een ongeldige inhoud geldt als ontbrekend. Wordt samen met `prescriber` in één transactie geschreven. Eén record per installatie |
| `patient` | 1 | app 0.6.0 (fase 2, E1) | Persoonsgegevens van één patiënt (dossierdeel Persoonsgegevens van het NHG HIS-Referentiemodel): `data` is een object met tekstvelden uit `app/js/patient.js` (onder meer `family_name`, `family_prefix`, `partner_name`, `name_usage` volgens NHG-Tabel 42, `sex` volgens NHG-Tabel 4, `birth_date` als `jjjj-mm-dd`, `relation`, optioneel `bsn`) plus `number` (`DH` + 6 cijfers) en, vanaf app 0.6.1, optioneel `multiple_birth: true` (meerling, NHG: aangemerkt als meerling; alleen `true` wordt bewaard). Alleen ingevulde velden; onbekende velden vallen weg, een ongeldig veld geldt als ontbrekend. Eén record per patiënt; andere dossiergegevens worden eigen records met `patient_id` in de inhoud (raakpunt R1) |
| `patient_counter` | 1 | app 0.6.0 (fase 2, E1) | Hoogste uitgegeven patiëntnummer: `data` = `{last: n}`, 0 ≤ n ≤ 999.999. Wordt in dezelfde transactie bijgewerkt als de nieuwe `patient`; een nummer wordt nooit hergebruikt. Eén record per installatie; gaat mee in de back-up |
| `med_hypersensitivity` | 1 | app 0.7.0 (fase 2, E3) | Medicatie-overgevoeligheid van één patiënt (NHG: Contra-indicaties en overgevoeligheden), velden uit `app/js/dossier.js`: `patient_id` (id van het `patient`-record), `agent` (middel, groep of stof als tekst, verplicht), `reaction`, `severity` (NHG-Tabel 55: `1`, `2`, `3`), `source`, `start_date` (verplicht), `end_date` (ingevuld = afgesloten), en `attention: true` (attentievlag). Alleen bewaren en tonen: geen medicatiebewaking (MDR) |
| `other_hypersensitivity` | 1 | app 0.7.0 (fase 2, E3) | Overige overgevoeligheid; als `med_hypersensitivity`. Het veld `source` (Bron) ook hier vanaf app 0.7.1 (#70): optioneel, dus bestaande gegevens blijven geldig |
| `episode` | 1 | app 0.7.0 (fase 2, E3) | Episode van één patiënt: `patient_id`, `name` (eigen omschrijving, verplicht), `icpc_code` (verplicht; bewuste afwijking van het referentiemodel, dat een naam óf een ICPC vraagt), `icpc_title` en `icpc_version` (de ICPC-titel en de tabelversie van NHG-Tabel 24 op het moment van kiezen, verplicht), `icpc_addition: true` (eigen toevoeging A30–A68, buiten het referentiemodel), `start_date` (verplicht), `onset_date` (begindatum aandoening), `end_date` (ingevuld = afgesloten; heropenen = een nieuwe versie zonder) en `attention: true` |
| `med_agreement` | 1 | app 0.9.1 (fase 3, F2) | Medicatieafspraak van één patiënt (NHG HIS-Referentiemodel), velden uit `app/js/medication.js`: `patient_id`, `treatment_id` (gelijk voor alle afspraken van één middel), `previous_id` (de afspraak die deze opvolgt; leeg bij de eerste), `episode_id` (verplicht), `product` (momentopname van het middel: `source` `cbg` of `free`, bij `cbg` ook `source_version`, `registration`, `substances`, `atc`, `atc_name`; verder `name` (verplicht), `form`, `route`, `strength`, `opium: true`, `reason_required: true`. Vanaf app 0.9.8 ook `source` `generic`: een generiek middel uit de naslag zonder fabrikant en zonder `registration`, met `source_version`, `name` (stof, sterkte en vorm, bijvoorbeeld "Proefstof 500 mg tablet"), `substances` en `strength` (verplicht), `form`, `route`, `atc`, `atc_name` en `generic_key` (verplicht: de groep in de naslag, stof, vorm, weg en sterkte); `opium` en `reason_required` als één product in de groep ze heeft. Een `cbg`-product kan vanaf 0.9.8 ook `generic_key` hebben. Een generiek middel en een product met dezelfde `generic_key` gelden als hetzelfde middel (`sameProduct`); de sleutel hangt af van de afleiding in de app, dus een middel van vóór 0.9.8 of uit een andere afleiding geldt niet als hetzelfde. Een oudere app leest een afspraak met `generic` niet), `dose` (`type` `frequency` met `amount`, `times`, `per` `day`/`week` (vanaf app 0.9.5 ook `other_day`, `two_weeks`, `month`, `three_months`, `year`: tijdseenheden uit NHG-Tabel 25, memocodes in `DOSE_PERIOD_TABLE`), of `dayparts` met `morning`, `noon`, `evening`, `night`; `unit` en `unit_version` uit NHG-Tabel 25 versie 12; optioneel `as_needed: true`, vanaf app 0.9.7 met optioneel `show_max: true` (het maximum per periode op het recept); tot app 0.9.6 had zo nodig `max_per_day`, dat vanaf 0.9.7 bij het inlezen wordt genegeerd: het maximum volgt uit de dosering), `instructions`, `agreement_date` (verplicht, niet in de toekomst), `start_date` (verplicht; tot app 0.9.4 hooguit een jaar vooruit, vanaf 0.9.5 elke datum vooruit), `end_date`, `stopped: true` (staken: geen `dose` en geen `end_date`), `cancelled: true` (vanaf app 0.9.5: een geplande afspraak die geannuleerd is voordat ze inging; vanaf app 0.9.8 ook een ingegane afspraak zonder verstrekkingsverzoek die geschrapt is. Een nieuwe versie van dezelfde afspraak, met logregel `update` en detail `cancelled`. De keten slaat haar over; ze is geen voorganger en er komt geen nieuw verstrekkingsverzoek bij. Vanaf app 0.9.8 met optioneel `cancel_type`: `annulled` (geannuleerd: nog niet ingegaan, MP9 *geannuleerd*) of `erased` (geschrapt: ingegaan, nog geen verstrekkingsverzoek, een vergissing); zonder het veld, zoals bij records van vóór 0.9.8, geldt `annulled`. Alleen naast `cancelled: true`; anders genegeerd. Een geannuleerde afspraak zonder verstrekkingsverzoek staat in geen enkele lijst meer, met verzoek in het verloop als *geannuleerd*; een oudere app leest `cancel_type` niet en toont alles als vervallen), `reason_code` en `reason_version` (NHG-Tabel 54 versie 5; verplicht bij een opvolger en bij staken, anders afwezig), `reason_text` (verplicht bij code `17`) en `note`. Aantallen zijn getallen > 0 met hooguit drie decimalen. Een afspraak wordt nooit overschreven door een wijziging: wijzigen en staken zijn een nieuwe afspraak met `previous_id`. *Corrigeren* van het middel kan vanaf app 0.9.8 zolang bij geen enkele afspraak van de behandeling een verstrekkingsverzoek hoort, en geeft dan elke afspraak van de behandeling een nieuwe versie met detail `correction`; ook een geplande afspraak wijzigen is vanaf app 0.9.8 een nieuwe afspraak, waarbij de oude geannuleerd wordt. Vanaf app 0.9.8 kan een latere afspraak in de keten een nieuwe versie krijgen met alleen een andere `start_date` en `end_date` (meeschuiven, niet bij een afspraak met een verstrekkingsverzoek) of `previous_id` (een nieuwe voorganger, ook met verstrekkingsverzoek), met detail `chain`; wordt ze daardoor de eerste afspraak, dan vervallen `previous_id`, `reason_code`, `reason_version` en `reason_text` |
| `dispense_request` | 1 | app 0.9.1 (fase 3, F2) | Verstrekkingsverzoek (recept) bij een afspraak: `patient_id`, `treatment_id`, `agreement_id`, `request_date` (verplicht, niet in de toekomst), `request_seq` (vanaf app 0.9.7: volgnummer per patiënt, een geheel getal ≥ 1, oplopend bij elk nieuw verzoek; bepaalt de volgorde bij gelijke `request_date`; oudere verzoeken hebben het niet en komen dan eerst), `quantity` (getal > 0, hooguit drie decimalen; een nieuw verzoek vanaf app 0.9.7 een geheel getal), `unit` en `unit_version` (NHG-Tabel 25; gelijk aan de eenheid van de dosering van de afspraak), `duration_days` (1–366) en `pharmacy_note`; vanaf app 0.9.7 ook `pharmacy` (de apotheek op het recept, een momentopname van die van de patiënt, hooguit 100 tekens) en `reason_on_prescription: true` (reden op het recept; verplicht bij een middel met `product.reason_required`). Aantallen in een formulier hebben alleen de komma als decimaalteken |
| `prescribe_count` | 1 | app 0.9.8 (fase 3, F4c) | Hoe vaak de voorschrijver een middel voorschreef (*vaak voorgeschreven*, de ster in de lijst Generiek): `data` = `{groups: {sleutel: {n, last}}}` met `n` een geheel getal 1–1.000.000 en `last` de datum van het laatste voorschrift (`jjjj-mm-dd`). De sleutel is de groep in de naslag (`countKeyOf` in `app/js/medicines.js`): de `generic_key` van het middel, of voor een product zonder generieke naam `product|` + registratienummer + `|` + productnaam; hooguit 1200 tekens. Alleen een nieuwe behandeling (*Schrijf voor*) met een middel uit de naslag telt, in dezelfde transactie als de afspraak; wijzigen, stoppen, corrigeren, annuleren en schrappen tellen niet, een middel in vrije tekst ook niet. Er staat geen `patient_id` en niets van een patiënt in. Een ongeldige of onbekende waarde valt bij het inlezen weg; een ontbrekend record (elke back-up van vóór 0.9.8) geeft geen tellingen. *Tellingen wissen* (Instellingen) schrijft een nieuwe versie met `groups` leeg, met logregel `update` en detail `cleared`. Eén record per installatie; gaat mee in de back-up. Een oudere app weigert een kluis of back-up met dit kind niet, maar kent het kind niet |

Dossiergegevens (`med_hypersensitivity`, `other_hypersensitivity`,
`episode`) en medicatie (`med_agreement`, `dispense_request`) zijn records
met `patient_id` in de versleutelde inhoud (raakpunt R1). Datums zijn
`jjjj-mm-dd`, niet vóór 1900, en behalve de ingangsdatum en de einddatum van
een medicatieafspraak niet in de toekomst. Vernietigen van een dossier (§13)
wist in één transactie het `patient`-record en alle records waarvan een
versie die `patient_id` heeft, ongeacht kind (vanaf app 0.9.1, plan F2); de
`patient_counter` blijft. De codes van NHG-Tabel 54 en de eenheden van
NHG-Tabel 25 staan met tabelversie in het record. Van NHG-Tabel 4, 42 en 55
bewaart het record alleen de code. De omschrijvingen komen uit de
meegeleverde tabelbestanden in `app/naslag/` (één bestand per tabelversie,
via `app/js/naslag.js`, vanaf app 0.9.3); een versie waarnaar een record kan
verwijzen, blijft meegeleverd. De ICPC-tabel zelf en de naslag
geneesmiddelen (CBG-bestand) staan niet in de kluis of de back-up: dat is
naslag op het toestel (`CLAUDE.md` §4). Beide staan in een eigen
IndexedDB-database `dahis-naslag`, los van de database `dahis` van §5, één
document per soort (`icpc`, `medication`), zonder patiëntgegevens, en horen
niet bij formaat 1. Tot app 0.9.3 stond de ICPC in `localStorage`
(`dahis.naslag.icpc`); de app zet die eenmalig over en wist dan de oude
plek.

Tests gebruiken `test_*`.

## 7. Toestandsdigest
De digest vat **alle** recordversies samen, zonder ontsleutelen:
```
state = SHA-256( UTF8("dahis/1/state") ‖ vh_1 ‖ vh_2 ‖ … ‖ vh_n )
```
met de versies gesorteerd op `id` (tekst, oplopend) en dan `version`
(oplopend). Bij een lege opslag: `SHA-256(UTF8("dahis/1/state"))`. Een rij
die niet aan §6 en §2.4 voldoet, of waarvan de `kid` niet bestaat, is een
afwijking (§10).

## 8. Auditlog

### 8.1 Regel
Opgeslagen object `{seq, kid, iv, ct, h}`; `seq` is 1, 2, 3, … zonder gaten.
```
h_0   = 32 nulbytes
aad   = ["dahis/1/audit", "<kid>", "<epoch van kid>", "<seq>", B64(h_vorige)]
ct    = AES-GCM(K_kid,audit, iv, opgevuld(inhoud, 128), aad)
h_seq = SHA-256(h_vorige ‖ be64(seq) ‖ be32(kid) ‖ iv ‖ ct)
```

### 8.2 Inhoud

| Veld | Waarde |
|---|---|
| `ts` | tijdstip |
| `action` | tabel hieronder |
| `kind`, `record_id`, `version` | van het betrokken record, of `null` |
| `vh` | bij `create`, `update` en `delete` van een record de `vh`; anders `null` (ook bij `create` met detail `install`) |
| `state` | `B64(state)` bij `export`; anders `null` |
| `result` | `ok`, `error` of `denied` |
| `device_id` | uit `meta` |
| `detail` | vaste code of getal, of `null`; **nooit** vrije tekst, namen of medische gegevens |
| `patient_id` | id van het `patient`-record bij een regel over een patiënt of een dossiergegeven (ook bij `destroy`, `view` en `print`); anders `null`. Vanaf app 0.8.2 (review keten, R3) |

| action | Wanneer | detail |
|---|---|---|
| `create` | record of installatie aangemaakt | `install` bij onboarding |
| `view` | record geopend | |
| `update` | nieuwe versie | `correction` bij *Corrigeren* van een dossiergegeven of medicatieafspraak (een fout herstellen, app 0.7.0); `cancelled` bij een geannuleerde geplande medicatieafspraak (app 0.9.5) of een geschrapte (app 0.9.8); `chain` bij een medicatieafspraak die alleen in de keten is aangepast (app 0.9.8: een andere `start_date`, `end_date` of `previous_id` omdat een stap ervoor is gewijzigd, ingevoegd of geannuleerd); `cleared` bij *Tellingen wissen* van `prescribe_count` (app 0.9.8); anders leeg |
| `delete` | versie met `deleted: true` | |
| `destroy` | alle versies gewist (bij een dossier: één regel per record, in één transactie) | |
| `unlock` | ontgrendeld | `password` of `recovery` |
| `unlock_failed` | mislukte pogingen sinds de vorige ontgrendeling | aantal |
| `lock` | vergrendeld | `timeout`, `hidden` of `manual` |
| `password_change` | actuele datasleutel opnieuw gewrapt | `user`, `recovery` of `kdf_upgrade` |
| `recovery_used` | ontgrendeld met herstelsleutel | |
| `key_rotation` | nieuwe epoch (§12.5) | nieuwe epoch |
| `write_key` | nieuwe schrijfsleutel (§3.2) | nieuwe `kid` |
| `export` | back-up gemaakt | |
| `import` | back-up teruggezet | |
| `verify_backup` | back-up gecontroleerd, of de externe kopie bevestigd | `integrity`, `equal` of `confirmed` (§11.3 stap 6) |
| `integrity_check` | periodieke of gevraagde volledige controle geslaagd | |
| `print` | afdruk of PDF gemaakt | |
| `app_update` | nieuwe app-versie geactiveerd | versienummer |

**`patient_id`** legt de koppeling tussen een regel en de patiënt vast in het
blijvende log, zodat die ook na het vernietigen van een dossier aan te tonen
is (NEN 7513, inzageverzoek). Het is een pseudoniem id, zonder inhoud. Het
veld staat als laatste. Regels van vóór app 0.8.2 hebben het veld niet;
strikt inlezen (§2.3) accepteert precies twee vormen: de tien andere velden
zonder `patient_id`, of die tien plus `patient_id`. Ontbreken geldt als
`null`. Nieuwe regels hebben altijd alle elf velden, met `patient_id` als
laatste. Bij een
regel over het `patient`-record is `patient_id` gelijk aan `record_id`.

Nieuwe acties komen er alleen bij in dit document. De vh in auditregels legt
vast welke versie bij welke handeling hoort; of het geheel aan NEN 7513
voldoet, wordt apart getoetst.

## 9. Controlepunt
`meta.checkpoint = {kid, iv, ct}`:
```
aad = ["dahis/1/checkpoint", "<kid>", "<epoch van kid>"]
ct  = AES-GCM(K_kid,checkpoint, iv, UTF8(inhoud), aad)
```
Inhoud:
```json
{"seq": 0, "h": "…", "state": "…", "records": 0, "counter": 0,
 "write_keys_digest": "…", "keyring_digest": "…"}
```
- `seq`, `h`: van de laatste auditregel.
- `state`: toestandsdigest (§7); `records`: aantal recordversies.
- `counter`: versleutelingen onder schrijfsleutel `kid` (§3.8).
- `write_keys_digest`, `keyring_digest`: §3.2.

### 9.1 Atomair schrijven
Elke handeling die schrijft, gaat zo:
1. **Buiten** de transactie: reservering controleren (§3.8), de termijn van
   de volledige controle controleren (§9.4) en alles versleutelen en hashen
   (recordversie, auditregels, nieuw controlepunt).
   (Een IndexedDB-transactie sluit vanzelf zodra er op iets anders dan
   IndexedDB wordt gewacht, zoals Web Crypto.)
2. Eén `readwrite`-transactie met `durability: 'strict'` (pas klaar als de
   gegevens duurzaam zijn vastgelegd): lees `meta.checkpoint` en vergelijk
   `kid`, `iv` en `ct` **synchroon, byte voor byte** met het controlepunt
   waarop stap 1 voortbouwde. Gelijk: schrijven, records en auditregels als
   nieuwe sleutels (een bestaande sleutel breekt de transactie af). Anders:
   afbreken.
3. Na afbreken is niets geschreven; de gebruikte tellerplaatsen blijven
   verbruikt (§3.8). Week het controlepunt af, dan kan een andere schrijver
   met dezelfde schrijfsleutel hebben versleuteld: de app schrijft niets meer
   in deze sessie en begint opnieuw met ontgrendelen.

Staan er mislukte ontgrendelpogingen open (`failed_unlocks`), dan komt de
regel `unlock_failed` in de eerste transactie die auditregels schrijft, vóór
de eigenlijke regel, en gaat de teller op nul.

Er is maar één schrijvende instantie: de app neemt bij het starten een
exclusief Web Lock `dahis` voor de hele sessie. Een tweede tabblad of venster
krijgt de melding "Dahis is al geopend".

### 9.2 Snelle controle (bij elke ontgrendeling)
Een pure controle; ze schrijft niets.
1. Samenhang van de sleutelverwijzingen (§3.2, §3.6), inclusief beide
   registerdigests.
2. Controlepunt ontsleutelen. Tijdens een sessie beschrijft het opgeslagen
   controlepunt dezelfde toestand (zelfde `kid` en inhoud) als het
   controlepunt waarop de sessie voortbouwt; anders `checkpoint` (§10).
3. De laatste auditregel heeft dezelfde `seq` en `h`, en haar `h` klopt
   opnieuw berekend uit de `h` van de regel ervoor, `seq`, `kid`, `iv` en
   `ct`.
4. Toestandsdigest en aantal versies, berekend over de opslag, zijn gelijk
   aan `state` en `records`.

Oudere auditregels worden hier niet gecontroleerd (§1, §9.4).

### 9.3 Volledige controle
Een pure controle op de opslag of op de inhoud van een back-up; ze schrijft
niets.
1. **Keten**: alle auditregels oplopend: geldige rijen, `seq` begint bij 1
   zonder gaten, `h` klopt, elke regel ontsleutelt.
2. **Records**: elke recordversie is geldig en ontsleutelt met de subsleutel
   van haar `kid`.
3. De snelle controle (§9.2) slaagt.

### 9.4 Wanneer welke controle, en wat er wordt geschreven

| Aanleiding | Controle | Bij succes geschreven | Bij afwijking |
|---|---|---|---|
| Ontgrendelen | snel | `unlock` | §10, niets geschreven |
| Termijn verstreken | volledig, op de opslag | `integrity_check` | §10, niets geschreven |
| Op verzoek | volledig, op de opslag | `integrity_check` | §10, niets geschreven |
| Export | volledig, op de opslag | `export` (§11.3) | §10, niets geschreven |
| Back-up controleren | volledig, op het bestand | `verify_backup` | melding; opslag ongewijzigd |
| Terugzetten | volledig, op het bestand | §11.5 | weigeren; opslag blijft leeg |

**Termijn.** De app controleert bij ontgrendelen en vóór elke schrijvende
handeling of de laatste geslaagde volledige controle (`integrity_check`,
`export` of `import`; direct na de installatie de regel `create` met detail
`install`) 7 dagen of langer geleden is, of in de toekomst ligt. Zo ja, of is
zo'n regel niet te vinden, dan voert hij eerst de volledige controle uit en
laat in die tijd geen handelingen toe. De regel `integrity_check` komt in de
eerstvolgende schrijfactie. De
controle loopt onder het Web Lock en er wordt intussen niets geschreven. De
termijn van 7 dagen is na de meting hieronder bevestigd (2026-11-25).

**Meting.** Een realistisch log telt 0–10 regels per dag, dus ongeveer
18.000 regels in 5 jaar. De app meet de controles op een nep-opslag in het
geheugen (Meer → Snelheid meten → Controle van de opslag) bij 20.000 regels
met 2.000 recordversies en, als marge, 100.000 regels met 10.000
recordversies; het inlezen uit IndexedDB telt daarbij niet mee. Ter
indicatie, in Chromium op een ontwikkelmachine: volledig 0,6 s en 3,5 s,
snel 0,04 s en 0,2 s.

| Toestel | 20.000 regels: volledig / snel | 100.000 regels: volledig / snel |
|---|---|---|
| OnePlus 13R (versie 0.2.0, 2026-11-25) | 0,8 s / 0,04 s | 4,6 s / 0,14 s |

Opbouw van de nep-opslag op de OnePlus: 1,2 s en 5,3 s (telt niet mee).
Conclusie: bij een realistisch log (≈ 18.000 regels na 5 jaar) duurt de
volledige controle minder dan een seconde, ook bij vijf keer zoveel regels
minder dan 5 seconden, plus het inlezen uit IndexedDB. De snelle controle bij
elk ontgrendelen blijft ruim onder 0,2 s. De termijn van 7 dagen blijft;
een kortere termijn is mogelijk zonder merkbare vertraging, maar levert
weinig op zolang de snelle controle het controlepunt al bij elke
ontgrendeling toetst (§1).

## 10. Gedrag bij een afwijking
De app **stopt met normaal gebruik**: geen records openen, geen
schrijfacties, niets naar de opslag. Hij toont welke controle mislukte.

Mogelijk zijn alleen:
- **vergrendelen**;
- **alles wissen** (met expliciete bevestiging) en daarna een back-up
  terugzetten (§11.5). Wijzigingen sinds die back-up gaan verloren.

Elk geval is een incident volgens `docs/compliance/avg.md`. Een forensisch
bestand en het accepteren van een afwijking komen na de alpha (§17).

Codes: `checkpoint` (ontbreekt of niet te ontsleutelen), `chain` (hash,
`seq`, structuur of ontsleutelen van een auditregel), `head` (laatste regel
≠ controlepunt), `state` (digest of aantal), `record` (ongeldige of niet te
ontsleutelen versie), `keys` (samenhang van de sleutelverwijzingen, §3.2).

## 11. Back-upbestand (`.dahis`)

Tekstbestand in UTF-8 met precies twee regels, elk afgesloten met `\n`.

### 11.1 Regel 1: header
Canonieke JSON (§2.3), velden in deze volgorde, zonder witruimte, alle velden
verplicht:
```json
{"magic":"dahis-backup","format":1,"epoch":1,"salt":"…",
 "kdf":{"alg":"PBKDF2-SHA256","iterations":600000,"salt":"…"},
 "wrapped_password":{"iv":"…","ct":"…"},
 "recovery":{"alg":"HKDF-SHA256","salt":"…","iv":"…","ct":"…"}}
```
(hier over meerdere regels voor de leesbaarheid). `salt` is de bestandssalt
(§3.3). De header bevat alleen wat nodig is om te ontgrendelen. De `magic`
`dahis-forensic` is gereserveerd voor het forensische bestand (§17).

### 11.2 Regel 2: inhoud
`B64(iv ‖ ct)` met
```
aad = ["dahis/1/backup", "<epoch>", B64(SHA-256(regel 1))]
ct  = AES-GCM(K_bestand, iv, opgevuld(inhoud, 4096), aad)
```
"Regel 1" is zonder de afsluitende `\n`; de testvectoren leggen dat vast.
Elke wijziging aan de header maakt het bestand ongeldig.

Inhoud: JSON-object (strikt ingelezen, §2.3):

| Veld | Waarde |
|---|---|
| `format` | `1` |
| `created_at`, `app_version` | moment en app-versie van de export |
| `source_device_id` | `device_id` van het exporterende toestel |
| `write_keys` | als in `meta` (§3.2) |
| `keyring` | als in `meta` (§3.6) |
| `records` | alle versies als `{id, version, kid, kind, updated_at, iv, ct}` |
| `audit` | alle regels als `{seq, kid, iv, ct, h}` |
| `checkpoint` | `kid` en de onversleutelde inhoud van het controlepunt (§9) |

Records en auditregels behouden hun eigen versleuteling; terugzetten is
kopiëren.

Bestandsnaam `dahis-backup-JJJJMMDD-UUMM.dahis` (lokale tijd); MIME-type bij
downloaden `application/octet-stream`. De naam doet bij het inlezen niet
mee.

### 11.3 Exporteren
1. Volledige controle (§9.3) op de opslag; bij een afwijking §10.
2. Atomair (§9.1) een regel `export` schrijven met `state` van de huidige
   opslag, plus het nieuwe controlepunt.
3. De back-up opbouwen uit precies die toestand, met een nieuwe bestandssalt;
   het `checkpoint` in de back-up verwijst naar de `export`-regel.
4. Direct het gebouwde bestand controleren: gelijk aan een export (§11.4).
   Pas als dat lukt, atomair de regel `verify_backup` met detail `equal` en
   `last_backup_at` schrijven. De regel `export` betekent dus "poging"; een
   bruikbaar bestand blijkt uit de direct volgende `verify_backup` met
   `equal` (audit A3). Mislukt de controle, dan geen `verify_backup`.
5. Pas daarna downloaden; er wordt dan niets meer geschreven. De app biedt
   **geen deelmenu**: onder 0.3.0 vergrendelde het deelmenu de app, en in
   0.4.0 (met wachttijd) mislukte het delen op de OnePlus (proef D1; uitzoeken
   in issue #30). Het bestand gaat buiten het toestel via Bestanden →
   Downloads, naar de laptop of een USB-stick (#25). Wie niet downloadt, heeft wel een
   bijgewerkte `last_backup_at` maar geen bestand; daarom stap 6.
6. **Bevestigen** (issue #24, app 0.8.0): na downloaden of delen vinkt de
   gebruiker aan dat het bestand op de afgesproken plek staat. Atomair een
   regel `verify_backup` met detail `confirmed` en `backup_confirmed_at`. De
   app kan dat niet zelf nagaan; het is een verklaring van de gebruiker. Eén
   bevestiging per gemaakte back-up. De herinnering op het startscherm gaat
   uit van de **laatste regel `verify_backup` met detail `confirmed` na de
   laatste regel `import`** (app 0.8.2, review keten R2): `backup_confirmed_at`
   is niet beschermd, en een teruggezette back-up neemt de bevestigingen van
   het oude toestel mee. Een back-up die gemaakt maar niet bevestigd is,
   telt als niet gemaakt.

### 11.4 Controleren
- **Interne integriteit** (elke back-up): §11.5 stap 1–5 zonder te schrijven.
  Werkt ook voor een oudere back-up. De app doet dit vanaf het
  vergrendelscherm, met het wachtwoord of de herstelsleutel van het bestand.
  Er is dan geen sessie, dus er komt **geen regel** in het auditlog (besluit
  gebruiker 2026-11-25); ook een fout geheim telt niet als mislukte
  ontgrendeling. Een beschadigd bestand is geen afwijking van de opslag
  (§10): de app stopt niet.
- **Gelijk aan een export** (direct na exporteren, §11.3 stap 4): de back-up
  is intern integer, en `checkpoint.seq`, `checkpoint.h` en
  `checkpoint.state` zijn gelijk aan `seq`, `h` en `state` van de
  `export`-regel met die `seq` in de eigen opslag. De vergelijking gaat met
  de momentopname van de export, niet met de huidige opslag. Omdat de sessie
  al open is, gebruikt de app de datasleutel van de sessie in plaats van
  stap 3 van §11.5; de header moet dan byte voor byte `epoch`, `kdf`,
  `wrapped_password` en `recovery` uit `meta` bevatten, zodat het bestand met
  dezelfde geheimen opent als de opslag.
- Daarna een regel `verify_backup` met detail `equal`. De detail `integrity`
  blijft in formaat 1 bestaan, maar de app schrijft hem nu niet.

### 11.5 Terugzetten (formaat 1: alleen op een lege opslag)
Stap 1–6 gebeuren in het geheugen; er wordt niets geschreven.
1. Bestandsgrootte ≤ 256 MiB, dan pas inlezen. Precies twee regels; regel 1
   ≤ 4096 bytes; strikt UTF-8.
2. Header strikt en canoniek inlezen; `magic` moet `dahis-backup` zijn;
   `format` en alle grenzen (§2.4) controleren.
3. Ontgrendelen met wachtwoord of herstelsleutel via de header (§3.6).
4. Bestandssleutel afleiden, inhoud ontsleutelen en strikt inlezen.
   Samenhang controleren (§3.2): `checkpoint.kid` hoort bij de epoch uit de
   header, beide registerdigests kloppen met de lijsten in de inhoud, alle
   `kid`-verwijzingen bestaan. Daarna de sleutelring unwrappen.
5. Volledige controle (§9.3) op de inhoud van de back-up, met het
   `checkpoint` uit de back-up.
6. Bij ontgrendelen met de herstelsleutel: een nieuw wachtwoord laten kiezen
   en de datasleutel opnieuw wrappen (§3.7).
7. **Nieuwe schrijfsleutel** (§3.8 geval 1), nieuwe `device_id`, regels
   `write_key`, `recovery_used` en `password_change` (indien van toepassing)
   en `import`, en een nieuw controlepunt, allemaal in het geheugen.
8. In één transactie, na controle dat de opslag nog leeg is: `meta`
   (inclusief nieuwe schrijfsleutel en reservering; `last_backup_at` en
   `backup_confirmed_at` `null`, geen `work_state`), records, auditregels en
   controlepunt schrijven. Mislukt dit, dan blijft de opslag leeg en begint
   een nieuwe poging bij stap 7 met een nieuwe salt.

## 12. Procedures

### 12.1 Onboarding
1. `DK_1`, `salt_w`, `salt_h`, herstelsleutel, `device_id` en schrijfsleutel
   `kid` 1 maken; `epoch` = 1, lege `keyring`.
2. Wachtwoord controleren (§3.4); `DK_1` wrappen met `KEK_w` en `KEK_h`.
3. Herstelsleutel tonen (§4) en twee groepen laten overtypen.
4. Regel `create` met detail `install` en het eerste controlepunt
   versleutelen; alles inclusief reservering in één transactie schrijven
   (§3.8 geval 1). Mislukt dit, dan blijft de opslag leeg en begint de
   onboarding opnieuw.

### 12.2 Ontgrendelen
1. Alleen de velden voor de gekozen route strikt controleren (§2.3, §2.4):
   bij het wachtwoord `kdf`, `wrapped_password` en `epoch`; bij de
   herstelsleutel `recovery` en `epoch`. Ongeldig: deze route kan niet; geen
   sleutelafleiding.
2. Met wachtwoord: `KEK_w` afleiden en `wrapped_password` unwrappen. Met
   herstelsleutel: invoer controleren (§4), `KEK_h` afleiden en `recovery`
   unwrappen.
3. Mislukt: `failed_unlocks` ophogen, verder niets.
4. Gelukt: de rest van `meta` strikt controleren, subsleutels afleiden,
   sleutelring unwrappen, snelle controle (§9.2), en als de termijn
   verstreken is ook de volledige controle (§9.4). Elke afwijking leidt naar
   §10. **Tot en met deze stap wordt niets geschreven**, behalve bij een
   mislukte ontgrendeling de teller van stap 3.
5. Reservering schrijven (§3.8 geval 2), dan regel `unlock` (§9.1), plus
   `integrity_check` als in stap 4 de volledige controle is uitgevoerd.
6. Is `iterations` lager dan de huidige standaard (alleen bij ontgrendelen
   met het wachtwoord), dan in **dezelfde transactie** als stap 5 opnieuw
   wrappen: de ruwe `DK` opnieuw ontsleutelen met een `KEK_w` uit het net
   ingevoerde wachtwoord en de huidige `kdf` (§3.7), dan een nieuwe `salt_w`
   en `KEK_w` met de standaard `iterations`, en `password_change` met detail
   `kdf_upgrade` loggen. Mislukt die transactie, dan staat er geen `unlock`
   en geen upgrade in de opslag en kan de gebruiker het opnieuw proberen.
   Bestaande back-upbestanden houden hun eigen `kdf` en dus hun oorspronkelijke
   aantal rondes; een teruggezette back-up krijgt de upgrade bij de eerste
   ontgrendeling met het wachtwoord.

### 12.3 Herstel met de herstelsleutel (zelfde toestel)
Na ontgrendelen met de herstelsleutel direct een nieuw wachtwoord laten
kiezen, opnieuw wrappen met de `KEK_h` van die ontgrendeling (§3.7), en
`recovery_used` en `password_change` (detail `recovery`) loggen, in één
transactie.

### 12.4 Wachtwoord wijzigen
Vraagt het huidige wachtwoord of de herstelsleutel; daarmee wordt de ruwe
`DK` opnieuw ontsleuteld (§3.7). Nieuwe `salt_w`, nieuwe `KEK_w`, opnieuw
wrappen; `password_change` met detail `user`.

Dit **trekt geen toegang in**: wie een oude back-up en het oude wachtwoord
heeft, kan de datasleutel nog steeds verkrijgen, en daarmee ook latere
gegevens in dezelfde epoch lezen. Daarvoor is §12.5 nodig.

### 12.5 Sleutels vernieuwen na een mogelijk lek
Formaat 1 ondersteunt dit; het scherm komt later.
1. Ontgrendelen met het huidige wachtwoord of de herstelsleutel.
2. Nieuwe `DK_{e+1}` en een nieuwe schrijfsleutel voor epoch `e+1` (§3.8
   geval 1).
3. Alle oude datasleutels (`DK_e` en die uit `keyring`, ontsleuteld volgens
   §3.7) wrappen onder `K_nieuw,keyring`; dat is de nieuwe `keyring`.
4. Een nieuw wachtwoord en een **nieuwe herstelsleutel**; beide wraps maken.
5. Regels `key_rotation` en `write_key` en het controlepunt onder de nieuwe
   schrijfsleutel; de teller telt alles wat in deze handeling onder die
   sleutel is versleuteld. Alles, inclusief reservering, in één transactie.
6. Direct een nieuwe back-up maken en oudere back-ups verwijderen.

Garantie: wat na stap 5 wordt geschreven, is niet te lezen met de oude
geheimen. Bestaande kopieën (oude back-ups) blijven leesbaar met de geheimen
van toen.

## 13. Vernietigen en back-ups
- `destroy` wist alle versies uit de actieve opslag. Kopieën in **bestaande
  back-ups blijven bestaan**; de app kan bestanden buiten zichzelf niet
  wissen.
- Na een vernietiging vraagt de app om direct een nieuwe back-up te maken en
  wijst hij op het bewaarbeleid.
- **Bewaarbeleid** (zie `docs/compliance/avg.md`): bewaar de laatste vier
  wekelijkse back-ups en verwijder oudere. Vernietigde gegevens bestaan dan
  hooguit ongeveer vier weken in back-ups.
- Een dossier vernietigen wist het `patient`-record en elk record waarvan een
  versie dat `patient_id` heeft, ongeacht kind: ook een kind dat de app niet
  kent of een nieuwer schema (vanaf app 0.9.1). Een app vóór 0.9.1 zocht
  alleen de kinds die hij kende.
- Het auditlog bewaart de `destroy`-regel (alleen het record-id), zodat een
  latere back-up de vernietiging bevat.
- Terugzetten van een back-up van vóór een vernietiging brengt de vernietigde
  gegevens terug. Wie zo'n back-up terugzet, moet de vernietiging opnieuw
  uitvoeren.

## 14. Versies en migratie
- Eén formaatnummer: in `meta.format`, in elke AAD (`dahis/<formaat>/…`) en
  in de back-upheader.
- De app **leest** elk ouder formaat en **schrijft** alleen het huidige; een
  lezer wordt nooit verwijderd.
- Migratie van de opslag in `onupgradeneeded`, stap voor stap, na een
  verplichte back-up.
- Per formaat een testbestand in `tests/fixtures/` (verzonnen inhoud, bekend
  testwachtwoord); elke versie moet ze allemaal kunnen terugzetten. Formaat
  1 heeft er twee (het bestand als tekst in JSON, met wachtwoord en
  herstelsleutel; `.dahis`-bestanden weigert de privacycontrole):
  `testbestand-formaat-1-fase-1.json` (fase 1: alleen `test_*`-records,
  logregels zonder `patient_id`) en `testbestand-formaat-1.json` (fase 2:
  voorschrijver, patiënten, dossiergegevens, een correctie, een vernietigd
  dossier en een bevestigde back-up; `tests/maak_testbestand.mjs`). Beide
  worden getest in `tests/testbestand.test.mjs` en in de browser.
- **Bevroren.** Bij het vaststellen zijn beide testbestanden en
  `tests/fixtures/vectoren.json` bevroren: een test controleert hun SHA-256.
  Ze worden nooit opnieuw gemaakt; een formaatwijziging krijgt een nieuw
  formaatnummer met eigen testbestanden en vectoren, naast deze.
  `tests/maak_testbestand.mjs` en `tests/maak_vectoren.mjs` weigeren een
  bestaand uitvoerbestand te overschrijven (#87); een nieuw formaat krijgt
  zijn bestanden onder een nieuwe naam.
- Back-ups lezen gaat via een lezer per formaatnummer in de header
  (`vault.js`); een nummer zonder lezer (nieuwer dan de app) geeft de melding
  dat de app eerst moet worden bijgewerkt.
- Het `schema` per kind migreert los van het formaat, bij het lezen. Een
  bekend kind met een **hoger** `schema` dan de app kent (bijvoorbeeld uit
  een back-up van een nieuwere app) wordt niet getoond en niet bewerkt; de
  app meldt dat hij eerst moet worden bijgewerkt (app 0.8.2, review keten
  R1). Een onbekend kind blijft ongemoeid en gaat mee in de back-up.
- Formaat 1 verwijdert geen auditregels; inkorten na de bewaartermijn vraagt
  een nieuw formaat (bewaarbeleid: `docs/compliance/avg.md`, *Logboek*).

## 15. Leesbaar zonder de app
Het formaat gebruikt alleen openbare standaarden. De noodontsleutelaar
(`tools/noodontsleutelaar.py`, na fase 1) leest back-ups. Hij gebruikt de
standaardbibliotheek voor PBKDF2, HKDF, HMAC, SHA-256, JSON en base64url, en
voor AES-GCM `AESGCM` uit het pakket `cryptography`. Dat is de enige
toegestane externe dependency, en alleen voor dit hulpmiddel, niet voor de
app. Interoperabiliteit wordt getoetst met de testvectoren.

## 16. Restrisico's

| Restrisico | Toelichting |
|---|---|
| Volledige rollback | Lokaal niet te detecteren (§1) |
| Wijziging aan oudere auditregels | Pas zichtbaar bij de volgende volledige controle (§9.4) |
| Afwijking | App stopt; herstel alleen via een back-up, wijzigingen sinds die back-up gaan verloren (§10) |
| Teruggezette reservering plus herhaalde crashes | Geen cumulatieve bovengrens op ongetelde versleutelingen; bij het verwachte volume aanvaardbaar (§3.8) |
| Metadata zichtbaar | Zie §1. Omdat elk dossiergegeven een eigen record is (fase 2, raakpunt R1), is het aantal records per kind te zien (bijvoorbeeld het aantal patiënten), niet van wie of wat |
| Oude kopieën | Blijven leesbaar met oude geheimen (§12.4, §12.5) |
| Vernietigde gegevens in back-ups | Tot vier weken (§13) |
| Offline raden van het wachtwoord | PBKDF2, wachtzinadvies; geen harde grens |
| Geheugen niet te wissen in JavaScript | Buffers overschreven, app herlaadt bij vergrendelen; kopieën door de engine niet uit te sluiten |

## 17. Na de alpha
Bewust uitgesteld; elk punt krijgt een eigen ontwerp en review.
- **Forensisch bestand** (`magic` `dahis-forensic`): de aangetroffen toestand
  bij een afwijking onveranderd bewaren voor onderzoek, met een canonieke
  codering die ook ongeldige waarden eenduidig vastlegt. Zelf geen
  herstelpad.
- **Een afwijking accepteren** en daarna verder werken, met vastlegging van
  het geaccepteerde deel. Tot die tijd gaat herstel via een back-up.
- **Scherm "Sleutels vernieuwen"** (§12.5).
- **Noodontsleutelaar** (§15).
