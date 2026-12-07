// Garde-fou de date : app + admin partageant un Firebase simule.
const { chromium } = require('playwright');
const KEY = 'jdr_character_tracker_state', AKEY = 'cantrip_admin_grimoire_v1';
const STUB = `(function(){
  var user = { uid: 'u1', email: 'test@example.org' };
  function ref(path){ return {
    once: function(){ return window.__dbGet(path).then(function(v){ return { val: function(){ return v; } }; }); },
    set: function(v){ return window.__dbSet(path, v === undefined ? null : JSON.parse(JSON.stringify(v))); },
    remove: function(){ return window.__dbSet(path, null); } }; }
  window.firebase = { initializeApp: function(){},
    auth: Object.assign(function(){ return { currentUser: user, onAuthStateChanged: function(cb){ setTimeout(function(){ cb(user); }); }, signOut: function(){ return Promise.resolve(); } }; }, { GoogleAuthProvider: function(){} }),
    database: function(){ return { ref: ref }; } };
})();`;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const db = {}; let writes = [];
  await ctx.exposeFunction('__dbGet', async p => (p in db ? JSON.parse(JSON.stringify(db[p])) : null));
  await ctx.exposeFunction('__dbSet', async (p, v) => { if (p.indexOf('cantrip/') === 0) writes.push(p); if (v === null) delete db[p]; else db[p] = v; });
  await ctx.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await ctx.route(/firebase-(auth|database)-compat\.js|cdn\.tailwindcss\.com|fonts\.googleapis|fonts\.gstatic|api\.github\.com/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const errors = [];
  const app = await ctx.newPage(); app.on('pageerror', e => errors.push('app: ' + e.message));
  const adm = await ctx.newPage(); adm.on('pageerror', e => errors.push('admin: ' + e.message));
  adm.on('dialog', d => d.accept());
  let fails = 0;
  const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const CAL = 'cantrip/calix';

  await app.goto('file:///home/user/cantrip/index.html'); await app.waitForTimeout(600);
  await adm.goto('file:///home/user/cantrip/cantrip-admin.html'); await adm.waitForTimeout(800);
  ok(await adm.$eval('#appRoot', e => getComputedStyle(e).display) !== 'none', 'admin : outil ouvert (auth simulée)');

  const goManage = async () => { await app.click('[data-view="settings"]'); await app.click('[data-action="nav"][data-view="settings-load-character"]'); };
  const appSave = async () => { await app.click('[data-action="fb-save-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(300); };
  const appState = () => app.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);

  // 1. Montée de niveau dans l'app puis sauvegarde (Firebase vide : pas de conflit)
  await app.click('[data-view="tracker"]');
  await app.click('#hpMaxDisplay'); await app.keyboard.type('99'); await app.keyboard.press('Enter');
  await goManage(); await appSave();
  ok(db[CAL] && db[CAL].profile.hp.max === 99 && db[CAL].savedFrom === 'app', 'app : première sauvegarde (PV max 99, savedFrom=app)');
  const T1 = db[CAL].savedAt;
  ok((await appState()).characters.calix.savedAt === T1, 'app : savedAt local = date distante');

  // 2. Incident : admin avec copie locale périmée tente Sauvegarder
  writes = [];
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(await adm.$('#fbConflictBackdrop') !== null, 'admin : fenêtre de conflit affichée');
  ok((await adm.textContent('#fbConflictBackdrop')).includes("l'application"), 'admin : origine (application) indiquée');
  ok(writes.length === 0 && db[CAL].profile.hp.max === 99 && db[CAL].savedAt === T1, 'admin : Firebase intact (aucune écriture)');

  // 3. Charger depuis la fenêtre
  await adm.click('#fbcLoad'); await adm.waitForTimeout(400);
  ok((await adm.evaluate(k => JSON.parse(localStorage.getItem(k)), AKEY)).syncedAt.calix === T1, 'admin : référence de synchro = date distante après Charger');
  ok(await adm.$('#fbConflictBackdrop') === null, 'admin : fenêtre fermée');

  // 4. Ajout d'un sort dans l'admin puis sauvegarde : pas de conflit
  await wait(20);
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(await adm.$('#fbConflictBackdrop') === null, 'admin : pas de conflit après Charger');
  ok(db[CAL].savedFrom === 'admin' && db[CAL].savedAt > T1, 'admin : sauvegarde écrite (savedFrom=admin, date plus récente)');
  const T2 = db[CAL].savedAt;
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(await adm.$('#fbConflictBackdrop') === null && db[CAL].savedAt > T2, 'admin : sauvegardes répétées sans conflit');

  // 5. L'app (périmée) tente de sauvegarder : conflit, Annuler
  writes = []; const T3 = db[CAL].savedAt;
  await app.click('[data-action="fb-save-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(300);
  ok(await app.$('#fbConflictOverlay') !== null && (await app.textContent('#fbConflictOverlay')).includes("l'outil admin"), 'app : conflit affiché, origine = outil admin');
  ok(writes.length === 0 && db[CAL].savedAt === T3, 'app : Firebase intact');
  await app.click('[data-action="fb-conflict-cancel"]');
  ok(await app.$('#fbConflictOverlay') === null && writes.length === 0, 'app : Annuler ferme sans écrire');

  // 6. Écraser exige une seconde confirmation
  await app.click('[data-action="fb-save-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(300);
  await app.click('[data-action="fb-conflict-overwrite"]');
  ok((await app.textContent('#fbConflictOverlay')).includes('irréversible') && writes.length === 0, 'app : seconde confirmation affichée, rien écrit');
  await app.click('[data-action="fb-conflict-back"]');
  ok(await app.$('[data-action="fb-conflict-load"]') !== null && writes.length === 0, 'app : Retour revient au premier écran');
  await app.click('[data-action="fb-conflict-overwrite"]'); await app.click('[data-action="fb-conflict-overwrite-confirm"]'); await app.waitForTimeout(400);
  ok(db[CAL].savedFrom === 'app' && db[CAL].profile.hp.max === 99 && db[CAL].savedAt > T3, 'app : Écraser confirmé -> écriture effectuée');

  // 7. Charger depuis le conflit
  await adm.click('#btnFbLoad'); await adm.waitForTimeout(100);
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400); // admin à jour ? (chargé via confirm dans fbLoad ci-dessus)
  const T4 = db[CAL].savedAt;
  await app.click('[data-action="fb-save-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(300);
  ok(await app.$('#fbConflictOverlay') !== null, 'app : conflit après sauvegarde admin');
  await app.click('[data-action="fb-conflict-load"]'); await app.waitForTimeout(400);
  ok((await appState()).characters.calix.savedAt === T4 && await app.$('#fbConflictOverlay') === null, 'app : Charger depuis le conflit récupère la date distante');
  await goManage(); await appSave();
  ok(await app.$('#fbConflictOverlay') === null && db[CAL].savedAt > T4, 'app : sauvegarde suivante sans conflit');

  // 8. Entrée distante sans savedAt : pas de contrôle
  const e = JSON.parse(JSON.stringify(db[CAL])); delete e.savedAt; delete e.savedFrom; db[CAL] = e;
  await app.click('[data-action="fb-save-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(300);
  ok(await app.$('#fbConflictOverlay') === null && typeof db[CAL].savedAt === 'number', 'app : entrée sans savedAt -> pas de conflit');
  // origine inconnue
  db[CAL].savedAt = Date.now() + 1000; delete db[CAL].savedFrom;
  await app.click('[data-action="fb-save-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(300);
  ok((await app.textContent('#fbConflictOverlay')).includes('origine inconnue'), 'app : origine inconnue indiquée');

  console.log(errors.length ? 'ERREURS PAGE: ' + errors.join(' | ') : 'aucune erreur de page');
  console.log(fails ? fails + ' ECHEC(S)' : 'TOUT OK');
  await browser.close();
})();
