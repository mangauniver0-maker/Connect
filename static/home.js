
// Client Supabase initialisé par client.js
const client = window.connectClient;

// Récupération des éléments HTML
const welcome = document.getElementById("welcome");
const status = document.getElementById("home-status");
const logoutBtn = document.getElementById("logout-btn");
const logoutLabel = logoutBtn?.querySelector(".logout-label");
const profileButton = document.getElementById("profile-button");
const profileControl = document.querySelector(".profile-control");
const profileMenu = document.getElementById("profile-menu");
const profileInitial = document.getElementById("profile-initial");
const settingsButton = document.getElementById("account-settings-button");
const settingsDialog = document.getElementById("account-settings-dialog");
const closeSettingsButton = document.getElementById("close-settings");
const pseudoForm = document.getElementById("pseudo-form");
const pseudoInput = document.getElementById("pseudo-input");
const savePseudoButton = document.getElementById("save-pseudo");
const settingsStatus = document.getElementById("settings-status");

function closeProfileMenu() {
    profileButton.setAttribute("aria-expanded", "false");
    profileMenu.hidden = true;
}

profileButton.addEventListener("click", () => {
    const isOpen = profileButton.getAttribute("aria-expanded") === "true";
    profileButton.setAttribute("aria-expanded", String(!isOpen));
    profileMenu.hidden = isOpen;
});

settingsButton.addEventListener("click", () => {
    closeProfileMenu();
    settingsStatus.textContent = "";
    settingsStatus.className = "settings-status";
    settingsDialog.showModal();
});

closeSettingsButton.addEventListener("click", () => settingsDialog.close());

settingsDialog.addEventListener("click", (event) => {
    if (event.target === settingsDialog) {
        settingsDialog.close();
    }
});

document.addEventListener("click", (event) => {
    if (!profileControl.contains(event.target)) {
        closeProfileMenu();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        closeProfileMenu();
        if (settingsDialog.open) {
            settingsDialog.close();
        }
    }
});

// Vérifier et charger le compte utilisateur
async function loadHome() {
    if (!client) {
        status.textContent = "Le service d’authentification est indisponible. Rechargez la page.";
        return null;
    }

    try {

        // Vérifier la session
        const { data: sessionData, error: sessionError } =
            await client.auth.getSession();

        if (sessionError) {
            status.textContent = "Impossible de vérifier votre compte.";
            return null;
        }

        // Si aucune session, retourner à la connexion
        if (!sessionData.session) {
            location.replace("/login");
            return null;
        }

        // Récupérer l'utilisateur
        const { data, error } = await client.auth.getUser();

        if (error || !data.user) {
            location.replace("/login");
            return null;
        }

        // Récupérer le pseudonyme
        const metadata = data.user.user_metadata || {};
        const pseudonyme = [
            metadata.pseudo,
            metadata.nom,
            data.user.email?.split("@")[0],
        ].find((value) => typeof value === "string" && value.trim())?.trim() || "Utilisateur";

        updateDisplayedPseudo(pseudonyme);
        pseudoInput.value = pseudonyme;

        // Masquer le message de chargement
        status.hidden = true;
        return sessionData.session;

    } catch (error) {

        console.error(error);

        status.textContent =
            "Impossible de charger votre compte. Vérifiez votre connexion.";
        return null;
    }
}

function updateDisplayedPseudo(pseudonyme) {
    welcome.textContent = `Bienvenue sur Connect, ${pseudonyme}`;
    profileInitial.textContent = pseudonyme.trim().charAt(0).toLocaleUpperCase("fr") || "?";
}

async function savePseudo(event) {
    event.preventDefault();
    const pseudo = pseudoInput.value.trim();

    if (pseudo.length < 3 || pseudo.length > 30) {
        settingsStatus.textContent = "Le pseudonyme doit contenir entre 3 et 30 caractères.";
        settingsStatus.className = "settings-status is-error";
        return;
    }

    savePseudoButton.disabled = true;
    savePseudoButton.textContent = "Enregistrement…";
    settingsStatus.textContent = "";
    settingsStatus.className = "settings-status";

    try {
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        if (sessionError) {
            throw new Error("Impossible de vérifier votre session.");
        }

        if (!sessionData.session) {
            location.replace("/login");
            return;
        }

        const response = await fetch("/api/profile/pseudo", {
            method: "PUT",
            headers: {
                "Authorization": `Bearer ${sessionData.session.access_token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ pseudo }),
        });
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Impossible de modifier le pseudonyme.");
        }

        updateDisplayedPseudo(result.pseudo);
        pseudoInput.value = result.pseudo;
        settingsStatus.textContent = result.message;
        settingsStatus.className = "settings-status is-success";
    } catch (error) {
        console.error(error);
        settingsStatus.textContent = error.message || "Impossible de modifier le pseudonyme.";
        settingsStatus.className = "settings-status is-error";
    } finally {
        savePseudoButton.disabled = false;
        savePseudoButton.textContent = "Enregistrer";
    }
}

if (pseudoForm) {
    pseudoForm.addEventListener("submit", savePseudo);
}
// Déconnexion
async function logout() {

    if (logoutBtn) {
        logoutBtn.disabled = true;
        if (logoutLabel) logoutLabel.textContent = "Déconnexion...";
    }

    const { error } = await client.auth.signOut();

    if (error) {
        console.error(error);
        alert("Impossible de vous déconnecter.");

        if (logoutBtn) {
            logoutBtn.disabled = false;
            if (logoutLabel) logoutLabel.textContent = "Déconnexion";
        }

        return;
    }

    location.replace("/login");
}

// Écouter le bouton de déconnexion
if (logoutBtn) {
    logoutBtn.addEventListener("click", logout);
}

// Charger le tableau de bord
window.connectAppReady = loadHome();
