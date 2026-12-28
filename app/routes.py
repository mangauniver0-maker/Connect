"""Routes HTTP et gestion des erreurs de l'API Connect."""
from pathlib import Path

from flask import (
    current_app,
    jsonify,
    redirect,
    render_template,
    request,
    send_from_directory,
    url_for,
)
from supabase_auth.errors import AuthError
from werkzeug.exceptions import HTTPException

from .auth import get_authenticated_user


def success(message, **data):
    return jsonify(status="ok", message=message, **data)


def error(message, code):
    return jsonify(status="error", message=message), code


def register_routes(app):
    @app.get("/")
    def index():
        return redirect(url_for("login"))

    def auth_page(name, **context):
        key = current_app.config["SUPABASE_KEY"]
        if not key.startswith("sb_publishable_"):
            raise RuntimeError("SUPABASE_KEY doit être une clé publishable")
        return render_template(
            name, url=current_app.config["SUPABASE_URL"], key=key, **context
        )

    @app.get("/register")
    def register():
        return auth_page("registre.html")

    @app.get("/login")
    def login():
        return auth_page("login.html")

    @app.get("/home")
    def home():
        return auth_page("home.html")

    @app.get("/rooms")
    def rooms_page():
        return auth_page("rooms.html")

    @app.get("/assets/icons/<filename>")
    def app_icon(filename):
        if filename not in {
            "home.png",
            "meeting.png",
            "conversation.png",
            "messages.png",
            "parametres.png",
            "se-deconnecter.png",
        }:
            return error("Image introuvable", 404)
        template_folder = current_app.template_folder
        if template_folder is None:
            raise RuntimeError("Dossier des modèles non configuré")
        return send_from_directory(
            Path(template_folder) / "img",
            filename,
            mimetype="image/png",
        )

    @app.get("/chat/<uuid:room_id>")
    def chat_page(room_id):
        return auth_page("chat.html", room_id=str(room_id))

    @app.put("/api/profile/pseudo")
    def update_pseudo():
        try:
            user = get_authenticated_user()
        except AuthError as exc:
            current_app.logger.error("profile-auth : %s", type(exc).__name__)
            return error("Vérification de la session indisponible.", 503)

        if user is None:
            return error("Session invalide. Veuillez vous reconnecter.", 401)

        data = request.get_json(silent=True)
        if not isinstance(data, dict) or not isinstance(data.get("pseudo"), str):
            return error("Un pseudonyme valide est requis.", 400)

        pseudo = data["pseudo"].strip()
        if not 3 <= len(pseudo) <= 30:
            return error("Le pseudonyme doit contenir entre 3 et 30 caractères.", 400)

        metadata = user.user_metadata
        updated_metadata = dict(metadata) if isinstance(metadata, dict) else {}
        updated_metadata["pseudo"] = pseudo

        try:
            response = current_app.extensions["supabase_admin"].auth.admin.update_user_by_id(
                user.id,
                {"user_metadata": updated_metadata},
            )
        except AuthError as exc:
            current_app.logger.error("update-pseudo : %s", type(exc).__name__)
            return error("Impossible de modifier le pseudonyme.", 503)

        updated_user = response.user
        if updated_user is None or not isinstance(updated_user.user_metadata, dict):
            current_app.logger.error("update-pseudo : réponse Supabase inattendue")
            return error("Impossible de modifier le pseudonyme.", 502)

        updated_pseudo = updated_user.user_metadata.get("pseudo")
        if updated_pseudo != pseudo:
            current_app.logger.error("update-pseudo : pseudonyme absent de la réponse")
            return error("Impossible de modifier le pseudonyme.", 502)

        return success("Pseudonyme modifié avec succès.", pseudo=updated_pseudo)

    @app.get("/health")
    def health():
        return success("Le serveur fonctionne")

    @app.get("/api/db-check")
    def db_check():
        try:
            client = current_app.extensions["supabase"]
            if client.rpc("health_check").execute().data is not True:
                raise RuntimeError("Réponse inattendue")
        except Exception as exc:
            current_app.logger.error("db-check : %s", type(exc).__name__)
            return error("Base de données indisponible", 503)
        return success("Connexion à Supabase réussie")


def register_error_handlers(app):
    @app.errorhandler(HTTPException)
    def http_error(exc):
        return error(exc.name, exc.code)

    @app.errorhandler(Exception)
    def unexpected_error(exc):
        app.logger.error("Erreur interne : %s", type(exc).__name__)
        return error("Erreur interne du serveur", 500)
