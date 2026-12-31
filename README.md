# Pixel Days

Appli téléphone **hors ligne** pour la Pixel Days 2027 (15–16 mai 2027) : ma wishlist rétro console par console, les prix eBay et PriceCharting, mon prix max, les offres repérées sur les stands, les achats et le budget.

Les données viennent de [MobyVault](../wishList) (projet voisin). Elles sont importées dans le téléphone et n'en sortent pas, puis les achats repartent vers MobyVault après le salon.

## Installer sur le téléphone (Android)

1. Ouvre **https://francodev06.github.io/pixel-days/** dans Chrome.
2. Menu ⋮ → **Ajouter à l'écran d'accueil** (ou **Installer l'application**).
3. Dans MobyVault (PC) : **Réglages → Pixel Days** → *Préparer les jaquettes*, puis **⤓ Pack complet**.
4. Copie le zip sur le téléphone (câble USB ou Google Drive), puis dans l'appli : **Réglages → Importer un pack**.

### Ou par le Wi-Fi (sans fichier à copier)

1. Dans MobyVault : **Réglages → Pixel Days → Synchro Wi-Fi → Activer**. L'adresse du PC (ex. `192.168.1.12:8766`) et un code de synchro s'affichent. Windows peut demander d'autoriser Python sur les réseaux privés : accepte.
2. Dans l'appli, téléphone sur le même Wi-Fi : **Réglages → Synchro Wi-Fi**, saisis l'adresse et le code (une seule fois), coche *Avec les jaquettes* la première fois, puis **⇅ Synchroniser**. Chrome demande l'accès aux appareils du réseau local : accepte.

La synchro échange tes choix (priorités, achats, offres, codes-barres, budget, avancement du tri), puis reçoit et importe le pack à jour.

**PC et téléphone toujours pareils** : fais cette première synchro sur chaque appareil où tu ouvres Pixel Days (navigateur du PC et téléphone), avec la même adresse et le même code. Ensuite elle se fait seule quand l'appli est ouverte : à l'ouverture, au retour dessus, quelques secondes après un choix et chaque minute. Le choix le plus récent gagne, jeu par jeu ; une annulation est reprise aussi. MobyVault doit être ouvert et l'appareil sur le même Wi-Fi ; sinon les choix attendent la prochaine connexion.

L'appli fonctionne alors sans réseau. Pour mettre les prix à jour, importe un pack **Données seules** : les jaquettes déjà dans le téléphone sont gardées, tout comme tes achats, offres et priorités.

## Au salon

| | |
|---|---|
| **Liste** | Tout en haut, **ce qu'il me reste à trouver** : indispensables, envies, bonus, avec leur total estimé (mon prix max, sinon la cote), comparé au budget restant (« manque 158 € pour les indispensables ») ; toucher une priorité filtre la liste. Puis ma liste à acheter **en sections** : Indispensables, Envies, Bonus, Sans priorité (liseré de couleur, compteur). Un jeu tient sur **une ligne, toutes éditions** (JAP / US / EU en pastilles). En haut, une seule ligne : **Console** (une par région : NES PAL, NES USA, Famicom, SNES PAL, SNES USA, Super Famicom…, avec le nombre de jeux qu'il reste à trouver sur chacune), **Rangé par** (priorité, console ou A–Z, une section par groupe), **Filtres** (ma liste ou tout le catalogue, affaires, édition, état, priorité, achetés). **Barre A–Z** sur le bord droit : glisser le pouce saute à la lettre dans la section affichée. Trois vues (bouton à droite) : **liste**, **grille** (jaquette et titre) et **mur de jaquettes** (4 par ligne) ; sur la jaquette, la priorité, ✓ si je l'ai déjà, et la meilleure offre vue ou mon prix max. |
| **Trier un par un** | Bouton sous le compteur de la liste. Un jeu à l'écran, jaquette en grand avec sa note MobyGames (verte dès 8), les mieux notés d'abord, et le jeu suivant qui attend derrière. Une rangée de quatre gros boutons sous le pouce, dans le sens des glissés : **✕ Non**, **+ Bonus**, **♥ Envie**, **★ Indispensable** ; dessous **↶ Annuler** et **Plus tard**. Ou glisser la jaquette : → envie, ← non, ↑ indispensable, ↓ plus tard ; la carte suit le doigt, un petit lancer rapide suffit, sinon elle revient en place. **Toucher la jaquette** ouvre une vidéo du jeu (recherche YouTube). **Note minimale** (≥ 6, 7 ou 8) pour ne passer que les jeux qui comptent. **Mes choix** (compteur ★ ♥ + ✕ en haut) : tout ce qui a été décidé depuis l'ouverture, du plus récent au plus ancien, chaque jeu changeable d'un appui. Trois passages : **Sans priorité** (les jeux pas encore triés), **Tout revoir** (toute la liste depuis le début, reprise là où je me suis arrêté, « Recommencer » pour repartir à zéro), **Ajouter** (les jeux du catalogue que je n'ai ni ne veux ; seulement **✕ Non** ou **♥ Je le veux**, le jeu reste **sans priorité** ; sur une console, seule son édition est ajoutée ; sur « Toutes les consoles », toutes les éditions JAP, US, PAL, « + écartés » pour revoir aussi ceux mis de côté). **État voulu** au-dessus des boutons : **Loose**, **Boxed** (boîte sans notice) ou **Complet** ; en ajout, le dernier choisi reste pour les jeux suivants. Toutes les consoles ou une seule : entre parenthèses, le nombre de jeux que je veux sur chacune, mis à jour à chaque choix. Un jeu écarté ici passe en « Pas pour l'instant » dans MobyVault à la synchro. **⟲ Réinitialiser** (en haut à droite), sur une console ou sur toute la liste, au choix : **Annuler mes choix du téléphone** (retour à la liste du pack MobyVault), **Tout remettre sans priorité** (pour tout retrier), **Vider la wishlist** (tous les jeux voulus retirés ; « Ajouter » repropose tout, écartés et sans note compris, sauf ce que j'ai déjà). Les achats ne sont jamais touchés ; deux appuis pour confirmer, puis « Annuler » pendant 10 s. Clavier : flèches, 1 2 3, Retour arrière. |
| **Déjà à toi** | Un jeu dont je possède une édition le dit clairement, dans la liste, la recherche, le scanner et la fiche : « ✓ Dans ta collection · EU complet » (en vert) ou « ✓ Acheté au salon · 22 € · stand B12 » (en cyan). Jamais de doublon acheté par erreur. |
| **Chercher** | La barre en bas, utilisable à une main. Tolère les fautes (« castelvania »), les initiales (« ff7 ») et les mots collés (« streetfighter »). Cherche aussi dans tout le catalogue. |
| **Scanner** | Code-barres lu par l'appareil photo. Un bandeau sur l'image répond tout de suite (**Recherché !**, **Déjà dans ta collection**, **Pas recherché**, **Code inconnu**) et le téléphone vibre différemment (deux longues : recherché). **Un par un** : la fiche s'ouvre. **En rafale** : les boîtes d'un stand s'empilent sous la caméra avec leur couleur, sans rien ouvrir ; je touche ensuite celles qui m'intéressent. Sur une boîte recherchée, **✓** (je l'achète) et **€** (noter une offre) ouvrent directement le bon formulaire, aussi sur le bandeau de la caméra. **Acheter en lot** : les boîtes de la rafale pour un prix global. Au premier scan d'un code inconnu, je choisis le jeu et l'appli s'en souvient. |
| **Fiche jeu** | En haut : la cote et mon prix max en grand, la meilleure offre vue, le **prix à proposer** au vendeur (« Propose 20 €, monte jusqu'à 30 € » : ~75 % de la cote ou de mon max, arrondi ; « déjà bon » si l'offre vue est en dessous), deux gros boutons **Je l'achète** et **Noter une offre**. Sous le prix, des **boutons de prix** en un appui (offre vue, mon max, cote, puis des montants ronds autour). Boutons d'édition (JAP / US / EU) pour passer d'une édition à l'autre. Puis priorité (toucher celle déjà choisie l'enlève), ce que je cherche, prix eBay et PriceCharting par édition et état, mon prix max, **offres des stands** (vert ≤ max, orange ≤ +15 %, rouge), achat (prix payé, **Jeu / Boîte / Notice** cochés, édition réelle, stand, note), **Je n'en veux plus**, **mode vendeur** (cote en grand, sans mon prix max), **▶ Vidéo** du jeu sur YouTube. Sur une console d'une seule région (SNES PAL, Super Famicom…), l'édition est celle de la console : pas de choix JAP / US / EU. |
| **Mode stand** | La puce 📍 en haut : je dis à quel stand je suis (ou je reprends un stand récent). Il est prérempli dans les offres et les achats, et en haut de la liste s'affichent les jaquettes de ce que j'y ai repéré ou acheté. **Lot** : les offres du stand achetées ensemble pour un prix global, réparti selon la cote de chaque jeu (au centime près, la somme fait le total) ; tout s'annule d'un coup. |
| **Achats** | Dépensé, reste du budget, économies par rapport à la cote, offres repérées. Mes achats en liste ou **en étagère** (jaquettes sur des planches). **Bilan du salon** : une image (nombre de jeux, dépensé, économisé, jaquettes, meilleure affaire, consoles) à garder ou partager. |
| **Réglages** | Synchro Wi-Fi avec le PC, import du pack, budget, écran toujours allumé, **export des achats** vers MobyVault. Une pastille jaune sur l'onglet compte les changements pas encore exportés ; après 2 h sans sauvegarde, un message propose **Exporter** (au plus toutes les 30 min). |
| **Raccourcis** | Appui long sur l'icône de l'appli : **Scanner** ou **Chercher** directement. |

Chaque action peut être annulée (bouton « Annuler » du message en bas). Les suppressions se confirment par un second appui.

## Après le salon

À la maison, **Réglages → Synchroniser** suffit (voir plus haut). Sinon, **Réglages → Exporter mes achats** ouvre le menu Partager d'Android (Drive, mail, Quick Share…) avec `pixeldays-achats-AAAA-MM-JJ.json` (ou `.txt` : Chrome refuse de partager un `.json`, le contenu est le même) ; sans partage possible, le fichier est téléchargé. À faire aussi pendant le salon : un téléphone perdu ne perd alors rien. Dans MobyVault : **Réglages → Pixel Days → Importer les achats du téléphone**. Les jeux achetés, prix payés, offres, priorités, jeux ajoutés au salon (étiquette « Pixel Days 2027 ») et codes-barres appris sont reportés dans la wishlist.

## Technique

HTML / CSS / JavaScript sans framework ni build, publié tel quel sur GitHub Pages (HTTPS, nécessaire pour l'installation et le hors ligne). Aucune donnée personnelle dans le dépôt.

| Fichier | Rôle |
|---|---|
| `index.html` | Vues, navigation en bas, fiche jeu, mode vendeur. |
| `sw.js` | Service worker : appli et polices en cache. À chaque ouverture avec du réseau, si un fichier a changé sur GitHub Pages, tous sont rechargés d'un coup puis l'appli propose « Recharger » (jamais une page neuve avec des scripts anciens). |
| `js/core.js` | Utilitaires, état global `S`, toast avec « Annuler ». |
| `js/db.js` | IndexedDB : pack, jaquettes, modifications, offres, codes-barres, réglages. |
| `js/zip.js` | Lecture du pack par morceaux (`File.slice`), ZIP64, deflate via `DecompressionStream`. |
| `js/data.js` | Fusion pack + modifications, prix de référence, offres, import du pack, export des achats, synchro Wi-Fi (`fetch` avec `targetAddressSpace: "local"` : Chrome autorise la page https à joindre le PC en http sur le réseau local, après accord). |
| `js/sync.js` | Mêmes choix sur tous les appareils : échange avec la version commune gardée par MobyVault, synchro automatique. |
| `js/covers.js` | Jaquettes chargées à l'affichage. |
| `js/list.js` | Liste, ce qu'il reste à trouver, filtres, vues, barre A–Z, recherche tolérante. |
| `js/sheet.js` | Fiche jeu, achat, mode vendeur. |
| `js/scan.js` | Scanner (`BarcodeDetector`), un par un ou en rafale, association des codes. |
| `js/bought.js` | Achats (liste ou étagère), budget, économies. |
| `js/tri.js` | Trier un par un : file des jeux, choix au bouton ou au glissé, annulation. |
| `js/stand.js` | Mode stand (stand courant, ce que j'y ai repéré) et achat en lot. |
| `js/recap.js` | Bilan du salon dessiné dans un `canvas`, partagé par `navigator.share`. |
| `js/settings.js` | Réglages, écran allumé (`Wake Lock`), export. |

Les modifications faites sur le téléphone sont gardées à part du pack (store `edits`). Réimporter un pack ne les efface donc pas. **Réglages → Effacer les modifications de cet appareil** les retire ; la synchro suivante reprend la version commune du PC.

Le stockage est déclaré persistant dès le démarrage (`navigator.storage.persist()`) : Android ne l'efface pas pour faire de la place.

Le pack porte `version` (format de `data.json`) : un pack plus récent que l'appli est refusé. Les éditions d'un même jeu sont réunies par la clé `fa` calculée par MobyVault (même règle que « Une version par jeu »), à défaut par le numéro du jeu.

Tests (Node 18+, sans dépendance) : `node --test` dans ce dossier.

Tester en local : `python -m http.server 8790` dans ce dossier, puis http://localhost:8790 (le hors ligne fonctionne aussi sur localhost).
