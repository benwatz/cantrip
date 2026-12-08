// Ordre des sections du grimoire : niveaux croissants puis Classe, quelle que soit la source.
const { chromium } = require('playwright');
const STUB = require('fs').readFileSync(__dirname + '/admin-inventory.test.js', 'utf8').match(/const STUB = `([\s\S]*?)`;/)[1];
const sec = (level, tag, name) => ({ title: tag, levelTag: tag, level, spells: [{ name, type: 'ACTION', range: '18m', desc: 'd', note: 'n' }] });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Firebase : Classe AVANT Niv. 5 (ordre réel constaté)
  const db = { 'cantrip/calix': { profile: { hp: { current: 5, max: 20, temp: 0 }, spellLevels: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => ({ level: l, enabled: l <= 5, max: l <= 5 ? 2 : 0, used: l <= 5 ? [false, false] : [] })) }, grimoire: { sections: [sec(0, 'Niv. 0', 'S0'), sec(1, 'Niv. 1', 'S1'), sec(4, 'Niv. 4', 'S4'), sec('classe', 'Classe', 'SC'), sec(5, 'Niv. 5', 'S5')] }, savedAt: 1000, savedFrom: 'admin' } };
  await ctx.exposeFunction('__dbGet', async p => (p in db ? JSON.parse(JSON.stringify(db[p])) : null));
  await ctx.exposeFunction('__dbSet', async (p, v) => { if (v === null) delete db[p]; else db[p] = v; });
  await ctx.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await ctx.route(/firebase-(auth|database)-compat\.js|cdn\.tailwindcss\.com|fonts\.googleapis|fonts\.gstatic|api\.github\.com/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const errors = []; let fails = 0;
  const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  const app = await ctx.newPage(); app.on('pageerror', e => errors.push('app: ' + e.message));
  await app.goto('file:///home/user/cantrip/index.html'); await app.waitForTimeout(600);
  await app.click('[data-view="settings"]'); await app.click('[data-action="nav"][data-view="settings-load-character"]');
  await app.click('[data-action="fb-load-character"]'); await app.click('[data-action="confirm-fb-action"]'); await app.waitForTimeout(400);
  await app.click('[data-view="grimoire"]'); await app.click('text=Tous'); await app.waitForTimeout(200);
  const txt = await app.textContent('[data-scroll-root]');
  const pos = n => txt.indexOf(n);
  ok(pos('S4') > -1 && pos('S5') > -1 && pos('SC') > -1, 'mode Tous : les sorts S4, S5 et SC sont affichés');
  ok(pos('S0') < pos('S1') && pos('S1') < pos('S4') && pos('S4') < pos('S5') && pos('S5') < pos('SC'), 'mode Tous : ordre 0, 1, 4, 5 puis Classe');
  const stored = await app.evaluate(() => { const st = JSON.parse(localStorage.getItem('jdr_character_tracker_state')); return st.characters.calix.grimoire.sections.map(s => s.level); });
  ok(JSON.stringify(stored) === JSON.stringify([0, 1, 4, 5, 'classe']), 'copie locale triée après Charger : ' + JSON.stringify(stored));

  // Admin : ajouter un niveau après Classe -> tableau envoyé trié
  const adm = await ctx.newPage(); adm.on('pageerror', e => errors.push('admin: ' + e.message)); adm.on('dialog', d => d.accept());
  await adm.setViewportSize({ width: 900, height: 1400 });
  await adm.goto('file:///home/user/cantrip/cantrip-admin.html'); await adm.waitForTimeout(800);
  await adm.click('#btnFbLoad'); await adm.waitForTimeout(400);
  const order = () => adm.evaluate(() => JSON.parse(localStorage.getItem('cantrip_admin_grimoire_v1')).calix.map(s => s.level));
  ok(JSON.stringify(await order()) === JSON.stringify([0, 1, 4, 5, 'classe']), 'admin : Charger trie les sections ' + JSON.stringify(await order()));
  await adm.click('#btnAddLevel'); await adm.selectOption('#lv_level', '3'); await adm.click('#btnAddLevelConfirm'); await adm.waitForTimeout(200);
  ok(JSON.stringify(await order()) === JSON.stringify([0, 1, 3, 4, 5, 'classe']), 'admin : niveau ajouté inséré à sa place ' + JSON.stringify(await order()));
  await adm.click('#btnCloseLevelModal');
  await adm.click('#btnFbSave'); await adm.waitForTimeout(400);
  ok(JSON.stringify(db['cantrip/calix'].grimoire.sections.map(s => s.level)) === JSON.stringify([0, 1, 3, 4, 5, 'classe']), 'admin : Firebase reçoit les sections triées');
  console.log(errors.length ? 'ERREURS: ' + errors.join(' | ') : 'aucune erreur de page');
  console.log(fails ? fails + ' ECHEC(S)' : 'TOUT OK');
  await browser.close();
})();
