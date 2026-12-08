// Firebase fait foi : plus de grimoire codé en dur (app + admin).
const { chromium } = require('playwright');
const STUB = require('fs').readFileSync(__dirname + '/admin-inventory.test.js', 'utf8').match(/const STUB = `([\s\S]*?)`;/)[1];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const db = { 'cantrip/calix': { profile: { hp: { current: 5, max: 20, temp: 0 } }, grimoire: { sections: [{ title: 'Niveau 1', levelTag: 'Niv. 1', level: 1, spells: [{ name: 'Soins', type: 'ACTION', range: 'Contact', desc: 'd', note: 'n' }] }] }, savedAt: 1000, savedFrom: 'app' } };
  await ctx.exposeFunction('__dbGet', async p => (p in db ? JSON.parse(JSON.stringify(db[p])) : null));
  let writes = [];
  await ctx.exposeFunction('__dbSet', async (p, v) => { if (p === 'cantrip/calix') writes.push(p); if (v === null) delete db[p]; else db[p] = v; });
  await ctx.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await ctx.route(/firebase-(auth|database)-compat\.js|cdn\.tailwindcss\.com|fonts\.googleapis|fonts\.gstatic|api\.github\.com/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const errors = []; let fails = 0;
  const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  const app = await ctx.newPage(); app.on('pageerror', e => errors.push('app: ' + e.message));
  await app.goto('file:///home/user/cantrip/index.html'); await app.waitForTimeout(600);
  await app.click('[data-view="grimoire"]');
  ok((await app.textContent('#app')).includes('Aucun grimoire sur cet appareil'), 'app neuve : message "Aucun grimoire" (plus de contenu codé en dur)');
  // Charger Calix depuis Firebase
  await app.click('[data-view="settings"]'); await app.click('[data-action="nav"][data-view="settings-load-character"]');
  await app.click('[data-action="fb-load-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(400);
  await app.click('[data-view="grimoire"]'); await app.click('text=Tous'); await app.waitForTimeout(200);
  ok((await app.textContent('#app')).includes('Soins') && !(await app.textContent('#app')).includes('Aucun grimoire'), 'après Charger : le grimoire Firebase s\'affiche');

  // Admin neuf : grimoire vide, Sauvegarder ne doit jamais effacer celui de Firebase
  const adm = await ctx.newPage(); adm.on('pageerror', e => errors.push('admin: ' + e.message)); adm.on('dialog', d => d.accept());
  await adm.goto('file:///home/user/cantrip/cantrip-admin.html'); await adm.waitForTimeout(800);
  ok(await adm.$('#btnResetMode') === null, 'admin : plus de bouton "Réinitialiser le Grimoire"');
  writes = [];
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);       // conflit (jamais synchronisé)
  ok(await adm.$('#fbConflictBackdrop') !== null && writes.length === 0, 'admin neuf : conflit, rien écrit');
  await adm.click('#fbcOverwrite'); await adm.click('#fbcOverwriteConfirm'); await adm.waitForTimeout(400); // Écraser malgré tout
  ok(writes.length === 0 && db['cantrip/calix'].grimoire.sections[0].spells.length === 1, 'admin neuf : même "Écraser" ne peut pas vider le grimoire Firebase');
  await adm.click('#btnFbLoad'); await adm.waitForTimeout(400);
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(db['cantrip/calix'].grimoire.sections[0].spells[0].name === 'Soins' && writes.length === 1, 'admin : Charger puis Sauvegarder conserve le grimoire');
  console.log(errors.length ? 'ERREURS: ' + errors.join(' | ') : 'aucune erreur de page');
  console.log(fails ? fails + ' ECHEC(S)' : 'TOUT OK');
  await browser.close();
})();
