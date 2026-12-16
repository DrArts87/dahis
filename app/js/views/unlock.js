// Schermen vóór het ontgrendelen: opstarten, inrichten, vergrendeld,
// back-up controleren, nieuw wachtwoord na herstel en het stopscherm.
import { el } from '../dom.js';
import { t } from '../i18n.js';
import { SETTINGS } from '../settings.js';
import { app, k, render, ui } from './context.js';
import { backLink, button, chooseFileFirst, count, dateTime, field, fileInput, form, goSub, header, heroPage, installCard, newPasswordFields, page, passwordInput, seconds, secretField, secretModeToggle, secretValue, submit, textInput, value } from './common.js';
import { eraseScreen } from './more.js';

const HALT_TEXT = {
  checkpoint: k('halt.code.checkpoint'),
  chain: k('halt.code.chain'),
  head: k('halt.code.head'),
  state: k('halt.code.state'),
  record: k('halt.code.record'),
  keys: k('halt.code.keys'),
  conflict: k('halt.code.conflict'),
};

const HALT_CHECK = {
  quick: k('halt.check.quick'),
  full: k('halt.check.full'),
};

export function startingScreen() {
  return heroPage(t('app.name'), el('p', { class: 'center' }, t('start.opening')));
}

export function alreadyOpenScreen() {
  return heroPage(t('open.title'),
    el('p', { class: 'center' }, t('open.text')),
    button(t('open.retry'), () => window.location.reload(), 'primary'));
}

export function errorScreen() {
  return page({
    head: header({ title: t('error.title') }),
    body: [
      el('p', {}, t('error.text')),
      button(t('open.retry'), () => window.location.reload(), 'primary'),
    ],
  });
}

export function lockingScreen() {
  return heroPage(t('app.name'), el('p', { class: 'center' }, t('lock.busy')));
}

// --- Schermen: onboarding --------------------------------------------------------------------

// Stappen van de onboarding in volgorde (#40): nummer en totaal komen uit
// deze lijst, zodat een extra of verplaatste stap vanzelf klopt.
export const ONBOARDING_STEPS = Object.freeze(['intro', 'password', 'key', 'check', 'done', 'prescriber']);

export function step(name) {
  return t('onboarding.step', { n: ONBOARDING_STEPS.indexOf(name) + 1, total: ONBOARDING_STEPS.length });
}

// Loopt de onboarding nog (na Klaar en het eerste ontgrendelen volgt de
// vaste stap Jouw gegevens)? Een vlag in sessionStorage overleeft het
// herladen bij vergrendelen in hetzelfde tabblad; hij bevat niets geheims.
const ONBOARDING_FLAG = 'dahis.onboarding';

export function onboardingFlag(value) {
  try {
    if (value === true) sessionStorage.setItem(ONBOARDING_FLAG, '1');
    else if (value === false) sessionStorage.removeItem(ONBOARDING_FLAG);
    return sessionStorage.getItem(ONBOARDING_FLAG) === '1';
  } catch (err) {
    return false;
  }
}

export function onboardingIntro() {
  return page({
    head: header({ title: t('onboarding.intro.title'), sub: step('intro') }),
    body: [
      el('p', {}, t('onboarding.intro.text')),
      el('section', { class: 'card' },
        el('h3', {}, t('onboarding.intro.choose')),
        el('ol', { class: 'steps' },
          el('li', {}, t('onboarding.intro.password')),
          el('li', {}, t('onboarding.intro.recovery'))),
        el('p', { class: 'muted' }, t('onboarding.intro.warning'))),
      el('p', { class: 'muted' }, t('onboarding.intro.testOnly')),
      button(t('onboarding.intro.start'), () => app.goToStep('password'), 'primary'),
      button(t('onboarding.intro.restore'), () => {
        ui.file = null;
        ui.unlockMode = 'password';
        app.goToStep('restore');
      }),
      installCard(),
    ],
  });
}

export function onboardingRestore() {
  const recovery = ui.unlockMode === 'recovery';
  return page({
    head: header({
      title: t('restore.title'),
      back: backLink(t('common.back'), () => { ui.file = null; app.say(null); app.goToStep('intro'); }),
    }),
    body: form(() => {
      if (!chooseFileFirst()) return;
      app.restoreBackup(ui.file, secretValue('secret'), value('pw1'), value('pw2'));
    },
    el('p', {}, t('restore.text')),
    fileInput(),
    secretField('secret'),
    recovery ? [
      el('p', { class: 'muted' }, t('restore.newPassword')),
      newPasswordFields(),
    ] : null,
    el('p', { class: 'muted' }, t('restore.empty')),
    submit(t('restore.submit'))),
  });
}

export function onboardingRestored() {
  return page({
    head: header({ title: t('restore.doneTitle') }),
    body: [
      el('p', {}, t('restore.doneText')),
      el('p', { class: 'note warn' }, t('restore.doneBackup')),
      button(t('onboarding.done.button'), () => app.lock(), 'primary'),
    ],
  });
}

export function onboardingPassword() {
  return page({
    head: header({
      title: t('onboarding.password.title'), sub: step('password'),
      back: backLink(t('common.back'), () => app.goToStep('intro')),
    }),
    body: form(() => app.choosePassword(value('pw1'), value('pw2')),
      el('p', { class: 'muted' }, t('onboarding.password.advice')),
      newPasswordFields(),
      el('p', { class: 'muted' }, t('onboarding.password.slow')),
      submit(t('common.next'))),
  });
}

export function onboardingKey() {
  const groups = app.state.recoveryKey || [];
  return page({
    head: header({ title: t('onboarding.key.title'), sub: step('key') }),
    body: [
      el('p', {}, t('onboarding.key.text')),
      el('div', { class: 'key', 'aria-label': t('onboarding.key.label') },
        groups.map((g, i) => el('span', { title: t('onboarding.check.group', { n: i + 1 }) }, g))),
      el('p', { class: 'hint' }, t('onboarding.key.format')),
      el('p', { class: 'note warn' }, t('onboarding.key.noPhoto')),
      button(t('onboarding.key.done'), () => app.goToStep('check'), 'primary'),
    ],
  });
}

export function onboardingCheck() {
  const [a, b] = app.state.groups || [0, 1];
  return page({
    head: header({ title: t('onboarding.check.title'), sub: step('check') }),
    body: form(async () => {
      if (await app.confirmRecoveryGroups([value('g1'), value('g2')])) onboardingFlag(true);
    },
      el('p', {}, t('onboarding.check.text')),
      field('g1', t('onboarding.check.group', { n: a + 1 }), textInput('g1', { maxlength: 8, inputmode: 'text' })),
      field('g2', t('onboarding.check.group', { n: b + 1 }), textInput('g2', { maxlength: 8, inputmode: 'text' }),
        t('onboarding.check.hint')),
      submit(t('onboarding.check.submit')),
      button(t('onboarding.check.showAgain'), () => app.goToStep('key'), 'link')),
  });
}

export function onboardingDone() {
  const s = app.state.storage;
  const protectedText = s && s.persisted ? t('storage.protected') : t('storage.notProtected');
  return page({
    head: header({ title: t('onboarding.done.title'), sub: step('done') }),
    body: [
      el('section', { class: 'card' },
        el('dl', {},
          el('dt', {}, t('onboarding.done.storage')), el('dd', {}, protectedText),
          el('dt', {}, t('onboarding.done.unlock')),
          el('dd', {}, t('onboarding.done.unlockTime', { s: seconds(app.state.pbkdfMs || 0) })),
          el('dt', {}, t('onboarding.done.lock')),
          el('dd', {}, t('onboarding.done.lockText', {
            min: SETTINGS['lock.idleMinutes'].default, away: SETTINGS['lock.awayMinutes'].default,
          })))),
      el('p', { class: 'note warn' }, t('onboarding.done.noBackup')),
      el('p', {}, t('onboarding.done.next')),
      button(t('onboarding.done.button'), () => app.lock(), 'primary'),
    ],
  });
}

// --- Schermen: voorschrijver (stap D2) ------------------------------------------------------


export function lockedScreen() {
  if (ui.lockedMode === 'file') return fileCheckScreen();
  const recovery = ui.unlockMode === 'recovery';
  const failed = app.state.failedUnlocks;
  const input = recovery
    ? textInput('secret', { autocomplete: 'off', 'aria-describedby': 'secret-hint' })
    : passwordInput('secret', 'current-password');
  return heroPage(t('app.name'),
    el('p', { class: 'center muted' }, t('unlock.locked')),
    form(() => app.unlock(recovery ? { recoveryKey: value('secret') } : { password: value('secret') }),
      field('secret', recovery ? t('unlock.recoveryLabel') : t('unlock.passwordLabel'), input,
        recovery ? t('unlock.recoveryHint') : (failed > 0 ? t('unlock.failedCount', { n: failed }) : null)),
      submit(t('unlock.submit'))),
    secretModeToggle(),
    button(t('fileCheck.link'), () => {
      setLockedMode('file');
      render();
    }, 'link'));
}

// Wissel op het vergrendelscherm tussen ontgrendelen en een bestand
// controleren: altijd zonder gekozen bestand, uitslag of herstelsleutel.
function setLockedMode(mode) {
  ui.lockedMode = mode;
  ui.file = null;
  ui.unlockMode = 'password';
  app.clearFileCheck();
}

// Een (ouder) back-upbestand controleren, zonder sessie: er wordt niets
// opgeslagen (formaat §11.4, besluit gebruiker 2026-11-25).
// Sinds 0.7.2 ook vanuit Meer → Gegevens (#43): hetzelfde scherm, zonder
// regel in het logboek.
export function fileCheckScreen() {
  const r = app.state.fileCheck;
  const ready = app.state.view === 'ready';
  const leave = () => {
    setLockedMode('unlock');
    if (ready) app.showSub('data');
    render();
  };
  return page({
    head: header({
      title: t('fileCheck.title'),
      back: ready ? backLink(t('more.data'), leave) : backLink(t('common.back'), leave),
      tools: ready,
    }),
    body: [
      form(() => {
        if (!chooseFileFirst()) return;
        app.checkFile(ui.file, secretValue('secret'));
      },
      el('p', {}, t('fileCheck.text')),
      fileInput(),
      secretField('secret'),
      submit(t('fileCheck.submit'))),
      r && r.ok ? el('section', { class: 'card' }, el('dl', {},
        el('dt', {}, t('fileCheck.created')), el('dd', {}, dateTime(Date.parse(r.summary.createdAt))),
        el('dt', {}, t('fileCheck.version')), el('dd', {}, r.summary.appVersion),
        el('dt', {}, t('fileCheck.contents')),
        el('dd', {}, t('fileCheck.contentsValue', { records: count(r.summary.records), audit: count(r.summary.audit) })))) : null,
      r && !r.ok ? el('p', { class: 'muted' }, t('fileCheck.code', { code: r.code })) : null,
    ],
    navbar: ready,
  });
}

export function recoveryPasswordScreen() {
  return page({
    head: header({ title: t('recovery.title'), chip: t('recovery.chip') }),
    body: form(() => app.setRecoveryPassword(value('pw1'), value('pw2')),
      el('p', {}, t('recovery.text')),
      newPasswordFields(t('recovery.oldBackups')),
      submit(t('common.save'))),
  });
}

// --- Schermen: ontgrendeld ---------------------------------------------------------------------

export function haltedScreen() {
  if (app.state.work.sub === 'erase') return eraseScreen(true);
  const code = app.state.haltCode;
  return page({
    head: header({ title: t('halt.title'), chip: t('halt.chip') }),
    body: [
      el('p', { class: 'note warn' }, t('halt.found', { code }), ' ', t(HALT_TEXT[code] || k('halt.code.unknown'))),
      HALT_CHECK[app.state.haltCheck] ? el('p', { class: 'muted' }, t(HALT_CHECK[app.state.haltCheck])) : null,
      el('p', {}, t('halt.text')),
      el('p', { class: 'muted' }, t('halt.options')),
      button(t('common.lock'), () => app.lock(), 'primary'),
      button(t('halt.erase'), () => goSub('erase')),
    ],
  });
}
