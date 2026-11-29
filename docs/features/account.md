# Compte utilisateur & « Mes voyages »

[← Sommaire](../README.md)

Compte **facultatif** : on peut toujours créer et partager un voyage sans se connecter. Une fois connecté, l'accueil liste les voyages de l'utilisateur.

## Principe : le navigateur ne voit jamais la base

Toute l'authentification passe par nos propres routes. Le navigateur n'appelle jamais le fournisseur de base de données, ne reçoit ni son URL ni sa clé, et ne voit aucun cookie ou e-mail à son nom :

- `src/config/supabase.ts` importe `server-only` et ne fait plus partie du barrel `@/src/config` : un composant client qui l'importe casse le build. `src/__tests__/auth.test.ts` vérifie aussi qu'aucun fichier `"use client"` n'importe `@supabase/*`, `config/supabase` ou `lib/supabase`, et qu'aucun code ne lit `NEXT_PUBLIC_SUPABASE_*` hors de cette config.
- Variables serveur : `SUPABASE_URL`, `SUPABASE_ANON_KEY` (repli sur les anciennes `NEXT_PUBLIC_SUPABASE_*`, lues seulement côté serveur), `SUPABASE_SERVICE_ROLE_KEY`.
- Session : cookie `be-session` (`authConfig.sessionCookie`, découpé en `be-session.0`, `.1`… si besoin), `httpOnly`, `SameSite=Lax`, `Secure` en production, 30 jours (`sessionCookieOptions`, `lib/supabase/session.ts`).
- E-mails : envoyés par Brevo depuis `EMAIL_FROM` (`BundleEvent <noreply@bundleevent.me>`), gabarit maison (`utils/login-email.ts`, logo chargé depuis `siteConfig.emailLogoUrl`, l'adresse publique du site), lien vers notre domaine.
- Erreurs : les routes renvoient des codes neutres (`invalid_email`, `too_many`, `failed`…) ; le détail ne part que dans les logs serveur.

## Connexion par lien e-mail

1. Header → **« Se connecter »** (`components/layout/AccountMenu.tsx`) ouvre `LoginModal` (un `Sheet`).
2. `services/account.ts` → `requestLoginLink(email)` → `POST /api/auth/login` (`{ email }`, 1 Ko max).
3. La route limite les demandes (5 / 10 min par IP, 3 / h par adresse, 1000 / jour sur le site, `authConfig`, via `lib/rate-limit.ts`), normalise l'adresse (`utils/auth.ts`), puis appelle `auth.admin.generateLink({ type: "magiclink" })` avec la clé service-role. Cette API **n'envoie aucun e-mail** : elle crée le compte s'il n'existe pas (`verification_type: "signup"`) et renvoie un `hashed_token`.
4. On envoie notre e-mail (`sendLoginEmail`, `lib/email.ts`) : « Bienvenue… confirme ton adresse » pour un nouveau compte, « Te revoilà » sinon. Le lien pointe vers `/connexion/confirmer?jeton=<hashed_token>`. Sans `BREVO_API_KEY` hors production, le lien est écrit dans la console du serveur.
5. `/connexion/confirmer` (page `noindex`) affiche un bouton « Me connecter » au lieu de consommer le lien à l'ouverture : les antivirus de messagerie qui ouvrent les liens ne le grillent pas. Politique de référent `same-origin` : l'adresse avec le jeton n'est jamais envoyée à un autre site, mais le formulaire garde son en-tête `Origin` (avec `no-referrer`, le navigateur envoie `Origin: null` et la route répond 403 `forbidden`).
6. Le bouton poste vers `POST /api/auth/confirm`, qui vérifie l'origine, appelle `verifyOtp({ type: "email", token_hash })`, pose le cookie de session et redirige vers `/#mes-voyages`. Lien expiré ou déjà utilisé → `/connexion/confirmer?erreur=lien`. Le lien vaut 1 heure (réglage « Email OTP expiration » du projet).
7. `src/proxy.ts` rafraîchit la session à chaque requête si le cookie `be-session` est présent.
8. Connecté, le header affiche l'initiale + l'e-mail (initiale seule sur mobile). Menu : « Mes voyages », « Me déconnecter » (`POST /api/auth/logout`, origine vérifiée).

Côté serveur, `getCurrentUser()` renvoie `{ id, email } | null`. Côté client, `hooks/useCurrentUser.ts` lit `GET /api/auth/session` une seule fois pour toute la page (`useSession()` : `undefined` pendant le chargement, `{ available, user }` ensuite). Si l'auth n'est pas configurée, `available` vaut `false` et le bouton de connexion est masqué.

## Rattachement des voyages

Un voyage apparaît dans le compte s'il a été créé en étant connecté (`POST /api/bundles` renseigne `user_id`) ou enregistré avec la même adresse e-mail (colonne `email`, modale de partage). `GET /api/me/bundles` fait deux requêtes (`user_id`, puis `email`), les fusionne sans doublon (`utils/account.ts`), trie par `updated_at` et garde les 100 derniers.

> L'e-mail de la modale de partage n'est pas vérifié : un tiers peut faire apparaître un voyage dans le compte d'une autre adresse. Aucune donnée de la victime n'est exposée.

## Adresse de domicile (#56)

- Menu du compte → **« Mon adresse de domicile »** (sous « Mes voyages », avec l'adresse enregistrée ou « Pas encore renseignée ») ouvre `HomeAddressModal` : recherche d'adresse (`searchLocation`, dès 3 caractères), choix dans la liste, **« Enregistrer cette adresse »**, et **« Supprimer mon adresse »** si une adresse existe.
- `PUT /api/me/home` (`{ label, address, coords }`, 1 Ko max, validé par `parseHomeAddress`, `utils/home-address.ts`) et `DELETE /api/me/home` : origine vérifiée, session requise, 10 modifications / 10 min par compte (`authConfig.homeUpdatesPerUser`). L'adresse est rangée dans les métadonnées du compte (`user_metadata.home`) par `auth.admin.updateUserById` avec la clé service-role : **pas de nouvelle table ni de migration**.
- `getCurrentUser()` renvoie aussi `home`, et `GET /api/auth/session` l'expose à son propriétaire : `{ user: { email, home } }`. Après un enregistrement, `setSessionHome` met à jour la session en mémoire sans recharger la page.
- Accueil : si l'utilisateur n'a pas encore touché au champ départ, l'adresse remplit le départ dès que la session est chargée, y compris à la place d'une position remplie automatiquement par la géolocalisation. Une option **« Domicile »** apparaît aussi sous « Utiliser ma position » dans les suggestions du départ.

## Ajouter un voyage à son compte (#54)

Un voyage créé sans être connecté, ou ouvert depuis un lien, n'est lié à aucun compte. Sur **Réserver**, sous la progression, un encart `components/trip/SaveToAccount.tsx` propose de le garder :

- **Déconnecté** : « Garde ce voyage dans ton compte » + **« Me connecter »**. Le voyage est mémorisé dans le navigateur (`localStorage` `be-pending-save`, `utils/pending-save.ts`), puis `LoginModal` s'ouvre. Au retour sur l'accueil connecté, `useMyBundles` l'ajoute au compte avant de charger la liste : il apparaît directement dans « Mes voyages ».
- **Connecté, voyage sans compte** : **« Ajouter à mes voyages »** → `POST /api/me/bundles/{uuid}`.
- **Déjà dans le compte** (par `user_id` ou par l'e-mail du compte) : « Dans tes voyages » + lien « Voir mes voyages ».
- **Voyage d'un autre compte** : rien n'est affiché. Le lien reste lisible par tous, comme avant.

`GET /api/me/bundles/{uuid}` renvoie `{ saved, claimable }` (`accountBundleStatus`, `utils/account-bundle.ts`). `POST` (origine vérifiée, 30 ajouts / 10 min par compte, `bundlesConfig.claimPerUser`) écrit `user_id` **seulement si le voyage n'a pas encore de compte** (`update … is user_id null`) : un compte ne peut jamais prendre le voyage d'un autre (409 `owned`). Rejouer la demande sur son propre voyage renvoie 200.

Contrôle d'accès : `GET /api/me/bundles` ne lit que les voyages dont `user_id` est l'utilisateur de la session (ou dont l'e-mail est le sien) ; un autre compte ne les voit jamais dans sa liste. Le voyage reste ouvert à toute personne qui a son lien, c'est le principe du partage.

## Liste « Mes voyages »

`components/MyBundles.tsx` (hook `useMyBundles`), rendue dans `HomeView` après le hero, seulement si connecté (ancre `#mes-voyages`). Chaque carte mène à `/{uuid}/reserver`.

## Mise en place

- Exécuter `supabase/migrations/001_bundles_user_id.sql`.
- Sur Vercel : `SUPABASE_URL` et `SUPABASE_ANON_KEY` (mêmes valeurs que les anciennes `NEXT_PUBLIC_SUPABASE_*`), puis supprimer `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `NEXT_PUBLIC_SUPABASE_URL` peut être retirée une fois `SUPABASE_URL` posée. `BREVO_API_KEY` et `EMAIL_FROM` sont requis en production.
- Aucun gabarit d'e-mail ni « Redirect URL » à configurer dans le dashboard : il n'envoie plus rien lui-même.
