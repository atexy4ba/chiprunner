# ChipRunner

Carnet de dealer pour parties de poker cash-game, sur mobile (Expo / React Native).

ChipRunner ne gère pas les cartes : c'est un outil pour suivre les stacks, les blinds, les mises et les pots pendant une soirée poker en présentiel, à la place d'un tapis de jetons ou d'une feuille de calcul.

## Fonctionnalités

- **Lobby de session** : ajout/retrait de joueurs, buy-in, rebuy, réglage des blinds, rotation automatique du bouton.
- **Déroulé d'une main** : blinds postées automatiquement, actions fold / check / call / raise avec calcul du min-raise et des montants all-in.
- **Side-pots** : calcul automatique des pots principaux et secondaires en cas d'all-in à tapis inégaux, avec exclusion des joueurs foldés.
- **Showdown** : sélection du/des gagnant(s) par pot, répartition des gains (y compris les splits avec jeton impair).
- **Persistance** : la session (joueurs, stacks, blinds, bouton) est sauvegardée localement (`AsyncStorage`) et restaurée au lancement.

## Stack technique

- [Expo](https://docs.expo.dev/versions/v54.0.0/) ~54
- React Native 0.81 / React 19
- `@react-native-async-storage/async-storage` pour la persistance
- Aucun backend, aucune dépendance réseau : tout tourne en local sur l'appareil.

## Structure du projet

```
App.js           UI (lobby + table) et état React
engine.js        Moteur de mises pur (fonctions sans effet de bord sur un objet d'état)
engine.test.js   Tests du moteur (node --experimental-default-type=module)
app.json         Config Expo (icônes, package Android, etc.)
build-apk.sh     Build d'un APK debug en local (installe JDK 17 + Android SDK si besoin)
eas.json         Config de build EAS (profil preview → APK)
```

Le moteur (`engine.js`) est volontairement séparé de l'UI : c'est un ensemble de fonctions pures qui prennent un état de main et renvoient un nouvel état (`startHand`, `act`, `options`, `buildPots`, `award`). L'UI ne fait qu'appeler ces fonctions et afficher le résultat.

## Démarrer le projet

```bash
npm install
npm start        # ouvre Expo dev tools (Expo Go, simulateur, ou web)
npm run android   # build + run natif Android
npm run ios       # build + run natif iOS
npm run web       # version web
```

## Tests

Le moteur de mises est couvert par des tests unitaires (side-pots, joueur foldé exclu des gains, main complète blinds → showdown, min-raise, run-out all-in) :

```bash
node --experimental-default-type=module engine.test.js
```

## Build APK (local, sans EAS)

```bash
bash build-apk.sh
```

Installe JDK 17 et l'Android SDK dans `~/Android/Sdk` si nécessaire, puis compile un APK debug via Gradle. L'APK final est copié dans `android/app/build/outputs/apk/debug/`.

## Licence

MIT — voir [LICENSE](./LICENSE).
