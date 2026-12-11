# Administration

[← Sommaire](../README.md)

Espace réservé aux admins pour publier des [actualités](./news-and-events.md) directement sur le site, sans pull request.

## Rôle admin

- Un compte est admin quand `app_metadata.role` vaut `"admin"` (`adminConfig.role`, `src/config/admin.ts`). Seule la clé service-role peut écrire `app_metadata` : un utilisateur ne peut pas se donner le rôle lui-même. `user_metadata` (modifiable par l'utilisateur) n'est jamais lu pour les droits.
- `isAdminUser` / `getCurrentAdmin()` (`lib/supabase/session.ts`) : le compte est relu auprès du fournisseur d'authentification (`auth.getUser()`) à chaque appel, donc un retrait de droits s'applique tout de suite.
- `GET /api/auth/session` renvoie `isAdmin` à son propriétaire ; le menu du compte affiche alors **« Administration »**.

### Créer ou retirer un admin

Avec `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` dans `.env` ou `.env.local` :

```bash
npm run admin -- grant prenom@exemple.fr    # donne le rôle ; crée le compte s'il n'existe pas
npm run admin -- revoke prenom@exemple.fr   # retire le rôle
npm run admin -- list                       # liste les admins
```

Si l'adresse n'a pas de compte, `grant` le crée (e-mail confirmé) après avoir demandé un pseudo facultatif et un mot de passe masqué : 12 caractères minimum, minuscule, majuscule, chiffre et caractère spécial. Pour un compte existant, il ne touche qu'au rôle. Script : `scripts/admin.mjs`.

## Pages

Toutes en `noindex`, exclues de `robots.txt` (`/admin`) et rendues à chaque requête. Chaque page vérifie elle-même le rôle (pas le layout, qui n'est pas re-rendu à la navigation) : un visiteur déconnecté ou un compte non admin reçoit une 404.

- `/admin` → redirige vers `/admin/actualites`.
- `/admin/actualites` : tous les articles, les plus récents d'abord. Ceux publiés depuis l'admin (badge « Admin ») ont « Voir », « Modifier » et « Supprimer » (avec confirmation) ; ceux du dépôt (badge « Fichier du dépôt ») sont en lecture seule.
- `/admin/actualites/nouveau` et `/admin/actualites/<slug>` : formulaire `components/admin/NewsEditor.tsx`. Titre (compteur 70), slug proposé à partir du titre (`slugifyNewsTitle`) puis figé après publication, description (compteur 110 à 160), dates (bouton « Aujourd'hui » pour la mise à jour), auteur, mots-clés séparés par des virgules, chapeau, blocs (intertitre, paragraphe, liste à un élément par ligne ; monter, descendre, supprimer) et sources. Le formulaire valide en direct avec `parseNewsArticle`, le même validateur que les fichiers et que le serveur.

## Images

- **Image en avant** (facultative, conseillée) : carte « Image en avant » du formulaire. Affichée en haut de l'article, sur sa carte dans `/actualites`, en fond de l'image de partage et en premier dans le JSON-LD. Format paysage, 1200 px de large au moins (Google Discover).
- **Images dans le texte** : bouton « + Image » parmi les blocs, déplaçable comme les autres.
- Chaque image : choix du fichier ou glisser-déposer (`components/admin/ImageField.tsx`), aperçu, **texte alternatif obligatoire**, légende et crédit photo facultatifs, « Remplacer », « Retirer ».
- Dans le navigateur, `prepareImageForUpload` (`utils/image-upload.ts`) envoie tel quel un JPEG, PNG ou WebP de 4 Mo et 2400 px au plus ; sinon (grande photo, HEIC sur Safari…) il la redessine en JPEG, 2400 px sur le plus grand côté. Vercel refuse les corps de plus de 4,5 Mo.
- `POST /api/admin/news/images` (multipart, champ `file`) : admin requis, 60 envois / 10 min. Le format et la taille sont lus dans les octets du fichier (`readImageMeta`, `utils/image-meta.ts` : JPEG, PNG, WebP ; le type déclaré est ignoré, le SVG refusé), 40 mégapixels max. Le fichier va dans le bucket public `news-images` de Supabase Storage sous `AAAA/MM/<uuid>.<ext>` (cache 1 an) → `{ src, width, height }`. Le bucket est créé au premier envoi s'il manque (public, 4 Mo, JPEG/PNG/WebP seulement).
- À l'enregistrement d'un article, le serveur refuse toute image qui n'est ni dans `public/` ni dans le bucket de **notre** projet Supabase (`articleImagesAllowed`, `lib/news-images.ts`). `next.config.ts` n'autorise `next/image` que sur ce même hôte et ce chemin.
- Supprimer un article ou retirer une image ne supprime pas le fichier du bucket (une image peut servir ailleurs).

## Écriture et mise à jour du site

Routes `POST /api/admin/news`, `PUT` et `DELETE /api/admin/news/<slug>` : voir [routes internes](../api/internal-routes.md#administration). Les articles vont dans la table `news_articles` ([schéma](../database/schema.md)). La lecture publique passe par `unstable_cache` (tag `news`, 1 h) ; chaque écriture appelle `revalidateNews`, qui invalide ce tag, `/actualites`, la page de l'article et `/sitemap.xml` : le changement est visible à la visite suivante.

## Mise en place

1. Exécuter `supabase/migrations/002_news_articles.sql` dans l'éditeur SQL Supabase. Le bucket `news-images` se crée tout seul au premier envoi d'image.
2. `npm run admin -- grant <e-mail>`.
3. Se connecter sur le site, puis menu du compte → « Administration ».
