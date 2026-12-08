// Avertissement de modifications non sauvegardées (admin), Firebase simulé.
const { chromium } = require('playwright');
const STUB = require('fs').readFileSync(__dirname + '/admin-inventory.test.js', 'utf8').match(/const STUB = `([\s\S]*?)`;/)[1];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
  const db = {};
  await ctx.exposeFunction('__dbGet', async p => (p in db ? JSON.parse(JSON.stringify(db[p])) : null));
  await ctx.exposeFunction('__dbSet', async (p, v) => { if (v === null) delete db[p]; else db[p] = v; });
  await ctx.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await ctx.route(/firebase-(auth|database)-compat\.js|cdn\.tailwindcss\.com|fonts\.googleapis|fonts\.gstatic|api\.github\.com/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const errors = [];
  const adm = await ctx.newPage(); adm.on('pageerror', e => errors.push(e.message));
  let msgs = [], answer = true;
  adm.on('dialog', d => { msgs.push(d.message()); answer ? d.accept() : d.dismiss(); });
  let fails = 0;
  const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  const W = 'non sauvegard';
  db['cantrip/calix'] = { profile: { hp: { current: 5, max: 20, temp: 0 }, inventory: [] }, grimoire: { sections: [{ title: 'Niveau 1', levelTag: 'Niv. 1', level: 1, spells: [{ name: 'Soins', type: 'ACTION', range: 'Contact', desc: 'd', note: 'n' }] }] }, savedAt: 1000, savedFrom: 'app' };
  await adm.goto('file:///home/user/cantrip/cantrip-admin.html'); await adm.waitForTimeout(800);
  const sections = () => adm.evaluate(() => JSON.parse(localStorage.getItem('cantrip_admin_grimoire_v1')).calix.length);

  // 1. Jamais synchronisé : Charger avertit (origine locale inconnue)
  msgs = []; await adm.click('#btnFbLoad'); await adm.waitForTimeout(400);
  ok(msgs.length === 1 && msgs[0].includes(W), 'copie jamais synchronisée : Charger avertit');
  // 2. Juste après un Charger : aucune modification -> pas d'avertissement
  msgs = []; await adm.click('#btnFbLoad'); await adm.waitForTimeout(400);
  ok(msgs.length === 1 && !msgs[0].includes(W), 'juste après Charger : pas d avertissement');
  // 3. Modification locale (ajout d'un objet) -> avertissement ; refus = rien ne change
  await adm.click('#btnModePersonnage'); await adm.click('[data-action="p-inv-add"]');
  msgs = []; answer = false; await adm.click('#btnFbLoad'); await adm.waitForTimeout(300);
  ok(msgs.length === 1 && msgs[0].includes(W), 'modification locale : Charger avertit');
  const invLen = () => adm.evaluate(() => JSON.parse(localStorage.getItem('cantrip_admin_grimoire_v1')).profiles.calix.inventory.length);
  ok(await invLen() === 1, 'refus : modification locale conservée');
  // 4. Conflit + modification locale : texte d'avertissement dans la fenêtre, Charger redemande
  db['cantrip/calix'].savedAt = 5000; db['cantrip/calix'].savedFrom = 'app';
  answer = true; msgs = [];
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400); // confirm "Sauvegarder ?" accepté
  ok(await adm.$('#fbConflictBackdrop') !== null && (await adm.textContent('#fbConflictBackdrop')).includes(W), 'conflit : avertissement affiché dans la fenêtre');
  msgs = []; answer = false; await adm.click('#fbcLoad'); await adm.waitForTimeout(300);
  ok(msgs.length === 1 && msgs[0].includes(W) && await invLen() === 1 && await adm.$('#fbConflictBackdrop') !== null, 'conflit : Charger redemande confirmation, refus = rien perdu');
  msgs = []; answer = true; await adm.click('#fbcLoad'); await adm.waitForTimeout(400);
  ok(await invLen() === 0 && await adm.$('#fbConflictBackdrop') === null, 'conflit : confirmation acceptée -> chargé');
  // 5. Conflit sans modification locale : pas d'avertissement
  db['cantrip/calix'].savedAt = 9000;
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(await adm.$('#fbConflictBackdrop') !== null && !(await adm.textContent('#fbConflictBackdrop')).includes(W), 'conflit sans modif locale : pas d avertissement');
  await adm.click('#fbcLoad'); await adm.waitForTimeout(400);
  // 6. Après Sauvegarder, plus de modification non sauvegardée
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  msgs = []; await adm.click('#btnFbLoad'); await adm.waitForTimeout(300);
  ok(msgs.length === 1 && !msgs[0].includes(W), 'après Sauvegarder : pas d avertissement');
  console.log(errors.length ? 'ERREURS: ' + errors.join(' | ') : 'aucune erreur de page');
  console.log(fails ? fails + ' ECHEC(S)' : 'TOUT OK');
  await browser.close();
})();
