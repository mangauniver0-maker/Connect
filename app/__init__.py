"""Usine Flask et configuration de l'application Connect."""
import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask
from supabase import ClientOptions, create_client

from .events import socketio
from .routes import register_error_handlers, register_routes

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


class Config:
    """Réglages lus dans les variables d'environnement."""

    def __init__(self):
        self.SUPABASE_URL = os.getenv("SUPABASE_URL")
        self.SUPABASE_KEY = os.getenv("SUPABASE_KEY")
        self.SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        missing = [name for name, value in vars(self).items() if not value]
        if missing:
            raise RuntimeError(f"Variables manquantes : {', '.join(missing)}")


def create_app():
    logging.basicConfig(level=logging.INFO)
    app = Flask(
        __name__,
        template_folder=str(PROJECT_ROOT / "Templates"),
        static_folder=str(PROJECT_ROOT / "static"),
    )
    app.config.from_object(Config())
    app.json.ensure_ascii = False

    app.extensions["supabase"] = create_client(
        app.config["SUPABASE_URL"],
        app.config["SUPABASE_KEY"],
        options=ClientOptions(postgrest_client_timeout=5),
    )
    app.extensions["supabase_admin"] = create_client(
        app.config["SUPABASE_URL"],
        app.config["SUPABASE_SERVICE_ROLE_KEY"],
        options=ClientOptions(postgrest_client_timeout=5),
    )
    register_routes(app)
    register_error_handlers(app)
    socketio.init_app(app, async_mode="threading", max_http_buffer_size=16_000)
    return app
