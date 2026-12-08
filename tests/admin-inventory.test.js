// Inventaire dans l'outil admin, avec Firebase simulé.
const { chromium } = require('playwright');
const STUB = `(function(){
  var user = { uid: 'u1', email: 'test@example.org' };
  function ref(path){ return {
    once: function(){ return window.__dbGet(path).then(function(v){ return { val: function(){ return v; } }; }); },
    set: function(v){ return window.__dbSet(path, v === undefined ? null : JSON.parse(JSON.stringify(v))); } }; }
  window.firebase = { initializeApp: function(){},
    auth: Object.assign(function(){ return { currentUser: user, onAuthStateChanged: function(cb){ setTimeout(function(){ cb(user); }); }, signOut: function(){ return Promise.resolve(); } }; }, { GoogleAuthProvider: function(){} }),
    database: function(){ return { ref: ref }; } };
})();`;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
  const db = {};
  await ctx.exposeFunction('__dbGet', async p => (p in db ? JSON.parse(JSON.stringify(db[p])) : null));
  await ctx.exposeFunction('__dbSet', async (p, v) => { if (v === null) delete db[p]; else db[p] = v; });
  await ctx.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await ctx.route(/firebase-(auth|database)-compat\.js|cdn\.tailwindcss\.com|fonts\.googleapis|fonts\.gstatic|api\.github\.com/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const errors = [];
  const adm = await ctx.newPage(); adm.on('pageerror', e => errors.push(e.message)); adm.on('dialog', d => d.accept());
  let fails = 0;
  const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  await adm.goto('file:///home/user/cantrip/cantrip-admin.html'); await adm.waitForTimeout(800);
  await adm.click('#btnModePersonnage'); await adm.waitForTimeout(200);
  const inv = () => adm.evaluate(() => JSON.parse(localStorage.getItem('cantrip_admin_grimoire_v1')).profiles.calix.inventory);
  ok(await adm.$('[data-action="p-inv-add"]') !== null, 'section Sac affichée');
  await adm.click('[data-action="p-inv-add"]');
  await adm.click('[data-action="p-inv-add"]');
  ok((await inv()).length === 2, 'deux objets ajoutés');
  const first = adm.locator('[data-action="p-inv-name"]').first();
  await first.fill('Corde de chanvre'); await adm.waitForTimeout(100);
  await adm.locator('[data-action="p-inv-desc"]').first().fill('15 m, solide');
  await adm.locator('[data-action="p-inv-category"]').first().selectOption('equipement');
  await adm.locator('[data-action="p-inv-inc"]').first().click();
  await adm.locator('[data-action="p-inv-inc"]').first().click();
  let i = await inv();
  ok(i[0].name === 'Corde de chanvre' && i[0].desc === '15 m, solide' && i[0].category === 'equipement' && i[0].qty === 3, 'titre, description, catégorie, quantité +2 enregistrés');
  await adm.locator('[data-action="p-inv-dec"]').nth(1).click(); await adm.locator('[data-action="p-inv-dec"]').nth(1).click();
  ok((await inv())[1].qty === 0, 'quantité plancher à 0');
  await adm.locator('[data-action="p-inv-qty"]').first().fill('99999'); await adm.locator('[data-action="p-inv-qty"]').first().blur(); await adm.waitForTimeout(100);
  ok((await inv())[0].qty === 9999, 'quantité plafonnée à 9999');
  await adm.locator('[data-action="p-inv-down"]').first().click();
  ok((await inv())[1].name === 'Corde de chanvre', 'réordonnancement (descendre)');
  await adm.locator('[data-action="p-inv-up"]').nth(1).click();
  ok((await inv())[0].name === 'Corde de chanvre', 'réordonnancement (monter)');
  await adm.locator('[data-action="p-inv-remove"]').nth(1).click();
  ok((await inv()).length === 1, 'suppression (avec confirmation)');
  // Sauvegarde : Firebase vide -> pas de conflit
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(db['cantrip/calix'] && db['cantrip/calix'].profile.inventory.length === 1 && db['cantrip/calix'].profile.inventory[0].name === 'Corde de chanvre', 'sauvegarde : inventaire envoyé sur Firebase');
  // Un joueur ajoute un objet côté Firebase plus tard, l'admin périmé est bloqué
  const e = JSON.parse(JSON.stringify(db['cantrip/calix'])); e.profile.inventory.push({ id: 'x1', name: 'Potion', desc: '', qty: 2, category: 'consommables' }); e.savedAt += 5000; e.savedFrom = 'app'; db['cantrip/calix'] = e;
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(await adm.$('#fbConflictBackdrop') !== null && db['cantrip/calix'].profile.inventory.length === 2, 'admin périmé : conflit, inventaire du joueur intact');
  await adm.click('#fbcLoad'); await adm.waitForTimeout(400);
  ok((await inv()).length === 2 && (await inv())[1].name === 'Potion', 'Charger : inventaire du joueur repris dans l admin');
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(db['cantrip/calix'].profile.inventory.length === 2, 'sauvegarde après Charger : inventaire du joueur conservé');
  // Entrée distante sans savedAt, jamais synchronisée ici, inventaire local vide -> repli
  const st = await adm.evaluate(() => { var s = JSON.parse(localStorage.getItem('cantrip_admin_grimoire_v1')); s.profiles.deneor.inventory = []; s.syncedAt = {}; localStorage.setItem('cantrip_admin_grimoire_v1', JSON.stringify(s)); return 1; });
  await adm.reload(); await adm.waitForTimeout(800);
  db['cantrip/deneor'] = { profile: { inventory: [{ id: 'd1', name: 'Bouclier', desc: '', qty: 1, category: 'equipement' }] }, grimoire: { sections: [] } };
  await adm.selectOption('#charSelect', 'deneor'); await adm.waitForTimeout(200);
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(db['cantrip/deneor'].profile.inventory && db['cantrip/deneor'].profile.inventory[0].name === 'Bouclier', 'entrée sans savedAt : inventaire distant conservé (repli)');
  // Sorts favoris : conservés par Charger puis Sauvegarder depuis l'admin
  const f = JSON.parse(JSON.stringify(db['cantrip/calix'])); f.profile.favoriteSpells = ['Soins', 'Bénédiction']; f.savedAt += 5000; f.savedFrom = 'app'; db['cantrip/calix'] = f;
  await adm.selectOption('#charSelect', 'calix'); await adm.waitForTimeout(200);
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(await adm.$('#fbConflictBackdrop') !== null && db['cantrip/calix'].profile.favoriteSpells.length === 2, 'favoris : admin périmé bloqué, favoris intacts');
  await adm.click('#fbcLoad'); await adm.waitForTimeout(400);
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(JSON.stringify(db['cantrip/calix'].profile.favoriteSpells) === JSON.stringify(['Soins', 'Bénédiction']), 'favoris : conservés après Charger puis Sauvegarder admin');
  // Repli : entrée sans savedAt, jamais synchronisée -> favoris distants conservés
  await adm.evaluate(() => { var s = JSON.parse(localStorage.getItem('cantrip_admin_grimoire_v1')); s.syncedAt = {}; s.profiles.calix.favoriteSpells = []; localStorage.setItem('cantrip_admin_grimoire_v1', JSON.stringify(s)); });
  await adm.reload(); await adm.waitForTimeout(800);
  const g = JSON.parse(JSON.stringify(db['cantrip/calix'])); delete g.savedAt; db['cantrip/calix'] = g;
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(db['cantrip/calix'].profile.favoriteSpells.length === 2, 'favoris : repli sur entrée sans savedAt');
  console.log(errors.length ? 'ERREURS: ' + errors.join(' | ') : 'aucune erreur de page');
  console.log(fails ? fails + ' ECHEC(S)' : 'TOUT OK');
  await adm.screenshot({ path: '/tmp/claude-0/s/940887126704/scratchpad/shots/admin-sac.png', fullPage: true });
  await browser.close();
})();
