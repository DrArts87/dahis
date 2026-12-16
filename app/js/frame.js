// Nooit in een frame draaien (de header frame-ancestors werkt pas zodra de
// service worker de pagina serveert). app.js importeert dit als eerste, zodat
// geen andere module wordt uitgevoerd in een frame.
if (window.top !== window.self) {
  document.documentElement.replaceChildren();
  throw new Error('Dahis draait niet in een frame.');
}
