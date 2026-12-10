
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  collection,
  getDocs
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDFJKx2NdjTQ3AGT8Mv0-khtGjlo2s6R-M",
  authDomain: "gagne-avec-ton-intelligence.firebaseapp.com",
  projectId: "gagne-avec-ton-intelligence",
  storageBucket: "gagne-avec-ton-intelligence.firebasestorage.app",
  messagingSenderId: "911256239804",
  appId: "1:911256239804:web:fd3f9af0ef76d6c6721ab9",
  measurementId: "G-P471TJ82TR"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const login = document.getElementById("login");
const dashboard = document.getElementById("dashboard");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("loginBtn");
const loginMessage = document.getElementById("loginMessage");
const logoutBtn = document.getElementById("logoutBtn");
const refreshBtn = document.getElementById("refreshBtn");
const merchantList = document.getElementById("merchantList");

function message(texte, erreur = false) {
  if (!loginMessage) return;
  loginMessage.textContent = texte;
  loginMessage.style.color = erreur ? "red" : "green";
}

function afficherConnexion() {
  if (login) login.style.display = "block";
  if (dashboard) dashboard.style.display = "none";
}

function afficherTableau() {
  if (login) login.style.display = "none";
  if (dashboard) dashboard.style.display = "block";
}

loginBtn?.addEventListener("click", async () => {
  const email = emailInput?.value.trim();
  const password = passwordInput?.value;

  if (!email || !password) {
    message("Veuillez saisir votre adresse e-mail et votre mot de passe.", true);
    return;
  }

  loginBtn.disabled = true;
  message("Connexion en cours...");

  try {
    await signInWithEmailAndPassword(auth, email, password);
    message("Connexion réussie.");
  } catch (error) {
    console.error(error);
    const erreurs = {
      "auth/invalid-credential": "Adresse e-mail ou mot de passe incorrect.",
      "auth/user-not-found": "Aucun compte trouvé avec cette adresse.",
      "auth/wrong-password": "Mot de passe incorrect.",
      "auth/invalid-email": "Adresse e-mail invalide.",
      "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard.",
      "auth/operation-not-allowed": "Activez la connexion e-mail/mot de passe dans Firebase."
    };
    message(erreurs[error.code] || "Échec de connexion. Vérifiez Firebase et réessayez.", true);
  } finally {
    loginBtn.disabled = false;
  }
});

logoutBtn?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    afficherConnexion();
    message("Vous êtes déconnecté.");
  } catch (error) {
    console.error(error);
    alert("Impossible de se déconnecter.");
  }
});

function echapper(valeur) {
  return String(valeur ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[c]);
}

async function chargerCommercants() {
  if (!merchantList) return;

  merchantList.textContent = "Chargement des commerçants...";

  try {
    const resultat = await getDocs(collection(db, "commercants"));

    if (resultat.empty) {
      merchantList.textContent = "Aucun commerçant enregistré.";
      return;
    }

    merchantList.innerHTML = "";

    resultat.forEach(documentSnapshot => {
      const commerce = documentSnapshot.data();

      const carte = document.createElement("div");
      carte.style.cssText = "padding:12px;margin:10px 0;border:1px solid #ccc;border-radius:8px;";

      carte.innerHTML = `
        <strong>${echapper(commerce.nom || "Commerce sans nom")}</strong><br>
        Téléphone : ${echapper(commerce.telephone || "Non renseigné")}<br>
        Statut : ${echapper(commerce.statut || "Non renseigné")}<br>
        Identifiant : ${echapper(documentSnapshot.id)}
      `;

      merchantList.appendChild(carte);
    });

  } catch (error) {
    console.error(error);
    merchantList.textContent =
      "Impossible de charger les commerçants. Vérifiez les règles de sécurité Firestore.";
  }
}

refreshBtn?.addEventListener("click", chargerCommercants);

onAuthStateChanged(auth, async user => {
  if (user) {
    afficherTableau();
    await chargerCommercants();
  } else {
    afficherConnexion();
  }
});
  
