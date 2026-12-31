# À propos

Cette extension complète l’extension VS Code Live Server pour les applications servies par PHP, Node.js, .NET ou un autre serveur dynamique. Elle recharge la page lorsque Live Server signale une modification, au lieu de demander une actualisation manuelle.

![Illustration du fonctionnement](./../img/screenshots/live-server-web-extension.gif)

## Structure du code

```text
manifest.json          Manifeste MV3 multi-navigateurs
background.js          Stockage local et relais des messages
reload.js              Content script et gestion des WebSocket
shared/config.js       Validation et normalisation partagées
popup/                 Interface de configuration
img/                   Icônes et captures
tests/                 Tests node:test avec mocks WebExtension
```

## Choix d’architecture

### `background.js`

Chrome, Edge, Brave et Opera exécutent ce fichier comme service worker MV3. Firefox utilise les scripts d’arrière-plan d’une page d’événement. Le manifeste déclare donc `background.service_worker` et `background.scripts` ; chaque navigateur utilise celui qu’il supporte.

Le script ne fait aucun appel réseau. Il lit et écrit uniquement la configuration dans `chrome.storage.local`, puis diffuse les changements aux onglets.

### `reload.js`

Le content script valide la configuration avant d’ouvrir un WebSocket. Il vérifie que la page courante appartient au serveur configuré, gère les timeouts et les reconnexions, puis recharge la page ou uniquement les feuilles de style same-origin.

Il ne transmet pas le texte des pages et n’injecte aucun code dans leur contexte principal.

### `shared/config.js`

Ce module sans dépendance est chargé dans le popup, le content script et le background. Il centralise la validation des URL, la construction des endpoints `ws://`/`wss://` et l’assainissement des configurations.

## Documentation complementary

- [Configuration](./Setup.md)
- [FAQ](./FAQ.md)
- [Confidentialité](../PRIVACY.md)
- [Sécurité](../SECURITY.md)
