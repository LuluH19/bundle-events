# Design system

[← Sommaire](../README.md)

Charte « Nuit de concert, billet rouge » : un bleu nuit pour les fonds et le texte, un seul rouge réservé à l'action principale, des couleurs par mode de transport distinctes de la marque. Rien d'autre ne cherche à attirer l'œil. Le logo reste celui du projet (`public/favicon/favicon.svg`).

## Thème (`src/styles/theme.css`)

Bloc `@theme` de Tailwind v4.

### Polices (chargées dans `src/app/layout.tsx` via `next/font/google`)
- **Bricolage Grotesque** — display (`--font-bricolage`, classe `font-display`), titres uniquement.
- **Figtree** — sans (`--font-figtree`), texte courant, base 16 px.
- **JetBrains Mono** — mono (`--font-jetbrains`, classe `font-mono`), horaires et codes.

### Couleurs de marque

| Token | Hex | Usage |
|---|---|---|
| `nuit` / `ink` | `#16153a` | texte, fonds sombres |
| `nuit-doux` | `#e9e8f4` | badges et étiquettes discrets |
| `billet` / `ember` | `#d23f24` | bouton principal uniquement (blanc dessus : 4,7:1) |
| `billet-600` | `#b8361d` | survol du bouton principal |
| `billet-soft` | `#fde8e3` | fond des « Changement à … », plage du calendrier |
| `ok` / `ok-soft` | `#0b7f58` / `#e2f4ec` | « Réservé », progression, notes d'hôtel |
| `page` | `#f5f6fa` | fond de page |
| `line` | `#e3e4ee` | bordures |
| `slate-500` / `slate-400` | `#5a5b78` / `#6f7090` | textes secondaires (≥ 4,5:1 sur blanc) |
| `navy` | `#0e3c60` | bleu du logo, fond des photos manquantes |

Les anciens noms (`ink`, `ember`, `ember-soft`…) restent définis et pointent vers la nouvelle palette.

### Couleurs de transport (#27, #40)

| Mode | Token | Hex |
|---|---|---|
| Ligne urbaine | `segmentColor` | `#096978` (trait continu et nom de ligne) |
| Train | `train` | `#1f5bea` |
| Bus / car | `bus` | `#0b7f58` |
| Avion | `plane` | `#7340e0` |
| Voiture | `car` | `#a66300` |
| Marche | `walk` | `#5a5b78` (trait pointillé) |

Couleurs définies par `segmentColor` et `MODE_COLOR` dans `src/utils/constants/transport.ts`, utilisée par la carte (`TravelMap`), les barres de modes et les étiquettes. Une couleur est toujours accompagnée d'une icône et d'un libellé.

## Globals (`src/styles/globals.css`)

- `.font-display`, `.eyebrow` (label uppercase 12px, `letter-spacing: 0.12em`), `.scroll-slim`, `.no-scrollbar`.
- Animations `animate-fade-in`, `animate-sheet-up`, `md:animate-slide-in`, `md:animate-fade-up` (panneaux), désactivées si `prefers-reduced-motion`.
- Contour de focus clavier bleu (`--color-train`) sur `:focus-visible`. Exception : la liste ouverte d'un `Dropdown` (`.dropdown-list`) n'a pas de contour, l'option active est déjà surlignée et suivie par `aria-activedescendant`.
- Champs de la barre de recherche (`.search-field`, `globals.css`) : pas de contour bleu. Le champ actif passe en blanc avec un filet `ink` de 2 px et une ombre douce, et sa pastille d'icône passe en `ink` avec l'icône blanche. Même traitement pour le bouton « Quand ? » au focus clavier. Un champ signalé manquant par « Voir mon voyage » (`.search-field-missing`, issue #190) garde un filet `ember-ink` de 2 px, même au focus, et le message, au-dessus de la barre pour ne pas passer sous les listes de suggestions, est en blanc sur le fond `nuit`, comme les autres messages de la barre. Le bouton reste rouge mais atténué (`aria-disabled:opacity-45`) : il n'est pas `disabled`, pour pouvoir expliquer ce qui manque.

## Composants

- **`ui.tsx`** — icônes SVG (`IconExternal`, `IconChevron`, `IconCalendar`, `IconInfo` ajoutées), `MODE_ICON`, primitives `Eyebrow`, `Chip`, `Button`.
- **`Sheet.tsx`** — panneau générique : feuille qui monte du bas sur mobile ; sur ordinateur tiroir latéral (`variant="drawer"`), fenêtre centrée (`variant="modal"`) ou menu ouvert sous le bouton qui l'a ouvert (`anchor`, placement par `popoverPlacement` dans `utils/date-picker.ts` : en dessous, sinon au-dessus, sinon calé en haut de l'écran, sans voile sombre). `wide` passe la largeur à 720 px. Échap ferme, défilement de la page bloqué, le focus revient au bouton d'ouverture à la fermeture.
- **`trip/ShareTripButton.tsx`** — bouton « Partager mon voyage » en haut de Ton voyage (sous le titre, avant « Modifier la recherche ») et en haut de Réserver (à droite de « Envoie le même plan à toute ta bande. ») : pastille `bg-nuit` texte blanc, `IconShare`, jamais rouge (le `billet` reste à « Réserver »). Il ouvre `SaveBundleModal.tsx`, dont le bouton QR code porte `IconQr` (`ui.tsx`). Pas de bouton de partage flottant.
- **`feedback/FeedbackButton.tsx`** — bouton flottant « Ton avis » en bas à gauche, sur toutes les pages (monté dans `app/layout.tsx`) : pastille blanche `ring-line` avec ombre, pastille `ink` + `IconChat`, `IconExternal`. Sur mobile, seule la pastille reste (44 px, même `aria-label`) pour ne pas couvrir le contenu. Il ouvre le quiz dans un nouvel onglet (`feedbackConfig.quizUrl`, `src/config/feedback.ts`). `z-30`, donc sous les `Sheet` ; sur Ton voyage et Réserver il remonte au-dessus de la barre d'action fixe sur mobile (`bottom-[88px] lg:bottom-5`). À gauche, loin des actions du voyage. Jamais rouge : le `billet` reste à l'action principale.
- **`feedback/EndOfTripQuiz.tsx`** — sur Réserver, une `Sheet` modale « Ton voyage est prêt ! » s'ouvre 6 s (`endPopupDelayMs`) après que le visiteur a fait son choix sur les cookies, jamais par-dessus le bandeau cookies : rappel que c'est un projet étudiant, bouton sombre « Répondre au quiz ↗ » et bouton « Plus tard ». Fermée ou quiz ouvert (depuis la fenêtre ou le bouton flottant), elle ne revient plus sur ce navigateur (`localStorage` `be-quiz-seen`, lu dans un `try/catch`).
- **`layout/Header.tsx`** — en-tête collant sur toutes les pages, en trois colonnes : logo à gauche, menu centré, compte à droite. Le menu (`layout/HeaderNav.tsx`, `nav` « Navigation principale ») mène à « Événements » et « Actualités » : pastilles `font-semibold`, `slate-500` au repos, page en cours sur fond `mist` en `ink` avec `aria-current="page"`. Tient sans débordement dès 320 px.
- **`layout/AccountMenu.tsx`** — à droite de l’en-tête. Déconnecté : pastille blanche « Se connecter » avec `IconUser` (icône seule sous `sm:`, nom accessible conservé), qui ouvre `AuthModal`. Connecté : initiale du pseudo sur fond `nuit` + pseudo dès `md:`, menu « Mon compte » / « Mes voyages » / « Me déconnecter ». Masqué si la connexion n'est pas configurée.
- **`auth/AuthModal.tsx`** — `Sheet` modal qui enchaîne trois formulaires (`auth/AuthForms.tsx`) : « Connexion » (e-mail, mot de passe, « Mot de passe oublié ? », case « Rester connecté sur cet appareil pendant 30 jours », bouton principal « Me connecter », lien « Créer un compte »), « Créer un compte » (e-mail → « Recevoir mon lien d'inscription », puis confirmation verte) et « Mot de passe oublié ». Mêmes formulaires sur `/connexion`.
- **`auth/fields.tsx`** — champs des comptes : `INPUT_CLASS` (fond blanc, `border-line`, focus filet `ink` + halo léger via `.field-input`, jamais le contour bleu), `PasswordField` (bouton œil `IconEye` / `IconEyeOff` « Afficher / Masquer le mot de passe », et avec `withRules` une jauge en 4 segments `billet` → `car` → `ok` + la liste des critères cochés en `ok`), `RememberMe`, `FormError` (`billet-soft`), `SentNotice` (`ok-soft`).
- **`auth/AuthPageShell.tsx`** — gabarit des pages `/connexion`, `/inscription/finaliser`, `/connexion/nouveau-mot-de-passe` : header, carte blanche centrée `max-w-md`, titre `font-display`, pied de page. **`auth/AccountView.tsx`** (`/compte`) : sections blanches avec pastille `nuit` (`IconUser`, `IconHome`, `IconLock`) pour Profil, Adresse de domicile et Mot de passe ; boutons `dark` ou `ghost`, jamais rouge.
- **`HomeAddressModal.tsx`** — `Sheet` modal « Mon adresse de domicile » ouverte depuis le menu du compte : l'adresse enregistrée dans un bloc `page` avec `IconHome` sur pastille `ink`, un champ de recherche d'adresse et sa liste, bouton `dark` « Enregistrer cette adresse », bouton `ghost` « Supprimer mon adresse ». `IconHome` est aussi dans `ui.tsx`. `IconClock` (statut « À finaliser » de « Mes voyages ») aussi.
- **`trip/SaveToAccount.tsx`** — encart blanc `ring-line` sous la progression de Réserver : pastille `nuit` + `IconBookmark`, titre « Garde ce voyage dans ton compte », bouton `dark` (« Me connecter » ou « Ajouter à mes voyages », pleine largeur sur mobile). Une fois ajouté : pastille `ok-soft` + `IconCheck`, « Dans tes voyages » et le lien « Voir mes voyages ». Pas de rouge : le bouton principal de l'écran reste la réservation.
- **`CookieBanner.tsx`** — carte blanche en bas de l'écran (pleine largeur sur mobile, à gauche et 28 rem max dès `md:`). « Tout refuser » et « Tout accepter » ont le même bouton `dark` : jamais de rouge ni de bouton plus visible pour accepter. « Personnaliser » et « Gérer les cookies » ouvrent un `Sheet` modal.
- **`layout/LegalPage.tsx`** — gabarit des pages `/confidentialite` et `/cookies` : en-tête, date de mise à jour, `h1` `font-display`, chapeau, sections `H2` / `P` / `UL`, contact en pied d'article, puis le pied de page commun `layout/Footer.tsx` (aussi sur `/connexion/confirmer`). Colonne `max-w-3xl`.
- **`DateRangePicker.tsx`** — calendrier en plage + heures facultatives : ni bascule ni cases Aller / Retour, une ligne d'aide (`aria-live`) au-dessus du calendrier indique la date attendue ; bande continue `billet-soft` entre les deux dates, aperçu au survol (bande `billet-soft/60`, jour de retour cerclé `billet`).
- **`LoadingScreen.tsx`** / **`LogoLoader.tsx`** — écran d'attente : logo animé (étoile seule, sans orbite statique ni trait vers le centre) : un tracé orange part du pied gauche, passe en bas vers la droite, monte à droite, passe en haut, redescend à gauche et finit au centre de l'étoile, sa traînée s'effaçant derrière lui (3 couches `logo-trail-head/mid/tail`, dessinées au-dessus de l'étoile, dont l'épaisseur double progressivement) ; l'étoile pulse. Sans animation si `prefers-reduced-motion`. Titre et messages adaptés au voyage via `loadingCopy(roundTrip, withHotel)` (`src/utils/loading.ts`) : « On prépare ton aller-retour / aller simple », messages aller, hôtel, retour (retour seulement en aller-retour). Animations `logo-*` et `loading-bar` dans `globals.css`.
- **`layout/PageShell.tsx`** — gabarit des pages de contenu (`/evenements`, `/actualites`) : `Header` inchangé, fil d'Ariane (`nav` « Fil d'Ariane », une seule ligne, dernier élément `aria-current="page"` tronqué), contenu sur fond `page`, pied de page commun `layout/Footer.tsx` (le même que sur l'accueil) avec les liens « Organiser un voyage », « Événements », « Actualités », les liens légaux et l'Instagram. Titres `font-display` 34/48 px, cartes blanches `ring-line` comme « Des idées de sortie ».
- **`components/trip/`** — `Steps` (progression horizontale `StepsInline` ; `StepBar` : barre en haut d'écran avec la progression et l'action principale à droite sur ordinateur, barre fixe en bas sur mobile, même place sur Ton voyage et Réserver ; les libellés tiennent sur une ligne, et sous 360 px seule l'étape en cours garde le sien ; `billet` sur Ton voyage, `dark` sur Réserver où les liens des cartes portent déjà le rouge), `Leg` (faits, barre de modes, segments, horaires SNCF), `OptionList`, `ModeFilter`, `HotelPicker`, `TripMap`, `TripPanels`.
- **`EventDateFilter.tsx`** — filtre « Quand » partagé par « Des idées de sortie » et `/evenements` (avec le hook `useEventDateFilter`) : un `Dropdown` (Toutes les dates, Aujourd'hui, Ce week-end, Cette semaine, Ce mois-ci, Choisir un jour) ; « Choisir un jour » ajoute un champ date natif (« Jour choisi », `min` = aujourd'hui, `max` = aujourd'hui + 400 jours) en pastille blanche `ring-line` comme le bouton du `Dropdown`. Il est placé par `EventFilters.tsx`.
- **`EventFilters.tsx`** — bloc de filtres unique des événements, sur l'accueil (« Des idées de sortie ») et sur `/evenements` : `Dropdown` « Type », `Dropdown` « Ville », puis `EventDateFilter`, dans un groupe « Filtrer les événements ». Ne pas recréer ces filtres à la main sur une page : réutiliser ce composant pour qu'ils restent identiques.
- **Carte « À la une »** — sur les cartes d'événements (`EventsBrowser.tsx`, idées de l'accueil), un événement majeur (`featureMajorEvents`, 3 au plus par liste) passe en tête avec `ring-2 ring-billet` au lieu de `ring-1 ring-line` et un `Chip` « À la une » à droite de l'icône billet.
- **`trip/ModeFilter.tsx`** — puces de filtre par transport en haut des panneaux « Changer l'aller / le retour » (groupe « Filtrer par transport »). Pastilles : blanche `ring-line`, active en `nuit` texte blanc, `aria-pressed`. Chaque puce porte l'icône `MODE_ICON` (couleur `MODE_COLOR` quand elle est inactive), le libellé `MODE_SHORT` et le nombre de trajets en `font-mono`. Seuls les modes présents sont proposés, et le filtre n'apparaît pas s'il n'y a qu'un mode. Le nombre de trajets affichés est annoncé aux lecteurs d'écran (`aria-live`). Logique pure dans `src/utils/transport-filter.ts`.

## Cartes « Des idées de sortie »

Toutes les cartes d'une ligne ont la même hauteur. Le titre de la sortie est toujours en haut, sous l'icône. La ville et la date sont toujours collées en bas de la carte (`flex-col` + `mt-auto`), même quand les titres n'ont pas le même nombre de lignes.

Règle générale (issue #263) : un élément qui a l'air cliquable (carte blanche à contour, survol, curseur main) doit réagir au clic. Une carte d'actualité est cliquable en entier (lien du titre étiré sur la carte avec `after:absolute after:inset-0`).

## Alignement horizontal

Tout le contenu des pages suit le même axe : conteneur `mx-auto max-w-6xl` avec la marge **à l'intérieur** (`px-4 md:px-8`). Les fonds pleine largeur (hero, pied de page) portent la couleur ou l'image, et le conteneur à l'intérieur porte la marge. L'en-tête (logo) garde sa propre marge, sur toute la largeur.

Le pied de page (`components/layout/Footer.tsx`, rendu par `BundleBuilder` sous `<main>` sur l'accueil, Ton voyage et Réserver, et par `PageShell` sur les pages de contenu) affiche le copyright, les liens internes « Organiser un voyage », « Événements », « Actualités », les liens légaux « Confidentialité », « Cookies » et « Gérer les cookies » (ce dernier rouvre les réglages du bandeau cookies), et le lien vers le compte Instagram (`IconInstagram` + `@bundleevent`, ouvert dans un nouvel onglet). L'URL est dans `src/config/social.ts` (`socialConfig`). Il garde de la place en bas pour ne pas passer sous les éléments fixes : `pb-24` par défaut (bouton flottant « Ton avis »), `bottomSpace="mobile"` sur Ton voyage (barre Total + Réserver et « Ton avis » au-dessus sur mobile), `"always"` sur Réserver (bouton flottant « Ton avis »). Le copyright précise « projet étudiant ».

## Ton éditorial

Tutoiement, phrases courtes, verbes d'action. On nomme les choses comme le voyageur (« hôtel », « trajet », « voyage ») et pas comme le code (« bundle », « segment »). Les boutons disent où ils mènent : « Réserver sur Trainline ↗ ».

## Images

- `public/images/concert-crowd-hd.jpg` — photo de Nainoa Shizuru sur Unsplash (`photo-1459749411175-04bf5292ceea`, 2400 × 1600 pour rester nette en plein écran) : fond de l'accueil et carte événement. La licence Unsplash n'impose pas de créditer l'auteur, le crédit n'est donc plus affiché. Le nom de fichier a changé lors du passage en haute définition, pour que le cache d'images de Next ne resserve pas l'ancienne version de 800 px.
- `public/images/tgv.jpg` — photo de snap wander sur Unsplash (licence Unsplash) : cartes de trajet en train.
- Photos d'hôtels : fournies par LiteAPI (`static.cupid.travel`).

## Icône d'onglet

`public/favicon/logo-star.svg` : étoile détaillée + orbite complète (arc gauche, arc droit et arc inférieur qui part de la pointe bas-gauche et s'estompe à droite, dégradé `paint_arc`), sans le texte « BUNDLE - EVENTS », recadrée en carré. Déclarée dans `metadata.icons` (`src/app/layout.tsx`) pour les onglets clairs ; `logo-star-light.svg` (étoile claire, même dessin) pour `(prefers-color-scheme: dark)`. Replis : `logo-star-32.png`, `logo-star-48.png`, `logo-star-96.png`, `logo-star.ico` (16/32/48). `src/app/favicon.ico` est cette même étoile, donc `/favicon.ico` ne renvoie plus le triangle Next. Le manifest est généré par `src/app/manifest.ts` (`/manifest.webmanifest`) : il nomme l'app « Bundle Events » et pointe vers `/favicon/web-app-manifest-192x192.png`, `-512x512.png` et l'étoile SVG. L'image de partage `/opengraph-image` reprend l'étoile claire sur fond `nuit` (voir [../features/seo.md](../features/seo.md)).

## Cartes d'arguments de l'accueil

Les arguments de l'accueil (`REASONS` dans `HomeView.tsx`) ne sont **pas des cartes** : ils doivent se distinguer des cartes d'événements de « Des idées de sortie » (blanches, `ring-line`, cliquables) et ne pas avoir l'air cliquables (issues #263 et #265). Liste `ul` sous un sur-titre `eyebrow` « Comment ça marche » (`h2`), sans fond, sans contour, sans ombre ni effet au survol : icône à gauche dans une pastille ronde `bg-ember-soft text-ember` (40 px, `rounded-full`), titre et texte à droite. Icônes : `IconSearch` (une seule recherche), `IconSliders` (voyage modifiable), `IconShare` (lien à partager).
