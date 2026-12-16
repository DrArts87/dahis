// Service worker van Dahis.
//
// - Installeert alle app-bestanden in een cache per versie en controleert van
//   elk bestand de SHA-256. Klopt er één niet, dan mislukt de installatie en
//   blijft de huidige versie draaien.
// - Een nieuwe versie wordt pas gebruikt na een tik op "Bijwerken". Chrome
//   kan een wachtende worker ook zelf activeren zodra alle vensters dicht
//   zijn; daarom onthoudt de worker in een eigen cache welke versie is
//   goedgekeurd en serveert hij die, tot de gebruiker de nieuwe goedkeurt
//   (review codebase PR #12, 3).
// - Beantwoordt verzoeken alleen uit de cache en gaat nooit zelf het netwerk
//   op; wat niet in de cache staat, krijgt een 404.
// - Zet de beveiligingsheaders op elk antwoord, omdat GitHub Pages dat niet
//   kan.
'use strict';

// BEGIN RELEASE (geschreven door tools/release.py, niet met de hand wijzigen)
const VERSION = '0.9.3';
const CODE_HASH = '525aabc0b0dc9e2cb4468b0c9dd38d63f66eb1c5b65603d70ee7ec5127c5f86a';
const FILES = {
  'css/app.css': '4427eb6e6e30a1664d917d254fe84c59a8260e6c916d30bfdbcb2a595f410db3',
  'icons/icon-192.png': 'd2edc03ddf6f76b8a7da2c6551a92503dd72252fddcc9036d1d19c021630d3f9',
  'icons/icon-512.png': 'b343af987b68af8170afc33f05cd4d7df9b0ef2b0743a4839fac4d2719767889',
  'icons/maskable-512.png': '2f31ea3c158ef2f6be8d0db386f4f7ddb3e77b35598c7c861ed169f7a18c6949',
  'img/galago-open.svg': '202e138fdd3ea7629316b2f87586d2bb9729655000bd53011bd659f994eed8d5',
  'img/rand-boven.svg': '56c77cadfa290551a3f716f8ed22e1770ed6e507bd89e397684dc4d85d8791a0',
  'img/rand-onder.svg': 'f75a8bc82a75f09d636a48b82a5cf0c0d409a18ab28175e6e32984811a8be26e',
  'img/varen-mos.png': '78513f78acfa8a13bb62ff74f5dd030ce6b34f4034f24d120ffbcfc254011f84',
  'index.html': '4cd8cfaca12e801a2d7ad780f821764cdd4cf8db9f63602d54d20f2118c65468',
  'js/app.js': '124fb374d5eeb5099041fd28b02e314930a9190e9eca19e8fc8995acd1920146',
  'js/benchmark.js': '294d2e9e0e442869aef371459731baaee7cbabddd77f67e682e55bccba46f07d',
  'js/controller.js': 'd3b75ef8dfd87d8f6ef61557150c378beba7ac53fb021155b24d14af89797455',
  'js/controller/data.js': '283b4410ad124ab34be6848554d459cf8cba2fa8fcdc1ea14527854cba097074',
  'js/controller/dossier.js': 'ae2fb654c9c2694ed973622f0fa1deb4fab551eac168a6b673316eaa25e82e1e',
  'js/controller/naslag.js': 'cfba97fd07718127194c40e49281fd431e70375cfa6b1b88bad59929c54f9c34',
  'js/controller/patients.js': '7e6dbd6b905a63d0a3a5114d6391c6cb61f7935fac420664fe1ff6c85424da4a',
  'js/controller/prescriber.js': 'd860efc2abfc117014706bc4fe7224d4d041a32cd24b8eaad40dbaa2190cab24',
  'js/controller/shared.js': '88e0003228deb5a62756d809bbe93c18f26e0725c8ecb7a57597c50cf95ee75d',
  'js/controller/unlock.js': '20a5c58602ed9bfc8dd78d43981125ad275d2ec3fd0357d5064fa98032f04478',
  'js/crypto.js': '7aa21ad9a38dfcf7b1406d23874205cb157be3d2ccd6601f7f0a27faa64865fe',
  'js/dom.js': '8bcda80a0c15a8172b4d9961007ad9a9fd4731f367f78c773ac49788bd05d2bc',
  'js/dossier.js': '4415c51c7a67c987820aa9b3d7379db0a0642215d08da5f87e65bbdadf9557dd',
  'js/fields.js': 'eaf6488605b3794b27bb5baf0706ee1915de5682cf53ee1e634f58691c3f5f93',
  'js/frame.js': 'b9c0073550e85bbf81c4c9ddec3b0bdd252fd7d6e8470dafae70f8af7a6aa14b',
  'js/i18n.js': '4ec9b70ef7d5693b9d1c820f623bafe831c9fb6b87e733a4fd3812d910bcd5f3',
  'js/i18n/nl.js': '3e0444a800b486e5041446fb42b470691b5bd3bc6cf5b3fb9a8372a1df29d0e8',
  'js/icpc.js': '0321a833e5632de0b7992661c5671970ddc26551d9fc6cdeab32b3c10c65b6b1',
  'js/io.js': 'f71efd45f150c864ce8957d099f0ae51e46f41b22acb2241e035e1fce20c8e73',
  'js/medication.js': '22aa6a5f6807435a7acdcbc7f11996bc4d009477b339faadb6806e3b23be2498',
  'js/medicines.js': '25efd98402ec643215d3a9f4cd10633ddaec6d7bbdd7f00a1973bb7721b04f2b',
  'js/naslag.js': '3f91cbf8cbb387f82d9224cff8e665d092b053cfac1a36131afe64cbde180cbd',
  'js/patient.js': '6694c0dde84fa93b113dfb94ee5e030ca07ab40c497464a94dec9206235955ed',
  'js/patientstore.js': 'e74cce028fccc3d07c5d4609c832c8a15c544094adbd5b312fdc942b0b38a718',
  'js/prescriber.js': 'd65fe7d622e75fe59ae03cb118181fb77233087d16ea239d65956917773c446f',
  'js/screens.js': 'dd0d2a5754b64a9f85dfb8b5d4a5463bfe8a6619cf1a924251934d577f2dbc51',
  'js/settings.js': '21880f5f06ea53f9a24784bb19fe1b37c90df2ebec1abb4b28c3482892dffa6e',
  'js/signature.js': 'a0d2348f43f2b92c129e31f6fa86d1470266ab7dd0bdd5de4ec3784bc7931304',
  'js/store.js': '468345787c0d2c44ef9c5e22259ef730ca86b0f03a53121f78ccdd8343237422',
  'js/update.js': 'be99b9f36b92fcf829c49bac2cb6425a162e5cb2abc3dbd6b04cf5c624261add',
  'js/vault.js': '01503068f23c5e4c7a4d32c84393fab44a89ffa17fd29520dfee282eae1cc1b1',
  'js/views/common.js': '72045c5366b191cc417b0ea04939b50ce04970ba9473b9673b577ceba759203b',
  'js/views/context.js': '1ee55e2d10329b802edd7aa5c685eae4f0e61dc95f76547f6299202a7da9d28e',
  'js/views/dossier.js': 'bccf3f5b05e4fb760a21d814a4b5c81afcfcb10d4dea52981dae25ca596ec4f9',
  'js/views/medication.js': '1955c496632c16b9999cfa948bd38207962fd0093a52717910cfc10a918eca2c',
  'js/views/more.js': '116ca870023a8847fe04c61817dc7b479514fdfacc272f2b3769f8e638ff2989',
  'js/views/naslag.js': 'f421d194fc89058b712f71fb0379e7da8b44d464c86e03008626b94182f89cf7',
  'js/views/patients.js': 'be3bc32029db062d476b79bd5c5c7abb9dc6e8438efd1ba0532a1c40e7e452d1',
  'js/views/prescriber.js': '5633c0e64d08f788c2823dfceb493505349e7d00cc4bc57f59a59cb61fd01b1d',
  'js/views/unlock.js': '955223505638e5bc78bfd93bdc3fc3de19be925fb6a719182593849d918b247e',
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
// nieuwere versie die nog wordt geïnstalleerd of wacht, blijft dus staan
// (review PR #12, ronde 3).
//
// Volgorde van lezen: eerst de caches, dan het register. Een installatie
// registreert zich vóór ze haar cache aanmaakt; elke cache in de eerste lijst
// staat dus ook in het daarna gelezen register. Andersom kon een installatie
// die tussen de twee leesacties begon, als onbekend worden verwijderd (review
// PR #12, ronde 4).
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
