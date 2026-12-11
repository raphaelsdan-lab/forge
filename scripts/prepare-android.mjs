#!/usr/bin/env node
/**
 * Prépare (ou met à jour) le projet Android natif de Forge, de façon idempotente :
 *  1. build web (TypeScript + Vite) → dist/
 *  2. `cap add android` si le dossier android/ n'existe pas encore
 *  3. permissions + métadonnées dans AndroidManifest.xml
 *  4. icônes, splash noir, icône de notification
 *  5. signature fixe (keystore/macroai.keystore) → les mises à jour s'installent PAR-DESSUS
 *     l'ancienne version sans désinstaller, donc sans perdre la base SQLite
 *  6. `cap sync android`
 *
 * Utilisé à l'identique par GitHub Actions et en local : `npm run android:prepare`.
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const android = join(root, 'android');
const run = (cmd) => {
  console.log(`\n▶ ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
};
const edit = (file, fn) => {
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after !== before) {
    writeFileSync(file, after);
    console.log(`  ✓ modifié : ${file.replace(root + '/', '')}`);
  }
};

// 1) Build web
if (!process.argv.includes('--skip-build')) run('npm run build');

// 2) Projet Android
if (!existsSync(android)) run('npx cap add android');

// 3) Manifest
const manifest = join(android, 'app/src/main/AndroidManifest.xml');
edit(manifest, (xml) => {
  const perms = [
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  ];
  const missing = perms.filter((p) => !xml.includes(p.split(' android:maxSdkVersion')[0].replace(' />', '')));
  if (missing.length) {
    xml = xml.replace('</manifest>', `    ${missing.join('\n    ')}\n</manifest>`);
  }
  // Android 10 : écriture dans Documents/ sans permission « tous fichiers »
  if (!xml.includes('requestLegacyExternalStorage')) {
    xml = xml.replace('<application', '<application\n        android:requestLegacyExternalStorage="true"');
  }
  // Sauvegarde Google automatique : base SQLite uniquement (voir res/xml/*_rules.xml)
  if (!xml.includes('dataExtractionRules')) {
    xml = xml.replace(
      '<application',
      '<application\n        android:fullBackupContent="@xml/backup_rules"\n        android:dataExtractionRules="@xml/data_extraction_rules"',
    );
  }
  // Scanner Google Code Scanner (module ML Kit téléchargé par Play Services)
  if (!xml.includes('com.google.mlkit.vision.DEPENDENCIES')) {
    xml = xml.replace(
      '</application>',
      '    <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="barcode_ui" />\n    </application>',
    );
  }
  return xml;
});

// 4) Ressources (icônes, splash, notification)
//    Les splash.png du modèle Capacitor sont remplacés par drawable/splash.xml (logo centré sur fond noir)
const resDir = join(android, 'app/src/main/res');
for (const d of readdirSync(resDir)) {
  const f = join(resDir, d, 'splash.png');
  if (d.startsWith('drawable') && existsSync(f)) rmSync(f);
}
cpSync(join(root, 'resources/android/res'), join(android, 'app/src/main/res'), { recursive: true, force: true });
console.log('  ✓ icônes et splash copiés');

const styles = join(android, 'app/src/main/res/values/styles.xml');
edit(styles, (xml) =>
  xml.includes('windowSplashScreenBackground')
    ? xml
    : xml.replace(
        /(<style name="AppTheme\.NoActionBarLaunch"[^>]*>)/,
        '$1\n        <item name="windowSplashScreenBackground">#000000</item>',
      ),
);

// 5) Signature fixe + version
const gradle = join(android, 'app/build.gradle');
edit(gradle, (g) => {
  if (!g.includes('macroai.keystore')) {
    g = g.replace(
      /\n(\s*)buildTypes \{/,
      `
$1signingConfigs {
$1    debug {
$1        storeFile file("../../keystore/macroai.keystore")
$1        storePassword "macroai"
$1        keyAlias "macroai"
$1        keyPassword "macroai"
$1    }
$1}
$1packaging {
$1    resources {
$1        // Fichiers en double fournis par plusieurs bibliothèques (SQLCipher, ML Kit, Play Services)
$1        excludes.addAll(['build-data.properties', 'META-INF/DEPENDENCIES', 'META-INF/LICENSE*', 'META-INF/NOTICE*'])
$1    }
$1}
$1buildTypes {`,
    );
    g = g.replace(/(release \{\s*\n)(\s*)minifyEnabled false/, '$1$2signingConfig signingConfigs.debug\n$2minifyEnabled false');
  }
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const [maj, min, pat] = String(pkg.version).split('.').map(Number);
  const code = maj * 10000 + min * 100 + pat;
  g = g.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`);
  return g;
});

// 6) Synchronisation des fichiers web + plugins natifs
run('npx cap sync android');
console.log('\n✅ Projet Android prêt. APK : cd android && ./gradlew assembleDebug');
