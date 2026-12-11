
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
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
const merchantSearch = $("merchantSearch");
const merchantFilter = $("merchantFilter");

let deleteSelectedBtn = null;
let selectionMessage = null;

const selectedMerchantUids = new Set();

let merchantsCache = [];
let demandesCache = {};

/* =========================================
   1. NETTOYAGE DES COMPTES
========================================= */

// CORRECTION : le panneau existe déjà dans admin.html.
// On récupère ses éléments au lieu de quitter la fonction.

function installerNettoyageUI() {
  if (!merchantList) return;

  const panel = $("cleanupPanel");

  if (!panel) {
    console.error("Panneau de nettoyage introuvable.");
    return;
  }

  deleteSelectedBtn = $("deleteSelectedBtn");
  selectionMessage = $("selectionMessage");

  if (!deleteSelectedBtn || !selectionMessage) {
    console.error("Bouton ou message de nettoyage introuvable.");
    return;
  }

  deleteSelectedBtn.onclick = nettoyerComptesSelectionnes;

  actualiserSelection();

  console.log("Nettoyage manuel activé.");
}

function actualiserSelection() {
  const n = selectedMerchantUids.size;

  if (selectionMessage) {
    selectionMessage.textContent = n
      ? n + " compte(s) sélectionné(s)."
      : "Aucun compte sélectionné.";
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.disabled = n === 0;
    deleteSelectedBtn.textContent = n
      ? "Nettoyer les données de " + n + " compte(s)"
      : "Nettoyer les données sélectionnées";
  }
}

async function supprimerSousCollection(uid, nom) {
  const snap = await getDocs(
    collection(db, "commercants", uid, nom)
  );

  for (let i = 0; i < snap.docs.length; i += 400) {
    const lot = writeBatch(db);

    snap.docs.slice(i, i + 400).forEach(d => {
      lot.delete(d.ref);
    });

    await lot.commit();
  }
}

async function nettoyerComptesSelectionnes() {
  const uids = Array.from(selectedMerchantUids);

  if (!uids.length) {
    alert("Veuillez sélectionner au moins un commerçant.");
    return;
  }

  const confirmation = confirm(
    "ATTENTION ! Vous allez supprimer les données Firestore de " +
    uids.length +
    " commerce(s).\n\n" +
    "Cela concerne les clients, dettes, remboursements, demandes " +
    "d'abonnement et le document principal du commerce.\n\n" +
    "Cette opération est irréversible. Continuer ?"
  );

  if (!confirmation) return;

  const code = prompt(
    "Pour confirmer définitivement, tapez exactement SUPPRIMER :"
  );

  if (code !== "SUPPRIMER") {
    alert("Opération annulée. Le code de confirmation est incorrect.");
    return;
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.disabled = true;
    deleteSelectedBtn.textContent = "Nettoyage en cours...";
  }

  let ok = 0;
  const erreurs = [];

  for (const uid of uids) {
    try {
      for (const nom of [
        "clients",
        "dettes",
        "remboursements",
        "demandesAbonnement"
      ]) {
        await supprimerSousCollection(uid, nom);
      }

      await deleteDoc(doc(db, "commercants", uid));

      selectedMerchantUids.delete(uid);
      ok++;

    } catch (e) {
      console.error("Erreur nettoyage", uid, e);

      erreurs.push(
        uid + " : " + (e.message || e.code || "Erreur inconnue")
      );
    }
  }

  await chargerCommercants();
  actualiserSelection();

  if (erreurs.length) {
    alert(
      ok + " commerce(s) nettoyé(s).\n\n" +
      "Échecs :\n" + erreurs.join("\n") +
      "\n\nCertains documents peuvent déjà avoir été supprimés."
    );
  } else {
    alert(
      ok + " commerce(s) nettoyé(s) avec succès.\n\n" +
      "Attention : leurs comptes Firebase Authentication existent toujours."
    );
  }
}

/* =========================================
   2. MESSAGES ET AFFICHAGE
========================================= */

const paymentRef = doc(db, "parametres", "paiements");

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
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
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

  return isNaN(d.getTime())
    ? "Date inconnue"
    : d.toLocaleString("fr-FR");
}

function expliquerErreur(error) {
  console.error("Erreur Firebase :", error);

  const code = error?.code || "";

  const erreurs = {
    "auth/popup-closed-by-user":
      "La fenêtre Google a été fermée avant la connexion.",
    "auth/popup-blocked":
      "Le navigateur a bloqué la fenêtre Google.",
    "auth/unauthorized-domain":
      "Le domaine GitHub Pages n'est pas autorisé dans Firebase.",
    "auth/operation-not-allowed":
      "La connexion Google n'est pas activée dans Firebase.",
    "auth/network-request-failed":
      "Vérifiez votre connexion Internet.",
    "permission-denied":
      "Accès refusé par les règles de sécurité Firestore."
  };

  return erreurs[code] ||
    "Erreur Firebase (" + code + ") : " +
    (error?.message || "Erreur inconnue");
}

/* =========================================
   3. CONNEXION ADMINISTRATEUR
========================================= */

loginBtn?.addEventListener("click", async () => {
  loginBtn.disabled = true;
  afficherMessage("Ouverture de la connexion Google...");

  try {
    const resultat = await signInWithPopup(auth, provider);
    const email = resultat.user.email?.toLowerCase();

    if (email !== ADMIN_EMAIL) {
      await signOut(auth);

      afficherMessage(
        "Accès refusé. Utilisez le compte administrateur autorisé.",
        true
      );

      return;
    }

    afficherMessage("Connexion Google réussie.");

  } catch (error) {
    afficherMessage(expliquerErreur(error), true);

  } finally {
    loginBtn.disabled = false;
  }
});

/* =========================================
   4. COORDONNÉES DE PAIEMENT
========================================= */

async function chargerCoordonneesPaiement() {
  afficherMessagePaiement("Chargement des coordonnées...");

  try {
    const resultat = await getDoc(paymentRef);

    if (resultat.exists()) {
      const donnees = resultat.data();

      beneficiaire.value =
        donnees.beneficiaire || "ALBERT KATETE KABANGO";

      numeroOrange.value =
        donnees.orange || "0985699830";

      numeroAirtel.value =
        donnees.airtel || "0895356974";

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
    afficherMessagePaiement(
      "Veuillez remplir les trois champs.",
      true
    );
    return;
  }

  if (
    !/^[0-9+\s()-]{8,20}$/.test(orange) ||
    !/^[0-9+\s()-]{8,20}$/.test(airtel)
  ) {
    afficherMessagePaiement(
      "Vérifiez le format des deux numéros.",
      true
    );
    return;
  }

  savePaymentBtn.disabled = true;
  afficherMessagePaiement("Enregistrement en cours...");

  try {
    await setDoc(paymentRef, {
      beneficiaire: nom,
      orange,
      airtel,
      updatedAt: serverTimestamp()
    }, { merge: true });

    afficherMessagePaiement(
      "Coordonnées enregistrées avec succès."
    );

  } catch (error) {
    afficherMessagePaiement(expliquerErreur(error), true);

  } finally {
    savePaymentBtn.disabled = false;
  }
});

/* =========================================
   5. DÉCONNEXION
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
   6. CALCUL DES STATISTIQUES
========================================= */

function analyserCommerce(commerce) {
  const maintenant = Date.now();

  const finEssai = dateValeur(commerce.finEssai);
  const finAbonnement = dateValeur(commerce.finAbonnement);
  const derniereActivite = dateValeur(commerce.derniereActivite);

  const statut = String(commerce.statut || "").toLowerCase();

  const essai =
    statut === "essai" && finEssai > maintenant;

  const abonnementActif =
    statut === "actif" && finAbonnement > maintenant;

  const suspendu = statut === "suspendu";

  const expire =
    statut === "expire" ||
    (statut === "actif" &&
      finAbonnement > 0 &&
      finAbonnement <= maintenant) ||
    (statut === "essai" &&
      finEssai > 0 &&
      finEssai <= maintenant);

  const recent =
    derniereActivite > 0 &&
    maintenant - derniereActivite <= 7 * 24 * 60 * 60 * 1000;

  return {
    essai,
    abonnementActif,
    suspendu,
    expire,
    recent
  };
}

function afficherStatistiques() {
  if (!merchantStats) return;

  const statistiques = {
    total: merchantsCache.length,
    active: 0,
    trial: 0,
    expired: 0,
    suspended: 0,
    recent: 0
  };

  merchantsCache.forEach(item => {
    const etat = analyserCommerce(item.commerce);

    if (etat.abonnementActif) statistiques.active++;
    if (etat.essai) statistiques.trial++;
    if (etat.expire) statistiques.expired++;
    if (etat.suspendu) statistiques.suspended++;
    if (etat.recent) statistiques.recent++;
  });

  merchantStats.innerHTML = `
    <div class="stat-card">
      <span>Total inscrits</span>
      <strong>${statistiques.total}</strong>
    </div>
    <div class="stat-card">
      <span>Abonnements actifs</span>
      <strong>${statistiques.active}</strong>
    </div>
    <div class="stat-card">
      <span>Essais gratuits</span>
      <strong>${statistiques.trial}</strong>
    </div>
    <div class="stat-card">
      <span>Abonnements expirés</span>
      <strong>${statistiques.expired}</strong>
    </div>
    <div class="stat-card">
      <span>Comptes suspendus</span>
      <strong>${statistiques.suspended}</strong>
    </div>
    <div class="stat-card">
      <span>Actifs ces 7 derniers jours</span>
      <strong>${statistiques.recent}</strong>
    </div>
  `;
}

/* =========================================
   7. ANNULER UN ABONNEMENT
========================================= */

async function annulerAbonnement(uid, bouton) {
  const confirmation = confirm(
    "ATTENTION ! Voulez-vous vraiment annuler l'abonnement de ce commerçant ?\n\n" +
    "Son accès sera bloqué. Ses données et son historique seront conservés."
  );

  if (!confirmation) return;

  bouton.disabled = true;
  bouton.textContent = "Annulation...";

  try {
    await updateDoc(doc(db, "commercants", uid), {
      statut: "suspendu",
      dateAnnulationAbonnement: serverTimestamp(),
      motifAnnulationAbonnement:
        "Abonnement annulé par l'administrateur"
    });

    alert(
      "Abonnement annulé. L'accès sera bloqué par l'application."
    );

    await chargerCommercants();

  } catch (error) {
    alert(expliquerErreur(error));
    bouton.disabled = false;
    bouton.textContent = "Annuler l'abonnement";
  }
}

/* =========================================
   8. RECHERCHE ET FILTRES
========================================= */

function afficherCommercantsFiltres() {
  if (!merchantList) return;

  const recherche =
    (merchantSearch?.value || "").trim().toLowerCase();

  const filtre = merchantFilter?.value || "all";

  const resultats = merchantsCache.filter(item => {
    const commerce = item.commerce;

    const texteRecherche = [
      commerce.nom || "",
      commerce.telephone || "",
      commerce.identifiant || ""
    ].join(" ").toLowerCase();

    const correspondRecherche =
      !recherche || texteRecherche.includes(recherche);

    const etat = analyserCommerce(commerce);

    let correspondFiltre = true;

    if (filtre === "active") {
      correspondFiltre = etat.abonnementActif;
    } else if (filtre === "trial") {
      correspondFiltre = etat.essai;
    } else if (filtre === "expired") {
      correspondFiltre = etat.expire;
    } else if (filtre === "suspended") {
      correspondFiltre = etat.suspendu;
    } else if (filtre === "recent") {
      correspondFiltre = etat.recent;
    }

    return correspondRecherche && correspondFiltre;
  });

  merchantList.innerHTML = "";

  if (!resultats.length) {
    merchantList.textContent =
      "Aucun commerçant ne correspond à votre recherche.";
    return;
  }

  resultats.forEach(item => {
    merchantList.appendChild(item.element);
  });
}

merchantSearch?.addEventListener(
  "input",
  afficherCommercantsFiltres
);

merchantFilter?.addEventListener(
  "change",
  afficherCommercantsFiltres
);

/* =========================================
   9. CHARGER TOUS LES COMMERCANTS
========================================= */

async function chargerCommercants() {
  if (!merchantList) return;

  merchantList.textContent =
    "Chargement des commerçants et abonnements...";

  try {
    const resultat = await getDocs(
      collection(db, "commercants")
    );

    merchantsCache = [];
    demandesCache = {};

    if (resultat.empty) {
      afficherStatistiques();
      merchantList.textContent =
        "Aucun commerçant enregistré.";
      return;
    }

    for (const commerceDoc of resultat.docs) {
      const uid = commerceDoc.id;
      const commerce = commerceDoc.data();

      const carte = document.createElement("div");
      carte.className = "item";

      const etat = analyserCommerce(commerce);

      let statutAffiche = commerce.statut || "Inconnu";

      if (etat.abonnementActif) {
        statutAffiche = "Abonnement actif";
      } else if (etat.essai) {
        statutAffiche = "Essai gratuit en cours";
      } else if (etat.suspendu) {
        statutAffiche = "Suspendu";
      } else if (etat.expire) {
        statutAffiche = "Expiré";
      }

      const identifiantAffiche =
        commerce.identifiant || "En attente de reconnexion";

      carte.innerHTML = `
        <h3 class="merchant-title">
          ${securiser(commerce.nom || "Commerce sans nom")}
        </h3>
        <p>Téléphone :
          ${securiser(commerce.telephone || "Non renseigné")}
        </p>
        <p>Statut :
          <strong>${securiser(statutAffiche)}</strong>
        </p>
        <p>Identifiant commerçant :
          <strong>${securiser(identifiantAffiche)}</strong>
        </p>
        <p>Création :
          ${securiser(dateTexte(commerce.dateCreation))}
        </p>
        <p>Fin de l'essai :
          ${securiser(dateTexte(commerce.finEssai))}
        </p>
        <p>Début abonnement :
          ${securiser(dateTexte(commerce.debutAbonnement))}
        </p>
        <p>Fin abonnement :
          ${securiser(dateTexte(commerce.finAbonnement))}
        </p>
        <p>Dernière activité :
          ${securiser(dateTexte(commerce.derniereActivite))}
        </p>
        <div class="actions-abonnement"></div>
        <h4>Demandes d'abonnement</h4>
        <div class="demandes">Chargement des demandes...</div>
      `;

      const selection = document.createElement("label");
      selection.style.display = "flex";
      selection.style.alignItems = "center";
      selection.style.gap = "10px";
      selection.style.marginBottom = "12px";
      selection.style.fontWeight = "bold";

      const caseSelection = document.createElement("input");
      caseSelection.type = "checkbox";
      caseSelection.style.width = "22px";
      caseSelection.style.margin = "0";
      caseSelection.checked = selectedMerchantUids.has(uid);

      caseSelection.addEventListener("change", () => {
        if (caseSelection.checked) {
          selectedMerchantUids.add(uid);
        } else {
          selectedMerchantUids.delete(uid);
        }

        actualiserSelection();
      });

      selection.append(
        caseSelection,
        document.createTextNode(
          "Sélectionner ce compte pour le nettoyage"
        )
      );

      carte.insertBefore(selection, carte.firstChild);

      const zoneActions =
        carte.querySelector(".actions-abonnement");

      if (etat.abonnementActif) {
        const annulerBtn = document.createElement("button");

        annulerBtn.textContent = "Annuler l'abonnement";
        annulerBtn.className = "reject";

        annulerBtn.addEventListener("click", () => {
          annulerAbonnement(uid, annulerBtn);
        });

        zoneActions.appendChild(annulerBtn);

      } else if (etat.suspendu) {
        const texte = document.createElement("p");

        texte.textContent = "Abonnement annulé ou suspendu.";
        texte.style.color = "#c62828";
        texte.style.fontWeight = "bold";

        zoneActions.appendChild(texte);

      } else if (etat.expire) {
        const texte = document.createElement("p");

        texte.textContent = "Abonnement expiré.";
        texte.style.color = "#c62828";

        zoneActions.appendChild(texte);
      }

      const zoneDemandes = carte.querySelector(".demandes");

      try {
        const demandesResultat = await getDocs(
          collection(
            db,
            "commercants",
            uid,
            "demandesAbonnement"
          )
        );

        const demandes = [];

        demandesResultat.forEach(demandeDoc => {
          demandes.push({
            id: demandeDoc.id,
            data: demandeDoc.data()
          });
        });

        demandesCache[uid] = demandes;

        if (!demandes.length) {
          zoneDemandes.textContent =
            "Aucune demande d'abonnement.";

        } else {
          zoneDemandes.innerHTML = "";

          demandes.forEach(element => {
            const demande = element.data;
            const demandeId = element.id;
            const statut = demande.status || "en_attente";

            const bloc = document.createElement("div");
            bloc.className = "item";

            bloc.innerHTML = `
              <p><strong>Durée :</strong>
                ${securiser(demande.duree)} jours
              </p>
              <p><strong>Montant :</strong>
                ${securiser(demande.montant)} FC
              </p>
              <p><strong>Opérateur :</strong>
                ${securiser(demande.operateur)}
              </p>
              <p><strong>Référence :</strong>
                ${securiser(demande.reference)}
              </p>
              <p><strong>Preuve :</strong>
                ${securiser(demande.preuve || "Non fournie")}
              </p>
              <p><strong>Statut :</strong>
                ${securiser(statut)}
              </p>
              <p><strong>Date :</strong>
                ${securiser(dateTexte(demande.dateCreation))}
              </p>
              <div class="actions"></div>
            `;

            const actions = bloc.querySelector(".actions");

            if (statut === "en_attente") {
              const accepter = document.createElement("button");

              accepter.textContent = "Valider le paiement";
              accepter.className = "approve";

              accepter.addEventListener("click", () => {
                traiterDemande(
                  uid,
                  demandeId,
                  demande,
                  true,
                  accepter
                );
              });

              const refuser = document.createElement("button");

              refuser.textContent = "Refuser la demande";
              refuser.className = "reject";

              refuser.addEventListener("click", () => {
                traiterDemande(
                  uid,
                  demandeId,
                  demande,
                  false,
                  refuser
                );
              });

              actions.append(accepter, refuser);
            }

            zoneDemandes.appendChild(bloc);
          });
        }

      } catch (error) {
        console.error(error);

        zoneDemandes.textContent =
          "Erreur de lecture des demandes : " + error.message;
      }

      merchantsCache.push({
        uid,
        commerce,
        element: carte
      });
    }

    afficherStatistiques();
    afficherCommercantsFiltres();
    actualiserSelection();

  } catch (error) {
    console.error(error);
    merchantList.textContent = expliquerErreur(error);
  }
}

/* =========================================
   10. VALIDER OU REFUSER UN ABONNEMENT
========================================= */

async function traiterDemande(
  uid,
  demandeId,
  demande,
  accepter,
  bouton
) {
  const action = accepter ? "valider" : "refuser";

  if (!confirm(
    "Voulez-vous vraiment " + action + " cette demande ?"
  )) return;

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
        throw new Error(
          "La durée de cette demande est invalide."
        );
      }

      const debut = new Date();

      const fin = new Date(
        debut.getTime() + duree * 24 * 60 * 60 * 1000
      );

      await updateDoc(doc(db, "commercants", uid), {
        statut: "actif",
        debutAbonnement: debut.toISOString(),
        finAbonnement: fin.toISOString(),
        dateAnnulationAbonnement: null,
        motifAnnulationAbonnement: null
      });

      await updateDoc(demandeRef, {
        status: "approuve",
        dateValidation: serverTimestamp()
      });

      alert(
        "Paiement validé. L'abonnement est maintenant actif."
      );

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

/* =========================================
   11. ACTUALISER LES DONNÉES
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
   12. SURVEILLER LA CONNEXION
========================================= */

onAuthStateChanged(auth, async user => {
  if (!user) {
    afficherConnexion();
    return;
  }

  if (user.email?.toLowerCase() !== ADMIN_EMAIL) {
    await signOut(auth);
    afficherConnexion();

    afficherMessage(
      "Accès refusé : compte Google non autorisé.",
      true
    );

    return;
  }

  afficherTableau();

  // Active le bouton déjà présent dans admin.html.
  installerNettoyageUI();

  afficherMessage(
    "Administrateur connecté avec Google."
  );

  await chargerCoordonneesPaiement();
  await chargerCommercants();
});
