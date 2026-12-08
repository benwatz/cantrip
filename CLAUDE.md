# Cantrip — Suivi de Personnage JDR

PWA de suivi de personnage JDR (PV, emplacements de sorts, ressource de classe, fiche
Personnage/Skills, Grimoire, Sac/inventaire) construite en juillet 2026. Le propriétaire travaille alternativement
sur deux PC (fixe et portable) : ce fichier sert de mémoire portable entre les deux, en
complément du dépôt Git qui est la seule source de vérité partagée entre les machines.

## Stack technique

- Fichier unique `index.html` : HTML/CSS/JS vanilla, **pas de framework, pas de build step**.
- Tailwind CSS via CDN (`<script src="https://cdn.tailwindcss.com">`) — utilisé de façon
  marginale, la majorité du style est en `style=""` inline directement dans les templates JS.
- Police Cinzel (Google Fonts) via `class="font-cinzel"`.
- Persistance : `localStorage`, clé `jdr_character_tracker_state` (conservée telle quelle après
  le renommage de l'app en Cantrip, pour ne pas perdre les sauvegardes existantes). Pas de
  backend.
- PWA : `manifest.json` + `icon.svg` + `sw.js` (service worker, stratégie réseau d'abord avec
  fallback cache — voir section Service Worker ci-dessous).
- Portraits des personnages : `characters/calix.jpg` + `characters/deneor.png`, fichiers statiques
  (pas de base64 inline) référencés depuis `state.characters.*.portrait` — voir section
  Personnages ci-dessous.

## Structure du code (`index.html`)

Application à état unique en IIFE (`(function () { 'use strict'; ... })()`), rendu par
réécriture complète de `innerHTML` à chaque changement (pas de diffing, pas de framework).

- `state` : données persistées (profils de personnage). Sauvegardé via `saveState()` à chaque
  mutation.
- `ui` : état éphémère non persisté (page active, champs en cours d'édition, recherche...).
  Voir `ui.view` pour la page courante.
- `render()` : dispatch vers `renderTracker()` / `renderStats()` / `renderGrimoire()` /
  `renderSettings()` (menu Paramètres) / `renderSettingsCharacter()` /
  `renderSettingsLoadCharacter()` / `renderSettingsCodex()` selon `ui.view`, puis ajoute
  `renderBottomNav()`. Chaque page occupe toute la hauteur disponible (`height:100%`, pas de
  scroll de la page globale — seuls les conteneurs `[data-scroll-root]` scrollent en interne).
- `bindEvents()` : re-attache tous les event listeners après chaque re-render (délégation via
  `data-action` sur les éléments cliquables).

### Pages (barre de navigation basse, 5 onglets : Suivi, Personnage, Grimoire, Sac, Paramètres)

1. **Tracker** (page par défaut) — portrait du personnage actif (`state.characters[activeCharacterId]
   .portrait`, cercle 38px) à gauche du nom, puis PV (bloc fusionné avec bouclier temporaire,
   boutons −/+ de part et d'autre). Le reste de la page est **entièrement inclus dans la zone
   scrollable** `[data-scroll-root]` plutôt que fixé en bas de l'écran (changement de juillet
   2026), dans cet ordre : bloc "Attaque" (armes uniquement, voir ci-dessous), bloc "Ressources"
   (un bloc de badges/compteur par ressource de classe configurée, voir Paramètres ci-dessous),
   bloc "Emplacements de sorts" (groupés par niveau en badges circulaires), la grille de 6 tuiles
   CA / Initiative / Déplacement / DD Sauv / Sorts / Dés de vie (`profile.combatStats: { ac,
   initiative, speed, spellSaveDc, spellAttackBonus, hitDice }`, juillet 2026 pour les 3 dernières
   — grille `grid-template-columns:repeat(3,1fr)` à 6 tuiles, la 2e rangée se forme par
   l'auto-wrap CSS plutôt qu'un second bloc dédié), puis en tout dernier le bouton "Repos" (ordre
   changé en juillet 2026 pour que Repos suive directement les tuiles de combat) — ce regroupement
   dans le scroll évite qu'ils occupent en permanence de la place à l'écran.
   Éditables directement ici en plus de Paramètres (juillet 2026) : tap sur une valeur d'une tuile
   (`data-action="edit-combat-stat"`) pour la remplacer par un champ texte (`ui.editingCombatStat`,
   même pattern clic-pour-éditer que le max de PV/bouclier temporaire — `combatStatInput`, focus +
   sélection auto, `blur`/Entrée valide et appelle `saveState()` directement, pas de brouillon
   différé contrairement à Paramétrer le Personnage). `ac`/`speed`/`spellSaveDc` sont non signés
   (0-99), `initiative`/`spellAttackBonus` sont signés (-99 à 99, `formatSigned()`), et `hitDice`
   est un champ texte libre (ex. "5d8", pas de calcul/plafond — même esprit que `damageDice` sur
   les attaques) : ces trois familles sont distinguées explicitement dans le handler `blur` de
   `combatStatInput` (Tracker) et dans le listener `data-action="combat-input"` (Paramétrer le
   Personnage), `hitDice` court-circuitant `toInt()`/`clamp()` pour stocker la valeur brute.
   **Blocs pliables/dépliables** (juillet 2026) : "Attaque", "Ressources" et "Emplacements de
   sorts" sont chacun une **carte unifiée** (`renderTrackerBlock()` — même gabarit visuel que le
   bloc Points de vie : `background:var(--bg-card)`, bordure, `border-radius:16px`, padding
   `14px 16px`) englobant l'en-tête et le contenu, plutôt qu'un en-tête nu au-dessus d'un contenu
   à part ; le contenu est simplement omis du rendu (pas de carte vide en dessous) quand le bloc
   est replié. L'en-tête (`renderTrackerBlockHeader()`) place un **bouton chevron** avant le
   libellé — 34×34, `border-radius:8px`, fond/bordure teintés `rgba(var(--border-tint),…)`, même
   gabarit que les boutons −/+ d'édition des compétences dans Paramétrer le Personnage — qui
   pivote de 90° selon l'état (`iconChevronRight(16)`), suivi du libellé agrandi à 14px/700 (au
   lieu de 12px/600 pour les autres labels de section). Togglé via `ui.trackerCollapsed.{attacks|
   resources|spellSlots}` (objet éphémère, un booléen indépendant par bloc, non persisté —
   redémarre entièrement déplié à chaque session), `data-action="toggle-tracker-block"` /
   `data-block` portant la clé. `iconChevronRight()` prend un paramètre `size` optionnel (défaut
   18, comme `iconArrowLeft()`) pour que le SVG rendu corresponde exactement à la taille du
   conteneur qui l'accueille — un mismatch (SVG 18px dans un conteneur 14px) désalignait
   visuellement le chevron par rapport au texte (bug corrigé juillet 2026). Le bloc PV n'a
   volontairement pas été touché par ce traitement (déjà une carte à part entière, non pliable).
   **Bloc Attaque** (`profile.attacks`, tableau 0..n d'objets `{ id, name, melee, rangeMeters,
   attackBonus, damageDice, damageBonus, damageType }`, lecture seule ici — édité dans
   Paramétrer le Personnage) — masqué entièrement si `attacks` est vide (comme les ressources de
   classe). Une ligne compacte par arme (`renderAttackRow()`) : icône épée (`iconSword()`) si
   `melee`, sinon icône arc (`iconBow()`) suivie de la portée entre parenthèses si
   `rangeMeters > 0` ; puis un réticule (`ICON_TARGET`) juste avant le bonus au toucher
   (`attackBonus`, signé, coloré `--accent-blue-text`) ; à droite, les dégâts (`damageDice` +
   `damageBonus` s'il est non nul) et le type (`damageType`), séparés par un point médian,
   tronqués en ellipsis CSS si trop longs plutôt que d'être abrégés en JS. Uniquement des armes :
   pas de notion de sort dans ce bloc (choix explicite — voir Décisions de conception).
   **Rangées de badges** (emplacements de sorts par niveau, ressources de classe de type
   `badges`) : chaque badge est une pastille ronde de 27px (`2px` de bordure ; brièvement doublée à
   40px/3px en août 2026 pour rester facile à toucher, puis rabaissée de 33% après un premier
   retour utilisateur — les emplacements de sorts et les ressources de classe partagent désormais
   la même taille, quel que soit le nombre d'emplacements, ce qui a supprimé l'ancien cas
   particulier `dotSize = crTotal < 3 ? 40 : 20`), séparées par un `gap` de 6px (également réduit
   depuis 8px pour que 4 badges tiennent toujours sur une ligne sans scroll, cas courant côté
   emplacements de sorts comme côté ressources).
   À partir de 3 emplacements, chaque rangée est encadrée par un bouton `−` à gauche et un bouton
   `+` à droite (juillet 2026 ; 44×44, `border-radius:10px`, même
   esprit que le gabarit des boutons −/+ des compétences dans Paramétrer le Personnage mais
   agrandi), en `flex:none` de part et d'autre d'un conteneur `.hscroll` centré
   (`justify-content:safe center`, `flex:1`) qui contient les badges. Les deux boutons sont donc
   toujours à la même position horizontale (bord de la carte) quel que soit le nombre de badges ou
   la largeur du libellé de niveau/ressource au-dessus. Pour les ressources de classe de type
   `badges`, ces boutons ne sont affichés qu'à partir de 3 emplacements (`cr.used.length >= 3` — en
   dessous, le tap direct sur l'unique/les deux badges suffit et les boutons prendraient plus de
   place que la ressource elle-même) ; en dessous de 3, seule la rangée de badges centrée
   (`justify-content:safe center`, sans les boutons) est affichée. `safe center` (plutôt qu'un
   simple `center`) évite un piège CSS classique : dès que les badges dépassent la largeur
   disponible (typiquement 4 emplacements ou plus sur un écran étroit), un `justify-content:center`
   nu centre quand même le contenu qui déborde et rend le premier/dernier badge à moitié coupé et
   hors d'atteinte du scroll ; `safe center` retombe sur un alignement au début dès qu'il y a
   débordement, ce qui garde tous les badges pleinement visibles et atteignables (bug corrigé août
   2026, provoqué par le doublement de taille d'alors). Consommation/restauration de droite à
   gauche (juillet 2026, sens inversé une fois après un premier retour utilisateur) : `−`
   (`data-action="spell-slot-dec"` / `"class-badge-dec"`) consomme le badge disponible le plus à
   droite (`used.lastIndexOf(false)`) ; `+` (`data-action="spell-slot-inc"` / `"class-badge-inc"`)
   restaure le badge utilisé le plus à gauche (`used.indexOf(true)`, c'est-à-dire le dernier
   consommé puisque la consommation part de la droite) ; sans effet si tous les badges sont déjà
   dans l'état ciblé. Le tap
   direct sur un badge (`data-action="toggle-spell"`/`"toggle-class"`) continue de fonctionner en
   parallèle pour (dé)cocher un emplacement précis, y compris pour les ressources à 1 ou 2
   emplacements qui n'ont pas d'autre moyen d'interaction. Les ressources de type `counter` ne sont
   pas concernées par ces boutons dédiés (leurs boutons −/+ existants, `counter-dec`/`counter-inc`,
   34×34, jouent déjà ce rôle, quel que soit `max`), mais le groupe entier (`−`/valeur/`+`) est lui
   aussi centré horizontalement dans la carte (`justify-content:center`, juillet 2026) plutôt
   qu'aligné à gauche, pour rester visuellement cohérent avec les rangées de badges.
   Le libellé de niveau abrège "Niveau N" en **"Niv.N"** (août 2026, plus court) dans une colonne de
   28px de large à gauche de la rangée, avec le compteur "x/x" dans une colonne de 34px à droite
   (assez pour "12/12", le max clampé des emplacements de sorts). Les mêmes deux largeurs (28px puis
   34px) sont reproduites en marges vides sur la rangée de badges des ressources de classe (à partir
   de 3 emplacements) exprès pour que les pastilles des deux blocs restent parfaitement alignées
   verticalement d'une carte à l'autre malgré leurs contenus différents (libellé texte à gauche pour
   les sorts, rien pour les ressources qui ont leur propre libellé centré au-dessus) — capture
   utilisateur à l'appui montrant le désalignement avant ce correctif.
   Deux marqueurs toggle (`profile.concentration`, `profile.inspiration`, booléens indépendants)
   alignés à droite sur la ligne du nom du personnage, dans l'ordre inspiration puis
   concentration : point d'inspiration (icône dé à 20 faces `ICON_D20`, constante SVG plutôt que
   fonction — remplace en août 2026 d'abord l'étoile d'origine, puis un premier essai dessiné à la
   main jugé peu convaincant par l'utilisateur, au profit de l'icône officielle "Dice Twenty Faces
   Twenty" de Delapouite sur [game-icons.net](https://game-icons.net/) (CC BY 3.0, voir
   `README.md`) ; un seul `<path fill="currentColor">` dont les facettes et les chiffres du dé sont
   des trous (contours internes de sens opposé dans le path), donc pas de variante filled/outline
   séparée comme `iconStar` — la couleur du bouton parent, déjà togglée gold/dim selon
   `p.inspiration`, suffit à distinguer les deux états, exactement comme `ICON_CONCENTRATION`) et
   concentration (icône smiley aux sourcils froncés `ICON_CONCENTRATION`, glow
   violet animé via la classe `concentration-active` / `@keyframes concentration-pulse`).
   Concentration active déclenche deux effets supplémentaires sur le bloc PV : un liseret violet
   avec traînée tourne en continu autour du bloc (`hp-concentration-ring`, angle animé via une
   custom property `--hp-ring-angle` déclarée en `@property` — ne jamais faire un
   `transform:rotate()` direct sur la boîte elle-même : le bloc PV est un rectangle large et non
   carré, une rotation physique fait sortir le liseret du cadre) ; et si le joueur retire des PV
   (`data-action="damage"`) pendant que la concentration est active, un toast violet ("Vous êtes
   concentré(e) et venez de subir des dégâts, pensez au jet de sauvegarde !") glisse depuis le haut de
   l'écran (recouvrement léger du bloc PV accepté), reste 10s puis repart, fermable via une croix,
   avec un cooldown de 30s entre deux déclenchements (`maybeShowConcentrationToast()` /
   `ui.concentrationToast`, juillet 2026).
   Pas de swipe entre Suivi et Personnage : un swipe horizontal (`pointerdown`/`pointermove`/
   `pointerup` sur `#app`) a existé un temps mais a été retiré (2026-07-13) après plusieurs
   itérations infructueuses — le geste était systématiquement happé par le scroll natif dès qu'il
   démarrait dans une zone verticalement scrollable (`[data-scroll-root]`), même avec
   `touch-action:pan-y` et un `preventDefault()` sur `pointermove`. Navigation entre ces deux
   pages uniquement via la barre de navigation basse. Les rangées horizontales `.hscroll`
   (badges d'emplacements de sorts, de ressources de classe) sont en `touch-action:pan-x pan-y`
   (pas `pan-x` seul) pour ne pas bloquer le scroll vertical dès qu'un doigt démarre dessus ; sur
   pointeur tactile (`@media (pointer:coarse)`), elles passent même en habillage
   (`flex-wrap:wrap`) plutôt qu'en scroll horizontal, pour supprimer entièrement ce second axe de
   scroll imbriqué (bug corrigé juillet 2026 : le scroll vertical du Tracker ne captait pas
   toujours le doigt de l'utilisateur — l'arbitrage de geste entre deux scrolls imbriqués n'est
   pas fiable à 100% même avec `touch-action` bien réglé).
2. **Personnage** (onglet nav, anciennement "Stats" ; le code interne — `renderStats()`,
   `ui.statsSearch`, `view: 'stats'` — garde le nom `stats`) — caractéristiques (6) et
   compétences (18, D&D 5e, noms français) en lecture seule, avec champ de recherche filtrant
   la liste en direct et la triant par pertinence (`skillMatchRank()` : correspondance exacte,
   puis début de nom, puis contient — ex. taper "H" affiche Histoire avant Athlétisme, corrigé
   juillet 2026). Les valeurs sont saisies manuellement dans Paramètres (l'app ne calcule
   aucun modificateur). Accessible uniquement via la barre de navigation basse, comme le Tracker.
   Le focus du champ de recherche masque volontairement le bloc "Caractéristiques"
   (`#statsAbilitiesBlock`, `style.display = 'none'`) pour laisser plus de place à la liste de
   compétences (et au clavier virtuel sur mobile) ; une croix (`#statsResetBtn`, en haut à droite,
   `iconClose()`) apparaît en même temps pour remettre la page à zéro
   (`data-action="reset-stats-view"` : vide `ui.statsSearch` et appelle `.blur()` sur le champ).
   Les deux sont pilotés directement par des listeners `focus`/`blur` sur `#statsSearchInput` qui
   togglent leur style **sans appeler `render()`** — un `render()` y recréerait l'input et le
   refocaliserait, ce qui redéclencherait `focus` en boucle (même pattern que
   `#grimoireSearchInput`, voir section Grimoire ci-dessous).
3. **Grimoire** (`renderGrimoire()`) — affiche les capacités du personnage (sorts par niveau +
   capacités de classe et dons), regroupées par section avec badge de type d'action coloré
   (Action/Bonus/Réaction/Rituel/Passif...), niveau, portée/durée et note d'usage en italique.
   **Firebase fait foi (décembre 2026)** : plus aucun grimoire codé en dur (`SPELLBOOK`/
   `DENEOR_SPELLBOOK` supprimés, ainsi que `SEED_CALIX`/`SEED_DENEOR` côté admin). Le contenu vient de
   `state.characters[id].grimoire`, rapatrié par "Charger ce personnage" ou édité en jeu (voir
   `characterGrimoire(charId)` : renvoie ce grimoire s'il existe, sinon un grimoire vide
   `{ sections: [] }`). Tant qu'il est vide, la page affiche « Aucun grimoire sur cet appareil.
   ... Charger ce personnage ». Avant ce changement, une installation neuve ou jamais chargée
   retombait sur le contenu du code ; ce n'est plus le cas. `activeSpellbook()` = `characterGrimoire(state
   .activeCharacterId)`. Édition possible depuis Paramètres → "Gérer le Grimoire" (voir section
   Paramètres ci-dessous) ; voir `specifications_jdr_mobile_v2.md` section 7.3 pour la spec
   d'origine (obsolète sur plusieurs points depuis, notamment la préparation de sorts, voir
   Historique en fin de section).
   Calix et Deneor affichent tous les deux l'intégralité de leur grimoire en lecture seule, de la
   même façon (aucune spécificité par personnage niveau navigation) : la seule façon de mettre un
   sort en avant est le système de **favoris** (étoile par sort, propre à chaque personnage),
   décrit plus bas.
   Pas de titre "Grimoire" en tête de page (retiré en août 2026 pour remonter le champ de
   recherche tout en haut, gagner une ligne verticale) — contrairement à la plupart des autres
   pages qui gardent leur titre `font-cinzel` en première position.
   **Barre de sélection** (`#grimoireChromeBlock`) sous le champ de recherche, à 5 zones : un
   bouton **"Tous"** (à gauche, collé au bord de la carte), une **flèche gauche** puis un
   **bouton central** affichant le niveau courant ("-" en mode Tous, "Niv.N" pour un niveau,
   "Classe", ou "Favoris" — police 13px) et une **flèche droite** (au centre,
   `data-action="grimoire-step" data-delta="-1"/"1"`), puis un bouton **étoile "Favoris"** (à
   droite, collé au bord de la carte). Boutons à 58×58 (agrandis de 44×44 en août 2026), bouton
   central en `flex:1` pour occuper tout l'espace restant entre les deux flèches. Les flèches
   réutilisent `iconArrowLeft()` — la droite via `transform:scaleX(-1)` sur son conteneur, même
   technique que les flèches du carrousel "Gestion des personnages".
   **Rappel de concentration** (août 2026) : le Grimoire est la seule page hors Tracker où l'état
   `profile().concentration` reste visible. Quand il est vrai, la rangée à 5 zones est emballée dans
   une carte (`background:var(--bg-card)`, bordure, `border-radius:16px`, `padding:8px`) cerclée du
   liseret violet rotatif `hp-concentration-ring` — la **même classe que le bloc PV**, réutilisable
   telle quelle car son `::before` (`inset:-3px`, `border-radius:19px`) est déjà calibré pour une
   carte en `border-radius:16px`. Carte + liseret n'apparaissent **que** si la concentration est
   active (pas de restylage permanent du chrome ; pas de reflow en usage puisqu'on ne peut pas
   basculer la concentration depuis cette page). `updateGrimoireFocusUI` masquant tout
   `#grimoireChromeBlock` au focus de la recherche, le champ `#grimoireSearchInput` prend le relais
   pendant ce temps via la classe `concentration-active` (pulse `box-shadow` violet, ajoutée au
   rendu quand `concentrating`) ; le liseret revient sur la carte au blur. Aucun CSS ni modif de
   `updateGrimoireFocusUI` nécessaires — tout est dans le markup de `renderGrimoire()` (variable
   locale `concentrating`).
   **Ordre des sections** (décembre 2026) : niveaux numériques croissants puis "Classe" en dernier,
   quel que soit l'ordre du tableau reçu. Un niveau ajouté après coup depuis l'outil admin (Niv. 5
   poussé après "Classe") apparaissait avant le niveau 5 en mode "Tous" parce que l'affichage suivait
   l'ordre du tableau. `sortGrimoireSections()` (tri stable, clé `sectionOrderKey()`) est appliqué
   à l'affichage (`renderGrimoire()`), dans `sanitizeGrimoire()` (donc au chargement de `state` et pour le
   brouillon de "Gérer le Grimoire") et à `performFbLoad()` ; côté admin `sortSectionsInPlace()` trie à
   l'ajout d'un niveau, au "Charger" et dans le payload de "Sauvegarder". Test :
   `tests/grimoire-order.test.js`.
   **Tous et Favoris bornent la chaîne de navigation** des flèches -/+ (août 2026) : la séquence
   complète est `['tous'].concat(grimoireTabs()).concat(['favoris'])` (`grimoireTabs()` renvoie
   les niveaux réels ascendants + `'classe'`). Depuis "Tous", la flèche droite mène au premier
   niveau (0 ou 1 selon si le personnage a des sorts mineurs), la flèche gauche est désactivée.
   Depuis "Favoris", la flèche gauche mène au dernier onglet ("Classe"), la flèche droite est
   désactivée. Un tap sur le bouton central (`data-action="toggle-grimoire-level-menu"`, état
   `ui.grimoireLevelMenuOpen`) ouvre une grille de sélection directe de tous les niveaux +
   "Classe" (cellules 46×46, avec un `margin-top:8px` pour ne pas coller à la barre au-dessus),
   qui se referme au choix d'une entrée. `ui.grimoireTab` accepte en plus des niveaux réels deux
   valeurs propres à cette page, `'tous'` et `'favoris'` (jamais renvoyées par `grimoireTabs()`,
   qui reste la seule source pour le cycle -/+ et le menu déroulant).
   **Recherche** (`#grimoireSearchInput`, `ui.grimoireSearch`, placeholder "Rechercher") : même
   pattern d'interaction que `#statsSearchInput` sur la page Personnage — filtre en direct sur le
   nom du sort (pas la description), tri par pertinence (exact, préfixe, contient), présélection
   du contenu exclue au focus (c'est un filtre, pas une valeur à remplacer). Le focus masque
   `#grimoireChromeBlock` et affiche une croix de réinitialisation (`#grimoireResetBtn`,
   `data-action="reset-grimoire-search"`), pilotés directement en JS sans `render()` (même raison
   qu'ailleurs : un `render()` re-focaliserait l'input, ce qui redéclencherait `focus` en boucle).
   Un filet de sécurité identique à celui de Personnage existe aussi dans le listener
   `visualViewport.resize` pour les claviers Android qui se ferment sans déclencher de `blur`.
   Tant qu'une recherche est active, elle ignore le mode courant (niveau/Tous/Favoris) et affiche
   les résultats de **tout** le grimoire, groupés par section comme d'habitude (la puce de niveau
   déjà affichée sur chaque ligne de sort suffit à resituer chaque résultat). Revenir en arrière
   (croix ou `blur` avec champ vide) réaffiche exactement le mode/niveau qui était sélectionné
   avant la recherche.
   **Favoris** : étoile cliquable au début de chaque ligne de sort
   (`data-action="toggle-favorite-spell"`), toggle instantané (pas de brouillon/validation)
   persisté dans `profile().favoriteSpells` (tableau de noms, migré par `sanitizeProfile()`,
   propre à chaque personnage). Le clic sur l'étoile appelle `e.stopPropagation()` pour ne pas
   aussi déclencher l'ouverture de la popup de détail (ligne et étoile portent chacune leur propre
   `data-action`, donc chacune son propre listener de clic). Le mode "Favoris" les affiche tous
   niveaux confondus ; aucun sort favori affiche un message dédié plutôt que "Aucun sort à ce
   niveau". Le profil par défaut de Deneor a des favoris pré-remplis (migrés depuis l'ancienne
   liste de sorts préparés lors du retrait de ce système, voir Historique).
   **Popup de détail d'un sort** : tap sur une ligne de sort (hors étoile,
   `data-action="open-spell-detail"`) pour ouvrir une popup plein contenu (nom complet, niveau,
   type, portée, description et note, sans troncature ni ellipsis — utile car le nom du sort dans
   la ligne est tronqué en ellipsis CSS s'il est trop long). `findSpellDetail()` recherche le
   sort par nom dans tout `characterGrimoire(state.activeCharacterId)` (toutes sections
   confondues) plutôt que de sérialiser ses infos dans des attributs `data-*`. Même principe
   d'animation enter/leave que le portrait agrandi du Codex (`ui.spellDetail = { spell, levelTag,
   leaving }` / `ui.spellDetailEnterPending`, classes CSS
   `spell-detail-backdrop/card-enter/leave`, `startLeavingSpellDetail()` avec un `setTimeout` dont
   la durée matche l'animation de sortie avant de vider l'état). Fermeture au tap sur le fond ou
   sur la croix (les deux déclenchent `close-spell-detail` puisque tout le contenu de la popup
   bubble jusqu'au fond, aucun `stopPropagation` — même comportement que la prévisualisation du
   Codex).

   **Historique (code retiré, pas seulement désactivé)** — deux évolutions majeures ont disparu
   du Grimoire en août 2026 :
   - Une **navigation par onglets de niveau en filtres combinables** (plusieurs niveaux affichés
     empilés à la fois, avec des chips de filtre par type Action/Bonus/Réaction) a précédé la
     barre à 5 zones actuelle, jugée plus lisible. Gardée un temps intacte-mais-jamais-appelée
     (`renderGrimoireV1()`) comme filet de rollback, elle a fini par diverger de la version
     courante (pas de recherche, pas de favoris) au point de ne plus être un filet de sécurité
     valable, et a été supprimée pour de bon.
   - Un **système de préparation de sorts quotidienne** existait pour Deneor (Paladin) :
     `profile().preparedSpells`, une page dédiée de sélection, un bouton flottant sur le Grimoire
     et une option dans la modale Repos ("Se reposer et préparer des sorts"). Retiré au profit du
     système de favoris ci-dessus — Deneor voit désormais tout son grimoire comme Calix, sans
     restriction de visibilité par sort. Le champ `preparedSpells` avait survécu plus longtemps
     dans `cantrip-admin.html` (profils de seed, `sanitizeAdminProfile()`, un champ texte "Sorts
     préparés" dans le panneau Personnage, `deriveFullProfile()`) sans plus aucun usage réel côté
     app — retiré de l'outil admin à son tour (2026-08-08) pour que le champ disparaisse
     entièrement du projet plutôt que de traîner comme donnée morte.

4. **Sac** (`renderInventory()`, `view: 'inventory'`, ajouté décembre 2026 après validation de
   maquettes avec l'utilisateur ; icône `iconBag()`, 4e onglet entre Grimoire et Paramètres) —
   inventaire du personnage actif, `profile().inventory` : tableau d'objets `{ id, name, desc, qty,
   category }` (`id` via `generateId()`, `qty` 0..`INVENTORY_MAX_QTY` = 9999, `name` obligatoire
   80 caractères max, `desc` facultative 500 max). Faisant partie du profil, l'inventaire suit
   sans code dédié la sauvegarde locale, l'instantané `savedProfile` de chaque personnage et la
   synchro Firebase (`performFbSave()` clone `profile()` entier). `sanitizeProfile()` crée un
   tableau vide pour toute sauvegarde antérieure (et pour une entrée Firebase dont le tableau était
   vide, RTDB ne stockant pas les tableaux vides) et range toute catégorie inconnue dans "Divers".
   - **Catégories fixes** (`INVENTORY_CATEGORIES`, choix validé par l'utilisateur) : Équipement,
     Consommables, Trésors, Divers, dans cet ordre. Une carte repliable par catégorie non vide
     (même gabarit chevron 34×34 que le Tracker, `ui.inventoryCollapsed[key]`, éphémère,
     `data-action="toggle-inventory-category"`), compteur d'objets à droite ; les catégories
     vides ne sont pas affichées.
   - **Ligne d'objet** (`renderInventoryRow()`) : titre, puis **description en italique et plus
     petite juste en dessous** (12px, `--text-note`, tronquée à 2 lignes via `-webkit-line-clamp`,
     demande explicite de l'utilisateur), puis boutons −/+ 34×34 de part et d'autre de la quantité
     (`inventory-dec`/`inventory-inc`, `saveState()` immédiat, pas de brouillon). Un objet à
     quantité 0 **reste dans la liste** (grisé, opacité 0.5) — choix validé par l'utilisateur, pas
     de suppression automatique.
   - **Badge Or** (`#inventoryGoldBadge`, `data-action="open-gold-modal"`, même modale et même
     `profile().gold` qu'avant) : **déplacé** depuis la page Personnage (où il n'existe plus) en
     haut à droite du Sac, à la demande de l'utilisateur.
   - **Recherche** (`#inventorySearchInput`, `ui.inventorySearch`) : même pattern que Personnage/
     Grimoire (focus/blur sans `render()`, refocalisation via `focusedSearchId`, exclue de la
     présélection `focusin`, filet de sécurité `visualViewport`). Recherche dans le titre puis dans
     la description (`inventoryMatchRank()` : exact > préfixe > titre contient > description
     contient), toutes catégories confondues, en liste plate avec une étiquette de catégorie par
     ligne. Au focus, le badge Or et le bouton "+ Ajouter un objet" sont masqués et la croix
     `#inventoryResetBtn` apparaît. La croix reçoit un `preventDefault()` sur `pointerdown` : sans
     lui, l'appui retire le focus du champ avant le clic, la croix repasse en `pointer-events:none`
     et le clic se perd (constaté en test automatisé ; même correctif appliqué à `#statsResetBtn`
     de la page Personnage et à `#grimoireResetBtn` du Grimoire, décembre 2026). Ne jamais remettre
     `#inventoryAddBtn.style.display` à `''` : ça efface le `display:flex` inline et décentre le
     libellé — utiliser `'flex'`.
   - **Bouton "+ Ajouter un objet"** (`#inventoryAddBtn`, en bas de page hors scroll) : style
     plein (`--border-strong`/`--ink-bright`, même rendu que le bouton "Ajouter" de l'écran
     d'ajout), à la demande de l'utilisateur — contrairement aux boutons "+ Ajouter ..." en
     pointillés de Paramètres.
   - **Ajouter/Modifier = écran plein, pas une popup** (`renderInventoryEditScreen()`, décembre
     2026 : la popup d'origine était trop petite une fois le clavier ouvert sur téléphone).
     `render()` affiche cet écran à la place de `renderPage()` et **masque la barre de navigation**
     tant que `ui.view === 'inventory' && ui.inventoryEdit` ; flèche retour et "Annuler" abandonnent
     sans enregistrer. `ui.inventoryEdit = { id|null, name, desc, qty, category, error,
     focusPending }` — titre, description qui occupe la hauteur restante (min. 130px), quantité
     −/+, catégorie en chips ; Entrée dans le titre valide, titre vide refusé par
     `confirmInventoryEdit()`. **Titre et description ne sont pas des `<input>`/`<textarea>` mais
     des `<div>` `contenteditable="plaintext-only"`** (repli sur `"true"` + collage forcé en texte
     brut si non supporté), `role="textbox"`, classe `.inv-editable` (placeholder CSS via
     `:empty::before` + `data-placeholder`) — pour échapper à la barre de remplissage automatique
     de Chrome Android, que `autocomplete="off"` ne supprimait pas (voir section Clavier virtuel).
     `bindInventoryEditable()` (dans `bindEvents()`) lit `innerText`, borne la longueur à la main
     (80/500, pas de `maxlength` hors `<input>`), convertit les sauts de ligne du titre en espaces
     et vide la zone quand le texte l'est (Chrome y laisse un `<br>` qui masquerait le
     placeholder) — ôter le `\n` final **avant** la conversion en espaces, sinon la zone n'est
     jamais vue vide (bug corrigé).
     Boutons Annuler/Ajouter (ou Valider) en `flex:none` sous la zone de scroll, donc au-dessus du
     clavier grâce au recalage `visualViewport`.
   - **Popups** (gabarit commun `renderInventoryOverlay()`, fond sombre + carte 340px max, pas de
     fermeture au tap sur le fond) : **Détail** (`renderInventoryDetailModal()`, tap sur la ligne,
     `ui.inventoryDetail = { id }` — description complète, quantité −/+, Supprimer/Modifier) ;
     **Suppression** (`renderInventoryDeleteModal()`, confirmation obligatoire, `z-index:110`
     au-dessus du détail).
   - Pas de lien automatique avec le bloc Attaque (`profile.attacks`), ni de poids/encombrement,
     d'objets équipés/harmonisés ou d'objets à charges : écartés de cette première version, pistes
     possibles listées en fin de fichier.

5. **Paramètres** — `renderSettings()` affiche un menu de quatre boutons (`data-action="nav"`,
   réutilise le pattern générique de navigation) qui renvoient chacun vers une sous-page dédiée :
   "Paramétrer les statistiques", "Gérer le Grimoire", "Gestion des personnages", "Codex". Chaque
   sous-page a son propre `view` (`settings-character` / `settings-grimoire` /
   `settings-load-character` / `settings-codex`) et affiche en haut un bouton retour
   (`renderSettingsHeader()`) qui repositionne `ui.view =
   'settings'` (retour au menu, pas au Tracker). Dans la barre de navigation basse, l'onglet
   Paramètres reste en surbrillance tant que `ui.view` commence par `"settings"` (menu ou
   n'importe quelle sous-page). Le deuxième bouton du menu, "Gestion des personnages" (libellé ;
   la vue interne garde le nom `settings-load-character`), renvoie directement à
   `renderSettingsLoadCharacter()` (voir section Personnages ci-dessous) — il n'y a plus de niveau
   intermédiaire "Paramétrer l'application" depuis juillet 2026 (l'écran ne servait plus qu'à ça
   après le retrait de l'export/import JSON, voir plus bas).
   - **Paramétrer les statistiques** (`renderSettingsCharacter()`, libellé renommé depuis
     "Paramétrer le Personnage" en août 2026 — la vue interne garde le nom `settings-character`,
     tout comme les identifiants de code cités ci-dessous) — nom du personnage,
     CA/Initiative/Déplacement/DD Sauv/Bonus aux sorts/Dés de vie (`data-action="combat-input"`,
     Initiative et Bonus aux sorts signés via `formatSigned()`, CA/Déplacement/DD Sauv non signés,
     Dés de vie en texte libre, ex. "5d8"), liste d'attaques (voir ci-dessous), config des
     emplacements de sorts et des ressources de classe, saisie des caractéristiques/compétences.
     Contenu en flux continu, sans titres de sous-section, séparé par de simples `<hr>` légers
     (`SETTINGS_SEPARATOR`) entre les blocs.
     **Verrou d'édition** : la page démarre verrouillée (lecture seule, tous les champs `disabled`
     ou `pointer-events:none`, valeurs affichées = `profile()`) avec un bouton "Modifier" en bas
     (hors zone de scroll, `flex:none`). Le tap dessus
     (`data-action="start-edit-character"`) clone le profil actif dans
     `ui.settingsCharacterDraft` (`cloneDeep()`) et passe `ui.settingsCharacterEditing = true` :
     tous les champs se déverrouillent et éditent ce brouillon via
     `settingsCharacterProfile()` (= le brouillon si `ui.settingsCharacterEditing`, sinon
     `profile()`) — aucun `saveState()` n'est appelé pendant l'édition. Le bouton "Modifier" est
     remplacé par deux boutons fixes "Annuler"/"Valider" (même emplacement hors-scroll) :
     "Annuler" (`cancel-edit-character`) abandonne le brouillon sans y toucher ; "Valider"
     (`confirm-edit-character`) le passe dans `sanitizeProfile()` puis remplace
     `state.profiles[state.activeProfileIndex]` par ce brouillon et appelle `saveState()`. Sortir
     de la page en édition sans passer par l'un des deux (ex. flèche retour) déclenche le même
     abandon que "Annuler", via un filet de sécurité dans le cas générique `'nav'` de `onAction()`.
     Les emplacements de sorts s'activent dans l'ordre croissant : impossible d'activer un niveau
     si un niveau inférieur est désactivé (message d'erreur `ui.settingsLevelError`, pas
     d'auto-activation en cascade). Désactiver un niveau qui a des niveaux supérieurs actifs ouvre
     une dialog de confirmation (`ui.disableLevelDialog`) car ces niveaux supérieurs seront
     désactivés en cascade ; désactiver le niveau actif le plus haut ne demande pas de
     confirmation.
     **Ressource(s) de classe** : `profile.classResources` est un tableau (0..n éléments, pas de
     limite) d'objets `{ id, label, max, type, used[], current? }` — chacun avec son propre
     libellé et son propre nombre d'emplacements, éditables en ligne
     (`data-action="class-resource-label"` / `"class-resource-max"`). Deux types (`cr.type`,
     `makeClassResource(label, max, type)`) :
     - `'badges'` (défaut, historique) — une rangée de badges à cocher (`used[]`), comme les
       emplacements de sorts.
     - `'counter'` — un compteur `current`/`max` avec boutons −/+ (`data-action="counter-dec"`/
       `"counter-inc"`), même principe que les PV mais en plus petit, sans rangée de badges
       (`used` reste `[]`). `current` est clampé à `[0, max]` à chaque changement (inc/dec, édition
       du max en Paramètres, migration `sanitizeProfile()`). Plafond de `max` différent selon le
       type : 20 pour `badges` (déjà beaucoup à afficher en rangée de cases), 99 pour `counter`
       (juste un nombre affiché, pas de limite d'affichage).
     Deux boutons "+ Ajouter une ressource" (`data-action="add-class-resource"`, type `badges`) et
     "+ Ajouter un compteur" (`data-action="add-class-counter"`, type `counter`), tous deux créés
     via `makeClassResource()`/`generateId()` ; un bouton de suppression par ligne
     (`data-action="remove-class-resource"`). Il n'y a plus de notion d'« activer » : une ressource
     existe dans le tableau ou n'existe pas. La modale Repos réinitialise chaque ressource selon son
     type (`used[]` à `false` pour `badges`, `current = max` pour `counter`) d'un coup (case
     "Restaurer les ressources de classe").
     **Attaque(s)** : `profile.attacks` est un tableau (0..n éléments) d'objets `{ id, name,
     melee, rangeMeters, attackBonus, damageDice, damageBonus, damageType }`, créés via
     `makeAttack()`/`generateId()`, réordonnables (`data-action="move-attack-up"`/`"-down"`,
     même pattern que les ressources de classe) et supprimables individuellement
     (`data-action="remove-attack"`). Chaque ligne est une petite carte multi-champs (pas une
     simple ligne à un champ comme les ressources de classe, faute de place) : nom, toggle
     Mêlée/Distance (`data-action="toggle-attack-melee"`, pilote l'icône épée/arc du Tracker),
     portée en mètres (`rangeMeters`, champ désactivé tant que Mêlée est sélectionné — même
     pattern que les champs Max désactivés hors contexte), bonus au toucher signé
     (`attackBonus`), dégâts en deux champs (`damageDice` texte libre type "1d8" + `damageBonus`
     signé), et type de dégâts (`damageType`, texte libre). Un seul bouton "+ Ajouter une arme"
     (`data-action="add-attack"`). Volontairement **armes uniquement** : pas de notion de sort
     dans ce système (écarté explicitement lors de la conception, voir Décisions de conception) —
     ne pas réintroduire un axe "sort" sans en rediscuter avec l'utilisateur.
     `sanitizeProfile()` migre automatiquement l'ancien format mono-ressource
     (`profile.classResource: { enabled, label, max, used }`) vers `classResources` — appliqué à
     chaque chargement, aussi bien au profil actif (`state.profiles[]`) qu'aux instantanés
     `savedProfile` de chaque personnage (voir section Personnages ci-dessous).
   - **Gérer le Grimoire** (`renderSettingsGrimoire()`, deuxième bouton du menu Paramètres, ajouté
     en août 2026) — éditeur complet du grimoire du personnage actif (`state.characters[
     state.activeCharacterId].grimoire`), même pattern brouillon (`cloneDeep()`) +
     Modifier/Annuler/Valider que "Paramétrer les statistiques" (`ui.settingsGrimoireEditing` /
     `ui.settingsGrimoireDraft`, aucun `saveState()` avant "Valider"). Au premier tap sur
     "Modifier", le brouillon est initialisé depuis `characterGrimoire(state.activeCharacterId)`
     (grimoire chargé ou édité, vide sinon) — "Valider" écrit ce brouillon dans
     `state.characters[...].grimoire` (cohérent avec `characterGrimoire()`, voir section Grimoire
     plus haut). Structure
     éditée : liste de sections (`title`, `levelTag` — étiquette courte type "Niv. 1"/"Classe",
     `level` — 0-9 ou `'classe'`, sélecteur `<select>`) contenant chacune une liste de sorts
     (`name`, `type`, `range`, `desc`, `note`) ; sections et sorts réordonnables
     (`move-grimoire-section-up`/`-down`, `move-grimoire-spell-up`/`-down`, même pattern ▲/▼ que
     les ressources de classe et attaques de "Paramétrer les statistiques") et supprimables
     individuellement, adressés **par index** dans leurs tableaux respectifs (`data-section-index`
     / `data-spell-index`) plutôt que par `id` — pas d'`id` sur les sections/sorts, pour rester
     compatible avec le format déjà utilisé par `cantrip-admin.html` et par la synchro Firebase
     (nœud `cantrip`) qui n'en génèrent pas non plus. `sanitizeGrimoire()` normalise cette forme (au
     chargement de `state` comme pour le brouillon de cet éditeur). Chaque section peut être
     repliée/dépliée (`ui.settingsGrimoireCollapsed`, éphémère, non lié au pattern replié/déplié du
     Tracker) pour naviguer dans un grimoire à beaucoup de sorts sans scroller à l'infini ; le
     chevron reste cliquable même hors édition (lecture seule). Un filet de sécurité dans le cas
     générique `'nav'` de `onAction()` abandonne le brouillon en cours si on quitte la page sans
     passer par Annuler/Valider (même pattern que "Paramétrer les statistiques").
   - **Gestion des personnages** (`renderSettingsLoadCharacter()`, troisième bouton du menu
     Paramètres) — voir section Personnages ci-dessous. Pas de toggle de thème ici : le thème suit
     le personnage chargé, voir section Thèmes (Calix / Deneor) plus bas.
   - **Codex** (`renderSettingsCodex()`, quatrième bouton du menu Paramètres **si autorisé** —
     voir "Accès au Codex" ci-dessous, le bouton n'apparaît pas du tout dans `menuItems` sinon) —
     répertoire de PNJ (objets `{ id, prenom, nom, occupation, faction, lieu, portrait, ... }`,
     `id` généré côté Firebase) avec un champ de recherche live (`ui.codexSearch`) triant par
     pertinence sur prénom/nom/occupation/lieu (`codexMatchRank()`, même principe exact > préfixe >
     contient que Personnage et Grimoire). Chaque ligne (portrait rond, nom, occupation,
     faction/lieu) ouvre au tap une popup portrait agrandi (`ui.codexPreview`,
     `data-action="open-codex-preview"`), même principe d'animation enter/leave que la popup de
     détail de sort du Grimoire.
     **Contenu géré depuis l'outil admin, restreint par joueur** (migré depuis un tableau
     `CODEX_PNJ` codé en dur, 2026-08-08) : le contenu vit désormais dans le nœud Firebase `codex`
     (voir section Synchronisation cloud), édité via le panneau "Accès" de `cantrip-admin.html`
     (CRUD complet, voir section Outil admin) plutôt que dans le code de l'app. `ui.codexAccess`
     (`null` tant que non vérifié, puis `true`/`false`) et `ui.codexEntries` (`null` tant que non
     chargé) sont peuplés par `checkCodexAccess(user)`, appelée depuis
     `fbAuth.onAuthStateChanged(...)` (pas de bouton "se connecter" dédié : repose entièrement sur
     une session déjà persistée, ex. via "Gestion des personnages" — un joueur qui ne s'est jamais
     connecté ne verra jamais l'entrée "Codex", même approuvé) — tente une lecture de `codex`,
     interprète un succès comme un accès autorisé (les règles RTDB filtrent déjà par
     `codexAccess/{uid}`) et un `PERMISSION_DENIED` comme non autorisé, sans distinction fine côté
     client. `renderSettingsCodex()` affiche "Chargement…" tant que `ui.codexEntries` est `null`, et
     un message "Accès non autorisé" en filet de sécurité si `ui.codexAccess` n'est pas `true` (la
     page ne devrait normalement jamais être atteignable dans ce cas, l'entrée de menu étant déjà
     masquée).

   Un lien discret "Outil admin" (`data-action="open-admin"`, soulignage discret, sous la date de
   dernière mise à jour en bas du menu Paramètres — voir août 2026) ouvre `cantrip-admin.html` dans
   un nouvel onglet (`window.open(..., '_blank')`, chemin relatif : fonctionne aussi bien en local
   qu'une fois déployé). Un simple lien plutôt qu'une navigation interne car l'outil admin est une
   page HTML totalement indépendante (pas de `state` partagé, voir section Outil admin plus bas) —
   et lui-même protégé par son propre écran de connexion Google, donc ce lien reste sans risque à
   afficher à n'importe quel joueur ayant l'app ouverte.

   **Avertissement "Version obsolète du service worker"** (août 2026, `ui.swVersionCheck = {
   status: 'idle'|'checking'|'checked', outdated: bool }`) — encadré rouge affiché juste au-dessus
   du lien "Outil admin" quand le service worker qui contrôle réellement la page (voir section
   Service Worker plus bas) n'est pas celui du dernier déploiement, avec un bouton "Relancer l'app"
   (`data-action="reload-app"`). Déclenché par `checkServiceWorkerVersion()`, appelée au même
   moment que `fetchGithubDeployInfo()` (navigation vers `settings`, une seule fois par session tant
   que `ui.swVersionCheck.status === 'idle'`) : elle compare le `CACHE_NAME` extrait par regex d'un
   `fetch('sw.js?_=' + Date.now(), { cache: 'no-store' })` (donc forcément le fichier réellement
   servi à cet instant, jamais une copie mise en cache) à celui renvoyé par le service worker
   *actif* via un aller-retour `postMessage` (`getControllerSwVersion()` poste `{ type:
   'GET_VERSION' }` à `navigator.serviceWorker.controller`, `sw.js` répond `{ type: 'SW_VERSION',
   version: CACHE_NAME }` — voir le listener `message` de `sw.js`). Pas de réponse sous 2s (aucun
   service worker ne contrôle encore la page, ou un `sw.js` antérieur à ce système sans listener
   `message`) → traité comme "version inconnue", jamais comme "obsolète" (pas de faux positif au
   premier déploiement de cette fonctionnalité elle-même). "Relancer l'app"
   (`case 'reload-app'` dans `onAction()`) appelle `registration.update()` — qui force une
   revérification immédiate de `sw.js` au lieu d'attendre le prochain cycle périodique du
   navigateur — puis `window.location.reload()` inconditionnellement (même si `update()` échoue,
   ex. hors ligne) ; `sw.js` appelle déjà `self.skipWaiting()`/`self.clients.claim()` sans condition
   dans `install`/`activate` (voir section Service Worker), donc un service worker plus récent
   détecté par cet `update()` prend le contrôle sans attendre la fermeture de l'onglet.

## Personnages (Calix / Deneor + personnages créés dynamiquement)

`state.characters` est un objet `{ [id]: {...} }`, chaque entrée `{ id, name, subtitle, level,
portrait, theme, savedProfile, grimoire, savedAt }` où `savedProfile` est un instantané complet
d'un profil (même forme que `defaultProfile()`) et `theme` (`'calix'` | `'deneor'`) est le thème
visuel historiquement associé à ce personnage (voir section Thèmes plus bas — ne pilote plus
l'affichage depuis août 2026, conservé uniquement comme valeur de repli pour la migration de
`state.themePreference`). `savedAt` (`null` | timestamp `Date.now()`, ajouté août 2026) est la date
de la dernière sauvegarde Firebase **réussie** de ce personnage précis — écrit par `performFbSave()`
(nouveau timestamp) et rapatrié par `performFbLoad()` (celui de l'entrée distante chargée,
`entry.savedAt`, ou `null` si l'entrée Firebase est antérieure à ce champ) ; `null` tant qu'aucune
des deux actions n'a jamais réussi pour ce personnage. Affiché sous le sous-titre/niveau dans
"Gestion des personnages" (`renderSettingsLoadCharacter()`, réutilise `formatDeployDate()`) : "Dernière
sauvegarde : JJ/MM/AAAA à HH:MM", ou "Jamais sauvegardé" si `null`. `cantrip-admin.html` pose aussi
ce champ dans `fbSavePersonnage()` (même écriture Firebase que l'app, pour que la date reste exacte
quel que soit l'outil qui a fait la dernière sauvegarde) mais ne l'affiche pas lui-même (pas
demandé). `state.activeCharacterId` indique lequel est actuellement **chargé**. `state.characterOrder`
(tableau d'ids, persisté, ajouté en août 2026) fixe l'ordre d'affichage dans le carrousel — c'est
lui qui pilote toute la navigation (`character-carousel-step`, glissé, pastilles), **pas**
`CHARACTER_ORDER`.

`CHARACTER_ORDER = ['calix', 'deneor']` reste dans le code mais a changé de rôle : ce n'est plus
l'ordre d'affichage (remplacé par `state.characterOrder`), c'est désormais la liste des **deux
personnages historiques protégés** — ceux dont l'identité (`name`/`subtitle`/`level`/`portrait`/
`theme`) reste codée en dur et resynchronisée à chaque chargement (voir `loadState()` plus bas), et
les seuls qui n'affichent jamais de bouton de suppression dans "Gestion des personnages". Un
personnage dont l'id n'est pas dans `CHARACTER_ORDER` est un **personnage créé dynamiquement** :
son identité n'existe que dans `state`, sans défaut code vers lequel revenir.

Le profil réellement affiché/édité dans toute l'app reste `state.profiles[state.activeProfileIndex]`
(inchangé, lu via `profile()`) : c'est une **copie de travail**, distincte des instantanés
`savedProfile`. Les deux ne sont jamais le même objet en mémoire (clonage systématique via
`cloneDeep()`, un round-trip JSON) pour permettre un aller-retour explicite :

- **Gestion des personnages** (`renderSettingsLoadCharacter()`, `view: 'settings-load-character'`,
  troisième bouton du menu Paramètres — libellé du bouton **et** titre de la page :
  "Gestion des personnages" depuis décembre 2026, à la demande de l'utilisateur ; ils avaient été
  renommés "Gestion des personnages" puis re-renommés "Charger un personnage" en août 2026, voir
  commit `269161b`) — carrousel plein écran (un personnage affiché à la fois, portrait + nom +
  sous-titre + niveau si défini) avec navigation par flèches (`data-action=
  "character-carousel-step"`) ou glissé façon "carte à jouer" sur `#characterCarouselSwipe`,
  implémenté via Pointer Events (souris **et** tactile, pas seulement tactile) dans
  `bindEvents()` : la carte suit le curseur/doigt 1:1 pendant le drag (rotation + fondu
  proportionnels à la distance), avec de la résistance si on dépasse le premier/dernier
  personnage de `state.characterOrder`. Au relâché, au-delà d'un seuil de 90px la carte part en
  vol vers le bord (transition de 360ms) puis `characterCarouselStep()` s'exécute et la carte
  suivante entre avec l'animation CSS `character-anim-next`/`-prev` (650ms, plus lente que celle
  du Grimoire à 420ms, pour un effet de feuilletage posé) ; en dessous du seuil, la carte revient
  se recaler avec la même transition de 360ms. Un badge "Personnage chargé" s'affiche sur la carte
  si `state.activeCharacterId` correspond au personnage affiché. Le portrait passe par
  `renderCharacterAvatar(character, 180, …)` (voir plus bas) : les personnages créés dynamiquement
  n'ont pas de fichier portrait, donc pas de coin vide à la place.
  Sous la carte, dans cet ordre : **Activer ce personnage** (`data-action="activate-character"`,
  local, ajouté en août 2026, affiché uniquement si le personnage affiché n'est pas déjà actif) —
  bascule locale instantanée (`state.activeCharacterId`, `state.profiles[state.activeProfileIndex]
  = cloneDeep(character.savedProfile)`, `applyTheme()`, `saveState()`), sans confirmation ni
  réseau puisque chaque mutation de jeu est déjà persistée au fil de l'eau (rien à perdre en
  changeant de personnage actif) — c'est la seule façon de jouer un personnage tout juste créé
  (jamais synchronisé sur Firebase, donc rien à "Charger") ; puis **Charger ce personnage**
  (`data-action="fb-load-character"`, Firebase, toujours actif) ; puis, uniquement si le
  personnage affiché est déjà actif (`isActive`), **Sauvegarder ce personnage** (`data-action=
  "fb-save-character"`, Firebase) ; puis, uniquement si le personnage affiché n'est **pas** l'un
  des deux historiques (`CHARACTER_ORDER.indexOf(charId) === -1`), **Supprimer ce personnage**
  (`data-action="open-delete-character"`, rouge, ajouté en août 2026) — puis la rangée
  flèches/pastilles du carrousel, puis **+ Créer un personnage** (`data-action=
  "open-create-character"`, dashed, toujours visible en bas de page, indépendant du personnage
  actuellement affiché dans le carrousel).
  "Activer" (local) et "Charger"/"Sauvegarder" (Firebase) sont volontairement deux mécanismes
  distincts : activer ne fait que basculer quel personnage est actif *sur cet appareil*, charger/
  sauvegarder synchronise avec **Firebase Realtime Database** (nœud `cantrip/{charId}`, mêmes
  fonctions `fbLoadCharacterEntry()`/`fbSaveCharacterEntry()` que dans `cantrip-admin.html`,
  voir section Synchronisation cloud plus bas — migré depuis Google Drive en août 2026, accès
  restreint par personnage depuis le même jour, voir Historique dans cette section) pour
  partager entre appareils — les personnages créés dynamiquement ne participent à ce second
  mécanisme que si quelqu'un les sauvegarde explicitement sur Firebase (rien d'automatique).
  Les flèches gauche/droite (`data-action="character-carousel-step"`) sont volontairement à la
  même taille que les boutons −/+ du bloc PV du Tracker (80×76px, icône 36px, via
  `iconArrowLeft(size)`) plutôt que la taille généraliste 36×36 des autres boutons de navigation
  (`navBackButtonHtml()`), pour rester faciles à toucher (juillet 2026).
  Un tap sur "Charger" ou "Sauvegarder" ouvre d'abord une modale de confirmation
  (`renderFbConfirmModal()`, état `ui.fbConfirm = { action: 'load'|'save',
  charId? }`, même gabarit visuel que `renderDisableLevelModal()`) rappelant que l'opération
  écrase soit la sauvegarde locale sur cet appareil, soit celle sur Firebase ; valider déclenche
  `performFbLoad()`/`performFbSave()`, qui posent `ui.fbBusy` (désactive les boutons,
  affiche "Synchronisation avec Firebase…") puis, en cas de succès, mettent à jour
  `character.savedProfile`, appliquent le thème (`applyTheme()`) et le profil actif, et affichent
  un toast de confirmation (`showFbToast()`/`ui.fbToast`) ; en cas d'échec, `ui.fbError`
  s'affiche sous les boutons. `character.savedProfile` de chaque personnage reste donc modifiable
  depuis l'app elle-même via cette synchro Firebase (contrairement aux valeurs par défaut codées en
  dur, voir section Outil admin plus bas). `performFbSave()` écrit en priorité le grimoire
  **local** (`state.characters[charId].grimoire`, éditable en jeu depuis août 2026, voir section
  Grimoire) plutôt que celui déjà présent sur Firebase — avant ce correctif (bug introduit par
  l'ajout de l'éditeur de Grimoire, corrigé dans la foulée), "Sauvegarder ce personnage" écrasait
  silencieusement une édition de Grimoire faite en jeu par l'ancienne version distante ; le
  grimoire Firebase existant ne sert plus de repli que pour un personnage dont le grimoire n'a
  encore jamais été édité localement.
  Le Grimoire affiché dépend de `state.activeCharacterId` (`activeSpellbook()`/`characterGrimoire()`,
  voir section Grimoire plus haut).
  **Créer un personnage** (`renderCreateCharacterModal()`, `ui.createCharacterModal = { name,
  portrait, portraitBusy, portraitError }`) — petite modale à un champ nom (présélectionné/
  focalisé à l'ouverture) et un portrait optionnel (ajouté août 2026). Le portrait est choisi via
  un `<input type="file" accept="image/*">` masqué (`#createCharacterPortraitInput`), déclenché par
  un `<label for="...">` posé aussi bien sur l'avatar-aperçu que sur le lien texte "Choisir une
  image"/"Changer" (pas de `data-action`/JS pour ouvrir le sélecteur : un `<label for>` suffit).
  Au `change`, le fichier passe par `resizeAndCompressPortrait()` (redimensionne au format `<canvas>`
  — plus grand côté ramené à `PORTRAIT_MAX_DIM` = 320px, suffisant pour le plus grand affichage du
  portrait dans l'app, 180px dans le carrousel — puis réexporte en JPEG via
  `canvas.toDataURL('image/jpeg', PORTRAIT_JPEG_QUALITY = 0.82)`) avant d'atterrir dans
  `ui.createCharacterModal.portrait` sous forme de dataURL ; `portraitBusy` couvre le court instant
  de traitement (lecture fichier + décodage + canvas, asynchrone), `portraitError` un fichier non
  image/illisible. Un lien "Supprimer" (`data-action="create-character-remove-portrait"`) réapparaît
  tant qu'un portrait est choisi pour revenir à l'avatar générique. "Créer"
  (`confirmCreateCharacter()`, appelée à la fois par le clic et par Entrée dans le champ nom) génère
  un id via `generateCharacterId()` (préfixe `char_`, distinct de `generateId()`/`cr_` utilisé pour
  les ressources de classe et attaques, pour rester lisible dans un export JSON), crée le
  personnage via `makeCharacter(id, name, '', null, portraitDataUrlOuNull, 'calix')` — pas de
  sous-titre, pas de niveau ; sans portrait choisi, `renderCharacterAvatar()` affiche une icône
  générique dans un cercle teinté plutôt qu'un `<img>`, comme avant — thème `'calix'` (qui est déjà
  le thème "neutre" : `:root` sans attribut `data-theme`, aucun `[data-theme="calix"]` dédié n'existe
  dans le CSS) — puis l'ajoute à `state.characters`/`state.characterOrder` et positionne le
  carrousel dessus (`ui.characterCarouselIndex`). Ne l'active **pas** automatiquement : il faut
  ensuite taper "Activer ce personnage" comme pour n'importe quel autre personnage non actif.
  Le portrait dataURL est ensuite stocké/synchronisé comme le reste du personnage : persisté dans
  `localStorage` (`state.characters[id].portrait`) et republié tel quel (déjà compressé, pas de
  retraitement) dans `cantrip/{charId}.portrait` par `performFbSave()`, rapatrié par
  `performFbLoad()` (voir section Synchronisation cloud) — sans effet pratique pour Calix/Deneor,
  dont `loadState()` resynchronise de toute façon `portrait` depuis le code à chaque chargement.
  **Supprimer un personnage** (`renderDeleteCharacterModal()`, `ui.deleteCharacterConfirm =
  { charId }`) — confirmation avant suppression définitive, protégée à deux niveaux contre
  Calix/Deneor (pas de bouton affiché, et `onAction()` ignore l'action même si déclenchée
  autrement). Si le personnage supprimé était actif, `activeCharacterId` retombe sur `'calix'`
  (ou, cas limite impossible en pratique puisque Calix n'est jamais supprimable, sur le premier
  id restant de `characterOrder`) et son profil est rechargé.

`loadState()` migre automatiquement toute sauvegarde antérieure à ce système (`parsed.characters`
absent) : le profil unique existant devient l'instantané de Calix (aucune perte de données) et
Deneor démarre sur un `defaultProfile()` vierge ; `activeCharacterId` est alors mis à `'calix'`.
Pour les personnages créés dynamiquement (id absent de `CHARACTER_ORDER`), `loadState()`
garantit la forme de `savedProfile`/`grimoire` (mêmes `sanitizeProfile()`/`sanitizeGrimoire()` que
pour Calix/Deneor) sans jamais toucher à `name`/`subtitle`/`level`/`portrait`/`theme` (pas de
défaut code à resynchroniser). `state.characterOrder` est reconstruit si absent/invalide
(sauvegarde antérieure à août 2026) à partir de `CHARACTER_ORDER` puis de tout id supplémentaire
trouvé dans `state.characters` ; tout id de `state.characters` qui manquerait à l'ordre (ordre
corrompu/tronqué) est ajouté en fin de liste plutôt que de disparaître silencieusement de la
navigation. `activeCharacterId` retombe sur `characterOrder[0]` s'il ne pointe plus vers un
personnage existant.

## Décisions de conception (à respecter, divergent parfois du cahier des charges)

Le développement s'est appuyé sur deux sources parfois contradictoires : le cahier des charges
(`specifications_jdr_mobile_v2.md`) et une maquette visuelle Claude Design ("2a — Parchemin
révisé"). En cas de divergence, les arbitrages suivants ont été retenus :

- **Dégâts/soins** : tap direct sur `−`/`+` (1 point par tap), **pas** de champ de saisie de
  quantité — choix explicite, contrairement au doc de specs qui décrivait un champ + bouton.
- **Modale "Repos" unique** (pas de Repos Court/Long séparés) : la case "Restaurer les points de
  vie", si cochée, restaure réellement les PV au max (comportement actif, pas juste un
  aide-mémoire).
  Ce point diverge du doc de specs et n'a pas été explicitement re-confirmé par l'utilisateur —
  à surveiller si retour futur.
- Les cases à cocher de la modale Repos sont toutes décochées par défaut à chaque ouverture.
- Les champs "Max" (sorts, ressource de classe) sont désactivés visuellement tant que le niveau
  correspondant n'est pas activé.
- **Bloc Attaque (`profile.attacks`) : armes uniquement, pas de sorts.** Écarté explicitement en
  cours de conception (2026-07-19) après plusieurs itérations avec l'utilisateur — un premier jet
  incluait un bonus de sort distinct et une icône dédiée aux attaques de sort, simplifié à la
  demande pour ne garder que les armes (mêlée/distance). Le bonus au toucher est propre à chaque
  arme (pas un bonus unique partagé), car deux armes peuvent avoir des bonus différents (arme
  magique, don...).
- Tout champ texte (`.ce-single`, ex-`<input type="text">`, voir section Clavier virtuel) voit son contenu présélectionné au focus (listener délégué global
  `focusin` sur `#app`, tape directement pour remplacer la valeur), **sauf** le champ de
  recherche des compétences (`#statsSearchInput`) qui reste un filtre en direct.

## Thèmes (Calix / Deneor = Clair / Sombre)

**Choix manuel réintroduit en août 2026** (revient sur l'ancienne décision "plus de toggle
clair/sombre manuel, le thème suit le personnage") : le thème visuel est désormais une préférence
globale de l'appareil, indépendante du personnage actif — `state.themePreference` (`null` tant que
non résolu, puis `'calix'` | `'deneor'`, réutilise les mêmes noms de valeurs que l'ancien
`character.theme` pour rester cohérent avec `THEME_COLOR_META`/le CSS), choisie depuis une entrée
de menu **"Thème"** dans `renderSettings()` (même gabarit que les autres lignes du menu
Paramètres — libellé à gauche, valeur courante ("Clair"/"Sombre", `themeLabel()`) puis chevron à
droite — plutôt que directement affichée en toggle sur la page, pour ne pas alourdir l'écran
principal ; `data-action="open-theme-menu"`, `ui.themeMenuOpen` booléen éphémère). Positionnée
entre "Gestion des personnages" et "Codex" dans `menuItems` (déplacée depuis le haut du menu, où
elle se trouvait initialement, en août 2026). Le tap ouvre
`renderThemeMenuModal()`, une modale au même gabarit que `renderDeleteCharacterModal()` (fond
sombre + carte centrée) listant les deux options en lignes sélectionnables (coche `iconCheck()`
sur l'option active) ; taper une option (`data-action="set-theme"`) l'applique **et** referme la
modale immédiatement (pas de bouton "Valider" séparé — même esprit que les favoris du Grimoire,
choix instantané), taper le fond (`data-action="close-theme-menu"` posé sur l'overlay) referme sans
rien changer. Le clic sur une option appelle `e.stopPropagation()` (même pattern que l'étoile de
favori du Grimoire) pour ne pas aussi déclencher la fermeture du fond, qui porte son propre
`data-action` sur le même conteneur.
`saveState()` persiste `state.themePreference` comme le reste de `state`. `activeTheme()` lit
directement `state.themePreference` (repli sur `'calix'` tant que `null`/invalide) ; `applyTheme()`
(inchangée) pose cette valeur sur l'attribut `data-theme` de `<html>` et met à jour le
`<meta name="theme-color">` via la table `THEME_COLOR_META`. Charger/activer/sauvegarder un
personnage ne touche plus au thème (les appels `applyTheme()` qui suivaient `activate-character`,
la suppression d'un personnage actif et `performFbLoad()` ont été retirés) — seule cette entrée de
menu et le calcul de démarrage ci-dessous changent `state.themePreference`.
- **Thème Calix / "Clair"** (`:root`, valeurs par défaut sans attribut) — ocre/parchemin clair,
  hérité de l'ancien thème clair unique (pas blanc, pour garder l'aspect médiéval).
- **Thème Deneor / "Sombre"** (`:root[data-theme="deneor"]`) — palette sombre vert forêt construite
  autour de Pantone 3435 C (`#154734`, utilisé comme `--border-strong`), cohérente avec le thème de
  Paladin sous Serment des Anciens de Deneor Sentariel.
Les deux jeux de variables CSS custom properties (fonds, bordures, textes, couleurs d'accent des
badges) sont définis en tête de fichier dans le bloc `<style>`. **Toute nouvelle couleur ajoutée
dans un template JS doit utiliser `var(--...)` plutôt qu'un hex en dur** pour rester compatible
avec les deux thèmes.
Le `<meta name="theme-color">` initial dans `<head>` et `background_color`/`theme_color` dans
`manifest.json` reflètent la teinte Calix/Clair par défaut (`#ecdcb0`), puisque c'est le thème par
défaut sur un état vierge.

**Valeur par défaut à la première connexion, basée sur la propriété Firebase du personnage
(`resolveDefaultTheme()`)** : `state.themePreference` démarre à `null` aussi bien sur un état
vierge (`defaultState()`) que sur une sauvegarde antérieure à cette fonctionnalité migrée par
`loadState()` (champ absent/invalide → remis à `null`, jamais résolu de façon synchrone à ce
stade — `loadState()` s'exécute avant toute réponse Firebase). La résolution effective se fait de
façon asynchrone, câblée sur `fbAuth.onAuthStateChanged(function (user) { checkCodexAccess(user);
resolveDefaultTheme(user); })` (même point d'entrée que le Codex, déclenché par une session Google
déjà persistée, sans popup de connexion) :
- si `state.themePreference` est déjà `'calix'`/`'deneor'` (choix déjà résolu ou déjà fait
  manuellement dans Paramètres), `resolveDefaultTheme()` ne fait rien — "je garde la valeur
  changée si je change moi-même" s'applique aussi bien à une résolution automatique passée qu'à un
  choix manuel, les deux rendent la valeur définitive.
- si `user` est `null` (pas de session Firebase persistée sur cet appareil) : thème clair par
  défaut — c'est le cas général ("mon compte").
- sinon, lecture de `characterOwners/deneor` (RTDB) : si elle vaut l'uid de l'utilisateur connecté
  — c'est-à-dire l'utilisateur qui a le droit de **supprimer** Deneor dans "Gestion des
  personnages" (voir section Personnages, `characterOwners/{charId} === auth.uid` conditionne la
  suppression) — thème sombre par défaut ; sinon (autre utilisateur, ou Deneor jamais encore
  revendiqué) thème clair. Un échec de lecture (hors ligne, permission refusée) retombe aussi sur
  le clair plutôt que de bloquer la résolution.
Nécessite une règle RTDB dédiée (`characterOwners/$charId` en lecture pour son propre uid, ajoutée
le 2026-08-13 — voir le "Piège corrigé" dans la section Synchronisation cloud) puisque
`characterOwners` était jusque-là lisible uniquement par l'admin.

## Clavier virtuel mobile (`visualViewport`)

**Aucun vrai champ de formulaire texte dans l'app (décembre 2026)** — Chrome Android affiche
au-dessus du clavier une barre noire (clé/carte/adresse) pour tout `<input>`/`<textarea>`.
`autocomplete="off"` s'est révélé **inefficace** (et désactiver mots de passe/paiements/adresses
dans les réglages de Chrome aussi) ; les zones `contenteditable` y échappent (**confirmé sur
l'appareil de l'utilisateur**, d'abord sur l'écran d'ajout d'objet du Sac, puis généralisé à sa
demande).
- **Les templates continuent d'écrire des `<input type="text">`/`<textarea>`** : au début de
  `bindEvents()`, `upgradeTextField()` remplace chacun par une `<div contenteditable=
  "plaintext-only">` (repli `"true"` + collage forcé en texte brut) qui garde id, classe,
  `data-*`, `style`, `inputmode`, et imite l'API utilisée par le code : propriété `value`
  (lecture via `innerText`, écriture via `textContent`), `select()`, `setSelectionRange()`
  (caret seulement), `disabled` (lecture seule → `contenteditable="false"` +
  `aria-disabled`), événement `change` émis au `blur` si la valeur a changé, Entrée sans saut
  de ligne sur un champ mono-ligne, `maxlength` borné à la main, placeholder en CSS
  (`data-placeholder` + `.ce-field:empty::before`). Ses listeners sont posés avant ceux de
  `bindEvents()`, donc s'exécutent en premier. Classes : `.ce-field` (tous) et `.ce-single`
  (mono-ligne : `display:inline-flex;align-items:center`, `white-space:pre` — pas `nowrap`, qui
  fusionnerait les espaces —, `text-align:center` du template converti en `justify-content:safe
  center`). **Ne pas tester `tagName === 'INPUT'`** pour reconnaître un champ texte : utiliser
  `.ce-field`/`.ce-single`.
- La présélection au focus (`focusin` global) est différée d'un tick (sinon le caret posé par le
  tap l'écrase) et ne s'applique que si rien n'a été saisi entre-temps et qu'aucune sélection
  n'existe — une version sans ces gardes écrasait une frappe rapide (constaté en test
  automatisé, PV/tuile CA/création de personnage).
- L'écran Ajouter/Modifier un objet du Sac garde ses propres `<div>` contenteditable
  (`bindInventoryEditable()`, première version de la technique), non concernées par
  `upgradeTextField()`. Le seul `<input>` restant est `type="file"` (portrait), sans clavier.
- L'outil admin (`cantrip-admin.html`, usage PC) n'est pas concerné.

`#app` est en `height:100dvh` (fallback `100vh`), et le meta viewport porte
`interactive-widget=resizes-content` — mais sur certains navigateurs/OS (Safari iOS en
particulier), l'ouverture du clavier virtuel ne redimensionne pas la layout viewport, ce qui
masquerait les éléments `flex:none` en bas de page (boutons Annuler/Valider de Paramétrer le
Personnage...) sous le clavier. Un listener global sur `window.visualViewport.resize`
(attaché une seule fois en fin de script) recale `app.style.height` sur
`visualViewport.height`, qui reflète toujours la zone réellement visible. Le même listener sert de
filet de sécurité pour `#statsAbilitiesBlock`/`#statsResetBtn` (page Personnage) : si le clavier se
referme sans déclencher de `blur` sur `#statsSearchInput` (arrive avec certains claviers Android
via leur propre bouton de fermeture, qui ne retire pas toujours le focus DOM), la hauteur de
viewport revenue proche de son maximum observé (`viewportMaxHeight`, mis à jour dynamiquement)
force le retour du bloc Caractéristiques et le masquage de la croix de réinitialisation.

## Service Worker (`sw.js`)

Stratégie réseau d'abord avec fallback cache (pas de stale-while-revalidate). `CACHE_NAME` est
versionné (`cantrip-vNN`, voir `sw.js` pour la valeur actuelle) — **incrémenter cette constante
à chaque changement significatif des assets statiques** (`index.html`, `manifest.json`,
`icon.svg`, `characters/*.jpg|png`) pour forcer l'invalidation du cache côté client.
`install`/`activate` appellent déjà `self.skipWaiting()`/`self.clients.claim()` sans condition
(pas d'état "waiting" : un nouveau `sw.js` détecté par le navigateur s'active et prend le contrôle
immédiatement, sans attendre la fermeture des onglets ouverts).
Un listener `message` (août 2026) répond à une requête `{ type: 'GET_VERSION' }` par `{ type:
'SW_VERSION', version: CACHE_NAME }` — sert uniquement à `checkServiceWorkerVersion()`/
`getControllerSwVersion()` (`index.html`) pour détecter et signaler dans Paramètres un service
worker actif resté sur une version antérieure au dernier déploiement, voir section Personnage →
Paramètres → "Avertissement 'Version obsolète du service worker'" plus haut.

## Déploiement

- Dépôt : https://github.com/benwatz/cantrip (public, compte GitHub "benwatz" — renommé depuis
  "Nerdash" en juillet 2026, même compte/ID sous-jacent)
- **Prod** (GitHub Pages, HTTPS, installable en PWA) : https://benwatz.github.io/cantrip/ —
  déploiement automatique à chaque push sur `main` (branche par défaut du dépôt ; il n'existe
  pas de branche `master`, ne jamais en créer), qui sert directement `index.html` à la
  racine (pas de pipeline CI, pas de dossier `dist`). `.nojekyll` présent pour désactiver le
  traitement Jekyll.
- **Pas de preprod** : on travaille directement sur `main` (la branche et l'environnement
  Netlify `preprod` ont été supprimés en octobre 2026).

## Synchronisation cloud (Firebase)

Stockage cloud des personnages (profil + Grimoire), utilisé par les pages "Gestion des personnages"
(`index.html`) et le panneau Personnage de l'outil admin (voir sections précédentes) via un mode
"Charger/Sauvegarder" explicite (pas de synchro live automatique). Remplace depuis août 2026 une
première implémentation basée sur l'API Google Drive (voir Historique ci-dessous).

- **Backend** : Firebase **Realtime Database**, projet `cantrip-e90fd`, région `europe-west1`. Un
  nœud racine `cantrip` où chaque enfant `cantrip/{charId}` (`{ profile, grimoire, savedAt,
  portrait }` — `portrait`, ajouté août 2026, une dataURL JPEG déjà redimensionnée/compressée côté
  client par `resizeAndCompressPortrait()`, ou `null` sans portrait, voir section Personnages) est
  un personnage — équivalent direct de l'ancien `bdd.json` sur Drive, mais désormais lu/écrit **par
  personnage** (`cantrip/{charId}` directement, plus `cantrip` en entier) depuis que l'accès est
  restreint par personnage (voir ci-dessous) ; `cantrip/_meta` est un enfant à part, réservé aux
  métadonnées de synchro de l'outil admin (dernier chargement/sauvegarde), pas un personnage.
- **Auth** : Firebase Authentication, provider Google (`signInWithPopup`), session persistée par
  le SDK (IndexedDB) — pas de ré-authentification à chaque lancement contrairement à l'ancien
  jeton OAuth Drive qui expirait au bout d'une heure.
- **Règles de sécurité RTDB — accès par personnage** (resserré le 2026-08-07, en deux temps :
  d'abord une liste blanche globale `approvedUsers`, jugée encore trop large car elle donnait accès
  à **tous** les personnages une fois approuvé ; puis, le même jour, un accès **par personnage**
  pour qu'un joueur approuvé ne voie que les siens) :
  ```json
  {
    "rules": {
      "cantrip": {
        ".read": "auth.uid === '<UID admin>'",
        "_meta": {
          ".read": "auth.uid === '<UID admin>'",
          ".write": "auth.uid === '<UID admin>'"
        },
        "$charId": {
          ".read": "auth != null && root.child('approvedUsers').child(auth.uid).val() === true && (auth.uid === '<UID admin>' || root.child('characterAccess').child($charId).child(auth.uid).val() === true)",
          ".write": "auth != null && root.child('approvedUsers').child(auth.uid).val() === true && (auth.uid === '<UID admin>' || (!data.exists() && newData.exists()) || (root.child('characterAccess').child($charId).child(auth.uid).val() === true && (newData.exists() || root.child('characterOwners').child($charId).val() === auth.uid)))"
        }
      },
      "approvedUsers": {
        ".read": "auth.uid === '<UID admin>'",
        ".write": "auth.uid === '<UID admin>'",
        "$uid": {
          ".read": "auth != null && auth.uid === $uid"
        }
      },
      "approvedUserInfo": {
        ".read": "auth.uid === '<UID admin>'",
        ".write": "auth.uid === '<UID admin>'"
      },
      "characterOwners": {
        ".read": "auth.uid === '<UID admin>'",
        "$charId": {
          ".read": "auth != null && data.val() === auth.uid",
          ".write": "auth.uid === '<UID admin>' || (auth != null && root.child('approvedUsers').child(auth.uid).val() === true && !data.exists() && newData.val() === auth.uid)"
        }
      },
      "characterAccess": {
        ".read": "auth.uid === '<UID admin>'",
        "$charId": {
          "$uid": {
            ".write": "auth.uid === '<UID admin>' || (auth != null && auth.uid === $uid && !data.exists() && newData.val() === true && root.child('characterOwners').child($charId).val() === auth.uid)"
          }
        }
      },
      "accessRequests": {
        ".read": "auth.uid === '<UID admin>'",
        "$uid": { ".write": "auth.uid === '<UID admin>' || (auth != null && auth.uid === $uid)" }
      },
      "codex": {
        ".read": "auth != null && (auth.uid === '<UID admin>' || root.child('codexAccess').child(auth.uid).val() === true)",
        ".write": "auth.uid === '<UID admin>'"
      },
      "codexAccess": {
        ".read": "auth.uid === '<UID admin>'",
        ".write": "auth.uid === '<UID admin>'"
      },
      "codexAccessBootstrapped": {
        ".read": "auth.uid === '<UID admin>'",
        ".write": "auth.uid === '<UID admin>'"
      }
    }
  }
  ```
  **Piège corrigé (2026-08-13)** : `characterOwners/$charId` n'avait aucun `.read` propre (seul le
  nœud parent `characterOwners` était lisible, admin-only) — ajouté pour que
  `resolveDefaultTheme()` (`index.html`, voir section Thèmes plus bas) puisse lire
  `characterOwners/deneor` côté client et déterminer si l'utilisateur Firebase actuellement
  connecté (session déjà persistée, sans popup) est le propriétaire de Deneor, sans passer par
  l'admin. Volontairement restreint en lecture à `data.val() === auth.uid` (l'utilisateur ne peut
  vérifier que **sa propre** propriété d'un personnage, jamais lire l'identité du propriétaire
  d'un autre) plutôt qu'un `auth != null` large — cohérent avec `approvedUsers/$uid` (même
  principe de self-read, voir le "Piège corrigé (2026-08-08)" ci-dessous). **À publier
  manuellement dans la Firebase Console** (comme toute règle RTDB de ce projet, voir le bloc
  canonique ci-dessus) : sans elle, la lecture échoue en `PERMISSION_DENIED`, traitée comme
  "non propriétaire" par `resolveDefaultTheme()` (repli silencieux sur le thème clair, pas
  d'erreur visible côté joueur).
  **Codex (2026-08-08)** : contenu (`codex/{pnjId}`) et accès (`codexAccess/{uid}`, un booléen par
  utilisateur — pas de dimension par personnage comme `characterAccess`, une seule ressource
  partagée) gérés entièrement par l'admin depuis `cantrip-admin.html`. `codex` est en écriture
  admin-only (pas d'auto-amorçage façon `cantrip/$charId` : le Codex n'est pas créé dynamiquement
  par les joueurs) ; sa lecture est ouverte à qui apparaît dans `codexAccess`. `codexAccessBootstrapped`
  est un simple booléen sentinel : la première fois que le panneau "Accès" de l'outil admin est
  ouvert après l'ajout de cette fonctionnalité, il accorde `codexAccess` à tous les utilisateurs
  déjà approuvés à ce moment-là (voir `fbLoadAccessData()`, section Outil admin) puis pose ce
  sentinel à `true` pour ne plus jamais refaire cet amorçage automatique — sans lui, un admin qui
  retire l'accès Codex à tout le monde le verrait se ré-accorder tout seul au chargement suivant
  (RTDB supprime silencieusement un nœud `codexAccess` devenu vide, indiscernable de "jamais
  initialisé" sans ce sentinel séparé).
  **Piège corrigé (2026-08-08)** : `accessRequests/$uid` n'autorisait à écrire que l'auteur de la
  demande lui-même (`auth.uid === $uid`), sans bypass admin — or "Autoriser"/"Refuser"
  (`fbApproveAccess()`/`fbDenyAccess()`, panneau "Accès") suppriment la demande d'**un autre
  utilisateur** que l'admin, ce qui échouait systématiquement avec `PERMISSION_DENIED` (repéré par
  l'utilisateur en tentant d'approuver une vraie demande). `approvedUsers` a aussi reçu un
  `$uid: { .read: soi-même }` le même jour (2026-08-07 initialement, documenté ici) pour que
  `checkAuthorization()` de l'écran de connexion de l'outil admin (voir section Outil admin) puisse
  vérifier un statut d'approbation non-admin sans avoir accès à la liste complète.
  **Piège corrigé (2026-08-07)** : le `.read` sur `cantrip` lui-même (pas seulement sur ses enfants
  `_meta`/`$charId`) est nécessaire pour que `fbLoadAccessData()` (`cantrip-admin.html`, panneau
  "Personnages") puisse lire `fbDb.ref('cantrip').once('value')` et énumérer tous les personnages
  d'un coup — Firebase RTDB ne fait **pas** remonter automatiquement l'autorisation d'un enfant
  vers son parent : lire un nœud parent exige une règle `.read` explicite à ce niveau précis, même
  si l'appelant a accès à tous ses enfants individuellement. Sans cette ligne, ce seul appel
  échouait et faisait échouer tout le `Promise.all()` de `fbLoadAccessData()` avec lui (panneau
  "Accès" vide/bloqué en "Chargement…", repéré par l'utilisateur en testant avec un second compte).
  Ce `.read` reste admin-only : un utilisateur normal ne peut toujours pas lister tous les
  personnages, seulement lire ceux où `characterAccess/{charId}/{son uid}` est vrai (via la règle
  `$charId` plus bas, inchangée).
  Trois niveaux de vérification pour lire/écrire un personnage : (1) approuvé globalement
  (`approvedUsers`, flux de demande d'accès inchangé, voir plus bas), (2) admin (bypass complet,
  `auth.uid === '<UID admin>'`) **ou** avoir un accès explicite à ce personnage précis
  (`characterAccess/{charId}/{uid} === true`), (3) pour une **suppression** (`newData` absent, donc
  `!newData.exists()`) uniquement, être en plus le **créateur** du personnage
  (`characterOwners/{charId} === auth.uid`) — un joueur autorisé à éditer un personnage ne peut pas
  forcément le supprimer, seul son créateur (ou l'admin) le peut.
  **Amorçage** (`!data.exists() && newData.exists()`, clause dédiée dans `.write` de `cantrip/
  $charId`) : n'importe quel utilisateur approuvé peut créer un **nouveau** personnage sur Firebase
  (première sauvegarde d'un personnage jamais encore synchronisé) — sans cette clause, il faudrait
  que l'admin connaisse et autorise à l'avance chaque `charId`, ce qui est impossible pour un
  personnage créé dynamiquement dans l'app (`state.characterOrder`, voir section Personnages) que
  l'admin n'a jamais vu. Cette première écriture n'accorde l'accès à personne d'autre qu'à
  l'admin : c'est `fbClaimOwnership()` (`index.html`, appelée juste après une sauvegarde réussie
  sur un personnage inexistant côté Firebase) qui enregistre ensuite explicitement
  `characterOwners/{charId} = uid` et `characterAccess/{charId}/{uid} = true` pour que
  l'utilisateur puisse relire/réécrire ce personnage par la suite — sans ça, même son créateur
  perdrait l'accès dès la sauvegarde suivante. Écriture best-effort (Promise.all, catch silencieux)
  : un échec (ex. quelqu'un d'autre a réclamé la propriété entre-temps) ne fait pas échouer la
  sauvegarde elle-même, déjà acquise.
  Le **repli en lecture** de `performFbSave()` (`index.html`) — lire l'entrée existante avant
  d'écraser pour préserver le Grimoire distant si besoin, voir plus bas — traite volontairement un
  échec `PERMISSION_DENIED` sur cette lecture comme "n'existe pas encore" plutôt que comme une
  erreur fatale, car RTDB ne distingue pas côté client "interdit" de "n'existe pas" (mesure
  anti-fuite d'information standard) : c'est l'écriture qui suit qui fait foi (elle échoue à son
  tour si le personnage appartient réellement à quelqu'un d'autre).
  **Flux de demande d'accès global** (ajouté 2026-08-07, pour éviter d'avoir à copier-coller un UID
  à la main dans la console à chaque nouvel utilisateur) : `fbRequestAccess(user)` (`index.html`)
  écrit `accessRequests/{uid} = { email, name, requestedAt }` à chaque `fbEnsureAuth()` réussi —
  approuvé ou non, l'écriture réussit toujours (règle ci-dessus) ; ce n'est qu'un signal, pas une
  porte d'accès. Erreurs `PERMISSION_DENIED` traduites côté UI par `fbFriendlyError()` en message
  convivial plutôt que l'erreur brute.
  Le panneau **"Accès"** de `cantrip-admin.html` (troisième bouton du topbar, entre "Grimoire" et
  "Charger", `ui.mode = 'acces'`, `renderAccess()`) a trois sections :
  - **Demandes en attente** : **Autoriser** (`fbApproveAccess()`) → `approvedUsers/{uid} = true` +
    copie `email`/`name` dans `approvedUserInfo/{uid}` (nécessaire car `approvedUsers/{uid}` doit
    rester un booléen strict, imposé par les règles ci-dessus — impossible d'y stocker un objet) +
    suppression de la demande ; **Refuser** (`fbDenyAccess()`) → suppression de la demande seule.
  - **Utilisateurs approuvés** : email/nom si connus (repli sur l'UID seul pour un UID ajouté à la
    main via la console avant ce système, comme le tout premier utilisateur admin) ; **Retirer**
    (`fbRevokeAccess()`) → accès global retiré (`approvedUsers`/`approvedUserInfo` supprimés) —
    **ne retire pas** les accès par personnage (`characterAccess`), qui restent en base mais
    deviennent inertes tant que l'utilisateur n'est pas ré-approuvé.
  - **Personnages (accès par joueur)** (ajouté 2026-08-07, `fbLoadAccessData()` étendu pour aussi
    lire `cantrip`, `characterOwners`, `characterAccess`, exposés dans `ui.accessCharacters`) : une
    carte par personnage trouvé sous `cantrip` (nom depuis `profile.characterName`, repli sur le
    `charId`) avec un `<select>` **Propriétaire** (`fbSetCharacterOwner()`, écrit/efface
    `characterOwners/{charId}` — changer le propriétaire est une action admin explicite, distincte
    de l'amorçage automatique décrit plus haut) et une case à cocher par utilisateur approuvé
    (`fbToggleCharacterAccess()`, écrit/efface `characterAccess/{charId}/{uid}`) ; bouton
    **Supprimer** (`fbDeleteCharacterFirebase()`, `confirm()` natif) qui efface `cantrip/{charId}`
    **et** `characterOwners`/`characterAccess` associés — irréversible, ne touche jamais la copie
    locale d'un joueur (`state.characters`, propre à chaque appareil).
  `fbLoadAccessData()`/`fbApproveAccess()`/`fbDenyAccess()`/`fbRevokeAccess()`/
  `fbSetCharacterOwner()`/`fbToggleCharacterAccess()`/`fbDeleteCharacterFirebase()` sont propres à
  `cantrip-admin.html` (pas dans `index.html`, qui ne fait qu'émettre des demandes et revendiquer
  la propriété d'un nouveau personnage, jamais gérer les accès d'autrui). Le panneau latéral
  "Comment ça marche" (`#sidePanel`, commun aux modes Personnage/Grimoire) est masqué en mode Accès
  (`renderSidePanel()` retourne tôt avec `display:none` si `ui.mode === 'acces'`).
- **Connexion Google (popup, y compris en PWA installée)** : `fbEnsureAuth()` utilise toujours
  `signInWithPopup`. Le correctif `signInWithRedirect` pour la PWA installée (2026-11-01) a été
  retiré : la page `cantrip-e90fd.firebaseapp.com/__/auth/handler` affichait "The requested action
  is invalid." parce que le site Firebase Hosting par défaut du projet n'avait aucune version
  déployée (`/__/firebase/init.json` en 404) et que la clé API (restreinte par référents HTTP)
  n'autorisait pas `cantrip-e90fd.firebaseapp.com/*` ni `cantrip-e90fd.web.app/*`. **À garder en
  place** : une version Hosting déployée (une page minimale suffit, `firebase deploy --only
  hosting --project cantrip-e90fd` ; Hosting ne sert rien d'autre que `/__/auth/*` et
  `/__/firebase/init.json` pour l'app) et, parmi les référents HTTP de la clé, `benwatz.github.io/*`,
  `cantrip-e90fd.firebaseapp.com/*` et `cantrip-e90fd.web.app/*`.
- **Config client** (`FIREBASE_CONFIG`, dupliquée dans `index.html` et `cantrip-admin.html`,
  même convention que le reste des constantes de sync) : n'est pas un secret, comme l'ancien
  Client ID OAuth Drive — les règles RTDB ci-dessus sont la vraie barrière d'accès, pas la config.
- **SDK** : `firebase-app-compat.js` / `firebase-auth-compat.js` / `firebase-database-compat.js`
  via CDN (`gstatic.com/firebasejs`), API namespacée `firebase.*` plutôt que les imports ES
  modules du SDK v9+ — choisi pour rester cohérent avec le style `<script>` classique du projet
  (pas de build step, pas de `type="module"`).
- Fonctions bas niveau : `fbEnsureAuth()` (popup Google si pas déjà connecté, déclenche aussi
  `fbRequestAccess()`), `fbLoadCharacterEntry(charId)`/`fbSaveCharacterEntry(charId, entry)`
  (lecture/écriture d'un seul `cantrip/{charId}`, dupliquées dans les deux fichiers) — remplacent
  depuis le passage à l'accès par personnage un ancien `fbLoadBdd()`/`fbSaveBdd(mutateFn)` qui
  lisait/écrivait tout le nœud `cantrip` via une `transaction()` RTDB pour fusionner les
  personnages entre eux ; ce n'est plus nécessaire ni même possible (les règles de sécurité sont
  désormais définies **par** `$charId`, une transaction sur le nœud parent `cantrip` entier ne
  correspond plus à un seul personnage). `cantrip-admin.html` a en plus `fbLoadMeta()`/
  `fbSaveMeta(meta)` dédiées à `cantrip/_meta` (métadonnées de synchro, admin uniquement).

**Garde-fou de date (décembre 2026)** — suite à une perte de données : l'outil admin, resté sur une
copie locale périmée, a écrasé sur Firebase une montée de niveau sauvegardée depuis l'app.
`performFbSave()` (app) et `fbSavePersonnage()` (admin) lisent déjà l'entrée distante avant
d'écrire ; ils comparent désormais son `savedAt` à la **référence de synchro** de l'appareil/outil,
et si Firebase est plus récent **n'écrivent rien** et ouvrent une fenêtre de conflit : **Charger**
(action par défaut), **Écraser** (exige une seconde confirmation explicite, puis rejoue la
sauvegarde en mode forcé), **Annuler**. La fenêtre indique la date distante et l'origine
(`savedFrom`).
- Référence : app = `state.characters[charId].savedAt` (posé par `performFbSave`/`performFbLoad`) ;
  admin = `state.syncedAt[charId]` (persisté dans son `localStorage`, posé par `doFbLoadPersonnage`
  et après chaque sauvegarde réussie ; absent = traité comme 0, donc un premier "Sauvegarder"
  sans "Charger" préalable est bloqué si Firebase a un `savedAt`).
- Nouveau champ `savedFrom` (`'app'` | `'admin'`) écrit dans `cantrip/{charId}` ; absent sur les
  anciennes entrées -> "origine inconnue". Pas de contrôle si l'entrée distante n'a pas de
  `savedAt` numérique.
- App : `ui.fbConflict`, `renderFbConflictModal()`, actions `fb-conflict-*`. Admin :
  `showFbConflictDialog()` (modale `.modal-backdrop` créée à la volée), `doFbLoadPersonnage()`/
  `doFbSavePersonnage(charId, force)`.
- **Avertissement de modifications non sauvegardées (admin, 2026-12-08)** : "Charger" remplace la copie
  locale de l'outil, donc effaçait un sort ajouté juste avant (cas réel : sort de niveau 5 perdu).
  `state.syncSig[charId]` mémorise l'empreinte (`syncSignature()` = JSON du profil dérivé + grimoire)
  posée après chaque Charger/Sauvegarder réussi ; `hasUnsavedLocalChanges()` compare, et une
  empreinte absente (copie d'origine inconnue) compte comme "non sauvegardé". `fbLoadPersonnage()` ajoute
  l'avertissement au `confirm()`, la fenêtre de conflit l'affiche en rouge et redemande confirmation
  avant son "Charger". **Ordre de travail correct dans l'outil** : Charger, puis éditer, puis
  Sauvegarder (jamais Charger après avoir édité). Test : `tests/admin-unsaved-warning.test.js`.
- **Grimoire vide (admin, 2026-12-08)** : sans grimoire de départ, un navigateur neuf a un grimoire local
  vide ; `doFbSavePersonnage()` refuse toujours d'écrire (même après "Écraser") un grimoire local sans
  aucun sort quand Firebase en contient (toast "Utilisez Charger"). Test :
  `tests/firebase-reference.test.js`. **Vérifié sur le Firebase réel le 2026-12-08** : tous les sorts
  du code de Calix y figuraient (plus "Soins de groupe", niveau 5) ; seule "Aura de bravoure" de Deneor
  n'y était pas (retirée avec le code).
- **Limites connues** : lecture puis écriture non atomiques (pas de transaction RTDB), une écriture
  concurrente dans cet intervalle de quelques centaines de ms n'est pas détectée ; aucune fusion
  (on choisit une version entière) ; "Sauvegarder" depuis l'admin remet toujours PV/emplacements
  utilisés à zéro (profil "frais", voir section Outil admin).
- Test de non-régression (`tests/sync-guard.test.js`, `node` avec Playwright) : scénario de l'incident avec un Firebase simulé partagé entre les deux
  pages (Playwright, `file://`, SDK Firebase remplacé par un stub dont `ref().once/set` passent par
  `context.exposeFunction`) — à rejouer si on touche à ces fonctions.

**Historique : migration depuis Google Drive (2026-08-07).** L'implémentation initiale (2026-07-23)
stockait `bdd.json` sur Google Drive via l'API REST + OAuth (`drive` scope, dossier "Cantrip"
auto-créé). Remplacée par Firebase à la demande explicite de l'utilisateur. Toutes les fonctions et
identifiers ont été renommés `drive*` → `fb*` en même temps (`driveLoadBdd`→`fbLoadBdd`,
`ui.driveBusy`→`ui.fbBusy`, `data-action="drive-load-character"`→`"fb-load-character"`, etc.) pour
que le code reste cohérent avec le backend réel plutôt que de garder une terminologie Drive
obsolète. `sw.js` (`CACHE_NAME`) incrémenté en conséquence.

## Outil admin (`cantrip-admin.html`)

Page statique **indépendante** de l'app (pas de logique partagée, pas de `state` commun),
ajoutée à la racine du dépôt et servie sur GitHub Pages à
https://benwatz.github.io/cantrip/cantrip-admin.html. Renommée depuis `cantrip-admin-grimoire.html`
(juillet 2026) quand l'outil s'est étendu de l'édition du Grimoire à celle des personnages
(stats). Sauvegarde locale automatique (`localStorage`, clé `cantrip_admin_grimoire_v1`,
indépendante de `jdr_character_tracker_state`).

**Écran de connexion obligatoire (2026-08-07)** — refonte complète du chrome de l'outil, en plus
d'un verrou d'accès qui n'existait pas jusque-là : la page ne montait auparavant aucune barrière
avant d'afficher `#phone`/`#personPanel` (Google Sign-in n'était déclenché qu'à la première action
Firebase, style "connexion paresseuse") ; **rien ne s'affiche plus tant que l'utilisateur n'est pas
identifié**. `#appRoot` (tout le chrome + contenu) reste `display:none` et un `#authGate` plein
écran (`.auth-gate`/`.gate-card`, même esthétique parchemin que le reste de l'outil) est affiché à
la place, avec un simple bouton "Se connecter avec Google" (geste utilisateur requis — `file://`/
Firebase popup est bloqué par le navigateur si déclenché automatiquement, d'où l'absence
historique d'auth au chargement, préservée par ce bouton).
Logique dans `authState`/`checkAuthorization()`/`renderAuthGate()` : après connexion,
`checkAuthorization()` tente une lecture de `cantrip/_meta` (admin-only par les règles RTDB) — si
elle réussit, `authState.isAdmin = true` et l'outil s'ouvre en entier (y compris l'onglet "Accès") ;
sinon elle retombe sur une lecture de `approvedUsers/{son propre uid}` — si elle vaut `true`,
l'outil s'ouvre en mode restreint (Personnage/Grimoire seulement, pas d'onglet "Accès", pas de
lecture de `cantrip`/`approvedUsers`/`characterOwners`/`characterAccess` en entier — ces
utilisateurs n'y ont de toute façon pas droit). Si aucune des deux lectures n'aboutit, un écran
"Accès non autorisé" propose "Demander l'accès" (réutilise `accessRequests/{uid}`, déjà
autorisé en écriture à tout utilisateur connecté par les règles existantes) puis attend
l'approbation admin dans le panneau "Accès" (voir section Synchronisation cloud).
**Prérequis règles RTDB** pour que le cas "utilisateur approuvé non-admin" fonctionne : la règle
`approvedUsers/$uid` en lecture-de-soi-même (publiée le 2026-08-07/08 dans Firebase Console — voir
le bloc de règles canonique et les deux "Pièges corrigés" dans la section Synchronisation cloud
plus haut). Tant qu'elle n'est pas publiée, un utilisateur approuvé mais non-admin reste bloqué sur
l'écran "Accès non autorisé" côté outil admin (son accès aux personnages via `characterAccess`
dans l'app `index.html` n'est lui pas affecté, ces règles sont indépendantes).

**Chrome principal, style "app mobile"** (remplace l'ancienne barre du haut à 2 zones +
mise en page côte à côte téléphone/panneau latéral, jugée mal organisée) — repris du langage visuel
de Cantrip lui-même plutôt que d'un habillage "outil d'admin" générique. Thème visuel figé sur
Calix (2026-08-08) : contrairement à `index.html`, l'outil admin n'applique plus jamais le thème
sombre de Deneor même quand ce personnage est sélectionné (édition/lecture plus confortables avec
une seule palette stable) — `render()` ne pose plus `data-theme` sur `<html>`, et le bloc CSS
`:root[data-theme="deneor"]` (ainsi que son override `.field input/select/textarea`) a été retiré
du fichier, devenu mort.
- `.adm-header` (bandeau sticky en haut, pleine largeur, deux lignes) : `.adm-header-top` (titre +
  email du compte connecté + bouton "Déconnexion", `fbAuth.signOut()`) puis `.adm-modebar`
  (2026-08-08, remplace `.adm-bottomnav` en bas de page) — les trois boutons de navigation
  **Personnages** / **Grimoires** / **Accès** (`#btnModePersonnage`/`#btnModeGrimoire`/
  `#btnModeAcces`, libellés au pluriel, corrigés depuis le singulier d'origine) sont montés dans la
  barre de titre elle-même plutôt qu'en bas de page, avec un soulignement (`border-bottom`) sous
  l'onglet actif façon onglets classiques. L'onglet Accès reste masqué (`display:none`) si
  `authState.isAdmin` est faux, cohérent avec la restriction de lecture RTDB décrite plus haut.
- `.adm-charswitch` (2026-08-08, remplace les deux chips pleine-largeur Calix/Deneor) : un unique
  `<select id="charSelect">` étiqueté "Personnage" plutôt qu'une rangée de boutons — pensé pour ne
  pas s'encombrer visuellement le jour où l'outil gérera plus de deux personnages (les chips
  grandissaient linéairement avec leur nombre). Le `<select>` est en `appearance:none` avec son
  propre chevron dessiné en CSS (`.charselect-wrap::after`, un coin de bordure pivoté) plutôt que la
  flèche native du navigateur — décalé de 16px du bord droit (`right:16px`) au lieu d'être collé au
  bord, corrigé après un retour utilisateur sur l'apparence trop serrée de la flèche native.
  **Rendu à l'identique dans les modes Personnages et
  Grimoires** (même bloc de code dans `render()`, aucune divergence entre les deux), masqué en mode
  Accès où il n'a pas de sens (ce panneau gère déjà tous les personnages dans son propre tableau).
  Un bouton "+" compact à côté du sélecteur (`#btnCreateChar`, 2026-08-08) ouvre un `prompt()`
  natif pour le nom et appelle `createCharacter()` : génère un id (`generateAdminCharacterId()`,
  préfixe `char_` — même schéma que `generateCharacterId()` de `index.html`, mais **aucun lien
  automatique** entre les deux, ce sont deux `state` indépendants) et un personnage vide (grimoire
  `[]`, profil par défaut via `sanitizeAdminProfile({})`), l'ajoute à `state.characterOrder`/
  `state.characterNames` (nouveaux champs persistés, absents des sauvegardes locales antérieures à
  cette date — `loadState()` les reconstruit avec seulement Calix/Deneor si absents) et bascule
  dessus. `CHARACTER_NAMES` (Calix/Deneor codés en dur) reste la seed de `state.characterNames` et
  le repli ultime ; tout affichage de nom de personnage passe désormais par `characterLabel(charId)`
  plutôt que `CHARACTER_NAMES[charId]` directement, pour couvrir les personnages créés ici.
  Rien de spécifique à faire pour que ce nouveau personnage soit jouable dans l'app : il faut
  "Sauvegarder" une fois depuis l'outil admin pour le publier sur Firebase sous cet id (voir
  Synchronisation cloud plus bas) — l'app ne le verra que si un joueur crée en parallèle un
  personnage avec ce même id (ce que l'app ne permet pas de choisir), donc dans la pratique ce
  bouton sert surtout à préparer/tester un personnage côté admin avant de le distribuer autrement.
  `resetPersonnage()` a été corrigé pour ne réinitialiser que `state.profiles.calix`/`.deneor` (les
  deux seuls à avoir un seed vers lequel revenir) plutôt que tout `state.profiles` — avant ce
  correctif, "Réinitialiser les Personnages" effaçait aussi les personnages créés via ce bouton.
- `.adm-toolbar` (`renderPanelToolbar()`, remplace l'ancien `#sidePanel` "Comment ça marche" à côté
  du mockup téléphone) : actions rapides contextuelles au mode affiché ("Gérer les niveaux" /
  "Réinitialiser les Personnages" en mode Personnages ; le bouton "Réinitialiser le Grimoire" a
  été retiré en décembre 2026, plus de grimoire de départ vers lequel revenir ; rien en mode Accès) plus un `<details class="adm-help">` replié par défaut pour
  l'explication longue (autrefois toujours visible dans le panneau latéral, jugée trop encombrante
  en continu).
- Contenu (`.adm-content`, une seule colonne, `max-width:640px` centrée même en large desktop —
  volontaire, pour rester lisible comme l'app plutôt que d'étaler le formulaire sur toute la
  largeur d'un écran PC) : `#phone`/`#personPanel`/`#accessPanel` partagent maintenant la classe
  `.panel-card` (fond `--bg-card-alt`, bordure, `border-radius:16px` — même gabarit visuel, plus de
  bezel "téléphone" factice avec bordure épaisse/coins très arrondis ni de hauteur figée avec
  scroll interne : le contenu s'étend naturellement dans le scroll de la page). Le bouton flottant
  "+" du Grimoire (`.fab`, `position:absolute` ancré au mockup) est retiré au profit d'un bouton
  "+ Ajouter un sort" en flux normal (`.padd`, même style que "+ Ajouter une arme"/"+ Ajouter une
  ressource" du panneau Personnage) — l'ancien FAB chevauchait visuellement la nouvelle barre
  d'action fixe en bas.
- `.adm-actionbar` (sticky, tout en bas de page depuis le retrait de `.adm-bottomnav`) :
  "Charger"/"Sauvegarder" (`#btnFbLoad`/`#btnFbSave`), masquée en mode Accès (ces deux actions n'ont
  pas de sens ici).

Le panneau "Accès" (voir section Synchronisation cloud) utilise désormais aussi `.panel-card`/
`.pcard`/`.prow` (plus le mockup téléphone qu'il empruntait par erreur visuelle à l'origine — un
tableau de gestion d'utilisateurs n'a pas vocation à ressembler à un téléphone).

**Gestion du Codex, dans le panneau "Accès" uniquement** (2026-08-08, pas un mode à part dans la
barre de titre — demande explicite : c'est une ressource d'accès/administration, pas un contenu de
jeu au même titre que Personnage/Grimoire) — deux sections ajoutées à `renderAccess()`, alimentées
par `fbLoadAccessData()` étendue (lit aussi `codex`/`codexAccess`/`codexAccessBootstrapped`,
voir section Synchronisation cloud pour le détail des règles et de l'amorçage) :
- **"Codex — accès par joueur"** : une case à cocher par utilisateur approuvé
  (`data-action="access-codex-toggle"`, `fbToggleCodexAccess(uid, granted)` — écrit/efface
  `codexAccess/{uid}`), même gabarit que les checkboxes "Accès accordé à" d'un personnage mais sans
  notion de propriétaire (le Codex est une ressource unique, pas un objet par joueur qu'on peut
  supprimer).
- **"Codex — PNJ"** : un `.pcard` par PNJ (`ui.codexEntries`) avec 6 champs texte en grille 2
  colonnes (prénom, nom, occupation, faction, lieu, chemin du portrait) — chaque champ écrit
  l'entrée entière sur `codex/{id}` au `change` (`fbSaveCodexEntry()`, pas de bouton "Valider"
  séparé, cohérent avec le reste du panneau Accès qui écrit en direct plutôt que par brouillon
  local) ; bouton "Supprimer" par PNJ (`fbRemoveCodexEntry()`, `confirm()`) ; bouton "+ Ajouter un
  PNJ" (`fbAddCodexEntry()`, entrée vide "Nouveau PNJ") en bas de liste. Le champ portrait reste un
  **chemin texte vers un fichier statique** (`npc/xxx.jpg`, comme avant) : l'outil n'offre aucun
  upload d'image (pas de backend dans ce projet) — ajouter un nouveau portrait reste une étape
  manuelle (déposer le fichier dans `npc/` puis committer), le champ ne fait que référencer un
  chemin qui doit déjà exister.
  **Import ponctuel** (`fbImportSeedCodex()`, bouton "Importer le Codex historique" affiché
  uniquement tant que `codex` est vide) : publie `SEED_CODEX_ADMIN`, une copie figée de l'ancien
  tableau `CODEX_PNJ` (54 PNJ) qui vivait codé en dur dans `index.html` avant cette migration —
  sert à amorcer le nœud Firebase une seule fois sans ressaisir 54 fiches à la main ; `index.html`
  ne contient plus ce tableau du tout, il lit uniquement `codex` désormais (voir section Personnage
  → Codex plus haut).

Responsive : `.adm-content`/`.adm-charswitch`/`.adm-actionbar` restent centrés à `max-width:640px`
quelle que soit la largeur de fenêtre (identique mobile/desktop, pas de mise en page à deux
colonnes sur grand écran) ; seul `.adm-header` s'étire en pleine largeur pour ancrer visuellement le
chrome au bord supérieur de l'écran. `@media (max-width: 640px)` ne fait plus que resserrer les
paddings/tailles de police du header et de la barre d'action.

**Synchronisation Firebase (Realtime Database, nœud `cantrip`)** — "Charger" (`fbLoadPersonnage()`)
/ "Sauvegarder" (`fbSavePersonnage()`) sont les **mêmes fonctions que dans `index.html`, dupliquées**
(même config `FIREBASE_CONFIG`, même base RTDB — voir section Firebase ci-dessous pour l'historique
et la config complète). "Sauvegarder" écrit dans le nœud `cantrip/<charId>` le personnage actif
(`ui.activeChar`) : à la fois son profil (`deriveFullProfile()`, un profil "frais" — PV au max,
rien d'utilisé, tel qu'édité dans le panneau Personnage) **et** son Grimoire (tel qu'édité dans le
panneau Grimoire) — ça écrase la progression sauvegardée par un joueur en jeu. "Charger" fait
l'inverse : récupère dans les deux panneaux ce qu'un joueur a sauvegardé en jeu (page "Charger un
personnage" de l'app). Une confirmation (`confirm()` natif, cohérent avec le reste de cet outil —
désactivation de niveau, suppression de sort, réinitialisation...) est demandée avant "Charger"
**et** "Sauvegarder" vu le caractère destructif des deux sens.
L'outil admin n'a aucune notion de portrait dans son UI : `fbSavePersonnage()` lit d'abord
l'entrée Firebase existante pour en récupérer `portrait` (choisi côté app, voir section
Personnages → "Créer un personnage") et le reporte tel quel dans le payload réécrit, plutôt que
de l'omettre et donc l'effacer silencieusement — même logique de préservation que le grimoire dans
`performFbSave()` (`index.html`). **Inventaire** (`profile.inventory`, onglet "Sac" de l'app) : depuis décembre 2026, l'outil admin
l'édite dans le panneau Personnages, section "Sac (inventaire)" (en bas, après l'Or) — ajout/
suppression (`confirm()`), titre, description, catégorie (mêmes 4 catégories et mêmes bornes que
l'app : nom 80, description 500, quantité 0..9999), quantité −/+ ou saisie directe, réordonnancement
▲/▼ (l'app n'a pas d'ordre manuel : elle affiche par catégorie, dans l'ordre du tableau). L'or
(`profile.gold`) était déjà éditable ici. `deriveFullProfile()` envoie l'inventaire édité ;
`sanitizeAdminProfile()` le normalise (`INVENTORY_*` dupliquées d'`index.html`) et les profils de
départ en reçoivent un vide (`seedProfileWithInventory()`). **Conséquence importante** : l'ancien
report silencieux de l'inventaire distant a disparu — "Sauvegarder" envoie celui de l'outil, d'où
l'importance du garde-fou de date (un "Charger" préalable reprend l'inventaire du joueur). Seul
repli conservé : aucune référence de synchro pour ce personnage + inventaire local vide + entrée
distante avec inventaire (cas d'une entrée sans `savedAt`, non couverte par le garde-fou). Test :
`tests/admin-inventory.test.js`.
**Sorts favoris** (`profile.favoriteSpells`, étoiles du Grimoire de l'app) : l'outil ne les édite pas
mais `deriveFullProfile()` les reporte (avant le 2026-12-08 il les omettait, donc chaque "Sauvegarder"
admin les effaçait sur Firebase). Même repli que l'inventaire pour une entrée sans `savedAt` jamais
synchronisée ici.

Ancien flux retiré (juillet 2026) : l'outil publiait auparavant directement sur GitHub (bouton
"Publier", token GitHub PAT stocké en `localStorage`, commit direct sur `master` via l'API GitHub
Contents) pour réécrire les anciens blocs de grimoire codés en dur et
`calixDefaultProfile()`/`deneorDefaultProfile()` dans `index.html` (le contenu par
défaut des nouvelles installations/réinitialisations). Ce flux a été retiré au profit de la seule
synchronisation cloud ci-dessus (Google Drive à l'origine, migrée vers Firebase en août 2026 — voir
section Firebase), qui couvre le besoin réel (mettre à jour le personnage utilisé en jeu) sans
passer par un commit Git. **Conséquence** : les profils par défaut codés en dur
(`calixDefaultProfile`/`deneorDefaultProfile` dans `index.html`) ne sont plus modifiables depuis
l'outil admin — seule une édition manuelle de `index.html` (ou la resynchro cloud) les fait évoluer.
Les grimoires, eux, ne sont plus codés en dur du tout (voir section Grimoire).

Le thème visuel (`data-theme`, voir section Thèmes plus haut) est posé sur `document.documentElement`
(pas sur `<body>`) pour matcher les sélecteurs CSS `:root[data-theme="deneor"]` — bug corrigé
juillet 2026 (le thème Deneor ne s'appliquait jamais visuellement avant ce correctif, même si les
données du personnage changeaient bien).

## Git — spécifique à cette machine, à reconfigurer sur toute nouvelle installation

L'identité Git de ce dépôt est configurée **localement** (pas globalement), pour ne pas exposer
l'email réel dans l'historique public :
```
git config user.name "benwatz"
git config user.email "124379495+benwatz@users.noreply.github.com"
```
Cette config est dans `.git/config`, donc **pas transmise par un `git clone`** — à relancer sur
toute nouvelle machine avant de committer. Compte GitHub renommé "Nerdash" → "benwatz" en
juillet 2026 (même compte/ID, `124379495`) : les anciens commits signés avec l'ancien
`user.email` restent correctement attribués au compte (GitHub associe par ID, pas par nom), mais
toute nouvelle machine doit utiliser le nouveau nom ci-dessus.

## Reste à faire / pistes non traitées

- Personnages créés dynamiquement : le portrait se choisit désormais à la création (voir section
  Personnages, `renderCreateCharacterModal()`), mais toujours pas de renommage ni d'édition de
  portrait/sous-titre/niveau **après** création (contrairement à Calix/Deneor, ces champs n'ont
  aucun formulaire dédié une fois le personnage créé).
- Sac/inventaire, évolutions écartées de la première version : objets équipés/harmonisés (3 max
  en D&D 5e), poids et charge maximale, objets à charges rechargés via la modale Repos, affichage
  de consommables dans le Tracker.
- Génération d'un `.apk` installable : voie recommandée — passer l'URL GitHub Pages dans
  PWABuilder.com pour générer un APK signé sans installer Android Studio.

## Fichiers sources du brief original

- `specifications_jdr_mobile_v2.md` (à la racine du dépôt) : cahier des charges fonctionnel
  complet, y compris la section 7 (évolution V3 : navigation, Stats/Skills, Grimoire) — à
  relire avant toute évolution fonctionnelle.
