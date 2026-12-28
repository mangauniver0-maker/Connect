"""Vérification des sessions avec Supabase."""
from typing import Dict, Optional

from flask import current_app, request
from supabase import ClientOptions, create_client
from supabase_auth.errors import AuthApiError


def _get_user(client, token):
    try:
        response = client.auth.get_user(token)
    except AuthApiError as exc:
        if exc.status in (401, 403):
            return None
        raise
    return response.user if response else None


def get_authenticated_user():
    auth_header = request.headers.get("Authorization", "")
    scheme, separator, token = auth_header.partition(" ")
    if not separator or scheme.lower() != "bearer" or not token.strip():
        return None

    return _get_user(current_app.extensions["supabase"], token.strip())


def get_user_profile(url: str, key: str, token: str) -> Optional[Dict[str, str]]:
    """Retourne le profil {id, pseudo} ou None si la session est invalide."""
    client = create_client(url, key, options=ClientOptions(postgrest_client_timeout=5))
    user = _get_user(client, token)
    if user is None:
        return None

    client.postgrest.auth(token)
    rows = (client.table("users").select("id, pseudo")
            .eq("id", user.id).execute().data)
    if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
        return None

    profile = rows[0]
    user_id, pseudo = profile.get("id"), profile.get("pseudo")
    if not isinstance(user_id, str) or not isinstance(pseudo, str):
        return None
    return {"id": user_id, "pseudo": pseudo}
