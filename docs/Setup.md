# Configuration

Ni cette extension ni l’extension VS Code Live Server n’hébergent votre application PHP, Node.js ou .NET. Elles fournissent le rechargement automatique ; vous devez exécuter votre propre serveur.

## Prérequis

1. Installer [VS Code](https://code.visualstudio.com/download).
2. Installer l’extension VS Code [Live Server](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer).
3. Installer cette extension dans le navigateur.
4. Démarrer le serveur de votre application (Apache/PHP, XAMPP, WAMP, IIS, Node.js, etc.).
5. Dans les paramètres VS Code de Live Server, activer l’intégration WebExtension :

```jsonc
{
    "liveServer.settings.useWebExt": true
}
```

## Configuration directe

Cette configuration est adaptée lorsque votre application est servie par un serveur distinct de Live Server.

1. Dans le popup de l’extension, cocher **I don’t want proxy setup**.
2. Renseigner **Actual Server Address**, par exemple `http://localhost:8080/app/` : c’est l’adresse qui affiche votre application.
3. Renseigner **Live Server Address**, par exemple `http://127.0.0.1:5500/` : c’est l’adresse du serveur Live Server.
4. Activer **Live Reload**, puis cliquer sur **Apply**.
5. Dans VS Code, cliquer sur **Go Live**.
6. Ouvrir l’Actual Server Address dans le navigateur.

Les deux adresses sont obligatoires en mode direct. L’extension n’ouvre pas de WebSocket depuis une page qui ne correspond pas à l’Actual Server Address.

## Configuration proxy

Dans le mode proxy, Live Server ouvre l’application et la transmet à votre serveur. La page doit être ouverte depuis l’adresse Live Server.

Dans `.vscode/settings.json` du projet :

```jsonc
{
    "liveServer.settings.useWebExt": true,
    "liveServer.settings.proxy": {
        "enable": true,
        "baseUri": "/",
        "proxyUri": "http://localhost:8080/app"
    }
}
```

Adaptez `proxyUri` à votre serveur réel. Puis, dans le popup de l’extension :

1. Laisser **I don’t want proxy setup** décoché.
2. Renseigner explicitement **Live Server Address**, par exemple `http://127.0.0.1:5500/`.
3. Activer **Live Reload** et cliquer sur **Apply**.
4. Ouvrir l’application depuis cette adresse Live Server.

L’Actual Server Address n’est pas nécessaire en mode proxy, mais **Live Server Address l’est**. Sans cette adresse, l’extension refuse d’ouvrir une connexion depuis une page arbitraire.

## Serveurs et frameworks

- PHP : [PHP](https://www.php.net/downloads.php), [XAMPP](https://www.apachefriends.org/index.html), [MAMP](https://www.mamp.info/en/), [WAMP](https://www.wampserver.com/en/).
- Node.js : [Express](https://expressjs.com/).
- .NET : [ASP.NET Core](https://dotnet.microsoft.com/apps/aspnet), IIS.

Pour PHP, assurez-vous que le serveur exécute PHP et ne se contente pas de télécharger le fichier source.

## Dépannage

- **La page ne se recharge pas** : vérifiez que Live Server est démarré, que `useWebExt` est activé et que les deux adresses sont correctes.
- **Le PHP est téléchargé** : votre Actual Server Address pointe probablement vers un serveur statique au lieu d’un interpréteur PHP.
- **La connexion WebSocket est refusée** : vérifiez le port, le chemin et que le serveur accepte les connexions `/ws`. Si la page impose sa propre CSP `connect-src`, autorisez également l’origine `ws://` ou `wss://` du serveur Live Server configuré dans cette page.
- **Un serveur distant utilise HTTP** : privilégiez HTTPS/WSS pour éviter l’exposition des données en clair.
- **Les paramètres sont perdus** : utilisez le stockage local du navigateur et vérifiez que vous n’avez pas cliqué sur **Clear saved settings**.
