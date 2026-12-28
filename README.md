#  Connect

Application web de connexion et de discussion avec des Rooms, construite avec
Flask, Socket.IO et Supabase.

## Prérequis

- Python
- Un projet Supabase configuré pour l’application

## Installation locale (Windows)

Depuis la racine du projet, créez et activez un environnement virtuel, puis
installez les dépendances :

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Créez un fichier `.env` à la racine avec les variables suivantes :

```dotenv
SUPABASE_URL=https://<votre-projet>.supabase.co
SUPABASE_KEY=sb_publishable_<votre-cle-publishable>
SUPABASE_SERVICE_ROLE_KEY=<votre-cle-service-role>
```

Ne publiez jamais `.env` ni la clé `SUPABASE_SERVICE_ROLE_KEY`. Le fichier
`.gitignore` exclut les fichiers `.env` de Git.

Démarrez ensuite l’application :

```powershell
python main.py
```

Ouvrez [http://127.0.0.1:5001](http://127.0.0.1:5001). La page d’accueil
redirige vers `/login`.

## Déploiement sur Render

Le fichier `render.yaml` configure le service web, la commande Gunicorn, le
contrôle de santé (`/health`) et les variables d’environnement requises.

1. Connectez le dépôt Git du projet à Render et choisissez **Blueprint**.
2. Renseignez `SUPABASE_URL`, `SUPABASE_KEY` et
   `SUPABASE_SERVICE_ROLE_KEY` dans les variables d’environnement Render.
3. Lancez le déploiement.

La clé `SUPABASE_KEY` doit être une clé publishable. La clé `SUPABASE_SERVICE_ROLE_KEY`
est réservée au serveur et ne doit jamais être exposée au navigateur.

## Pages et routes principales

- `/` : redirection vers la connexion
- `/login` et `/register` : authentification
- `/home` : accueil
- `/rooms` : liste et gestion des Rooms
- `/chat/<room_id>` : discussion d’une Room
- `/health` : vérification de disponibilité pour Render

## Structure

- `app/` : application Flask, routes HTTP, accès Supabase et événements Socket.IO
- `Templates/` : pages et fragments HTML/Jinja
- `static/` : JavaScript et feuilles de style
- `main.py` : point d’entrée local et objet `app` utilisé par Gunicorn
- `requirements.txt` : dépendances Python
- `render.yaml` : configuration Render
