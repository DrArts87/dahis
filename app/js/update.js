// De service worker: registreren, een nieuwe versie melden en pas na een
// eigen tik activeren, en de app installeren.
import { t } from './i18n.js';
import { updateCheckDue } from './controller.js';
import { app, render } from './views/context.js';

export const sw = {
  status: 'installing',     // installing | ready | unsupported | error
  info: null,               // {version, codeHash} van de actieve versie
  waiting: null,            // {version, codeHash} van een versie die op akkoord wacht
  pendingActive: false,     // die versie is al actief maar serveert nog de oude (Chrome activeerde zelf)
  updateStatus: '',
  installPrompt: null,
  standalone: window.matchMedia('(display-mode: standalone)').matches,
};

export let registration = null;
let updateRequested = false;
// De CSP staat alleen de trusted-types-policy 'dahis-sw' toe, en die laat
// uitsluitend 'sw.js' door.
function serviceWorkerUrl() {
  if (!window.trustedTypes) return 'sw.js';
  const policy = window.trustedTypes.createPolicy('dahis-sw', {
    createScriptURL(url) {
      if (url !== 'sw.js') throw new TypeError('Onverwacht script: ' + url);
      return url;
    },
  });
  return policy.createScriptURL('sw.js');
}

function ask(worker, type, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error('Geen antwoord van de service worker')), timeout);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data);
    };
    worker.postMessage({ type }, [channel.port2]);
  });
}

function askInfo(worker) {
  return ask(worker, 'info');
}

// De actieve worker meldt welke versie hij serveert, en of een nieuwere
// versie (die Chrome zelf heeft geactiveerd) nog op akkoord wacht.
async function refreshInfo() {
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;
  try {
    const info = await askInfo(controller);
    sw.info = { version: info.version, codeHash: info.codeHash };
    sw.status = 'ready';
    if (info.pending && !(registration && registration.waiting)) {
      sw.waiting = info.pending;
      sw.pendingActive = true;
    } else if (!info.pending) {
      sw.pendingActive = false;
    }
  } catch (err) {
    sw.status = 'error';
  }
  render();
}

async function showWaiting(worker) {
  try {
    // Een wachtende worker meldt de goedgekeurde versie als geserveerd en
    // zichzelf als 'pending'.
    const info = await askInfo(worker);
    sw.waiting = info.pending || { version: info.version, codeHash: info.codeHash };
    sw.updateStatus = '';
  } catch (err) {
    sw.waiting = { version: '?', codeHash: '' };
  }
  render();
}

function watchInstalling(worker) {
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      showWaiting(worker);
    } else if (worker.state === 'redundant' && !registration.waiting) {
      if (navigator.serviceWorker.controller) {
        sw.updateStatus = t('update.failed');
      } else {
        sw.status = 'error';   // eerste installatie mislukt
      }
      render();
    }
  });
}

export async function initServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    sw.status = 'unsupported';
    render();
    return;
  }
  try {
    registration = await navigator.serviceWorker.register(serviceWorkerUrl(), {
      scope: './',
      updateViaCache: 'none',
    });
  } catch (err) {
    sw.status = 'error';
    render();
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) window.location.reload();
    else refreshInfo();
  });
  registration.addEventListener('updatefound', () => {
    if (registration.installing) watchInstalling(registration.installing);
  });
  if (registration.installing) watchInstalling(registration.installing);
  if (registration.waiting && navigator.serviceWorker.controller) showWaiting(registration.waiting);
  await refreshInfo();
  quietUpdateCheck();
}

export async function activateUpdate() {
  if (!registration) return;
  if (registration.waiting) {
    updateRequested = true;
    registration.waiting.postMessage({ type: 'activate' });
    return;
  }
  const controller = navigator.serviceWorker.controller;
  if (!sw.pendingActive || !controller) return;
  try {
    const reply = await ask(controller, 'activate', 10000);
    if (reply && reply.ok) {
      window.location.reload();
      return;
    }
  } catch (err) {
    // valt door naar de melding
  }
  sw.updateStatus = t('update.failed');
  render();
}

// Stil zoeken naar een nieuwe versie op het vergrendelscherm (#67): een
// geïnstalleerde app blijft vaak in het geheugen en laadt de pagina dan niet
// opnieuw. Hooguit eens per 15 minuten; een fout is geen melding waard.
let lastQuietCheck = null;   // laatste gelukte controle (ms)
let lastQuietFail = null;    // laatste mislukte poging (ms)
let quietBusy = false;

export function quietUpdateCheck() {
  if (!registration || app.state.view !== 'locked' || quietBusy) return;
  if (!updateCheckDue(lastQuietCheck, Date.now(), lastQuietFail)) return;
  quietBusy = true;
  registration.update()
    .then(() => { lastQuietCheck = Date.now(); lastQuietFail = null; })
    .catch(() => { lastQuietFail = Date.now(); })
    .finally(() => { quietBusy = false; });
}

export async function checkForUpdate() {
  if (!registration) return;
  sw.updateStatus = t('update.checking');
  render();
  try {
    await registration.update();
    if (registration.waiting) sw.updateStatus = '';
    else if (registration.installing) sw.updateStatus = t('update.found');
    else sw.updateStatus = t('update.latest');
  } catch (err) {
    sw.updateStatus = t('update.checkFailed');
  }
  render();
}

// --- Installeren ------------------------------------------------------------

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  sw.installPrompt = event;
  render();
});

window.addEventListener('appinstalled', () => {
  sw.installPrompt = null;
  sw.standalone = true;
  render();
});

export async function install() {
  const prompt = sw.installPrompt;
  if (!prompt) return;
  sw.installPrompt = null;
  await prompt.prompt();
  render();
}

// --- Vergrendelen bij verbergen en inactiviteit ---------------------------------------
