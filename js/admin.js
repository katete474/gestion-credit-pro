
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
  doc,
  getDocs,
  updateDoc,
  serverTimestamp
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

const ADMIN_EMAIL = "adralbakatetekabango@gmail.com";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);

const login = $("login");
const dashboard = $("dashboard");
const emailInput = $("email");
const passwordInput = $("password");
const loginBtn = $("loginBtn");
const loginMessage = $("loginMessage");
const logoutBtn = $("logoutBtn");
const refreshBtn = $("refreshBtn");
const merchantList = $("merchantList");

function afficherMessage(texte, erreur = false) {
  if (!loginMessage) return;
  loginMessage.textContent = texte;
  loginMessage.style.color = erreur ? "#c62828" : "#16803c";
}

function afficherConnexion() {
  login?.classList.remove("hidden");
  if (dashboard) dashboard.classList.add("hidden");
}

function afficherTableau() {
  login?.classList.add("hidden");
  dashboard?.classList.remove("hidden");
}

function securiser(texte) {
  return String(texte ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[c]);
}

function dateTexte(date) {
  if (!date) return "Date non disponible";

  const d = date.toDate
    ? date.toDate()
    : new Date(date);

  return isNaN(d.getTime())
    ? "Date inconnue"
    : d.toLocaleString("fr-FR");
}

function expliquerErreur(error) {
  console.error("Erreur Firebase :", error);

  const code = error?.code || "";
  const details = error?.message || "Erreur inconnue";

  if (code === "permission-denied") {
    return "Accès refusé par Firestore. Vérifiez les règles et le compte administrateur.";
  }

  if (code === "unavailable") {
    return "Connexion à Firebase indisponible. Vérifiez Internet.";
  }

  if (code === "unauthenticated") {
    return "Votre connexion administrateur a expiré. Reconnectez-vous.";
  }

  return "Erreur Firebase (" + code + ") : " + details;
}

/* CONNEXION ADMINISTRATEUR */

loginBtn?.addEventListener("click", async () => {
  const email = emailInput?.value.trim().toLowerCase();
  const password = passwordInput?.value;

  if (!email || !password) {
    afficherMessage("Veuillez remplir les deux champs.", true);
    return;
  }

  loginBtn.disabled = true;
  afficherMessage("Connexion en cours...");

  try {
    const resultat = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    if (resultat.user.email?.toLowerCase() !== ADMIN_EMAIL) {
      await signOut(auth);
      afficherMessage("Accès refusé : compte non autorisé.", true);
      return;
    }

    passwordInput.value = "";
  } catch (error) {
    const erreurs = {
      "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
      "auth/user-not-found": "Compte administrateur introuvable.",
      "auth/wrong-password": "Mot de passe incorrect.",
      "auth/invalid-email": "Adresse e-mail invalide.",
      "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard.",
      "auth/operation-not-allowed": "Activez la connexion e-mail/mot de passe dans Firebase."
    };

    afficherMessage(
      erreurs[error.code] || expliquerErreur(error),
      true
    );
  } finally {
    loginBtn.disabled = false;
  }
});

/* DÉCONNEXION */

logoutBtn?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    afficherConnexion();
    afficherMessage("Vous êtes déconnecté.");
  } catch (error) {
    afficherMessage(expliquerErreur(error), true);
  }
});

/* CHARGEMENT DES COMMERCANTS ET DEMANDES */

async function chargerCommercants() {
  if (!merchantList) return;

  merchantList.textContent = "Chargement des commerçants et demandes...";

  try {
    const resultat = await getDocs(
      collection(db, "commercants")
    );

    if (resultat.empty) {
      merchantList.textContent = "Aucun commerçant enregistré.";
      return;
    }

    merchantList.innerHTML = "";

    for (const commerceDoc of resultat.docs) {
      const uid = commerceDoc.id;
      const commerce = commerceDoc.data();

      const carte = document.createElement("div");
      carte.className = "item";

      carte.innerHTML = `
        <h3>${securiser(commerce.nom || "Commerce sans nom")}</h3>
        <p>Téléphone : ${securiser(commerce.telephone || "Non renseigné")}</p>
        <p>Statut : <strong>${securiser(commerce.statut || "Inconnu")}</strong></p>
        <p>Identifiant : ${securiser(uid)}</p>
        <p>Création : ${securiser(dateTexte(commerce.dateCreation))}</p>
        <h4>Demandes d'abonnement</h4>
        <div class="demandes">Chargement des demandes...</div>
      `;

      merchantList.appendChild(carte);

      const zoneDemandes = carte.querySelector(".demandes");

      try {
        const demandesResultat = await getDocs(
          collection(db, "commercants", uid, "demandesAbonnement")
        );

        if (demandesResultat.empty) {
          zoneDemandes.textContent = "Aucune demande d'abonnement.";
          continue;
        }

        zoneDemandes.innerHTML = "";

        for (const demandeDoc of demandesResultat.docs) {
          const demande = demandeDoc.data();
          const demandeId = demandeDoc.id;
          const statut = demande.status || "en_attente";

          const bloc = document.createElement("div");
          bloc.className = "item";

          bloc.innerHTML = `
            <p><strong>Durée :</strong> ${securiser(demande.duree)} jours</p>
            <p><strong>Montant :</strong> ${securiser(demande.montant)} FC</p>
            <p><strong>Opérateur :</strong> ${securiser(demande.operateur)}</p>
            <p><strong>Référence :</strong> ${securiser(demande.reference)}</p>
            <p><strong>Preuve :</strong> ${securiser(demande.preuve || "Non fournie")}</p>
            <p><strong>Statut :</strong> ${securiser(statut)}</p>
            <p><strong>Date :</strong> ${securiser(dateTexte(demande.dateCreation))}</p>
            <div class="actions"></div>
          `;

          const actions = bloc.querySelector(".actions");

          if (statut === "en_attente") {
            const accepter = document.createElement("button");
            accepter.textContent = "Valider le paiement";
            accepter.className = "approve";
            accepter.addEventListener("click", () => {
              traiterDemande(uid, demandeId, demande, true, accepter);
            });

            const refuser = document.createElement("button");
            refuser.textContent = "Refuser la demande";
            refuser.className = "reject";
            refuser.addEventListener("click", () => {
              traiterDemande(uid, demandeId, demande, false, refuser);
            });

            actions.append(accepter, refuser);
          }

          zoneDemandes.appendChild(bloc);
        }

      } catch (error) {
        console.error(error);
        zoneDemandes.textContent =
          "Erreur de lecture des demandes : " + error.message;
      }
    }

  } catch (error) {
    merchantList.textContent = expliquerErreur(error);
  }
}

/* VALIDATION OU REFUS D'UNE DEMANDE */

async function traiterDemande(uid, demandeId, demande, accepter, bouton) {
  const action = accepter ? "valider" : "refuser";

  if (!confirm("Voulez-vous vraiment " + action + " cette demande ?")) {
    return;
  }

  bouton.disabled = true;

  try {
    const demandeRef = doc(
      db,
      "commercants",
      uid,
      "demandesAbonnement",
      demandeId
    );

    if (accepter) {
      const duree = Number(demande.duree);

      if (!Number.isFinite(duree) || duree <= 0) {
        throw new Error("La durée de cette demande est invalide.");
      }

      const debut = new Date();
      const fin = new Date(
        debut.getTime() + duree * 24 * 60 * 60 * 1000
      );

      await updateDoc(
        doc(db, "commercants", uid),
        {
          statut: "actif",
          debutAbonnement: debut.toISOString(),
          finAbonnement: fin.toISOString()
        }
      );

      await updateDoc(demandeRef, {
        status: "approuve",
        dateValidation: serverTimestamp()
      });

      alert("Demande validée. Le commerce est maintenant marqué actif.");

    } else {
      await updateDoc(demandeRef, {
        status: "refuse",
        dateRefus: serverTimestamp()
      });

      alert("Demande refusée.");
    }

    await chargerCommercants();

  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
  }
}

/* ACTUALISER */

refreshBtn?.addEventListener("click", chargerCommercants);

/* SURVEILLANCE DE LA CONNEXION */

onAuthStateChanged(auth, async user => {
  if (!user) {
    afficherConnexion();
    return;
  }

  if (user.email?.toLowerCase() !== ADMIN_EMAIL) {
    await signOut(auth);
    afficherConnexion();
    afficherMessage("Accès refusé : compte non autorisé.", true);
    return;
  }

  afficherTableau();
  afficherMessage("Administrateur autorisé.");
  await chargerCommercants();
});
  
