
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore, collection, doc, getDocs, getDoc,
  setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp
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
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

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

const beneficiaire = $("beneficiaire");
const numeroOrange = $("numeroOrange");
const numeroAirtel = $("numeroAirtel");
const savePaymentBtn = $("savePaymentBtn");
const paymentMessage = $("paymentMessage");

const merchantStats = $("merchantStats");
const subscriptionStats = $("subscriptionStats");
const subscriptionRequestRows = $("subscriptionRequestRows");
const subscriptionRequestDetails = $("subscriptionRequestDetails");
const merchantSearch = $("merchantSearch");
const merchantFilter = $("merchantFilter");

const paymentRef = doc(db, "parametres", "paiements");

(function afficherConseilNavigateurIntegre() {
  const ua = navigator.userAgent || "";
  if (!/FBAN|FBAV|Instagram/i.test(ua)) return;
  const avis = document.createElement("p");
  avis.className = "muted";
  avis.style.cssText = "padding:12px;background:#fff4d6;border-radius:8px;color:#5b4300";
  avis.textContent = "Pour la connexion administrateur Google, ouvrez cette page dans Chrome si Facebook bloque la redirection.";
  const zone = document.querySelector("#login");
  if (zone) zone.insertBefore(avis, zone.firstChild);
})();


let merchantsCache = [];
let demandesCache = {};
let filtreDemandesAbonnement = "tous";
const selectedMerchantUids = new Set();

let deleteSelectedBtn = $("deleteSelectedBtn");
let selectionMessage = $("selectionMessage");

if (emailInput) emailInput.style.display = "none";
if (passwordInput) passwordInput.style.display = "none";
if (loginBtn) loginBtn.textContent = "Se connecter avec Google";

function afficherMessage(texte, erreur = false) {
  if (!loginMessage) return;
  loginMessage.textContent = texte;
  loginMessage.style.color = erreur ? "#c62828" : "#16803c";
}

function afficherMessagePaiement(texte, erreur = false) {
  if (!paymentMessage) return;
  paymentMessage.textContent = texte;
  paymentMessage.style.color = erreur ? "#c62828" : "#16803c";
}

function afficherConnexion() {
  login?.classList.remove("hidden");
  dashboard?.classList.add("hidden");
}

function afficherTableau() {
  login?.classList.add("hidden");
  dashboard?.classList.remove("hidden");
}

function securiser(texte) {
  return String(texte ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#039;"
  })[c]);
}

function dateValeur(date) {
  if (!date) return 0;
  const d = date.toDate ? date.toDate() : new Date(date);
  const valeur = d.getTime();
  return Number.isFinite(valeur) ? valeur : 0;
}

function dateTexte(date) {
  if (!date) return "Date non disponible";
  const d = date.toDate ? date.toDate() : new Date(date);
  return isNaN(d.getTime()) ? "Date inconnue" : d.toLocaleString("fr-FR");
}

function expliquerErreur(error) {
  console.error("Erreur Firebase :", error);
  const code = error?.code || "";

  const erreurs = {
    "auth/popup-closed-by-user": "La fenêtre Google a été fermée.",
    "auth/popup-blocked": "Le navigateur a bloqué la fenêtre Google.",
    "auth/unauthorized-domain": "Le domaine GitHub Pages n'est pas autorisé dans Firebase.",
    "auth/operation-not-allowed": "La connexion Google n'est pas activée dans Firebase.",
    "auth/network-request-failed": "Vérifiez votre connexion Internet.",
    "permission-denied": "Accès refusé par les règles Firestore."
  };

  return erreurs[code] || "Erreur Firebase (" + code + ") : " +
    (error?.message || "Erreur inconnue");
}

/* =========================================
   NETTOYAGE MANUEL DES COMPTES
========================================= */

function actualiserSelection() {
  const nombre = selectedMerchantUids.size;

  if (selectionMessage) {
    selectionMessage.textContent = nombre
      ? nombre + " compte(s) sélectionné(s)."
      : "Aucun compte sélectionné.";
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.disabled = nombre === 0;
    deleteSelectedBtn.textContent = nombre
      ? "Supprimer définitivement " + nombre + " compte(s)"
      : "Supprimer définitivement les comptes sélectionnés";
  }
}

/* Écoute les changements de toutes les cases de la liste */
function installerEcouteSelection() {
  if (!merchantList) return;

  merchantList.onchange = function(event) {
    const caseCochee = event.target.closest("input[data-cleanup-uid]");
    if (!caseCochee) return;

    const uid = caseCochee.dataset.cleanupUid;
    if (!uid) return;

    if (caseCochee.checked) {
      selectedMerchantUids.add(uid);
    } else {
      selectedMerchantUids.delete(uid);
    }

    actualiserSelection();
  };

  /* Actualisation immédiate au clic également */
  merchantList.onclick = function(event) {
    const caseCochee = event.target.closest("input[data-cleanup-uid]");
    if (!caseCochee) return;

    setTimeout(actualiserSelection, 0);
  };
}

function installerNettoyageUI() {
  deleteSelectedBtn = $("deleteSelectedBtn");
  selectionMessage = $("selectionMessage");

  if (!merchantList || !deleteSelectedBtn || !selectionMessage) {
    console.error("Éléments du nettoyage introuvables.");
    return;
  }

  installerEcouteSelection();

  deleteSelectedBtn.onclick = nettoyerComptesSelectionnes;
  actualiserSelection();

  console.log("Nettoyage manuel installé.");
}

async function supprimerSousCollection(uid, nom) {
  const resultat = await getDocs(
    collection(db, "commercants", uid, nom)
  );

  for (let i = 0; i < resultat.docs.length; i += 400) {
    const lot = writeBatch(db);

    resultat.docs.slice(i, i + 400).forEach(element => {
      lot.delete(element.ref);
    });

    await lot.commit();
  }
}

async function nettoyerComptesSelectionnes() {
  const uids = Array.from(selectedMerchantUids);

  if (!uids.length) {
    alert("Veuillez cocher au moins un commerçant dans la liste.");
    return;
  }

  const noms = uids.map(uid => {
    const element = merchantsCache.find(item => item.uid === uid);
    return element?.commerce?.nom || uid;
  });
  const listeNoms = noms.slice(0, 8).map(nom => "• " + nom).join("\n");
  const supplement = noms.length > 8
    ? "\n• et " + (noms.length - 8) + " autre(s)"
    : "";

  // Une seule confirmation explicite, sans saisie manuelle du mot SUPPRIMER.
  const confirmation = confirm(
    "SUPPRESSION DÉFINITIVE\n\n" +
    "Vous avez sélectionné " + uids.length + " commerçant(s) :\n" +
    listeNoms + supplement + "\n\n" +
    "Toutes leurs données seront effacées de Firestore : clients, " +
    "dettes même impayées, remboursements, ventes, demandes " +
    "d'abonnement et dossier principal.\n\n" +
    "Cette action est irréversible. Confirmez-vous la suppression ?"
  );

  if (!confirmation) return;

  deleteSelectedBtn.disabled = true;
  deleteSelectedBtn.textContent = "Suppression en cours...";

  let succes = 0;
  const erreurs = [];

  for (const uid of uids) {
    try {
      // Supprimer toutes les collections de données avant le document principal.
      for (const nom of [
        "clients",
        "dettes",
        "remboursements",
        "ventes",
        "demandesAbonnement"
      ]) {
        await supprimerSousCollection(uid, nom);
      }

      await deleteDoc(doc(db, "commercants", uid));

      selectedMerchantUids.delete(uid);
      succes++;

    } catch (error) {
      console.error("Erreur suppression du commerce :", uid, error);
      erreurs.push(
        (noms[uids.indexOf(uid)] || uid) + " (" + uid + ") : " +
        expliquerErreur(error)
      );
    }
  }

  try {
    await chargerCommercants();
  } catch (error) {
    console.error("Actualisation après suppression :", error);
  }
  actualiserSelection();

  if (erreurs.length) {
    alert(
      succes + " commerçant(s) supprimé(s).\n\n" +
      "Certains dossiers n'ont pas pu être supprimés :\n" +
      erreurs.join("\n")
    );
  } else {
    alert(
      "Suppression terminée : " + succes + " commerçant(s).\n\n" +
      "Toutes les données Firestore de ces commerces ont été supprimées, " +
      "y compris les dettes impayées et les ventes.\n\n" +
      "Leurs comptes Firebase Authentication restent présents ; " +
      "seules les données Firestore ont été effacées."
    );
  }

  actualiserSelection();
}

/* =========================================
   CONNEXION ADMINISTRATEUR
========================================= */

loginBtn?.addEventListener("click", async () => {
  loginBtn.disabled = true;
  afficherMessage("Ouverture de Google...");

  try {
    // On privilégie la fenêtre Google quand elle est autorisée.
    // Si le navigateur mobile la bloque, on bascule vers la redirection.
    try {
      const resultat = await signInWithPopup(auth, provider);
      if (resultat.user.email?.toLowerCase() !== ADMIN_EMAIL) {
        await signOut(auth);
        afficherMessage("Accès refusé. Utilisez le compte administrateur autorisé.", true);
        return;
      }
      afficherMessage("Connexion réussie.");
    } catch (popupError) {
      const code = popupError?.code || "";
      if (["auth/popup-blocked", "auth/popup-closed-by-user", "auth/operation-not-supported-in-this-environment"].includes(code)) {
        afficherMessage("Ouverture de la connexion Google...");
        await signInWithRedirect(auth, provider);
        return;
      }
      throw popupError;
    }

  } catch (error) {
    afficherMessage(expliquerErreur(error), true);
  } finally {
    loginBtn.disabled = false;
  }
});

/* =========================================
   COORDONNÉES DE PAIEMENT
========================================= */

async function chargerCoordonneesPaiement() {
  afficherMessagePaiement("Chargement...");

  try {
    const resultat = await getDoc(paymentRef);

    if (resultat.exists()) {
      const donnees = resultat.data();
      beneficiaire.value = donnees.beneficiaire || "ALBERT KATETE KABANGO";
      numeroOrange.value = donnees.orange || "0985699830";
      numeroAirtel.value = donnees.airtel || "0895356974";
    } else {
      beneficiaire.value = "ALBERT KATETE KABANGO";
      numeroOrange.value = "0985699830";
      numeroAirtel.value = "0895356974";
    }

    afficherMessagePaiement("Coordonnées chargées.");
  } catch (error) {
    afficherMessagePaiement(expliquerErreur(error), true);
  }
}

savePaymentBtn?.addEventListener("click", async () => {
  const nom = beneficiaire.value.trim();
  const orange = numeroOrange.value.trim();
  const airtel = numeroAirtel.value.trim();

  if (!nom || !orange || !airtel) {
    afficherMessagePaiement("Remplissez les trois champs.", true);
    return;
  }

  if (!/^[0-9+\s()-]{8,20}$/.test(orange) ||
      !/^[0-9+\s()-]{8,20}$/.test(airtel)) {
    afficherMessagePaiement("Vérifiez le format des numéros.", true);
    return;
  }

  savePaymentBtn.disabled = true;

  try {
    await setDoc(paymentRef, {
      beneficiaire: nom,
      orange,
      airtel,
      updatedAt: serverTimestamp()
    }, { merge: true });

    afficherMessagePaiement("Coordonnées enregistrées.");
  } catch (error) {
    afficherMessagePaiement(expliquerErreur(error), true);
  } finally {
    savePaymentBtn.disabled = false;
  }
});

/* =========================================
   DÉCONNEXION
========================================= */

logoutBtn?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    afficherConnexion();
    afficherMessage("Vous êtes déconnecté.");
  } catch (error) {
    afficherMessage(expliquerErreur(error), true);
  }
});

/* =========================================
   STATISTIQUES
========================================= */

function dateFinAbonnementAdmin(commerce) {
  if (
    commerce.debutAbonnementTimestamp &&
    Number.isInteger(Number(commerce.dureeAbonnementJours)) &&
    Number(commerce.dureeAbonnementJours) > 0
  ) {
    const debut = dateValeur(commerce.debutAbonnementTimestamp);
    if (debut > 0) {
      return new Date(
        debut + Number(commerce.dureeAbonnementJours) * 24 * 60 * 60 * 1000
      );
    }
  }

  return commerce.finAbonnementTimestamp || commerce.finAbonnement || null;
}

function dateFinEssaiAdmin(commerce) {
  if (commerce.finEssaiTimestamp || commerce.finEssai) {
    return commerce.finEssaiTimestamp || commerce.finEssai;
  }

  const creation = dateValeur(commerce.dateCreation);
  return creation > 0
    ? new Date(creation + 3 * 24 * 60 * 60 * 1000)
    : null;
}

function analyserCommerce(commerce) {
  const maintenant = Date.now();
  const finEssai = dateValeur(dateFinEssaiAdmin(commerce));
  const finAbonnement = dateValeur(dateFinAbonnementAdmin(commerce));
  const derniereActivite = dateValeur(commerce.derniereActivite);
  const statut = String(commerce.statut || "").toLowerCase();

  const essai = statut === "essai" && finEssai > maintenant;
  const abonnementActif = statut === "actif" && finAbonnement > maintenant;
  const suspendu = statut === "suspendu";

  const expire =
    statut === "expire" ||
    (statut === "actif" && finAbonnement > 0 && finAbonnement <= maintenant) ||
    (statut === "essai" && finEssai > 0 && finEssai <= maintenant);

  const recent = derniereActivite > 0 &&
    maintenant - derniereActivite <= 7 * 24 * 60 * 60 * 1000;

  return { essai, abonnementActif, suspendu, expire, recent };
}

function ouvrirDossierCommercantDepuisAbonnement(uid) {
  const item = merchantsCache.find(x => x.uid === uid);
  if (!item) {
    alert("Le dossier de ce commerçant n'est pas disponible. Actualisez les données puis réessayez.");
    return;
  }

  if (merchantSearch) merchantSearch.value = "";
  if (merchantFilter) merchantFilter.value = "all";
  afficherCommercantsFiltres();

  const detail = item.element.querySelector(".merchant-detail");
  const zone = item.element.querySelector(".merchant-operations");
  if (!detail || !zone) {
    alert("Impossible d'ouvrir le dossier de ce commerçant.");
    return;
  }

  detail.open = true;
  item.element.scrollIntoView({ behavior: "smooth", block: "center" });

  if (!detail.dataset.loaded) {
    detail.dataset.loaded = "loading";
    chargerDossierCommercant(uid, item.commerce, zone, detail);
  }
}

function afficherDemandesGlobales() {
  if (!subscriptionRequestRows) return;
  const toutes = [];
  merchantsCache.forEach(item => {
    (demandesCache[item.uid] || []).forEach(d => {
      toutes.push({ uid: item.uid, commerce: item.commerce, id: d.id, data: d.data || {} });
    });
  });
  toutes.sort((a, b) => dateValeur(b.data.dateCreation) - dateValeur(a.data.dateCreation));

  const compte = { attente: 0, approuve: 0, refuse: 0, annule: 0 };
  toutes.forEach(x => {
    const s = x.data.status || "en_attente";
    if (s === "en_attente") compte.attente++;
    else if (s === "approuve") compte.approuve++;
    else if (s === "refuse") compte.refuse++;
    else if (s === "annule") compte.annule++;
  });
  if (subscriptionStats) {
    const cartes = [
      { id: "tous", titre: "Toutes les demandes", nombre: toutes.length },
      { id: "en_attente", titre: "En attente", nombre: compte.attente },
      { id: "approuve", titre: "Validées", nombre: compte.approuve },
      { id: "refuse", titre: "Refusées", nombre: compte.refuse },
      { id: "annule", titre: "Annulées", nombre: compte.annule }
    ];
    subscriptionStats.innerHTML = cartes.map(c =>
      "<button type='button' class='stat-card subscription-filter-card' data-subscription-filter='" + c.id + "' aria-pressed='" + (filtreDemandesAbonnement === c.id) + "'>" +
      "<span>" + c.titre + "</span><strong>" + c.nombre + "</strong><small>Toucher pour afficher</small></button>"
    ).join("");
    subscriptionStats.querySelectorAll("[data-subscription-filter]").forEach(btn => {
      btn.addEventListener("click", () => {
        filtreDemandesAbonnement = btn.dataset.subscriptionFilter || "tous";
        afficherDemandesGlobales();
        subscriptionRequestDetails?.classList.add("hidden");
        document.querySelector(".subscription-table")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  }
  const demandesAffichees = filtreDemandesAbonnement === "tous"
    ? toutes
    : toutes.filter(x => (x.data.status || "en_attente") === filtreDemandesAbonnement);

  if (!toutes.length) {
    subscriptionRequestRows.innerHTML = "<tr><td colspan='6'>Aucune demande d'abonnement enregistrée.</td></tr>";
    if (subscriptionRequestDetails) subscriptionRequestDetails.classList.add("hidden");
    return;
  }

  if (!demandesAffichees.length) {
    subscriptionRequestRows.innerHTML = "<tr><td colspan='6'>Aucune demande dans cette catégorie.</td></tr>";
    if (subscriptionRequestDetails) subscriptionRequestDetails.classList.add("hidden");
    return;
  }

  subscriptionRequestRows.innerHTML = demandesAffichees.map((x, i) => {
    const d = x.data;
    const statut = d.status || "en_attente";
    const libelle = statut === "en_attente" ? "En attente" :
      statut === "approuve" ? "Validée" :
      statut === "refuse" ? "Refusée" :
      statut === "annule" ? "Annulée" : statut;
    const classe = statut === "en_attente" ? "status-pending" :
      statut === "approuve" ? "status-approved" :
      statut === "refuse" ? "status-rejected" :
      statut === "annule" ? "status-cancelled" : "";
    return "<tr>" +
      "<td><button type='button' class='secondary' data-open-merchant='" + securiser(x.uid) + "'>" + securiser(x.commerce.nom || "Commerce sans nom") + "</button><br><small>" + securiser(x.commerce.telephone || "Téléphone non renseigné") + "</small><br><small>ID : " + securiser(x.commerce.identifiant || "—") + "</small></td>" +
      "<td>" + securiser(d.duree || "—") + " jours</td>" +
      "<td>" + securiser(d.montant || 0) + " FC</td>" +
      "<td class='" + classe + "'>" + securiser(libelle) + "</td>" +
      "<td>" + securiser(dateTexte(d.dateCreation)) + "</td>" +
      "<td><button type='button' class='secondary' data-view-request='" + i + "'>Voir / gérer</button></td>" +
      "</tr>";
  }).join("");

  subscriptionRequestRows.querySelectorAll("[data-open-merchant]").forEach(btn => {
    btn.addEventListener("click", () => ouvrirDossierCommercantDepuisAbonnement(btn.dataset.openMerchant));
  });

  subscriptionRequestRows.querySelectorAll("[data-view-request]").forEach(btn => {
    btn.addEventListener("click", () => {
      const x = demandesAffichees[Number(btn.dataset.viewRequest)];
      if (!x || !subscriptionRequestDetails) return;
      const d = x.data;
      const statut = d.status || "en_attente";
      subscriptionRequestDetails.classList.remove("hidden");
      subscriptionRequestDetails.innerHTML =
        "<h3>Demande de " + securiser(x.commerce.nom || "Commerce sans nom") + "</h3>" +
        "<p><b>Téléphone :</b> " + securiser(x.commerce.telephone || "—") + "</p>" +
        "<p><b>Identifiant commerçant :</b> " + securiser(x.commerce.identifiant || "—") + "</p>" +
        "<p><b>UID :</b> " + securiser(x.uid) + "</p>" +
        "<p><b>Formule :</b> " + securiser(d.duree || "—") + " jours — <b>Montant :</b> " + securiser(d.montant || 0) + " FC</p>" +
        "<p><b>Opérateur :</b> " + securiser(d.operateur || "—") + "</p>" +
        "<p><b>Référence de paiement :</b> " + securiser(d.reference || "—") + "</p>" +
        "<p><b>Preuve / lien :</b> " + (d.preuve ? ((String(d.preuve).startsWith("https://") || String(d.preuve).startsWith("http://")) ? "<a href='" + securiser(d.preuve) + "' target='_blank' rel='noopener'>Ouvrir la preuve</a>" : securiser(d.preuve)) : "Non fournie") + "</p>" +
        "<p><b>Date de demande :</b> " + securiser(dateTexte(d.dateCreation)) + "</p>" +
        (d.dateActivationPrevue ? "<p><b>Activation prévue :</b> " + securiser(dateTexte(d.dateActivationPrevue)) + "</p>" : "") +
        (d.dateExpirationPrevue ? "<p><b>Expiration prévue :</b> " + securiser(dateTexte(d.dateExpirationPrevue)) + "</p>" : "") +
        "<p><b>Statut :</b> " + securiser(statut) + "</p>" +
        "<div class='request-detail-actions'></div>";
      const actions = subscriptionRequestDetails.querySelector(".request-detail-actions");
      const ouvrirDossier = document.createElement("button");
      ouvrirDossier.type = "button";
      ouvrirDossier.className = "secondary";
      ouvrirDossier.textContent = "Ouvrir le dossier complet du commerçant";
      ouvrirDossier.addEventListener("click", () => ouvrirDossierCommercantDepuisAbonnement(x.uid));
      actions.appendChild(ouvrirDossier);

      if (statut === "en_attente") {
        const ok = document.createElement("button");
        ok.className = "approve";
        ok.textContent = "Valider et activer / programmer";
        ok.onclick = () => traiterDemande(x.uid, x.id, d, true, ok);
        const no = document.createElement("button");
        no.className = "reject";
        no.textContent = "Refuser la demande";
        no.onclick = () => traiterDemande(x.uid, x.id, d, false, no);
        actions.append(ok, no);
      } else if (statut === "approuve") {
        const cancel = document.createElement("button");
        cancel.className = "reject";
        cancel.textContent = "Annuler cet abonnement validé";
        cancel.onclick = () => annulerDemandeAbonnement(x.uid, x.id, cancel);
        actions.appendChild(cancel);
      } else {
        actions.textContent = "Aucune action disponible pour cette demande déjà " + (statut === "refuse" ? "refusée." : "annulée.");
      }
      subscriptionRequestDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

function afficherStatistiques() {
  if (!merchantStats) return;

  const stats = {
    total: merchantsCache.length,
    active: 0,
    trial: 0,
    expired: 0,
    suspended: 0,
    recent: 0
  };

  merchantsCache.forEach(item => {
    const etat = analyserCommerce(item.commerce);
    if (etat.abonnementActif) stats.active++;
    if (etat.essai) stats.trial++;
    if (etat.expire) stats.expired++;
    if (etat.suspendu) stats.suspended++;
    if (etat.recent) stats.recent++;
  });

  merchantStats.innerHTML = `
    <div class="stat-card"><span>Total inscrits</span><strong>${stats.total}</strong></div>
    <div class="stat-card"><span>Abonnements actifs</span><strong>${stats.active}</strong></div>
    <div class="stat-card"><span>Essais gratuits</span><strong>${stats.trial}</strong></div>
    <div class="stat-card"><span>Abonnements expirés</span><strong>${stats.expired}</strong></div>
    <div class="stat-card"><span>Comptes suspendus</span><strong>${stats.suspended}</strong></div>
    <div class="stat-card"><span>Actifs ces 7 derniers jours</span><strong>${stats.recent}</strong></div>
  `;
}

/* =========================================
   ANNULER UN ABONNEMENT
========================================= */

async function annulerDemandeAbonnement(uid, demandeId, bouton) {
  if (!confirm(
    "Annuler cet abonnement validé ? S'il est actif, le prochain abonnement validé prendra immédiatement le relais. Les données du commerçant seront conservées."
  )) return;

  bouton.disabled = true;
  bouton.textContent = "Annulation...";
  try {
    const demandesRef = collection(db, "commercants", uid, "demandesAbonnement");
    const commerceRef = doc(db, "commercants", uid);
    const demandesSnap = await getDocs(demandesRef);
    const cible = demandesSnap.docs.find(x => x.id === demandeId);
    if (!cible || cible.data().status !== "approuve") {
      throw new Error("Cet abonnement n'est plus dans l'état validé.");
    }
    if (!(await getDoc(commerceRef)).exists()) {
      throw new Error("Dossier commerçant introuvable.");
    }

    const maintenant = Date.now();
    await updateDoc(cible.ref, {
      status: "annule",
      dateAnnulation: serverTimestamp(),
      annulePar: "administrateur",
      motifAnnulation: "Abonnement annulé par l'administrateur"
    });

    const restants = demandesSnap.docs
      .filter(x => x.id !== demandeId && x.data().status === "approuve")
      .map(x => ({ id: x.id, ref: x.ref, data: x.data() }))
      .sort((a, b) => dateValeur(a.data.dateActivationPrevue) - dateValeur(b.data.dateActivationPrevue));

    const actifConserve = restants.find(x =>
      dateValeur(x.data.dateActivationPrevue) <= maintenant &&
      dateValeur(x.data.dateExpirationPrevue) > maintenant
    );

    let curseur = actifConserve
      ? dateValeur(actifConserve.data.dateExpirationPrevue)
      : maintenant;

    const fileAReprogrammer = actifConserve
      ? restants.filter(x => x.id !== actifConserve.id)
      : restants;

    for (const element of fileAReprogrammer) {
      const duree = Number(element.data.duree);
      if (![2, 7, 15, 30, 60].includes(duree)) continue;
      const debut = new Date(curseur);
      const fin = new Date(curseur + duree * 86400000);
      await updateDoc(element.ref, {
        dateActivationPrevue: Timestamp.fromDate(debut),
        dateExpirationPrevue: Timestamp.fromDate(fin)
      });
      element.data.dateActivationPrevue = Timestamp.fromDate(debut);
      element.data.dateExpirationPrevue = Timestamp.fromDate(fin);
      curseur = fin.getTime();
    }

    const actifMaintenant = actifConserve || restants.find(x =>
      dateValeur(x.data.dateActivationPrevue) <= maintenant &&
      dateValeur(x.data.dateExpirationPrevue) > maintenant
    );

    if (actifMaintenant) {
      const debut = dateValeur(actifMaintenant.data.dateActivationPrevue);
      const fin = dateValeur(actifMaintenant.data.dateExpirationPrevue);
      await updateDoc(commerceRef, {
        statut: "actif",
        demandeAbonnementActiveId: actifMaintenant.id,
        debutAbonnementTimestamp: Timestamp.fromDate(new Date(debut)),
        finAbonnementTimestamp: Timestamp.fromDate(new Date(fin)),
        dureeAbonnementJours: Number(actifMaintenant.data.duree)
      });
    } else {
      const commerceData = (await getDoc(commerceRef)).data() || {};
      const debutEssai = dateValeur(commerceData.dateCreation);
      const essaiEncoreValide = debutEssai > 0 && maintenant < debutEssai + 3 * 86400000;
      await updateDoc(commerceRef, {
        statut: essaiEncoreValide ? "essai" : "expire",
        demandeAbonnementActiveId: null,
        debutAbonnementTimestamp: null,
        finAbonnementTimestamp: null,
        dureeAbonnementJours: null
      });
    }

    alert("Abonnement annulé. La file a été recalculée et le prochain abonnement validé prend le relais si disponible.");
    await chargerCommercants();
  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
    bouton.textContent = "Annuler cet abonnement";
  }
}

async function annulerAbonnement(uid, bouton) {
  if (!confirm(
    "Voulez-vous annuler l'abonnement ? Les données seront conservées."
  )) return;

  bouton.disabled = true;
  bouton.textContent = "Annulation...";

  try {
    await updateDoc(doc(db, "commercants", uid), {
      statut: "suspendu",
      dateAnnulationAbonnement: serverTimestamp(),
      motifAnnulationAbonnement: "Abonnement annulé par l'administrateur"
    });

    alert("Abonnement annulé.");
    await chargerCommercants();

  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
    bouton.textContent = "Annuler l'abonnement";
  }
}

async function suspendreCommerce(uid, commerce, bouton) {
  const motif = prompt("Motif de suspension (facultatif) :", "Suspension administrative");
  if (motif === null) return;
  if (!confirm("Suspendre " + (commerce.nom || "ce commerçant") + " ? Ses données seront conservées.")) return;
  bouton.disabled = true;
  try {
    await updateDoc(doc(db, "commercants", uid), {
      statutAvantSuspension: commerce.statut || "expire",
      statut: "suspendu",
      dateSuspension: serverTimestamp(),
      motifSuspension: motif.trim() || "Suspension administrative"
    });
    alert("Compte suspendu. Les données sont conservées.");
    await chargerCommercants();
  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
  }
}

async function reactiverCommerce(uid, commerce, bouton) {
  if (!confirm("Réactiver l'accès de " + (commerce.nom || "ce commerçant") + " ?")) return;
  bouton.disabled = true;
  try {
    const ancien = String(commerce.statutAvantSuspension || "expire").toLowerCase();
    let statut = "expire";
    if (ancien === "essai" && dateValeur(dateFinEssaiAdmin(commerce)) > Date.now()) statut = "essai";
    if (ancien === "actif" && dateValeur(dateFinAbonnementAdmin(commerce)) > Date.now()) statut = "actif";
    await updateDoc(doc(db, "commercants", uid), {
      statut,
      dateReactivation: serverTimestamp(),
      motifSuspension: null,
      statutAvantSuspension: null
    });
    alert(statut === "expire" ? "La suspension est levée, mais l'abonnement est expiré." : "Accès réactivé.");
    await chargerCommercants();
  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
  }
}

async function chargerDossierCommercant(uid, commerce, zone, detail) {
  try {
    zone.textContent = "Chargement du dossier complet...";
    const noms = ["clients", "dettes", "remboursements", "ventes"];
    const snaps = await Promise.all(noms.map(n => getDocs(collection(db, "commercants", uid, n))));
    const clients = snaps[0].docs.map(d => ({id:d.id,...d.data()}));
    const dettes = snaps[1].docs.map(d => ({id:d.id,...d.data()}));
    const remboursements = snaps[2].docs.map(d => ({id:d.id,...d.data()}));
    const ventes = snaps[3].docs.map(d => ({id:d.id,...d.data()}));
    const demandes = demandesCache[uid] || [];
    const fmt = n => Number(n || 0).toLocaleString("fr-FR",{maximumFractionDigits:2});
    const nomClient = id => clients.find(c => c.id === id)?.nom || "Client inconnu";
    const afficherListe = (liste, type) => liste.length ? liste.map(x => {
      let texte = "<strong>"+securiser(x.nom || x.clientNom || x.produit || x.motif || type)+"</strong>";
      texte += "<p>Client : "+securiser(x.clientNom || nomClient(x.clientId))+"</p>";
      if (type === "Client") texte += "<p>Téléphone : "+securiser(x.telephone||"—")+" | Adresse : "+securiser(x.adresse||"—")+"</p>";
      if (type === "Vente") {
        texte += (x.produits||[]).map(p=>"<p>"+securiser(p.nom)+" — "+fmt(p.quantite)+" × "+fmt(p.prixUnitaire)+" = "+fmt(p.sousTotal ?? Number(p.quantite||0)*Number(p.prixUnitaire||0))+" "+securiser(x.monnaie||"FC")+"</p>").join("");
        texte += "<p><b>Total : "+fmt(x.montantTotal)+" "+securiser(x.monnaie||"FC")+"</b></p>";
      } else if (type !== "Client") {
        texte += "<p>Montant : "+fmt(x.montant ?? x.amount)+" "+securiser(x.monnaie||"FC")+"</p>";
        texte += "<p>Payé : "+fmt(x.montantPaye ?? x.montantVerse ?? x.paye ?? 0)+" | Solde : "+fmt(x.solde ?? x.reste ?? x.balance ?? 0)+"</p>";
        texte += "<p>Statut : "+securiser(x.statut||"—")+"</p>";
      }
      const date = x.dateCreation || x.date;
      texte += "<small>Date : "+securiser(dateTexte(date))+"</small>";
      return "<div class='item'>"+texte+"</div>";
    }).join("") : "<p>Aucun enregistrement.</p>";
    const totaux = {};
    ventes.forEach(v => { const m=v.monnaie||"FC"; totaux[m]=(totaux[m]||0)+Number(v.montantTotal||0); });
    const resumeVentes = Object.entries(totaux).map(([m,n])=>"<p><b>Total des ventes : "+fmt(n)+" "+securiser(m)+"</b></p>").join("");
    const demandesHtml = demandes.length ? demandes.map(e => {
      const d=e.data||{};
      return "<div class='item'><b>"+securiser(d.status||"en_attente")+"</b><p>Formule : "+securiser(d.duree||"—")+" jours | Montant : "+fmt(d.montant)+" FC</p><p>Opérateur : "+securiser(d.operateur||"—")+"</p><p>Référence : "+securiser(d.reference||"—")+"</p><p>Preuve : "+securiser(d.preuve||"Non fournie")+"</p><p>Date : "+securiser(dateTexte(d.dateCreation))+"</p></div>";
    }).join("") : "<p>Aucune demande.</p>";
    zone.innerHTML = "<p><b>Clients :</b> "+clients.length+" | <b>Dettes :</b> "+dettes.length+" | <b>Remboursements :</b> "+remboursements.length+" | <b>Ventes :</b> "+ventes.length+"</p>" +
      "<button type='button' class='print-dossier'>Imprimer / Enregistrer en PDF</button>" +
      "<h4>Clients</h4>"+afficherListe(clients,"Client")+
      "<h4>Dettes</h4>"+afficherListe(dettes,"Dette")+
      "<h4>Remboursements</h4>"+afficherListe(remboursements,"Remboursement")+
      "<h4>Ventes</h4>"+resumeVentes+afficherListe(ventes,"Vente")+
      "<h4>Abonnements et paiements</h4>"+demandesHtml;
    zone.querySelector(".print-dossier").addEventListener("click", () => {
      const fenetre = window.open("", "_blank");
      if (!fenetre) { alert("Autorisez les fenêtres pop-up pour enregistrer le dossier en PDF."); return; }
      fenetre.document.write("<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>Dossier commerçant</title><style>body{font-family:Arial;padding:20px;color:#172b45}h1,h2,h3,h4{color:#123c69}.item{border:1px solid #ccd3dc;padding:10px;margin:8px 0;break-inside:avoid}small{color:#667085}@media print{button{display:none}}</style></head><body><h1>GESTION CRÉDIT PRO</h1><h2>"+securiser(commerce.nom||"Commerce")+"</h2><p>Téléphone : "+securiser(commerce.telephone||"—")+"</p><p>Identifiant : "+securiser(commerce.identifiant||"—")+"</p><p>UID : "+securiser(uid)+"</p><p>Statut : "+securiser(commerce.statut||"—")+"</p><p>Créé le : "+securiser(dateTexte(commerce.dateCreation))+"</p><p>Imprimé le : "+securiser(new Date().toLocaleString("fr-FR"))+"</p>"+zone.innerHTML+"</body></html>");
      fenetre.document.close(); fenetre.focus(); fenetre.print();
    });
    detail.dataset.loaded = "yes";
  } catch (error) {
    zone.textContent = "Erreur de chargement : " + expliquerErreur(error);
    detail.dataset.loaded = "";
  }
}

/* =========================================
   RECHERCHE ET FILTRES
========================================= */

function afficherCommercantsFiltres() {
  if (!merchantList) return;

  const recherche = (merchantSearch?.value || "").trim().toLowerCase();
  const filtre = merchantFilter?.value || "all";

  const resultats = merchantsCache.filter(item => {
    const commerce = item.commerce;

    const texte = [
      commerce.nom || "",
      commerce.telephone || "",
      commerce.identifiant || ""
    ].join(" ").toLowerCase();

    const correspondRecherche = !recherche || texte.includes(recherche);
    const etat = analyserCommerce(commerce);

    let correspondFiltre = true;

    if (filtre === "active") correspondFiltre = etat.abonnementActif;
    if (filtre === "trial") correspondFiltre = etat.essai;
    if (filtre === "expired") correspondFiltre = etat.expire;
    if (filtre === "suspended") correspondFiltre = etat.suspendu;
    if (filtre === "recent") correspondFiltre = etat.recent;

    return correspondRecherche && correspondFiltre;
  });

  merchantList.innerHTML = "";

  if (!resultats.length) {
    merchantList.textContent = "Aucun commerçant trouvé.";
    actualiserSelection();
    return;
  }

  resultats.forEach(item => merchantList.appendChild(item.element));
  actualiserSelection();
}

merchantSearch?.addEventListener("input", afficherCommercantsFiltres);
merchantFilter?.addEventListener("change", afficherCommercantsFiltres);

/* =========================================
   CHARGER LES COMMERCANTS
========================================= */

async function chargerCommercants() {
  if (!merchantList) return;

  merchantList.textContent = "Chargement des commerçants...";

  try {
    const resultat = await getDocs(collection(db, "commercants"));

    merchantsCache = [];
    demandesCache = {};

    if (resultat.empty) {
      afficherStatistiques();
      afficherDemandesGlobales();
      merchantList.textContent = "Aucun commerçant enregistré.";
      actualiserSelection();
      return;
    }

    for (const commerceDoc of resultat.docs) {
      const uid = commerceDoc.id;
      const commerce = commerceDoc.data();
      const etat = analyserCommerce(commerce);

      const carte = document.createElement("div");
      carte.className = "item";

      let statutAffiche = commerce.statut || "Inconnu";

      if (etat.abonnementActif) statutAffiche = "Abonnement actif";
      else if (etat.essai) statutAffiche = "Essai gratuit en cours";
      else if (etat.suspendu) statutAffiche = "Suspendu";
      else if (etat.expire) statutAffiche = "Expiré";

      carte.innerHTML = `
        <details class="merchant-detail">
          <summary style="cursor:pointer;padding:8px 0">
            <strong>${securiser(commerce.nom || "Commerce sans nom")}</strong>
            <p>Téléphone : ${securiser(commerce.telephone || "Non renseigné")}</p>
            <p>Identifiant : <strong>${securiser(commerce.identifiant || "En attente de reconnexion")}</strong></p>
            <p>Rappels des accès : <strong>${commerce.identifiantsRappeles ? (Number(commerce.nombreRappelsIdentifiants || 3) + " présentations confirmées") : "Information non disponible pour cet ancien compte"}</strong></p>
            <p>PIN : <strong>non conservé par sécurité</strong></p>
            <small>Toucher pour ouvrir le dossier complet</small>
          </summary>
          <div class="merchant-full-details">
            <button type="button" class="copy-merchant-access" data-copy-merchant="${securiser(uid)}">Copier la fiche d'assistance</button>
            <p>Statut : <strong>${securiser(statutAffiche)}</strong></p>
            <p>Création : ${securiser(dateTexte(commerce.dateCreation))}</p>
            <p>Fin de l'essai : ${securiser(dateTexte(dateFinEssaiAdmin(commerce)))}</p>
            <p>Début abonnement : ${securiser(dateTexte(commerce.debutAbonnementTimestamp || commerce.debutAbonnement))}</p>
            <p>Fin abonnement : ${securiser(dateTexte(dateFinAbonnementAdmin(commerce)))}</p>
            <p><strong>Temps restant :</strong> ${(() => {
              const dateFin = etat.abonnementActif ? dateFinAbonnementAdmin(commerce) : (etat.essai ? dateFinEssaiAdmin(commerce) : dateFinAbonnementAdmin(commerce));
              const fin = dateValeur(dateFin);
              if (!fin) return "Non défini";
              const jours = Math.ceil((fin - Date.now()) / 86400000);
              if (jours <= 0) return "Abonnement expiré";
              return jours + (jours > 1 ? " jours restants" : " jour restant");
            })()}</p>
            <p>Dernière activité : ${securiser(dateTexte(commerce.derniereActivite))}</p>
            <div class="actions-abonnement"></div>
            <h4>Demandes d'abonnement</h4>
            <div class="demandes">Chargement...</div>
            <h4>Dossier complet : clients, dettes, remboursements, ventes et abonnements</h4>
            <div class="merchant-operations">Ouvrez ce dossier pour charger l'historique.</div>
          </div>
        </details>
      `;

      /* CASE À COCHER */
      const label = document.createElement("label");
      label.style.display = "flex";
      label.style.alignItems = "center";
      label.style.gap = "10px";
      label.style.marginBottom = "12px";
      label.style.fontWeight = "bold";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.cleanupUid = uid;
      checkbox.checked = selectedMerchantUids.has(uid);
      checkbox.style.width = "24px";
      checkbox.style.height = "24px";
      checkbox.style.flex = "0 0 24px";
      checkbox.style.margin = "0";
      checkbox.style.cursor = "pointer";

      label.appendChild(checkbox);
      label.appendChild(
        document.createTextNode("Sélectionner ce compte pour le nettoyage")
      );

      carte.insertBefore(label, carte.firstChild);

      const detail = carte.querySelector(".merchant-detail");
      detail.addEventListener("toggle", async () => {
        if (!detail.open || detail.dataset.loaded) return;
        detail.dataset.loaded = "loading";
        await chargerDossierCommercant(uid, commerce, carte.querySelector(".merchant-operations"), detail);
      });

      const zoneActions = carte.querySelector(".actions-abonnement");
      const reparerFile = document.createElement("button");
      reparerFile.type = "button";
      reparerFile.textContent = "Réparer la file des abonnements";
      reparerFile.className = "approve";
      reparerFile.addEventListener("click", () => recalculerFileAbonnementsAdmin(uid, reparerFile));
      zoneActions.appendChild(reparerFile);


      if (etat.abonnementActif || etat.essai) {
        const bouton = document.createElement("button");
        bouton.textContent = "Suspendre le commerçant";
        bouton.className = "reject";
        bouton.addEventListener("click", () => suspendreCommerce(uid, commerce, bouton));
        zoneActions.appendChild(bouton);
      } else if (etat.suspendu) {
        const bouton = document.createElement("button");
        bouton.textContent = "Réactiver l'accès";
        bouton.className = "approve";
        bouton.addEventListener("click", () => reactiverCommerce(uid, commerce, bouton));
        zoneActions.appendChild(bouton);
      } else if (etat.expire) {
        zoneActions.textContent = "Abonnement expiré : validez un paiement pour rétablir l'accès.";
      }

      const zoneDemandes = carte.querySelector(".demandes");

      try {
        const demandesResultat = await getDocs(
          collection(db, "commercants", uid, "demandesAbonnement")
        );

        const demandes = [];

        demandesResultat.forEach(d => {
          demandes.push({ id: d.id, data: d.data() });
        });

        demandesCache[uid] = demandes;
        zoneDemandes.innerHTML = "";

        if (!demandes.length) {
          zoneDemandes.textContent = "Aucune demande d'abonnement.";
        } else {
          demandes.forEach(element => {
            const demande = element.data;
            const demandeId = element.id;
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
              <p><strong>Date de demande :</strong> ${securiser(dateTexte(demande.dateCreation))}</p>
              ${demande.dateActivationPrevue ? `<p><strong>Activation prévue :</strong> ${securiser(dateTexte(demande.dateActivationPrevue))}</p>` : ""}
              ${demande.dateExpirationPrevue ? `<p><strong>Expiration prévue :</strong> ${securiser(dateTexte(demande.dateExpirationPrevue))}</p>` : ""}
              <div class="actions"></div>
            `;

            const actions = bloc.querySelector(".actions");

            if (statut === "approuve") {
              const annuler = document.createElement("button");
              annuler.textContent = "Annuler cet abonnement validé";
              annuler.className = "reject";
              annuler.addEventListener("click", () =>
                annulerDemandeAbonnement(uid, demandeId, annuler)
              );
              actions.appendChild(annuler);
            }

            if (statut === "en_attente") {
              const accepter = document.createElement("button");
              accepter.textContent = "Valider le paiement";
              accepter.className = "approve";
              accepter.addEventListener("click", () =>
                traiterDemande(uid, demandeId, demande, true, accepter)
              );

              const refuser = document.createElement("button");
              refuser.textContent = "Refuser la demande";
              refuser.className = "reject";
              refuser.addEventListener("click", () =>
                traiterDemande(uid, demandeId, demande, false, refuser)
              );

              actions.append(accepter, refuser);
            }

            zoneDemandes.appendChild(bloc);
          });
        }
      } catch (error) {
        console.error(error);
        zoneDemandes.textContent = "Erreur de lecture : " + error.message;
      }

      const copyAccessButton = carte.querySelector(".copy-merchant-access");
      copyAccessButton?.addEventListener("click", async event => {
        event.preventDefault();
        event.stopPropagation();
        const fiche = [
          "GESTION CRÉDIT PRO — FICHE D'ASSISTANCE",
          "Commerce : " + (commerce.nom || "Non renseigné"),
          "Téléphone : " + (commerce.telephone || "Non renseigné"),
          "Identifiant GCP : " + (commerce.identifiant || "Non enregistré"),
          "Date de création : " + dateTexte(commerce.dateCreation),
          "Rappels identifiant/PIN : " + (commerce.identifiantsRappeles ? (commerce.nombreRappelsIdentifiants || 3) + " présentations" : "Non confirmé"),
          "Code PIN : non conservé. En cas d'oubli, procéder à une réinitialisation sécurisée après vérification de l'identité."
        ].join("\n");
        try {
          await navigator.clipboard.writeText(fiche);
          alert("Fiche d'assistance copiée. Le PIN n'est pas inclus car il n'est pas conservé.");
        } catch (error) {
          alert("Copie automatique indisponible sur ce navigateur. Ouvrez le dossier et recopiez l'identifiant GCP.");
        }
      });

      merchantsCache.push({ uid, commerce, element: carte });
    }

    afficherStatistiques();
    afficherDemandesGlobales();
    afficherCommercantsFiltres();
    actualiserSelection();

  } catch (error) {
    console.error(error);
    merchantList.textContent = expliquerErreur(error);
  }
}

/* =========================================
   VALIDER OU REFUSER UN ABONNEMENT
========================================= */

async function recalculerFileAbonnementsAdmin(uid, bouton) {
  if (!confirm("Recalculer la file des abonnements validés de ce commerçant ? Les clients, dettes, remboursements et paiements ne seront pas touchés.")) return;
  bouton.disabled = true;
  bouton.textContent = "Recalcul...";
  try {
    const commerceRef = doc(db, "commercants", uid);
    const [commerceSnap, demandesSnap] = await Promise.all([
      getDoc(commerceRef),
      getDocs(collection(db, "commercants", uid, "demandesAbonnement"))
    ]);
    if (!commerceSnap.exists()) throw new Error("Dossier commerçant introuvable.");
    const commerce = commerceSnap.data();
    const maintenant = Date.now();
    const approuves = demandesSnap.docs.map(x => ({id:x.id,...x.data()}))
      .filter(x => x.status === "approuve");

    const actif = approuves.find(x => {
      const debut = dateValeur(x.dateActivationPrevue);
      const fin = dateValeur(x.dateExpirationPrevue);
      return debut > 0 && fin > debut && maintenant >= debut && maintenant < fin;
    });
    const creation = dateValeur(commerce.dateCreation);
    const finEssai = creation ? creation + 3 * 86400000 : 0;
    let finAncien = 0;
    if (!actif && commerce.statut === "actif") {
      finAncien = dateValeur(commerce.finAbonnementTimestamp || commerce.finAbonnement);
      const debutAncien = dateValeur(commerce.debutAbonnementTimestamp);
      const joursAnciens = Number(commerce.dureeAbonnementJours || 0);
      if (debutAncien && joursAnciens > 0) {
        finAncien = Math.max(finAncien, debutAncien + joursAnciens * 86400000);
      }
    }

    let curseur = actif
      ? dateValeur(actif.dateExpirationPrevue)
      : Math.max(maintenant, finEssai, finAncien);

    const suivants = approuves
      .filter(x => x.id !== (actif?.id || ""))
      .filter(x => {
        const fin = dateValeur(x.dateExpirationPrevue);
        return !fin || fin > maintenant;
      })
      .sort((a,b) => {
        const aa = dateValeur(a.dateValidation) || dateValeur(a.dateCreation) || dateValeur(a.dateActivationPrevue);
        const bb = dateValeur(b.dateValidation) || dateValeur(b.dateCreation) || dateValeur(b.dateActivationPrevue);
        return aa - bb || a.id.localeCompare(b.id);
      });

    const lot = writeBatch(db);
    let nombre = 0;
    for (const x of suivants) {
      const jours = Number(x.duree);
      if (![2,7,15,30,60].includes(jours)) continue;
      const debut = new Date(curseur);
      const fin = new Date(curseur + jours * 86400000);
      lot.update(doc(db, "commercants", uid, "demandesAbonnement", x.id), {
        dateActivationPrevue: Timestamp.fromDate(debut),
        dateExpirationPrevue: Timestamp.fromDate(fin)
      });
      curseur = fin.getTime();
      nombre++;
    }
    await lot.commit();

    if (actif) {
      const debut = dateValeur(actif.dateActivationPrevue);
      const fin = dateValeur(actif.dateExpirationPrevue);
      await updateDoc(commerceRef, {
        statut: "actif",
        demandeAbonnementActiveId: actif.id,
        debutAbonnementTimestamp: Timestamp.fromDate(new Date(debut)),
        finAbonnementTimestamp: Timestamp.fromDate(new Date(fin)),
        dureeAbonnementJours: Number(actif.duree)
      });
    } else if (!finAncien && curseur > maintenant && Math.max(maintenant, finEssai) <= maintenant && suivants.length) {
      const premier = suivants[0];
      const debut = Math.max(maintenant, finEssai);
      const fin = debut + Number(premier.duree) * 86400000;
      if (debut <= maintenant && fin > maintenant) {
        await updateDoc(commerceRef, {
          statut: "actif",
          demandeAbonnementActiveId: premier.id,
          debutAbonnementTimestamp: Timestamp.fromDate(new Date(debut)),
          finAbonnementTimestamp: Timestamp.fromDate(new Date(fin)),
          dureeAbonnementJours: Number(premier.duree)
        });
      }
    }

    alert("File recalculée : " + nombre + " abonnement(s) approuvé(s) programmé(s). Les demandes refusées et annulées ont été ignorées.");
    await chargerCommercants();
  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
    bouton.textContent = "Réparer la file des abonnements";
  }
}

async function traiterDemande(uid, demandeId, demande, accepter, bouton) {
  const action = accepter ? "valider" : "refuser";
  if (!confirm("Voulez-vous vraiment " + action + " cette demande ?")) return;
  bouton.disabled = true;
  try {
    const commerceRef = doc(db, "commercants", uid);
    const demandeRef = doc(db, "commercants", uid, "demandesAbonnement", demandeId);

    if (!accepter) {
      await updateDoc(demandeRef, {
        status: "refuse",
        dateRefus: serverTimestamp()
      });
      alert("Demande refusée. Elle restera visible 7 jours chez le commerçant et sera ignorée dans la file des abonnements.");
      await chargerCommercants();
      return;
    }

    const dureeNouvelle = Number(demande.duree);
    if (![2, 7, 15, 30, 60].includes(dureeNouvelle)) {
      throw new Error("Durée de demande invalide.");
    }

    // La validation du paiement déclenche le calcul réel de la file.
    await updateDoc(demandeRef, {
      status: "approuve",
      dateValidation: serverTimestamp()
    });

    const [commerceSnap, demandesSnap] = await Promise.all([
      getDoc(commerceRef),
      getDocs(collection(db, "commercants", uid, "demandesAbonnement"))
    ]);
    if (!commerceSnap.exists()) throw new Error("Dossier commerçant introuvable.");

    const commerce = commerceSnap.data();
    const maintenant = Date.now();
    const creation = dateValeur(commerce.dateCreation);
    const finEssai = creation ? creation + 3 * 86400000 : 0;

    const approuves = demandesSnap.docs
      .map(x => ({ id: x.id, ...x.data() }))
      .filter(x => x.status === "approuve");

    // Conserver la période déjà en cours si elle provient d'un abonnement validé.
    const abonnementActif = approuves.find(x => {
      const debut = dateValeur(x.dateActivationPrevue);
      const fin = dateValeur(x.dateExpirationPrevue);
      return debut > 0 && fin > debut && maintenant >= debut && maintenant < fin;
    });

    const finActiveValidee = abonnementActif
      ? dateValeur(abonnementActif.dateExpirationPrevue)
      : 0;

    // Compatibilité avec les anciens abonnements actifs qui ne sont pas
    // encore représentés dans la sous-collection des demandes.
    let finAncienAbonnement = 0;
    if (!abonnementActif && commerce.statut === "actif") {
      finAncienAbonnement = dateValeur(commerce.finAbonnementTimestamp || commerce.finAbonnement);
      const debutAncien = dateValeur(commerce.debutAbonnementTimestamp);
      const joursAnciens = Number(commerce.dureeAbonnementJours || 0);
      if (debutAncien && joursAnciens > 0) {
        finAncienAbonnement = Math.max(finAncienAbonnement, debutAncien + joursAnciens * 86400000);
      }
    }

    let curseur = abonnementActif
      ? finActiveValidee
      : Math.max(maintenant, finEssai, finAncienAbonnement);

    // Les demandes refusées/annulées et les périodes déjà expirées ne
    // consomment jamais de place. Les demandes approuvées futures restent.
    const aProgrammer = approuves
      .filter(x => x.id !== (abonnementActif?.id || "") )
      .filter(x => {
        const fin = dateValeur(x.dateExpirationPrevue);
        return !fin || fin > maintenant;
      })
      .sort((a, b) => {
        const ordreA = dateValeur(a.dateValidation) || dateValeur(a.dateCreation) || dateValeur(a.dateActivationPrevue);
        const ordreB = dateValeur(b.dateValidation) || dateValeur(b.dateCreation) || dateValeur(b.dateActivationPrevue);
        return ordreA - ordreB || a.id.localeCompare(b.id);
      });

    const lot = writeBatch(db);
    for (const element of aProgrammer) {
      const jours = Number(element.duree);
      if (![2, 7, 15, 30, 60].includes(jours)) continue;
      const debut = new Date(curseur);
      const fin = new Date(curseur + jours * 86400000);
      const ancienDebut = dateValeur(element.dateActivationPrevue);
      const ancienneFin = dateValeur(element.dateExpirationPrevue);
      if (Math.abs(ancienDebut - debut.getTime()) > 1000 ||
          Math.abs(ancienneFin - fin.getTime()) > 1000) {
        lot.update(doc(db, "commercants", uid, "demandesAbonnement", element.id), {
          dateActivationPrevue: Timestamp.fromDate(debut),
          dateExpirationPrevue: Timestamp.fromDate(fin)
        });
      }
      curseur = fin.getTime();
    }
    await lot.commit();

    if (abonnementActif) {
      const debut = dateValeur(abonnementActif.dateActivationPrevue);
      const fin = dateValeur(abonnementActif.dateExpirationPrevue);
      await updateDoc(commerceRef, {
        statut: "actif",
        demandeAbonnementActiveId: abonnementActif.id,
        debutAbonnementTimestamp: Timestamp.fromDate(new Date(debut)),
        finAbonnementTimestamp: Timestamp.fromDate(new Date(fin)),
        dureeAbonnementJours: Number(abonnementActif.duree)
      });
    } else if (curseur > maintenant && Math.max(maintenant, finEssai, finAncienAbonnement) <= maintenant) {
      // Cas d'un nouveau commerçant sans période active : le premier achat
      // validé commence immédiatement.
      const premier = aProgrammer[0];
      if (premier) {
        const debut = dateValeur(premier.dateActivationPrevue) || maintenant;
        const fin = dateValeur(premier.dateExpirationPrevue) || debut + Number(premier.duree) * 86400000;
        if (debut <= maintenant && fin > maintenant) {
          await updateDoc(commerceRef, {
            statut: "actif",
            demandeAbonnementActiveId: premier.id,
            debutAbonnementTimestamp: Timestamp.fromDate(new Date(debut)),
            finAbonnementTimestamp: Timestamp.fromDate(new Date(fin)),
            dureeAbonnementJours: Number(premier.duree)
          });
        }
      }
    }

    const debutNouvelle = dateValeur(
      (await getDoc(demandeRef)).data()?.dateActivationPrevue
    );
    const dateDebutTexte = debutNouvelle
      ? new Date(debutNouvelle).toLocaleString("fr-FR")
      : "après les périodes déjà validées";
    alert("Paiement validé. La file complète des abonnements approuvés a été recalculée. Cet abonnement commencera le " + dateDebutTexte + ". Les abonnements refusés ou annulés sont ignorés.");
    await chargerCommercants();
  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
  }
}

/* =========================================
   ACTUALISATION
========================================= */

refreshBtn?.addEventListener("click", async () => {
  refreshBtn.disabled = true;
  refreshBtn.textContent = "Actualisation...";

  try {
    await chargerCoordonneesPaiement();
    await chargerCommercants();
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = "Actualiser les données";
  }
});

/* =========================================
   SURVEILLANCE DE LA CONNEXION
========================================= */

onAuthStateChanged(auth, async user => {
  if (!user) {
    afficherConnexion();
    return;
  }

  if (user.email?.toLowerCase() !== ADMIN_EMAIL) {
    await signOut(auth);
    afficherConnexion();
    afficherMessage("Accès refusé : compte Google non autorisé.", true);
    return;
  }

  afficherTableau();
  installerNettoyageUI();

  afficherMessage("Administrateur connecté avec Google.");

  await chargerCoordonneesPaiement();
  await chargerCommercants();
});
