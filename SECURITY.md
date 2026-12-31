# Politique de sécurité

Dernière mise à jour : 31 décembre 2026

## Périmètre

Cette extension est un outil de développement local. Elle ne doit jamais recevoir de secret, de cookie de session ou de donnée de production sensible. Les adresses configurées peuvent révéler des noms d’hôtes ou des ports internes ; traitez-les comme des informations privées.

## Mesures mises en place

- Manifest V3, scripts et code uniquement depuis le paquet local.
- CSP stricte des pages d’extension : pas de `unsafe-inline`, pas de `unsafe-eval`, pas de script distant. `connect-src` autorise les schémas `ws:` et `wss:` en plus de `'self'` parce que Firefox applique cette CSP aux content scripts. Cette directive n’est pas une allowlist d’hôtes : le code ne construit et n’ouvre un endpoint que depuis l’adresse Live Server explicitement configurée et validée.
- Permission `storage` uniquement dans `permissions` ; pas de permission `tabs`, `cookies`, `webRequest` ou `scripting`. Les motifs HTTP(S) des content scripts restent à examiner dans la demande d’accès du navigateur.
- Validation centralisée des URL : HTTP(S) uniquement, hôtes obligatoires, identifiants refusés, caractères de contrôle refusés, taille maximale de 2048 caractères.
- Aucun appel réseau dans le script d’arrière-plan.
- WebSocket avec timeout, backoff exponentiel borné et fermeture explicite lors d’une désactivation.
- Vérification de l’origine de l’onglet avant chaque connexion et avant chaque rechargement.
- Mode proxy à échec fermé : une adresse Live Server explicite est obligatoire.
- Messages internes limités à l’ID de l’extension et configuration assainie avant stockage ou diffusion.
- Liens externes avec `noopener noreferrer` ; aucune insertion de HTML utilisateur.
- Tests automatisés des helpers, du manifeste, du background et du content script.

## Bonnes pratiques d’utilisation

1. Utilisez de préférence un serveur loopback pour le développement local.
2. Utilisez HTTPS/WSS pour un serveur accessible sur un réseau ou Internet.
3. Ne configurez jamais une URL contenant des identifiants ou un jeton dans une query string.
4. Ne donnez pas à l’extension l’autorisation d’accéder aux fichiers `file://` ; elle n’en a pas besoin.
5. Fermez ou désactivez **Live Reload** lorsque vous ne développez pas.
6. Utilisez **Clear saved settings** pour supprimer les adresses enregistrées.

## Signaler une vulnérabilité

Ne publiez pas de détails exploitables dans une issue publique tant que le problème n’est pas corrigé. Utilisez GitHub Security Advisories pour ce dépôt si cette fonctionnalité est activée ; sinon, contactez les mainteneurs par le canal privé fourni par GitHub.

Incluez uniquement :

- la version de l’extension et du navigateur ;
- les étapes minimales de reproduction ;
- l’impact potentiel et, si possible, une preuve de concept sans donnée réelle.

Ne joignez jamais de mot de passe, de cookie, de jeton, de clé privée ou de donnée personnelle. Les mainteneurs ne vous demanderont jamais ces informations.

## Versions prises en charge

La version 2.1.0 cible Chrome/Edge/Brave/Opera 121+ et Firefox 140+ (142+ sur Android). Les versions plus anciennes ne sont pas couvertes par cette politique de correction.
