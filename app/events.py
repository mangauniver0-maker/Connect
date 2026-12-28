"""Événements Socket.IO."""
from typing import Dict, Optional, Tuple
from uuid import UUID

from flask import current_app, request
from flask_socketio import ConnectionRefusedError, SocketIO, emit
from flask_socketio import close_room as close_socket_room
from flask_socketio import join_room as enter_room
from flask_socketio import rooms as socket_rooms

from . import rooms
from .auth import get_user_profile

socketio = SocketIO()
UserProfile = Dict[str, str]
Access = Tuple[str, str, str]
connected: Dict[str, UserProfile] = {}


@socketio.on("connect")
def connect(auth=None):
    token = auth.get("token") if isinstance(auth, dict) else None
    if not isinstance(token, str) or not token.strip():
        raise ConnectionRefusedError("Connexion requise")
    token = token.strip()

    try:
        user = get_user_profile(
            current_app.config["SUPABASE_URL"],
            current_app.config["SUPABASE_KEY"],
            token,
        )
    except Exception as exc:
        current_app.logger.warning("socket connect : %s", type(exc).__name__)
        user = None
    if user is None:
        raise ConnectionRefusedError("Vérification impossible")

    connected[request.sid] = {**user, "token": token}
    emit("ready", {"pseudo": user["pseudo"]})


@socketio.on("disconnect")
def disconnect(reason=None):
    connected.pop(request.sid, None)


def _fail(message):
    return {"ok": False, "message": message}


def _context() -> Tuple[Optional[UserProfile], Optional[Access]]:
    user = connected.get(request.sid)
    if user is None:
        return None, None
    config = current_app.config
    return user, (config["SUPABASE_URL"], config["SUPABASE_KEY"], user["token"])


def _room_id(data) -> Optional[str]:
    value = data.get("room_id") if isinstance(data, dict) else None
    if not isinstance(value, str):
        return None
    try:
        return str(UUID(value))
    except ValueError:
        return None


def _message_id(data) -> Optional[str]:
    value = data.get("message_id") if isinstance(data, dict) else None
    if type(value) is int:
        value = str(value)
    if (not isinstance(value, str) or len(value) > 19
            or not value.isascii() or not value.isdecimal()):
        return None
    if not 1 <= int(value) <= 9_223_372_036_854_775_807:
        return None
    return str(int(value))


def _enter(access: Access, user: UserProfile, room_id: str):
    """Abonne la connexion à la Room et informe les participants."""
    url, key, token = access
    room = rooms.room_details(url, key, token, room_id)
    enter_room(room_id)
    emit("user_joined", {"pseudo": user["pseudo"]}, to=room_id, include_self=False)
    emit("room_updated", room, to=room_id)
    return room


@socketio.on("subscribe_room")
def on_subscribe_room(data=None):
    room_id = _room_id(data)
    if room_id is None:
        return _fail("Room invalide.")

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        url, key, token = access
        if not rooms.is_room_member(url, key, token, room_id, user["id"]):
            return _fail("Vous n’êtes pas membre de cette Room.")
        room = rooms.room_details(url, key, token, room_id)
        enter_room(room_id)
        emit("room_updated", room, to=request.sid)
    except Exception as exc:
        current_app.logger.warning("subscribe_room : %s", type(exc).__name__)
        return _fail("Impossible de rejoindre cette Room.")
    return {"ok": True, "room": room}


@socketio.on("send_message")
def on_send_message(data=None):
    room_id = _room_id(data)
    content = data.get("content") if isinstance(data, dict) else None
    if (room_id is None or not isinstance(content, str)
            or not 1 <= len(content.strip()) <= 2000):
        return _fail("Le message doit contenir entre 1 et 2000 caractères.")
    content = content.strip()

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        url, key, token = access
        if not rooms.is_room_member(url, key, token, room_id, user["id"]):
            return _fail("Vous n’êtes pas membre de cette Room.")
        if room_id not in socket_rooms(sid=request.sid):
            return _fail("Connectez-vous à la Room avant d’envoyer un message.")
        message = rooms.send_message(url, key, token, room_id, content)
        if not isinstance(message, dict):
            raise RuntimeError("Réponse Supabase inattendue")
        payload = {**message, "pseudo": user["pseudo"]}
        socketio.emit("receive_message", payload, to=room_id)
    except Exception as exc:
        current_app.logger.warning("send_message : %s", type(exc).__name__)
        return _fail("Envoi impossible. Vérifiez votre connexion et réessayez.")
    return {"ok": True, "message": payload}


@socketio.on("delete_message")
def on_delete_message(data=None):
    message_id = _message_id(data)
    if message_id is None:
        return _fail("Message invalide.")

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        url, key, token = access
        message = rooms.message_details(url, key, token, message_id)
        if not isinstance(message, dict):
            return _fail("Message introuvable.")
        room_id, sender_id = message.get("conversation_id"), message.get("sender_id")
        if not isinstance(room_id, str) or room_id not in socket_rooms(sid=request.sid):
            return _fail("Connectez-vous à la Room avant de supprimer un message.")
        if sender_id != user["id"]:
            return _fail("Vous pouvez uniquement supprimer vos propres messages.")
        if not rooms.is_room_member(url, key, token, room_id, user["id"]):
            return _fail("Vous n’êtes pas membre de cette Room.")
        if not rooms.delete_message(url, key, token, message_id, room_id, user["id"]):
            return _fail("Suppression refusée ou message déjà supprimé.")
        socketio.emit(
            "message_deleted",
            {"room_id": room_id, "message_id": message_id},
            to=room_id,
        )
    except Exception as exc:
        current_app.logger.warning("delete_message : %s", type(exc).__name__)
        return _fail("Suppression impossible. Réessayez.")
    return {"ok": True}


@socketio.on("mark_message_read")
def on_mark_message_read(data=None):
    message_id = _message_id(data)
    read = data.get("p_read") if isinstance(data, dict) else None
    if message_id is None or type(read) is not bool:
        return _fail("Accusé de lecture invalide.")

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        url, key, token = access
        message = rooms.message_details(url, key, token, message_id)
        if not isinstance(message, dict):
            return _fail("Message introuvable.")
        room_id = message.get("conversation_id")
        if not isinstance(room_id, str) or room_id not in socket_rooms(sid=request.sid):
            return _fail("Connectez-vous à la Room pour actualiser sa lecture.")
        if not rooms.is_room_member(url, key, token, room_id, user["id"]):
            return _fail("Vous n’êtes pas membre de cette Room.")
        result = rooms.mark_message(url, key, token, message_id, read)
        if result is False:
            return _fail("Accusé de lecture refusé.")
        if read:
            socketio.emit(
                "message_read",
                {"room_id": room_id, "message_id": message_id, "user_id": user["id"]},
                to=room_id,
            )
    except Exception as exc:
        current_app.logger.warning("mark_message_read : %s", type(exc).__name__)
        return _fail("Impossible d’actualiser l’accusé de lecture.")
    return {"ok": True}


@socketio.on("delete_room")
def on_delete_room(data=None):
    room_id = _room_id(data)
    if room_id is None:
        return _fail("Room invalide.")

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        url, key, token = access
        if room_id not in socket_rooms(sid=request.sid):
            return _fail("Connectez-vous à la Room avant de la supprimer.")
        if not rooms.is_room_owner(url, key, token, room_id, user["id"]):
            return _fail("Seul le propriétaire peut supprimer cette Room.")
        if not rooms.delete_room(url, key, token, room_id):
            return _fail("Suppression refusée par la base de données.")
        socketio.emit(
            "room_deleted",
            {"room_id": room_id},
            to=room_id,
        )
        close_socket_room(room_id)
    except Exception as exc:
        current_app.logger.warning("delete_room : %s", type(exc).__name__)
        return _fail("Suppression impossible. Réessayez.")
    return {"ok": True}


@socketio.on("create_room")
def on_create_room(data=None):
    data = data if isinstance(data, dict) else {}
    name, description = data.get("name"), data.get("description", "")
    maximum = data.get("max_members")
    if not (isinstance(name, str) and 1 <= len(name.strip()) <= 80
            and isinstance(description, str) and len(description) <= 300
            and type(maximum) is int and 2 <= maximum <= 100):
        return _fail("Vérifiez le nom, la description et la capacité (2 à 100).")

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        created = rooms.create_room(
            *access, name.strip(), description.strip(), maximum
        )
        if not isinstance(created, dict):
            raise RuntimeError("Réponse Supabase inattendue")
        room_id, code = created.get("room_id"), created.get("code")
        if not isinstance(room_id, str) or not isinstance(code, str):
            raise RuntimeError("Réponse Supabase inattendue")
        room = _enter(access, user, room_id)
    except Exception as exc:
        current_app.logger.warning("create_room : %s", type(exc).__name__)
        return _fail("Création impossible. Actualisez la page et vérifiez vos Rooms.")
    return {"ok": True, "room": room, "code": code}


@socketio.on("join_room")
def on_join_room(data=None):
    code = data.get("code") if isinstance(data, dict) else None
    if not isinstance(code, str) or len(code.strip()) != 8:
        return _fail("Code d’accès invalide")

    try:
        user, access = _context()
        if user is None or access is None:
            return _fail("Connexion requise.")
        result = rooms.join_room(*access, code.strip().upper())
        if not isinstance(result, dict):
            raise RuntimeError("Réponse Supabase inattendue")
        status = result.get("status")
        if status == "full":
            message = "Cette Room a atteint sa capacité maximale"
            emit("room_full", {"message": message})
            return _fail(message)
        if status == "rate_limited":
            return _fail("Trop d’essais. Réessayez dans 10 minutes.")
        if status != "ok":
            return _fail("Code d’accès invalide")
        room_id = result.get("room_id")
        if not isinstance(room_id, str):
            raise RuntimeError("Réponse Supabase inattendue")
        room = _enter(access, user, room_id)
    except Exception as exc:
        current_app.logger.warning("join_room : %s", type(exc).__name__)
        return _fail("Impossible de rejoindre. Actualisez la page et réessayez.")
    return {"ok": True, "room": room}
