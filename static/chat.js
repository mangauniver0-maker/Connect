(async () => {
  const client = window.connectClient;
  const roomId = document.body.dataset.roomId;
  const status = document.getElementById("chat-status");
  const messageList = document.getElementById("chat-messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  const sendButton = document.getElementById("chat-send");
  const memberCount = document.getElementById("chat-room-member-count");
  const deleteRoomButton = document.getElementById("chat-delete-room");
  const participantsDialog = document.getElementById("chat-participants-dialog");
  const participantsList = document.getElementById("chat-participants-list");
  const seenMessages = new Set();
  const deliveredMessages = new Set();
  const markedRead = new Set();
  const readersByMessage = new Map();
  let userId;

  document.getElementById("create-conversation").addEventListener("click", () => {
    location.assign("/rooms?dialog=create");
  });
  document.getElementById("join-conversation").addEventListener("click", () => {
    location.assign("/rooms?dialog=join");
  });
  sendButton.disabled = true;
  document.getElementById("chat-participants-button").addEventListener("click", () => {
    participantsDialog.showModal();
  });
  document.getElementById("chat-participants-close").addEventListener("click", () => {
    participantsDialog.close();
  });

  const session = await window.connectAppReady;
  if (!session) return;
  if (!client || typeof window.io !== "function" || !roomId) {
    status.textContent = "Le service de chat est indisponible.";
    return;
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    status.textContent = "Votre session n’a pas pu être vérifiée. Reconnectez-vous.";
    return;
  }
  userId = userData.user.id;

  try {
    const code = sessionStorage.getItem(`connect.roomCode.${roomId}`);
    if (code) {
      const codeLabel = document.getElementById("chat-room-code");
      codeLabel.textContent = `Code : ${code}`;
      codeLabel.hidden = false;
    }
  } catch (storageError) {
    console.error("Impossible de lire le code de la Room :", storageError);
  }

  const socket = window.io({
    autoConnect: false,
    auth: async (sendAuth) => {
      const { data } = await client.auth.getSession();
      sendAuth({ token: data.session?.access_token });
    },
  });

  const readObserver = new IntersectionObserver((entries) => {
    if (document.visibilityState !== "visible") return;
    entries.forEach((entry) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
        markAsRead(entry.target.dataset.messageId);
      }
    });
  }, { root: messageList, threshold: 0.6 });

  socket.on("connect", () => {
    sendButton.disabled = true;
    status.textContent = "Connexion à la Room…";
    socket.timeout(10000).emit("subscribe_room", { room_id: roomId }, (timeoutError, response) => {
      if (timeoutError || !response) {
        status.textContent = "La Room ne répond pas. Réessayez.";
        return;
      }
      if (!response.ok) {
        status.textContent = response.message;
        return;
      }
      sendButton.disabled = false;
      status.textContent = "";
      loadMessages();
    });
  });

  socket.on("disconnect", () => {
    sendButton.disabled = true;
    status.textContent = "Connexion interrompue. Reconnexion en cours…";
  });

  socket.on("connect_error", () => {
    sendButton.disabled = true;
    status.textContent = "Impossible de se connecter au chat. Vérifiez votre session.";
  });

  socket.on("room_updated", updateRoom);
  socket.on("user_joined", (participant) => {
    if (participant?.pseudo) status.textContent = `${participant.pseudo} a rejoint la Room.`;
  });

  socket.on("receive_message", (message) => {
    if (!message || message.conversation_id !== roomId) return;
    appendMessage(message);
  });

  socket.on("message_read", (receipt) => {
    if (!receipt || receipt.room_id !== roomId || receipt.user_id === userId) return;
    const id = String(receipt.message_id);
    if (!readersByMessage.has(id)) readersByMessage.set(id, new Set());
    readersByMessage.get(id).add(receipt.user_id);
    const ownMessage = [...messageList.children].find((item) =>
      item.dataset.messageId === id && item.classList.contains("is-own")
    );
    if (ownMessage) updateReadStatus(ownMessage, id);
  });

  socket.on("message_deleted", (event) => {
    if (!event || event.room_id !== roomId) return;
    removeMessage(event.message_id);
  });

  socket.on("room_deleted", (event) => {
    if (event?.room_id === roomId) location.assign("/rooms");
  });

  deleteRoomButton.addEventListener("click", () => {
    if (!window.confirm("Supprimer définitivement cette Room et ses messages ? Les fichiers stockés ne seront pas supprimés.")) return;
    deleteRoomButton.disabled = true;
    deleteRoomButton.textContent = "Suppression…";
    socket.timeout(10000).emit("delete_room", { room_id: roomId }, (timeoutError, response) => {
      if (timeoutError || !response?.ok) {
        deleteRoomButton.disabled = false;
        deleteRoomButton.textContent = "Supprimer la Room";
        status.textContent = response?.message || "La Room n’a pas pu être supprimée. Réessayez.";
        return;
      }
      location.assign("/rooms");
    });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    messageList.querySelectorAll(".chat-message:not(.is-own)").forEach((item) => {
      readObserver.unobserve(item);
      readObserver.observe(item);
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const content = input.value.trim();
    if (!content || content.length > 2000) return;
    if (!socket.connected) {
      status.textContent = "Connexion au chat indisponible.";
      return;
    }

    sendButton.disabled = true;
    socket.timeout(10000).emit("send_message", { room_id: roomId, content }, (timeoutError, response) => {
      sendButton.disabled = !socket.connected;
      if (timeoutError || !response) {
        status.textContent = "Problème de connexion. Vérifiez l’historique avant de renvoyer.";
        return;
      }
      if (!response.ok) {
        status.textContent = response.message;
        return;
      }
      status.textContent = "";
      input.value = "";
      input.focus();
    });
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  socket.connect();

  function updateRoom(room) {
    if (!room || room.id !== roomId) return;
    document.getElementById("chat-room-title").textContent = room.title || "Room";
    document.getElementById("chat-room-description").textContent = room.description || "";
    const members = Array.isArray(room.members) ? room.members : [];
    const capacity = Number(room.max_members);
    memberCount.textContent = Number.isFinite(capacity) && capacity > 0
      ? `Membres : ${members.length}/${capacity}`
      : `Membres : ${members.length}`;
    participantsList.replaceChildren(...members.map((member) => {
      const item = document.createElement("li");
      item.textContent = member.pseudo || "Membre";
      return item;
    }));
    deleteRoomButton.hidden = !members.some((member) =>
      member.id === userId && member.role === "owner"
    );
  }

  async function loadMessages() {
    try {
      const { data, error } = await client.from("messages")
        .select("id, conversation_id, sender_id, content, sent_at")
        .eq("conversation_id", roomId)
        .order("sent_at", { ascending: true })
        .limit(50);
      if (error) throw error;
      const messages = data || [];
      const ownMessageIds = messages
        .filter((message) => message.sender_id === userId)
        .map((message) => String(message.id));
      if (ownMessageIds.length) {
        const { data: receipts, error: receiptError } = await client.from("message_reads")
          .select("message_id, user_id, read_at")
          .in("message_id", ownMessageIds)
          .not("read_at", "is", null);
        if (receiptError) {
          console.error("Impossible de charger les accusés de lecture :", receiptError);
          status.textContent = "Les accusés de lecture n’ont pas pu être chargés.";
        } else {
          (receipts || []).forEach((receipt) => {
            const id = String(receipt.message_id);
            if (!readersByMessage.has(id)) readersByMessage.set(id, new Set());
            readersByMessage.get(id).add(receipt.user_id);
          });
        }
      }
      const senderIds = [...new Set(messages
        .map((message) => message.sender_id)
        .filter((senderId) => typeof senderId === "string"))];
      let pseudoBySender = new Map();
      if (senderIds.length) {
        const { data: profiles, error: profileError } = await client.from("users")
          .select("id, pseudo").in("id", senderIds);
        if (profileError) {
          console.error("Impossible de charger les pseudonymes des auteurs :", profileError);
          status.textContent = "Les pseudonymes de certains auteurs n’ont pas pu être chargés.";
        } else {
          pseudoBySender = new Map((profiles || []).map((profile) => [profile.id, profile.pseudo]));
        }
      }
      messages.forEach((message) => {
        appendMessage({ ...message, pseudo: pseudoBySender.get(message.sender_id) });
        if (message.sender_id !== userId) {
          const item = [...messageList.children].find((candidate) =>
            candidate.dataset.messageId === String(message.id)
          );
          if (item) {
            readObserver.unobserve(item);
            readObserver.observe(item);
          }
        }
      });
    } catch (error) {
      console.error("Impossible de charger l’historique du chat :", error);
      status.textContent = "Impossible de charger l’historique des messages.";
    }
  }

  function appendMessage(message) {
    const messageId = String(message.id);
    if (seenMessages.has(messageId)) {
      if (message.sender_id !== userId) {
        const existingMessage = [...messageList.children].find((item) =>
          item.dataset.messageId === messageId
        );
        if (existingMessage) {
          markAsDelivered(messageId);
          readObserver.unobserve(existingMessage);
          readObserver.observe(existingMessage);
        }
      }
      return;
    }
    seenMessages.add(messageId);

    const item = document.createElement("li");
    item.className = `chat-message${message.sender_id === userId ? " is-own" : ""}`;
    item.dataset.messageId = messageId;
    const meta = document.createElement("div");
    meta.className = "chat-message-meta";
    const author = document.createElement("span");
    author.textContent = message.sender_id === userId ? "Vous" : (message.pseudo || "Ancien membre");
    const time = document.createElement("time");
    const date = new Date(message.sent_at);
    let sortableTime = "";
    if (!Number.isNaN(date.getTime())) {
      sortableTime = date.toISOString();
      time.dateTime = sortableTime;
      time.textContent = new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    }
    meta.append(author, time);
    if (message.sender_id === userId) {
      const readStatus = document.createElement("span");
      readStatus.className = "chat-message-read";
      readStatus.dataset.readStatus = "";
      meta.append(readStatus);
    }
    const content = document.createElement("div");
    content.className = "chat-message-content";
    content.textContent = message.content;
    item.append(meta, content);
    if (message.sender_id === userId) {
      const actions = document.createElement("div");
      actions.className = "chat-message-actions";
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "chat-message-delete";
      deleteButton.textContent = "Supprimer";
      deleteButton.setAttribute("aria-label", "Supprimer votre message");
      deleteButton.addEventListener("click", () => deleteMessage(messageId, deleteButton));
      actions.append(deleteButton);
      item.append(actions);
      updateReadStatus(item, messageId);
    }
    item.dataset.sentAt = sortableTime;
    const followingMessage = [...messageList.children].find((candidate) =>
      sortableTime && candidate.dataset.sentAt && candidate.dataset.sentAt > sortableTime
    );
    messageList.insertBefore(item, followingMessage || null);
    messageList.scrollTop = messageList.scrollHeight;
    if (message.sender_id !== userId) {
      markAsDelivered(messageId);
      readObserver.observe(item);
    }
  }

  function markAsDelivered(messageId) {
    const id = String(messageId);
    if (deliveredMessages.has(id)) return;
    deliveredMessages.add(id);
    socket.timeout(10000).emit("mark_message_read", { message_id: id, p_read: false }, (timeoutError, response) => {
      if (timeoutError || !response?.ok) {
        deliveredMessages.delete(id);
        console.error("Impossible de marquer le message comme reçu :", response?.message);
        status.textContent = response?.message || "Certains messages n’ont pas pu être marqués comme reçus.";
      }
    });
  }

  function markAsRead(messageId) {
    const id = String(messageId);
    if (markedRead.has(id) || !id) return;
    markedRead.add(id);
    socket.timeout(10000).emit("mark_message_read", { message_id: id, p_read: true }, (timeoutError, response) => {
      if (timeoutError || !response?.ok) {
        markedRead.delete(id);
        console.error("Impossible de marquer le message comme lu :", response?.message);
        status.textContent = response?.message || "Certains messages n’ont pas pu être marqués comme lus.";
      }
    });
  }

  function updateReadStatus(messageElement, messageId) {
    const label = messageElement.querySelector("[data-read-status]");
    if (!label) return;
    const count = readersByMessage.get(messageId)?.size || 0;
    label.textContent = count ? `Lu par ${count}` : "Envoyé";
  }

  function deleteMessage(messageId, button) {
    if (!window.confirm("Supprimer ce message ?")) return;
    button.disabled = true;
    socket.timeout(10000).emit("delete_message", { message_id: messageId }, (timeoutError, response) => {
      if (timeoutError || !response?.ok) {
        button.disabled = false;
        status.textContent = response?.message || "Le message n’a pas pu être supprimé. Réessayez.";
        return;
      }
      removeMessage(messageId);
    });
  }

  function removeMessage(messageId) {
    const id = String(messageId);
    const item = [...messageList.children].find((message) => message.dataset.messageId === id);
    if (item) {
      readObserver.unobserve(item);
      item.remove();
    }
    readersByMessage.delete(id);
    deliveredMessages.delete(id);
    markedRead.delete(id);
  }
})();
