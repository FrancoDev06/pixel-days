# Pixel Days

Appli téléphone **hors ligne** pour la Pixel Days 2027 (15–16 mai 2027) : ma wishlist rétro console par console, les prix eBay et PriceCharting, mon prix max, les offres repérées sur les stands, les achats et le budget.

Les données viennent de [MobyVault](../wishList) (projet voisin). Elles sont importées dans le téléphone et n'en sortent pas, puis les achats repartent vers MobyVault après le salon.

## Installer sur le téléphone (Android)

1. Ouvre **https://francodev06.github.io/pixel-days/** dans Chrome.
2. Menu ⋮ → **Ajouter à l'écran d'accueil** (ou **Installer l'application**).
3. Dans MobyVault (PC) : **Réglages → Pixel Days** → *Préparer les jaquettes*, puis **⤓ Pack complet**.
4. Copie le zip sur le téléphone (câble USB ou Google Drive), puis dans l'appli : **Réglages → Importer un pack**.

L'appli fonctionne alors sans réseau. Pour mettre les prix à jour, importe un pack **Données seules** : les jaquettes déjà dans le téléphone sont gardées, tout comme tes achats, offres et priorités.

## Au salon

| | |
|---|---|
| **Liste** | Ma liste à acheter **en sections** : Indispensables, Envies, Bonus (liseré de couleur, compteur). Un jeu tient sur **une ligne, toutes éditions** (JAP / US / EU en pastilles). Une puce par console (Mega Drive et Genesis ensemble). Filtres : affaires, édition, état, priorité, achetés. Affichage en liste ou en grille de jaquettes. |
| **Déjà à toi** | Un jeu dont je possède une édition s'affiche en vert (« ✓ Déjà à toi · EU complet »), dans la liste, la recherche, le scanner et la fiche : jamais de doublon acheté par erreur. |
| **Chercher** | La barre en bas, utilisable à une main. Tolère les fautes (« castelvania »), les initiales (« ff7 ») et les mots collés (« streetfighter »). Cherche aussi dans tout le catalogue. |
| **Scanner** | Code-barres lu par l'appareil photo. Au premier scan, je choisis le jeu et l'appli s'en souvient. |
| **Fiche jeu** | En haut : la cote et mon prix max en grand, la meilleure offre vue, deux gros boutons **Je l'achète** et **Noter une offre**. Boutons d'édition (JAP / US / EU) pour passer d'une édition à l'autre. Puis priorité, ce que je cherche, prix eBay et PriceCharting par édition et état, mon prix max, **offres des stands** (vert ≤ max, orange ≤ +15 %, rouge), achat (prix payé, état et édition réels, stand, note), **mode vendeur** (cote en grand, sans mon prix max). |
| **Achats** | Dépensé, reste du budget, économies par rapport à la cote, offres repérées. |
| **Réglages** | Import du pack, budget, écran toujours allumé, **export des achats** vers MobyVault. |

Chaque action peut être annulée (bouton « Annuler » du message en bas). Les suppressions se confirment par un second appui.

## Après le salon

**Réglages → Exporter mes achats** crée `pixeldays-achats-AAAA-MM-JJ.json`. Dans MobyVault : **Réglages → Pixel Days → Importer les achats du téléphone**. Les jeux achetés, prix payés, offres, priorités, jeux ajoutés au salon (étiquette « Pixel Days 2027 ») et codes-barres appris sont reportés dans la wishlist.

## Technique

HTML / CSS / JavaScript sans framework ni build, publié tel quel sur GitHub Pages (HTTPS, nécessaire pour l'installation et le hors ligne). Aucune donnée personnelle dans le dépôt.

| Fichier | Rôle |
|---|---|
| `index.html` | Vues, navigation en bas, fiche jeu, mode vendeur. |
| `sw.js` | Service worker : appli et polices en cache. **Changer `VERSION` à chaque publication.** |
| `js/core.js` | Utilitaires, état global `S`, toast avec « Annuler ». |
| `js/db.js` | IndexedDB : pack, jaquettes, modifications, offres, codes-barres, réglages. |
| `js/zip.js` | Lecture du pack par morceaux (`File.slice`), ZIP64, deflate via `DecompressionStream`. |
| `js/data.js` | Fusion pack + modifications, prix de référence, offres, import du pack, export des achats. |
| `js/covers.js` | Jaquettes chargées à l'affichage. |
| `js/list.js` | Liste, filtres, recherche tolérante. |
| `js/sheet.js` | Fiche jeu, achat, mode vendeur. |
| `js/scan.js` | Scanner (`BarcodeDetector`) et association des codes. |
| `js/bought.js` | Achats, budget, économies. |
| `js/settings.js` | Réglages, écran allumé (`Wake Lock`), export. |

Les modifications faites sur le téléphone sont gardées à part du pack (store `edits`). Réimporter un pack ne les efface donc pas. Elles sont effacées seulement par **Réglages → Effacer mes modifications**, une fois importées sur le PC.

Tester en local : `python -m http.server 8790` dans ce dossier, puis http://localhost:8790 (le hors ligne fonctionne aussi sur localhost).
