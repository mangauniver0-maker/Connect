// Inscription et connexion avec Supabase Auth
const client = window.connectClient;
const form = document.getElementById("form");
const message = document.getElementById("message");
const button = form.querySelector('button[type="submit"]');
const libelle = button.textContent;

function afficher(texte, type = "") {
  message.textContent = texte;
  message.className = type;
}

if (!client) {
  afficher("Le service d’authentification est indisponible. Rechargez la page.", "erreur");
}

form.querySelectorAll("input[required]").forEach((input) => {
  const erreur = document.getElementById(`${input.id}-error`);
  const passwordField = input.closest(".password-field");

  input.addEventListener("invalid", (event) => {
    if (input.validity.valueMissing) {
      event.preventDefault();
      erreur.hidden = false;
      if (passwordField) passwordField.classList.add("invalid");
    }
  });
  input.addEventListener("input", () => {
    if (!input.validity.valueMissing) {
      erreur.hidden = true;
      if (passwordField) passwordField.classList.remove("invalid");
    }
  });
});

form.querySelectorAll("[data-password-toggle]").forEach((toggle) => {
  const password = document.getElementById(toggle.dataset.passwordToggle);

  toggle.addEventListener("click", () => {
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    toggle.setAttribute("aria-pressed", String(visible));
    toggle.setAttribute("aria-label", `${visible ? "Masquer" : "Voir"} ${toggle.dataset.passwordLabel}`);
  });
});

const value = (id) => document.getElementById(id).value;

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!client) {
    return afficher("Le service d’authentification est indisponible. Rechargez la page.", "erreur");
  }
  const inscription = form.dataset.mode === "register";
  if (inscription && value("password") !== value("confirm")) {
    return afficher("Les deux mots de passe sont différents.", "erreur");
  }
  button.disabled = true;
  button.textContent = "Patientez…";
  afficher("");

  try {
    const identifiants = { email: value("email").trim(), password: value("password") };

    if (inscription) {
      const pseudo = value("pseudo").trim();
      if (pseudo.length < 3) return afficher("Le pseudonyme doit contenir au moins 3 caractères.", "erreur");
      // La base exige aussi "nom" : on utilise le pseudonyme.
      const { data, error } = await client.auth.signUp({
        ...identifiants,
        options: { data: { pseudo, nom: pseudo }, emailRedirectTo: location.origin + "/login" },
      });
      if (error) throw error;
      if (data.session) {
        location.assign("/home");
        return;
      }
      form.reset();
      afficher("Vérifiez votre boîte e-mail pour confirmer votre compte.", "succes");
    } else {
      const { error } = await client.auth.signInWithPassword(identifiants);
      if (error) throw error;
      form.reset();
      location.assign("/home");
    }
  } catch (error) {
    const messages = {
      "Invalid login credentials": "E-mail ou mot de passe incorrect.",
      "Email not confirmed": "Confirmez d’abord votre adresse e-mail.",
      "Database error saving new user": "Inscription impossible. Ce pseudonyme est peut-être déjà pris.",
    };
    afficher(messages[error.message] || "L’opération a échoué. Réessayez dans un instant.", "erreur");
  } finally {
    button.disabled = false;
    button.textContent = libelle;
  }
});
