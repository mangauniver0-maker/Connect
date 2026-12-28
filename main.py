"""Point d'entrée du serveur Connect."""
from app import create_app
from app.events import socketio

app = create_app()


if __name__ == "__main__":
    socketio.run(app, host="127.0.0.1", port=5001)
