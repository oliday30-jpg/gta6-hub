# GTA 6 Hub — le site GTA 6 de la famille

Actus, guides, codes de triche, vidéos et bons plans GTA 6, en français.
Un profil par joueur : Hugo (PS5) et vous (Xbox). Le site adapte les touches, le vocabulaire (trophées / succès) et les magasins.

| Rubrique | D'où ça vient | Mise à jour |
|---|---|---|
| Actus, Guides, Promos | Flux RSS de la presse française (Jeuxvideo.com, Gamekult, Gameblog, JVFrance, Xboxygen, Google Actualités…) | Automatique, chaque nuit |
| Vidéos officielles | Chaînes YouTube (Rockstar, Jeuxvideo.com), seulement les vidéos GTA 6 | Automatique, chaque nuit |
| Codes de triche | `data/codes.json`, recoupé entre Dexerto et JVFrance | À la main |
| Ma vidéothèque | Vos liens Instagram / TikTok / YouTube | Quand vous partagez une vidéo |

---

## Tester sur le PC

```
cd "C:\Users\DangoiO1\Projets VS Code\GTA IV"
python -m http.server 8642
```
Puis ouvrir http://127.0.0.1:8642. Sans Supabase, le site est en **mode test** : les vidéos restent dans ce navigateur.

Pour rafraîchir les actus à la main : `python scripts/fetch_news.py`

---

## Mise en ligne (une seule fois, ~20 minutes)

### 1. GitHub : héberger le site
1. Sur github.com : **New repository**, nommé par exemple `gta6-hub`, en **Public**. GitHub Pages gratuit demande un dépôt public. Aucune donnée personnelle n'y est stockée : les vidéos et les comptes sont dans Supabase.
2. Envoyer les fichiers de ce dossier dans le dépôt.
3. **Settings › Pages** : Source = *Deploy from a branch*, Branch = `main`, dossier `/ (root)`.
4. Après une minute, le site est en ligne sur `https://oliday30-jpg.github.io/gta6-hub/`.
5. **Actions** : ouvrir *Mise à jour des actus GTA 6* puis **Run workflow** pour vérifier. Ensuite, ça tourne seul chaque nuit.

### 2. Supabase : comptes et vidéos synchronisés
1. Créer un compte gratuit sur supabase.com, puis **New project** (région : *Europe West (Paris)* ou *Frankfurt*).
2. **SQL Editor › New query** : coller le contenu de `supabase/schema.sql`, puis **Run**.
3. **Authentication › Sign In / Providers › Email** : **désactiver « Allow new users to sign up »**. Ainsi, personne d'autre ne peut créer de compte.
4. **Authentication › Users › Add user › Create new user** : créer le compte d'Hugo et le vôtre (e-mail + mot de passe, cocher *Auto Confirm User*).
5. **Authentication › URL Configuration** : *Site URL* = l'adresse GitHub Pages de l'étape 1.
6. **Project Settings › API** : copier *Project URL* et la clé *anon public* dans `config.js`, puis renvoyer `config.js` sur GitHub.

À la première connexion, chacun indique son prénom et sa console.

### 3. iPhone / iPad : le bouton « Partager › GTA6 »
À faire sur chaque iPhone ou iPad, dans l'app **Raccourcis** :

1. **+** pour créer un raccourci, nommé **GTA6**.
2. Touchez **ⓘ** (ou le nom en haut), puis activez **Afficher dans la feuille de partage**. Types acceptés : **URL** et **Texte**.
3. Ajoutez les actions dans cet ordre :
   1. **Recevoir** *URL et Texte* depuis **Partager** (bloc proposé automatiquement en haut).
   2. **Encoder l'URL**, avec *Entrée du raccourci*.
   3. **Texte** : `https://oliday30-jpg.github.io/gta6-hub/?ajouter=` suivi de la variable *Texte encodé en URL*.
   4. **Ouvrir les URL**, avec *Texte*.
4. Dans Instagram : **Partager (avion en papier) › Plus / ⋯ › GTA6**. Le site s'ouvre avec la fenêtre « Enregistrer » déjà remplie : un toucher sur **Enregistrer** suffit.

Le raccourci ouvre Safari : connectez-vous une fois au site **dans Safari** et la session reste active.

Astuce : dans Safari, **Partager › Sur l'écran d'accueil** ajoute une icône du site sur l'iPhone.

---

## Personnaliser

- **Ajouter un site d'actus** : une ligne dans `FLUX_ARTICLES`, en haut de `scripts/fetch_news.py`.
- **Ajouter une chaîne YouTube** : une ligne dans `CHAINES_YOUTUBE`, au même endroit. Pour trouver l'identifiant (`UC…`) : sur la page de la chaîne, **Plus d'infos › Partager la chaîne › Copier l'ID de la chaîne**.
- **Corriger un code** : modifier `data/codes.json`. Le champ `fiab` vaut `2 sources`, `1 source` ou `à confirmer`.

## Bon à savoir

- Les vidéos Instagram ne sont pas téléchargées : le site garde le lien et affiche la vidéo intégrée. Si l'auteur la supprime ou passe son compte en privé, elle disparaît aussi du site.
- Les articles restent sur les sites d'origine. Le site affiche le titre et un court résumé, avec un lien vers l'article.
