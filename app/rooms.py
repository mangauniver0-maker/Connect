"""Logique des rooms : appels à la base avec les droits de l'utilisateur."""
from supabase import ClientOptions, create_client


def _client(url, key, token):
    client = create_client(url, key, options=ClientOptions(postgrest_client_timeout=5))
    client.postgrest.auth(token)
    return client


def create_room(url, key, token, name, description, max_members):
    params = {"p_name": name, "p_description": description, "p_max": max_members}
    return _client(url, key, token).rpc("create_room", params).execute().data


def join_room(url, key, token, code):
    return _client(url, key, token).rpc("join_room", {"p_code": code}).execute().data


def room_details(url, key, token, room_id):
    client = _client(url, key, token)
    room = (client.table("conversations").select("id, title, description, max_members")
            .eq("id", room_id).single().execute().data)
    if not isinstance(room, dict):
        raise RuntimeError("Réponse Room inattendue")
    members = (client.table("conversation_members").select("user_id, role, users(pseudo)")
               .eq("conversation_id", room_id).execute().data)
    if not isinstance(members, list):
        raise RuntimeError("Réponse des membres inattendue")

    room_members = []
    for member in members:
        if not isinstance(member, dict):
            raise RuntimeError("Membre invalide")
        profile = member.get("users")
        pseudo = profile.get("pseudo") if isinstance(profile, dict) else None
        room_members.append({
            "id": member.get("user_id"),
            "role": member.get("role"),
            "pseudo": pseudo if isinstance(pseudo, str) else "Ancien membre",
        })
    room["members"] = room_members
    return room


def is_room_member(url, key, token, room_id, user_id):
    rows = (_client(url, key, token).table("conversation_members")
            .select("user_id").eq("conversation_id", room_id)
            .eq("user_id", user_id).limit(1).execute().data)
    return bool(rows)


def is_room_owner(url, key, token, room_id, user_id):
    rows = (_client(url, key, token).table("conversation_members")
            .select("role").eq("conversation_id", room_id)
            .eq("user_id", user_id).limit(1).execute().data)
    return bool(
        isinstance(rows, list) and rows
        and isinstance(rows[0], dict) and rows[0].get("role") == "owner"
    )


def send_message(url, key, token, room_id, content):
    return (_client(url, key, token).table("messages")
            .insert({"conversation_id": room_id, "content": content})
            .select("id, conversation_id, sender_id, content, sent_at")
            .single().execute().data)


def message_details(url, key, token, message_id):
    rows = (_client(url, key, token).table("messages")
            .select("id, conversation_id, sender_id")
            .eq("id", message_id).limit(1).execute().data)
    return rows[0] if rows else None


def delete_message(url, key, token, message_id, room_id, user_id):
    result = (_client(url, key, token).table("messages").delete()
              .eq("id", message_id).eq("conversation_id", room_id)
              .eq("sender_id", user_id).execute())
    return bool(result.data)


def mark_message(url, key, token, message_id, read):
    return _client(url, key, token).rpc(
        "mark_message", {"p_message": message_id, "p_read": read}
    ).execute().data


def delete_room(url, key, token, room_id):
    result = (_client(url, key, token).table("conversations").delete()
              .eq("id", room_id).execute())
    return bool(result.data)
