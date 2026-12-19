// Service worker van Dahis.
//
// - Installeert alle app-bestanden in een cache per versie en controleert van
//   elk bestand de SHA-256. Klopt er één niet, dan mislukt de installatie en
//   blijft de huidige versie draaien.
// - Een nieuwe versie wordt pas gebruikt na een tik op "Bijwerken". Chrome
//   kan een wachtende worker ook zelf activeren zodra alle vensters dicht
//   zijn; daarom onthoudt de worker in een eigen cache welke versie is
//   goedgekeurd en serveert hij die, tot de gebruiker de nieuwe goedkeurt.
// - Beantwoordt verzoeken alleen uit de cache en gaat nooit zelf het netwerk
//   op; wat niet in de cache staat, krijgt een 404.
// - Zet de beveiligingsheaders op elk antwoord, omdat GitHub Pages dat niet
//   kan.
'use strict';

// BEGIN RELEASE (geschreven door tools/release.py, niet met de hand wijzigen)
const VERSION = '0.9.7';
const CODE_HASH = 'e9d78c42bee70d6b50562da2a398f1fb1b666058ec171b26c50aa7d007bb6491';
const FILES = {
  'css/app.css': '9d051b647d3d249fc234eb6685ce398ae74afda05027f8290d8416923fde09f9',
  'icons/icon-192.png': 'd2edc03ddf6f76b8a7da2c6551a92503dd72252fddcc9036d1d19c021630d3f9',
  'icons/icon-512.png': 'b343af987b68af8170afc33f05cd4d7df9b0ef2b0743a4839fac4d2719767889',
  'icons/maskable-512.png': '2f31ea3c158ef2f6be8d0db386f4f7ddb3e77b35598c7c861ed169f7a18c6949',
  'img/galago-open.svg': '202e138fdd3ea7629316b2f87586d2bb9729655000bd53011bd659f994eed8d5',
  'img/rand-boven.svg': '56c77cadfa290551a3f716f8ed22e1770ed6e507bd89e397684dc4d85d8791a0',
  'img/rand-onder.svg': 'f75a8bc82a75f09d636a48b82a5cf0c0d409a18ab28175e6e32984811a8be26e',
  'img/varen-mos.png': '78513f78acfa8a13bb62ff74f5dd030ce6b34f4034f24d120ffbcfc254011f84',
  'index.html': '4cd8cfaca12e801a2d7ad780f821764cdd4cf8db9f63602d54d20f2118c65468',
  'js/app.js': '340c347bb85b02919040d64e32b0c195a65dfa9e88fdd7cec1af591730925608',
  'js/benchmark.js': '2908a920e848b23652939e22702847fea035739fa21ba31aa0f0086475fe5ef1',
  'js/controller.js': '6ca45cc1a1234e21efe4bfd6a2e5161f6ab6e87768c7b0db6f9bec38f4ffe20d',
  'js/controller/data.js': '5601cc97a2ed88403c3d1c7c7bbc49c01dff8a9fe58ae540cfaad1d5a347faca',
  'js/controller/dossier.js': '4fe15314c183d421297ebd97d5ca98c710d2290e9957d80ea5d915bed18aa421',
  'js/controller/medication.js': 'd9778d15f2c0a0ec5edc399cd7c2196b9fff5d1095b5130c550bb752f22dbf0b',
  'js/controller/naslag.js': '9ff80f205bdfc0e4a85c380b2acd6c54d039b1197f225257098622f32b7f6d73',
  'js/controller/patients.js': '56370275fe824ae9dc4285c040231688d6ecbaf106a8ab02446564b17788ce1d',
  'js/controller/prescriber.js': '70eca433d98ec547010eee0f39622456fe9220ff24fef8ba79f631d36daa8853',
  'js/controller/shared.js': '05b54772800c0c0de0a5f020967154b2ab3e64a01b093103c7b0844aa43a2c06',
  'js/controller/unlock.js': 'e182d49aa781ce49cb700807725813368807a3e30de02cd819f993843ab8a237',
  'js/crypto.js': '475add86b492fce07e8edf5b75109c3cfc46ce5d7f296a753f08da77f42309c0',
  'js/dom.js': 'bf7fb72dee3c145436c1f27eb09eb2d91ec870a7d54b6bf95ddea45303479171',
  'js/dossier.js': '4803ded7e362664a703fb6ab042f765b0aeb158bc571a94c9d1ef0e56db266bf',
  'js/fields.js': 'dc48ede25c72023bf66db97d38b69c9c4c6f3b9b9895c7ca781b255e931e713b',
  'js/frame.js': 'b9c0073550e85bbf81c4c9ddec3b0bdd252fd7d6e8470dafae70f8af7a6aa14b',
  'js/i18n.js': '4ec9b70ef7d5693b9d1c820f623bafe831c9fb6b87e733a4fd3812d910bcd5f3',
  'js/i18n/nl.js': 'b59a3a42a45c12ac7b2a7f6bf03ab11c53451ecb4a33e8d8b9a11ed559fd11c9',
  'js/icpc.js': '1c5408f2d43c43c6ce3caa8eed48e9223743b22313d4c60a0a76b7c8cc2b3906',
  'js/io.js': '0bc040bc69382a8d4ee39e8302b5288f452108e34c1f53ad7b9f0f77aafcd522',
  'js/medication.js': '1ea3dce3a98624eb227856ded2b45e9a7efc77bad4c7049d2750137c0ce165bf',
  'js/medicines.js': '53396a3a29c147114dda1275749f3826d6ffa033809c7d228b0cb124658f131c',
  'js/naslag.js': '3f91cbf8cbb387f82d9224cff8e665d092b053cfac1a36131afe64cbde180cbd',
  'js/patient.js': '3d2626856b3fb7c31e7fd47629a3fc9127a39f538bee94ce6971a9fa81f9abae',
  'js/patientstore.js': 'c67bb7d0305e612907d8bc280bc670fe377e04080ec43b258aac5a0eedd2658f',
  'js/prescriber.js': 'fa88a6c1cd1db00b8631e4669195b2a5156563ce78de493e64ce2050e024200e',
  'js/screens.js': '32907ea7d1c1bd6f4c04564f3efe1484c68bf0eb9b4020936a4cdc50941802f2',
  'js/settings.js': '8d8be977f4418b4efe09d4e56e5c3fd54fb21b2d680dece4884c5777a441feda',
  'js/signature.js': '69440331c01f38593305db6da71b80a460231979c000a939c007439d208679ea',
  'js/store.js': '05976d2f9e6e1d46b862326d810652442c8d561de12da4a335b98c99de1d2c10',
  'js/update.js': '26286f2bf62f6750ef1d8ec0c66ee3452620b1d7b2eaadae589d93bd65018303',
  'js/vault.js': 'eb8868ac96f58b793849240b8838229dcfe395f8ff9071c488fecbb7579f0493',
  'js/views/common.js': 'ab2b04abe00d4d23f5823b066d5c2266107b1989c04620bb98dae31885300a66',
  'js/views/context.js': 'c5c3dfd3284c643ee5df607d9a0db54cf1d32fb6ecf3a30175db359116445a85',
  'js/views/dossier.js': 'd7a73242965636109864ddc211277364003d5b20db43d72f635c702152b62b8a',
  'js/views/medication.js': '52c9301c0b4a9e03d869cccffb6116e85c172f6aaf8377e6e0017b7e2ac114c7',
  'js/views/more.js': 'f3fb5b3580f94dc970b4de86ab89f6072a7713e635544a38120dd552a2a8b0b9',
  'js/views/naslag.js': '51fa3c61f5fa36ea45df41ba7a45c5bc1597d904e5672824ffa0a96debe78759',
  'js/views/patients.js': '3f67afb5cf861187c3438c7c2fb991520823a1c7d897021bf014fd2121506c21',
  'js/views/prescriber.js': '61b5a4fc74ac634b42c102ae960e528646fc5dfcc124f564dc066bf06eb26e66',
  'js/views/prescription.js': '6af1de47ad2ca502fc482693df6a9984dc5a58e9a96d48400645af3624256587',
  'js/views/rxsheet.js': 'b21f2644d25306b2828ad9a5d4b22bdcb6e89e74a95c64117032d2990847c9c0',
  'js/views/unlock.js': 'a93af6192389276c2be557395ee44ca2068f55f05646fb3a3c05e2ca3effde87',
  'js/wetlijsten.js': '1d4c3c6f07df39ba1aa72f3294b8bef009c04378ab046ac8dc19fec723cc92d3',
  'manifest.webmanifest': 'f40056063d21cbfdf42cbf89d93f8d737f421ca41d3b789f34eab206e8e9a606',
  'naslag/nhg-04-v5.js': '068bd0fd2be2c90b76fa3998d8d7adba9bf23eec4db6f28ce1052a72f61a19e9',
  'naslag/nhg-25-v12.js': '809b716f7a328b02a85a98b9a45eaf389758b60504bf9b5c9f32ee816ce0ae16',
  'naslag/nhg-42-v5.js': '74d2ea0e219bac77a60db93743563c7c40bb88af4323c582912010eaebfb1fcc',
  'naslag/nhg-54-v5.js': '1d8623143a2a099d9203d4112c197874a1f784a2c41e27112b86230333b2823d',
  'naslag/nhg-55-v1.js': '4c090e918925fb4f6ae2d0daf6bef7bcbad271cb60b9e45c99232721efbc526c',
  'naslag/wetlijsten-v2.js': 'e494b3383e4a7d98a9e440583999e37aa9a91978b4c9e5e98002fad53b84f06e',
};
// EINDE RELEASE

const CACHE = 'dahis-' + VERSION + '-' + CODE_HASH.slice(0, 16);
const CACHE_PREFIX = 'dahis-';
// Goedgekeurde versie: {cache, version, codeHash}. Geen versienummer in de
// naam, zodat elke versie hem leest.
const APPROVAL_CACHE = 'dahis-akkoord';
const OWN = Object.freeze({ cache: CACHE, version: VERSION, codeHash: CODE_HASH });

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
  'trusted-types dahis-sw',
].join('; ');

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': [
    'accelerometer=()', 'camera=()', 'display-capture=()', 'geolocation=()',
    'gyroscope=()', 'magnetometer=()', 'microphone=()', 'payment=()', 'usb=()',
  ].join(', '),
  'Cache-Control': 'no-store',
};

const CONTENT_TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  json: 'application/json; charset=utf-8',
  png: 'image/png',
  svg: 'image/svg+xml',
};

function contentType(path) {
  const ext = path.slice(path.lastIndexOf('.') + 1);
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

function scopeUrl() {
  return new URL(self.registration.scope);
}

// Pad binnen de scope, of null als de URL erbuiten valt.
function relativePath(url) {
  const scope = scopeUrl();
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const rel = url.pathname.slice(scope.pathname.length);
  return rel === '' ? 'index.html' : rel;
}

async function installFiles() {
  await register();
  const cache = await caches.open(CACHE);
  try {
    for (const [path, expected] of Object.entries(FILES)) {
      const url = new URL(path, scopeUrl()).href;
      const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
      if (!response.ok) throw new Error('Ophalen mislukt: ' + path + ' (' + response.status + ')');
      const body = await response.arrayBuffer();
      const actual = hex(await crypto.subtle.digest('SHA-256', body));
      if (actual !== expected) throw new Error('Hash klopt niet: ' + path);
      await cache.put(url, new Response(body, { headers: { 'Content-Type': contentType(path) } }));
    }
  } catch (err) {
    await caches.delete(CACHE);
    throw err;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(installFiles());
});

function approvalUrl() {
  return new URL('__akkoord', scopeUrl()).href;
}

async function readApproval() {
  try {
    const response = await (await caches.open(APPROVAL_CACHE)).match(approvalUrl());
    if (!response) return null;
    const a = await response.json();
    const ok = a && typeof a.cache === 'string' && a.cache.startsWith(CACHE_PREFIX) && a.cache !== APPROVAL_CACHE
      && typeof a.version === 'string' && typeof a.codeHash === 'string';
    return ok ? a : null;
  } catch (err) {
    return null;
  }
}

async function writeApproval(a) {
  const cache = await caches.open(APPROVAL_CACHE);
  await cache.put(approvalUrl(), new Response(JSON.stringify(a), { headers: { 'Content-Type': 'application/json' } }));
}

// De versie waarvan de bestanden worden geserveerd: de goedgekeurde, zolang
// haar cache bestaat; anders deze versie.
async function serving() {
  const a = await readApproval();
  if (a && a.cache !== CACHE && await caches.has(a.cache)) return a;
  return OWN;
}

// Volgorde van installaties (oud → nieuw), in de cache dahis-akkoord. Een
// installatie schrijft zich in vóór ze haar cache aanmaakt; installaties
// lopen één voor één, dus alleen register() schrijft deze lijst.
function registryUrl() {
  return new URL('__installaties', scopeUrl()).href;
}

async function readRegistry() {
  try {
    const response = await (await caches.open(APPROVAL_CACHE)).match(registryUrl());
    const list = response ? await response.json() : [];
    return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
  } catch (err) {
    return [];
  }
}

async function register() {
  const existing = await caches.keys();
  const list = (await readRegistry()).filter((n) => n !== CACHE && existing.includes(n));
  list.push(CACHE);
  const cache = await caches.open(APPROVAL_CACHE);
  await cache.put(registryUrl(), new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } }));
}

// Ruimt alleen caches op van installaties van vóór deze versie (en van
// versies zonder registratie, zoals 0.1.0), behalve de goedgekeurde. Een
// nieuwere versie die nog wordt geïnstalleerd of wacht, blijft dus staan.
//
// Volgorde van lezen: eerst de caches, dan het register. Een installatie
// registreert zich vóór ze haar cache aanmaakt; elke cache in de eerste lijst
// staat dus ook in het daarna gelezen register. Andersom kon een installatie
// die tussen de twee leesacties begon, als onbekend worden verwijderd.
async function removeOlderCaches(approvedCache) {
  const names = await caches.keys();
  const list = await readRegistry();
  const me = list.indexOf(CACHE);
  for (const name of names) {
    if (!name.startsWith(CACHE_PREFIX) || name === APPROVAL_CACHE || name === CACHE || name === approvedCache) continue;
    const i = list.indexOf(name);
    if (i === -1 || (me !== -1 && i < me)) await caches.delete(name);
  }
}

// Activeren, door een tik op Bijwerken (skipWaiting) of door Chrome zelf.
// Zonder geldige goedkeuring (eerste installatie, of een vorige versie
// zonder deze registratie) geldt deze versie als goedgekeurd.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const a = await readApproval();
    let keep = CACHE;
    if (a && a.cache !== CACHE && await caches.has(a.cache)) keep = a.cache;
    else await writeApproval(OWN);
    await removeOlderCaches(keep);
    await self.clients.claim();
  })());
});

// Goedkeuring van deze versie (tik op Bijwerken): eerst vastleggen, dan
// activeren. Een wachtende worker ruimt de oudere bestanden op bij 'activate';
// een worker die al actief was (door Chrome geactiveerd) doet dat hier.
// Zonder self.serviceWorker (oudere browsers) volgt het opruimen bij de
// volgende versie.
async function approve() {
  await writeApproval(OWN);
  const me = self.serviceWorker;
  if (me && me.state === 'activated') await removeOlderCaches(CACHE);
  await self.skipWaiting();
}

function notFound() {
  return new Response('Niet gevonden in de app.', {
    status: 404,
    headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, SECURITY_HEADERS),
  });
}

// Alleen bestanden uit de cache van de geserveerde versie; die bevat alleen
// bestanden waarvan de hash bij installatie is gecontroleerd.
async function fromCache(request) {
  const path = relativePath(new URL(request.url));
  if (request.method !== 'GET' || path === null) return notFound();
  const current = await serving();
  if (current.cache === CACHE && !Object.prototype.hasOwnProperty.call(FILES, path)) return notFound();
  const cache = await caches.open(current.cache);
  const cached = await cache.match(new URL(path, scopeUrl()).href);
  if (!cached) return notFound();
  return new Response(cached.body, {
    status: 200,
    headers: Object.assign({ 'Content-Type': contentType(path) }, SECURITY_HEADERS),
  });
}

self.addEventListener('fetch', (event) => {
  event.respondWith(fromCache(event.request));
});

// info: geserveerde versie, en de versie die op goedkeuring wacht als deze
// worker al actief is maar nog een oudere versie serveert.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  const port = event.ports[0];
  if (data.type === 'info' && port) {
    event.waitUntil(serving().then((s) => port.postMessage({
      version: s.version,
      codeHash: s.codeHash,
      pending: s.cache === CACHE ? null : { version: VERSION, codeHash: CODE_HASH },
    })));
  } else if (data.type === 'activate') {
    event.waitUntil(approve().then(
      () => { if (port) port.postMessage({ ok: true }); },
      () => { if (port) port.postMessage({ ok: false }); }));
  }
});
