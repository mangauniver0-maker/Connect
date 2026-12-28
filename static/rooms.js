// Rooms : affichage de la liste et actions de la navigation.
(async () => {
  const client = window.connectClient;
  const statusFallback = document.getElementById("home-status");
  const statutConnexion = document.getElementById("room-connection-status") || statusFallback;
  const statutListe = document.getElementById("room-list-status") || statutConnexion;
  if (!statutConnexion) {
    console.error("Le statut de connexion des conversations est absent de la page.");
    return;
  }

  const session = await window.connectAppReady;
  if (!session) return;

  if (!client || typeof window.io !== "function") {
    statutConnexion.textContent = "Le service de conversations n’a pas pu être chargé. Rechargez la page.";
    return;
  }

  const socket = window.io({
    autoConnect: false,
    auth: async (envoyer) => {
      const { data } = await client.auth.getSession();
      envoyer({ token: data.session?.access_token });
    },
  });
  socket.on("connect", () => {
    statutConnexion.textContent = "";
  });
  socket.on("connect_error", () => {
    statutConnexion.textContent = "Connexion aux conversations impossible. Vérifiez votre session.";
  });
  socket.connect();

  const roomIcon = `<img class="room-dialog-room-icon" src="${document.body.dataset.roomIcon}" alt="">`;

  function fenetre(titre, description, icone, champs, bouton, evenement, lire) {
    const dialog = document.createElement("dialog");
    dialog.className = "settings-dialog room-dialog";
    dialog.setAttribute("aria-labelledby", `${evenement}-title`);
    dialog.innerHTML = `
      <header class="room-dialog-header">
        <span class="room-dialog-icon" aria-hidden="true">${icone}</span>
        <div class="room-dialog-heading">
          <p class="room-dialog-eyebrow">CONNECT · ROOMS</p>
          <h2 id="${evenement}-title">${titre}</h2>
          <p class="room-dialog-description">${description}</p>
        </div>
        <button class="settings-close room-dialog-close" type="button" aria-label="Fermer">×</button>
      </header>
      <form class="room-form">
        <div class="room-form-fields">${champs}</div>
        <p class="settings-status room-form-status" role="status" aria-live="polite"></p>
        <button class="settings-save room-submit" type="submit">
          <span class="room-submit-label">${bouton}</span>
        </button>
      </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector("form");
    const info = dialog.querySelector(".settings-status");
    const envoyer = dialog.querySelector(".settings-save");
    const labelBouton = dialog.querySelector(".room-submit-label");
    const texteInitial = bouton;
    const texteChargement = evenement === "create_room" ? "Création…" : "Connexion…";
    const afficherErreur = (message) => {
      info.textContent = message;
      info.classList.add("is-error");
    };
    dialog.querySelector(".settings-close").onclick = () => dialog.close();
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!socket.connected) {
        info.textContent = "Connexion au serveur en cours…";
        return;
      }
      info.textContent = "";
      info.classList.remove("is-error");
      envoyer.disabled = true;
      labelBouton.textContent = texteChargement;
      form.classList.add("is-submitting");
      form.setAttribute("aria-busy", "true");
      const payload = lire(new FormData(form));
      socket.timeout(10000).emit(evenement, payload, (error, reponse) => {
        envoyer.disabled = false;
        labelBouton.textContent = texteInitial;
        form.classList.remove("is-submitting");
        form.removeAttribute("aria-busy");
        if (error || !reponse) {
          afficherErreur("Pas de réponse. Vérifiez votre connexion puis réessayez.");
          return;
        }
        if (!reponse.ok) {
          afficherErreur(reponse.message);
          return;
        }
        if (!reponse.room?.id) {
          afficherErreur("La Room a été confirmée, mais son identifiant est manquant.");
          return;
        }
        const code = reponse.code || payload.code;
        if (code) {
          try {
            sessionStorage.setItem(`connect.roomCode.${reponse.room.id}`, code);
          } catch (storageError) {
            console.error("Impossible de conserver le code de la Room :", storageError);
          }
        }
        location.assign(`/chat/${encodeURIComponent(reponse.room.id)}`);
      });
    };
    return () => {
      info.textContent = "";
      info.classList.remove("is-error");
      form.classList.remove("is-submitting");
      dialog.showModal();
      dialog.querySelector("input, textarea")?.focus({ preventScroll: true });
    };
  }

  const creer = fenetre("Créer une Room", "Donnez-lui un nom et choisissez qui peut la rejoindre.",
    roomIcon, `
    <label class="room-field">Nom de la Room
      <input name="name" type="text" maxlength="80" placeholder="Ex. Club de lecture" autocomplete="off" required>
      <span class="room-field-help">Un nom court aide les membres à la reconnaître.</span>
    </label>
    <label class="room-field">
      <span class="room-field-label-row"><span>Description</span><span class="room-optional">Facultatif</span></span>
      <textarea name="description" maxlength="300" rows="3" placeholder="De quoi allez-vous parler ?"></textarea>
    </label>
    <label class="room-field">Nombre maximal de membres
      <input class="room-capacity-input" name="max" type="number" min="2" max="100" value="10" required>
      <span class="room-field-help">Choisissez une capacité entre 2 et 100.</span>
    </label>`,
    "Créer la Room", "create_room",
    (formData) => ({
      name: formData.get("name"),
      description: formData.get("description"),
      max_members: Number(formData.get("max")),
    }));

  const rejoindre = fenetre("Rejoindre une Room", "Entrez le code à 8 caractères partagé par son créateur.",
    roomIcon, `
    <label class="room-field">Code d’accès
      <input class="room-access-code" name="code" type="text" minlength="8" maxlength="8"
        placeholder="AB12CD34" autocomplete="one-time-code" autocapitalize="characters"
        spellcheck="false" required>
      <span class="room-field-help">Le code contient exactement 8 caractères.</span>
    </label>`,
    "Rejoindre la Room", "join_room",
    (formData) => ({ code: formData.get("code").trim().toUpperCase() }));

  document.getElementById("create-conversation").addEventListener("click", creer);
  document.getElementById("join-conversation").addEventListener("click", rejoindre);
  lister();
  const requestedDialog = new URLSearchParams(location.search).get("dialog");
  if (requestedDialog === "create" || requestedDialog === "join") {
    history.replaceState(null, "", location.pathname);
    (requestedDialog === "create" ? creer : rejoindre)();
  }

  async function lister() {
    try {
      const { data, error } = await client.from("conversations")
        .select("id, title, description, max_members");
      if (error) throw error;

      const conversations = data || [];
      let memberships = [];
      if (document.body.classList.contains("rooms-page") && conversations.length) {
        const { data: memberData, error: memberError } = await client
          .from("conversation_members")
          .select("conversation_id, role, users(pseudo)")
          .in("conversation_id", conversations.map((room) => room.id));
        if (memberError) throw memberError;
        memberships = memberData || [];
      }

      const count = document.querySelector(".conversation-count");
      const list = document.getElementById("conversations-list");
      count.textContent = String(conversations.length);

      if (document.body.classList.contains("rooms-page")) {
        const membersByRoom = new Map(conversations.map((room) => [room.id, []]));
        memberships.forEach((member) => {
          const roomMembers = membersByRoom.get(member.conversation_id);
          if (roomMembers) roomMembers.push(member);
        });
        const cards = conversations.map((room) => createRoomCard(
          room,
          membersByRoom.get(room.id) || [],
        ));
        list.replaceChildren(...(cards.length ? cards : [emptyState()]));
      } else {
        const elements = conversations.length
          ? conversations.map((room) => {
              const paragraph = document.createElement("p");
              paragraph.textContent = `${room.title} (${room.max_members} places)`;
              return paragraph;
            })
          : [emptyState()];
        list.replaceChildren(...elements);
      }
      statutListe.textContent = "";
    } catch (error) {
      console.error("Impossible de charger les Rooms :", error);
      statutListe.textContent = "Impossible de charger les conversations.";
    }
  }

  function createRoomCard(room, members) {
    const owner = members.find((member) => member.role === "owner");
    const ownerPseudo = typeof owner?.users?.pseudo === "string"
      ? owner.users.pseudo
      : "Non renseigné";
    const capacity = Number(room.max_members);
    const isFull = Number.isFinite(capacity) && capacity > 0 && members.length >= capacity;

    const card = document.createElement("article");
    card.className = "room-card";

    const header = document.createElement("div");
    header.className = "room-card-header";
    const title = document.createElement("h3");
    title.textContent = room.title;
    const status = document.createElement("span");
    status.className = `room-capacity-status ${isFull ? "is-full" : "is-available"}`;
    status.textContent = isFull ? "Complète" : "Disponible";
    header.append(title, status);
    card.append(header);

    if (room.description) {
      const description = document.createElement("p");
      description.className = "room-card-description";
      description.textContent = room.description;
      card.append(description);
    }

    const details = document.createElement("p");
    details.className = "room-card-details";
    details.textContent = `Créateur : ${ownerPseudo} · Membres inscrits : ${members.length}/${capacity}`;
    card.append(details);
    return card;
  }

  function emptyState() {
    const state = document.createElement("div");
    state.className = "empty-state";
    state.innerHTML = '<div class="empty-icon" aria-hidden="true">💬</div><h3>Aucune Room pour le moment</h3><p>Les Rooms disponibles apparaîtront ici.</p>';
    return state;
  }
})();
