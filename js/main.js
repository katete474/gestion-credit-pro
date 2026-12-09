
/* ==========================================
   GESTION CRÉDIT PRO
   Authentification anonyme + Code PIN
   NAVIGATION CORRIGÉE
   ========================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

/* 1. CONFIGURATION FIREBASE */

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

/* 2. VARIABLES */

let uid = null;
let commercant = null;
let pinEnCreation = false;

const $ = id => document.getElementById(id);

const vuePin = $("view-pin");
const vueSetup = $("view-setup");
const vueApp = $("view-app");

const pinInput = $("pin-input");
const pinConfirm = $("pin-confirm");
const pinButton = $("btn-pin");
const pinMessage = $("pin-message");
const pinError = $("pin-error");

/* 3. AFFICHAGE DES ÉCRANS */

function afficherVue(vue) {
  [vuePin, vueSetup, vueApp].forEach(element => {
    if (element) {
      element.hidden = true;
      element.classList.add("hidden");
    }
  });

  if (vue) {
    vue.hidden = false;
    vue.classList.remove("hidden");
  }
}

function messageErreur(message) {
  if (pinError) {
    pinError.textContent = message;
  }
}

/* 4. EMPREINTE DU PIN */

async function calculerHash(pin, sel) {
  const cle = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const resultat = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: sel,
      iterations: 200000,
      hash: "SHA-256"
    },
    cle,
    256
  );

  return Array.from(new Uint8Array(resultat));
}

/* 5. INITIALISATION FIREBASE */

async function initialiser() {
  try {
    if (pinMessage) {
      pinMessage.textContent = "Connexion sécurisée...";
    }

    const resultat = await signInAnonymously(auth);
    uid = resultat.user.uid;

    const reference = doc(db, "commercants", uid);
    const document = await getDoc(reference);

    if (document.exists()) {
      commercant = document.data();

      const stockage = localStorage.getItem("gcp_pin_" + uid);

      if (!stockage) {
        pinEnCreation = true;
        afficherVue(vuePin);

        pinMessage.textContent =
          "Définissez votre code PIN sur cet appareil";

        pinConfirm.classList.remove("hidden");
        pinConfirm.hidden = false;
      } else {
        pinEnCreation = false;
        afficherVue(vuePin);

        pinMessage.textContent = "Entrez votre code PIN";

        pinConfirm.classList.add("hidden");
        pinConfirm.hidden = true;
      }

    } else {
      pinEnCreation = true;
      afficherVue(vuePin);

      pinMessage.textContent = "Créez votre code PIN";

      pinConfirm.classList.remove("hidden");
      pinConfirm.hidden = false;
    }

  } catch (erreur) {
    console.error("Erreur Firebase :", erreur);

    afficherVue(vuePin);

    pinMessage.textContent = "Connexion impossible";

    messageErreur(
      "Vérifiez Internet et les règles de sécurité Firebase."
    );
  }
}

/* 6. CRÉATION DU COMMERÇANT */

async function creerCommercant(pin) {
  const formulaire = $("form-setup");

  const nom = formulaire.elements.nom.value.trim();
  const telephone = formulaire.elements.telephone.value.trim();

  if (!nom) {
    alert("Veuillez saisir le nom de votre commerce.");
    return;
  }

  const sel = crypto.getRandomValues(new Uint8Array(16));
  const hash = await calculerHash(pin, sel);

  const donnees = {
    uid: uid,
    nom: nom,
    telephone: telephone,
    dateCreation: serverTimestamp(),
    statut: "essai",
    debutEssai: serverTimestamp(),
    pinHash: hash,
    pinSalt: Array.from(sel)
  };

  await setDoc(doc(db, "commercants", uid), donnees);

  localStorage.setItem(
    "gcp_pin_" + uid,
    JSON.stringify({
      hash: hash,
      salt: Array.from(sel)
    })
  );

  commercant = donnees;
  ouvrirApplication();
}

/* 7. VÉRIFICATION DU PIN */

async function verifierPin() {
  messageErreur("");

  const pin = pinInput.value.trim();

  if (!/^\d{4,6}$/.test(pin)) {
    messageErreur("Le PIN doit contenir 4 à 6 chiffres.");
    return;
  }

  try {
    if (pinEnCreation) {
      if (pin !== pinConfirm.value.trim()) {
        messageErreur("Les deux codes PIN ne correspondent pas.");
        return;
      }

      if (commercant) {
        const sel = crypto.getRandomValues(new Uint8Array(16));
        const hash = await calculerHash(pin, sel);

        localStorage.setItem(
          "gcp_pin_" + uid,
          JSON.stringify({
            hash: hash,
            salt: Array.from(sel)
          })
        );

        ouvrirApplication();

      } else {
        afficherVue(vueSetup);
      }

      return;
    }

    const stockage = localStorage.getItem("gcp_pin_" + uid);

    if (!stockage) {
      messageErreur("Code PIN non configuré.");
      return;
    }

    const donnees = JSON.parse(stockage);

    const hash = await calculerHash(
      pin,
      new Uint8Array(donnees.salt)
    );

    const correct =
      JSON.stringify(hash) === JSON.stringify(donnees.hash);

    if (!correct) {
      messageErreur("Code PIN incorrect.");
      pinInput.value = "";
      return;
    }

    ouvrirApplication();

  } catch (erreur) {
    console.error(erreur);
    messageErreur("Erreur. Réessayez.");
  }
}

/* 8. ENREGISTREMENT DU COMMERCE */

$("form-setup").addEventListener("submit", async event => {
  event.preventDefault();

  const pin = pinInput.value.trim();

  if (
    !/^\d{4,6}$/.test(pin) ||
    pin !== pinConfirm.value.trim()
  ) {
    alert("Vérifiez votre code PIN.");
    return;
  }

  try {
    await creerCommercant(pin);
  } catch (erreur) {
    console.error(erreur);

    alert(
      "Impossible d'enregistrer le commerce. Vérifiez les règles Firebase."
    );
  }
});

/* 9. GESTION DES PANNEAUX */

function afficherPanneau(cible) {
  if (!cible) return;

  document.querySelectorAll(".panel").forEach(panel => {
    panel.hidden = true;
    panel.classList.add("hidden");
  });

  const panneau = $("panel-" + cible);

  if (panneau) {
    panneau.hidden = false;
    panneau.classList.remove("hidden");
  } else {
    console.error("Panneau introuvable :", "panel-" + cible);
  }

  document.querySelectorAll("button[data-view]").forEach(bouton => {
    bouton.classList.toggle(
      "active",
      bouton.dataset.view === cible
    );
  });
}

/* 10. NAVIGATION CORRIGÉE */

function chargerNavigation() {
  const boutons = document.querySelectorAll(
    "nav button[data-view], .bottomnav button[data-view]"
  );

  boutons.forEach(bouton => {
    bouton.onclick = event => {
      event.preventDefault();

      const cible = bouton.dataset.view;
      afficherPanneau(cible);
    };
  });

  afficherPanneau("dashboard");
}

/* 11. OUVERTURE DE L'APPLICATION */

function ouvrirApplication() {
  afficherVue(vueApp);

  $("top-nom").textContent =
    commercant?.nom || "Mon commerce";

  $("top-abonnement").textContent =
    "Essai gratuit de 3 jours";

  pinInput.value = "";
  pinConfirm.value = "";

  chargerNavigation();
}

/* 12. VERROUILLAGE */

$("btn-lock").addEventListener("click", () => {
  pinEnCreation = false;

  pinMessage.textContent = "Entrez votre code PIN";

  pinConfirm.classList.add("hidden");
  pinConfirm.hidden = true;

  pinInput.value = "";

  afficherVue(vuePin);
});

/* 13. BOUTON PIN */

pinButton.addEventListener("click", verifierPin);

/* 14. DÉMARRAGE */

initialiser();
