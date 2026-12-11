# Forge : nutrition, muscu, sommeil et récupération (Android, 100 % gratuit)

> Version 1.3 : profil avec calcul automatique des besoins, mode cardio (tapis incliné, montre, 50 % ajoutés au budget), créatine optionnelle, **web app iPhone** (GitHub Pages).
> Version 1.2 : analyse de la journée (qui apporte quoi + remplacements), produit entier au scanner, couleurs par type de bloc, détail du score de sommeil, notifications et IA plus fiables.
> Version 1.1 : saisie texte avec ton assiette réelle, Coach, vraies notifications de rappel, animations, sommeil corrigé, nouvelle direction artistique.

Application Android native (Capacitor 8 + React 19 + TypeScript + Vite + Tailwind 4) avec :

- une base **SQLite native** dans le stockage privé de l'app, une sauvegarde JSON quotidienne automatique dans `Documents/Forge_Backups/` et l'export / import manuel ;
- l'analyse IA via **Google AI Studio** (ta clé gratuite) : photo d'assiette mise à l'échelle avec la circonférence réelle, étiquettes, texte et voix, avec bascule automatique vers le modèle de secours ;
- le scan de **code-barres** (Open Food Facts + cache hors-ligne) ;
- un carnet de muscu avec chrono de repos, PR et 1RM, le suivi du sommeil, un moteur de récupération musculaire, des photos privées et des statistiques croisées ;
- un **Coach** : pistes d'amélioration calculées sur tes données, conseils par thème, projection « plus que X jours avant ton poids cible ».

---

## Arborescence

```
macroai/
├── .github/workflows/build-apk.yml   ← compilation automatique de l'APK dans le cloud
├── capacitor.config.ts               ← identité de l'app (com.macroai.app), plugins natifs
├── index.html · vite.config.ts · tsconfig.json · package.json · package-lock.json
├── keystore/macroai.keystore         ← signature fixe : les mises à jour gardent tes données
├── resources/android/res/            ← icônes, splash noir, icône de notification, règles de sauvegarde
├── scripts/prepare-android.mjs       ← génère/patche le projet Android (CI et local)
└── src/
    ├── main.tsx · App.tsx · index.css · types.ts
    ├── db/        driver SQLite (natif + web), migrations, données de départ, requêtes
    ├── lib/       Gemini, Open Food Facts, récupération, sommeil, lissage, sauvegardes, caméra, scanner, voix…
    ├── services/  orchestration (récupération musculaire, ajout d'aliments)
    ├── store/     état global (navigation, réglages, chrono de repos)
    ├── hooks/     requêtes réactives, bouton retour Android
    ├── components/ UI (feuilles, calendrier, graphiques SVG, cartes…)
    └── screens/   Accueil, Journal, Ajout (photo/code-barres/étiquette/texte/manuel/favoris),
                   Muscu, Suivi (sommeil, poids, photos, stats), Réglages, Introduction
```

Le dossier `android/` n'est **pas** versionné : il est régénéré à l'identique par `scripts/prepare-android.mjs`.

---

## Guide pas à pas : de zéro à l'app installée

### Étape 1 : créer ta clé API gratuite (Google AI Studio)

1. Sur ton ordinateur ou ton téléphone, ouvre **https://aistudio.google.com/apikey**.
2. Connecte-toi avec ton compte Google et accepte les conditions si on te le demande.
3. Clique sur **« Create API key »** (Créer une clé API). Si on te demande un projet, choisis celui proposé par défaut.
4. Copie la clé qui commence par `AIza…` et garde-la de côté (notes, mail à toi-même…).
5. Ne la publie nulle part : elle ne doit pas aller dans le code ni sur GitHub. Tu la colleras directement dans l'app à l'étape 4.

### Étape 2 : mettre le projet sur GitHub (gratuit, sans rien installer)

1. Décompresse `Forge.zip` sur ton ordinateur : tu obtiens un dossier `macroai`.
2. Crée un compte sur **https://github.com** (gratuit) si tu n'en as pas.
3. En haut à droite, clique sur **+** → **New repository**.
   - Repository name : `macroai`
   - Choisis **Private** (recommandé)
   - Ne coche **aucune** case (pas de README, pas de .gitignore)
   - Clique sur **Create repository**.
4. Sur la page du dépôt vide, clique sur le lien **« uploading an existing file »**.
5. GitHub accepte au maximum 100 fichiers par envoi. Le projet en compte un peu plus, donc l'envoi se fait **en 2 fois** :
   - **Envoi 1** : ouvre le dossier `macroai` sur ton ordinateur et glisse **uniquement le dossier `src`** dans la page GitHub. Attends la fin du chargement, puis clique en bas sur **Commit changes**.
   - **Envoi 2** : dans le dépôt, clique sur **Add file** → **Upload files**. Sélectionne **tout le reste** du contenu de `macroai` (`keystore`, `resources`, `scripts`, `package.json`, `package-lock.json`, `capacitor.config.ts`, `index.html`, `tsconfig.json`, `vite.config.ts`, `README.md`…), glisse-le dans la page, puis clique sur **Commit changes**.
   Attention : glisse le contenu du dossier `macroai`, pas le dossier lui-même. Sur la page du dépôt, `package.json` doit apparaître directement à la racine.
6. Vérifie que la racine du dépôt contient bien `src`, `keystore`, `resources`, `scripts` et `package-lock.json`.
7. **Ajoute le fichier de compilation.** Les dossiers commençant par un point (`.github`) sont souvent cachés, donc on le crée à la main :
   - sur la page du dépôt, clique sur **Add file** → **Create new file** ;
   - dans le nom du fichier, tape exactement `.github/workflows/build-apk.yml` (les `/` créent les dossiers) ;
   - ouvre le fichier `.github/workflows/build-apk.yml` du zip avec un éditeur de texte (Bloc-notes, TextEdit), copie **tout** son contenu et colle-le ;
   - clique sur **Commit changes…** puis encore sur **Commit changes**.

> Si `.github/workflows/build-apk.yml` apparaît déjà dans le dépôt après l'étape 5, saute le point 7.

### Étape 3 : compiler l'APK

#### Méthode A (recommandée) : GitHub Actions, dans le cloud, gratuit

1. Dans ton dépôt, ouvre l'onglet **Actions**. Si GitHub demande d'activer les workflows, clique sur **I understand… enable them**.
2. La compilation **« Build APK »** démarre toute seule après le commit. Sinon, clique sur **Build APK** à gauche → **Run workflow** → **Run workflow**.
3. Attends la coche verte ✅ (environ 4 à 6 minutes la première fois, puis 2 à 3 minutes grâce au cache).
4. Récupère l'APK :
   - **depuis le téléphone (le plus simple)** : ouvre `https://github.com/TON-PSEUDO/macroai/releases` (connecté à GitHub), puis touche `Forge-v1.1.0-buildN.apk` ;
   - **ou depuis l'ordinateur** : dans le run terminé, section **Artifacts**, télécharge `Forge-apk` (un zip qui contient l'APK).

En cas de croix rouge ❌, clique sur le run, puis sur l'étape en rouge, et lis les dernières lignes. Les causes courantes sont détaillées dans la section « Dépannage » plus bas.

#### Méthode B (alternative) : compilation locale sur ton ordinateur

Prérequis : **Node.js 22**, **JDK 21** et **Android Studio** (qui installe le SDK Android). Ensuite, dans un terminal, dans le dossier `macroai` :

```bash
npm ci                     # installe les dépendances
npm run android:prepare    # build web + génération/patch du projet Android
cd android
./gradlew assembleDebug    # Windows : gradlew.bat assembleDebug
```

L'APK se trouve dans `android/app/build/outputs/apk/debug/app-debug.apk`.
Tu peux aussi ouvrir le dossier `android/` dans Android Studio et cliquer sur ▶ avec le téléphone branché en USB (débogage USB activé).

### Étape 4 : installer sur le téléphone et faire les premiers réglages

1. **Télécharge l'APK** sur le téléphone (lien Releases ci-dessus), ou transfère-le par câble USB, Google Drive ou e-mail.
2. Touche le fichier `.apk` dans les notifications ou dans **Fichiers → Téléchargements**.
3. Android affiche « Pour votre sécurité, l'installation d'applis inconnues est bloquée ». Touche **Paramètres**, active **« Autoriser cette source »** pour Chrome ou Fichiers, puis reviens en arrière.
4. Touche **Installer**. Si **Play Protect** affiche un avertissement (application non publiée sur le Play Store), touche **Plus de détails** → **Installer quand même**.
5. Ouvre **Forge**. L'introduction te guide :
   - **Objectifs** : 2 000 kcal et 155 g de protéines sont déjà remplis → **Continuer** ;
   - **Clé IA** : colle ta clé `AIza…` → **Tester la clé** (le message « Clé valide ✓ » doit s'afficher) → **Continuer** ;
   - **Tour d'assiette** : fais le tour du bord de ton assiette habituelle avec un mètre ruban de couturière, saisis la circonférence (ex. `85` cm) → **Commencer**.
6. **Premier test** : touche le gros bouton **+** → **Photo de l'assiette**. Décris éventuellement la cuisson (« 1 c. à soupe d'huile d'olive ») en texte ou au micro, puis **Prendre la photo**.
   Autorise la caméra au premier usage. En 2 à 5 secondes, tu obtiens chaque aliment avec son poids, plus une ligne séparée pour les matières grasses cachées. Corrige un poids si besoin, puis touche **Ajouter**.
7. **Réglages recommandés** (roue dentée en haut de l'accueil) :
   - **Mes assiettes & bols** : ajoute tes bols (circonférence + profondeur) ;
   - **Sauvegardes** : vérifie que la sauvegarde automatique est activée. Un fichier par jour arrive dans `Documents/Forge_Backups/`.
   - autorise les **notifications** quand l'app le demande au premier entraînement : l'alerte de fin de repos fonctionne alors même écran verrouillé.

### Version iPhone (web app gratuite, ex. pour Loélia)

Un APK ne s'installe pas sur iPhone. Le même code produit aussi une **web app** installable depuis Safari, hébergée gratuitement par GitHub Pages.

1. Sur GitHub, crée un **nouveau dépôt PUBLIC** nommé `forge` (GitHub Pages est gratuit uniquement pour les dépôts publics ; aucune donnée personnelle ni clé n'y est stockée : les données restent dans le téléphone).
2. Envoie le contenu du dossier `macroai` comme à l'étape 2 (en deux fois : `src`, puis le reste). Le dossier `keystore` est inutile ici.
3. Crée le fichier `.github/workflows/deploy-web.yml` (Add file → Create new file) et colle le contenu du fichier du zip.
4. Dans le dépôt : **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.
5. Onglet **Actions** → **Deploy web app (iPhone)** → **Run workflow**. À la coche verte, l'adresse s'affiche : `https://TON-PSEUDO.github.io/forge/`.
6. Sur l'iPhone, ouvre cette adresse dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
7. Ouvre toujours Forge **depuis l'icône de l'écran d'accueil** (ses données y sont stockées, séparément de Safari). L'introduction calcule ses besoins (profil, cardio, créatine…).

Différences avec Android : pas de rappels programmés ni de vibrations, scanner de code-barres via la caméra web, et sauvegarde manuelle (Réglages → Exporter → « Enregistrer dans Fichiers ») à faire chaque semaine ; un rappel s'affiche sur l'accueil.

### Mettre à jour l'application plus tard

Modifie ou remplace un fichier dans GitHub : un nouvel APK est compilé automatiquement. Installe-le **par-dessus** l'ancien, sans désinstaller.
L'APK est toujours signé avec la même clé (`keystore/macroai.keystore`), donc Android accepte la mise à jour et **toutes tes données sont conservées**.

> ⚠️ Ne désinstalle jamais l'app sans avoir d'abord fait **Réglages → Sauvegardes → Exporter** (avec les photos), puis copié le fichier ailleurs (Drive, PC). La désinstallation efface la base privée. Les fichiers déjà présents dans `Documents/Forge_Backups/` restent, eux, sur le téléphone.

---

## Dépannage

| Problème | Solution |
|---|---|
| Croix rouge à l'étape « Installer les dépendances » | Vérifie que `package-lock.json` est bien à la racine du dépôt. |
| Croix rouge à l'étape « Compiler l'APK » | Relance le workflow (Re-run jobs) : un téléchargement Gradle ou Maven a parfois un raté. Si l'erreur persiste, copie les 30 dernières lignes du log. |
| « Application non installée » | Une ancienne version signée différemment est installée : exporte tes données, désinstalle-la, installe la nouvelle, puis importe la sauvegarde. |
| « Clé API invalide » / erreur 403 | Recopie la clé sans espace. Vérifie sur AI Studio qu'elle est active. |
| « Quotas gratuits atteints » | Le modèle principal est limité par jour : l'app bascule toute seule vers le modèle secondaire, puis le code-barres et la saisie manuelle restent disponibles. |
| « Modèle introuvable » | Google renomme parfois ses modèles : mets à jour les noms dans **Réglages → Intelligence artificielle** (liste sur https://ai.google.dev/gemini-api/docs/models). |
| Le scanner met du temps la 1re fois | Android télécharge le module « Google Code Scanner » une seule fois (quelques secondes, connexion requise). |
| Dictée indisponible | Installe ou active l'application **Google** et le pack de langue français (Paramètres → Système → Langues → Reconnaissance vocale). |

## Développement sur ordinateur (optionnel)

`npm run dev` ouvre l'app dans le navigateur avec une base SQLite en WebAssembly (sql.js). Le même code SQL tourne sur Android et sur PC.
Le scanner, les vibrations et la dictée native ne fonctionnent que sur le téléphone.

## Confidentialité

- Toutes les données restent sur le téléphone. Il n'y a aucun serveur Forge.
- Les photos d'assiette et d'étiquette ne sont jamais enregistrées : elles sont compressées puis envoyées uniquement à l'API Gemini avec ta clé.
- Les photos de progression sont stockées dans la mémoire privée de l'app, hors de la galerie.
- La clé API n'est jamais écrite dans les sauvegardes.
