JavaScript

/* =========================================================
   GESTION CRÉDIT PRO
   Version intégrée : clients, dettes, remboursements,
   historique, tableau de bord et abonnements.
   ========================================================= */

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
  collection,
  addDoc,
  getDocs,
  updateDoc,
  runTransaction,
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

let uid = null;
let commerce = null;

let clients = [];
let dettes = [];
let remboursements = [];
let demandes = [];

/* 2. OUTILS GÉNÉRAUX */

const $ = id => document.getElementById(id);

function message(elementId, texte, erreur = false) {
  const element = $(elementId);
  if (!element) return;

  element.textContent = texte;
  element.style.color = erreur ? "#c62828" : "#16803c";
}

function afficherVue(id) {
  document.querySelectorAll("main > section").forEach(section => {
    section.hidden = section.id !== id;
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function montant(value) {
  return Number(value || 0).toLocaleString("fr-FR", {
    maximumFractionDigits: 2
  });
}

function dateTexte(value) {
  if (!value) return "Date non disponible";

  const date = value.toDate
    ? value.toDate()
    : new Date(value);

  if (isNaN(date.getTime())) return "Date inconnue";

  return date.toLocaleString("fr-FR");
}

function collectionCommerce(nom) {
  return collection(db, "commercants", uid, nom);
}

function documentCommerce(nom, id) {
  return doc(db, "commercants", uid, nom, id);
}

/* 3. PROTECTION PAR CODE PIN */

const clePIN = () => `gcp_pin_${uid}`;

function convertirHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function calculerHashPIN(pin, salt) {
  const encoder = new TextEncoder();

  const cle = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const resultat = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: encoder.encode(salt),
    iterations: 100000,
    hash: "SHA-256"
  }, cle, 256);

  return convertirHex(resultat);
}

async function enregistrerPIN(pin) {
  const salt = crypto.randomUUID();
  const hash = await calculerHashPIN(pin, salt);

  localStorage.setItem(clePIN(), JSON.stringify({
    salt,
    hash
  }));
}

async function verifierPIN(pin) {
  const donnees = localStorage.getItem(clePIN());

  if (!donnees) return false;

  const stockage = JSON.parse(donnees);
  const hash = await calculerHashPIN(pin, stockage.salt);

  return hash === stockage.hash;
}

async function initialiserPIN() {
  const dejaConfigure = !!localStorage.getItem(clePIN());

  $("pin-instruction").textContent = dejaConfigure
    ? "Entrez votre code PIN pour ouvrir votre commerce"
    : "Créez votre code PIN personnel";

  $("pin-confirm").hidden = dejaConfigure;
  $("pin-input").value = "";
  $("pin-confirm").value = "";

  afficherVue("view-pin");
}

async function traiterPIN(event) {
  event.preventDefault();

  const pin = $("pin-input").value.trim();
  const confirmation = $("pin-confirm").value.trim();
  const dejaConfigure = !!localStorage.getItem(clePIN());

  if (!/^\d{4,6}$/.test(pin)) {
    message("pin-error", "Le PIN doit contenir 4 à 6 chiffres.", true);
    return;
  }

  try {
    if (!dejaConfigure) {
      if (pin !== confirmation) {
        message("pin-error", "Les deux codes PIN ne correspondent pas.", true);
        return;
      }

      await enregistrerPIN(pin);
    } else {
      const valide = await verifierPIN(pin);

      if (!valide) {
        message("pin-error", "Code PIN incorrect.", true);
        return;
      }
    }

    message("pin-error", "");
    await ouvrirCommerce();
  } catch (error) {
    console.error(error);
    message("pin-error", "Impossible de vérifier le PIN.", true);
  }
}

/* 4. CRÉATION ET OUVERTURE DU COMMERCE */

async function ouvrirCommerce() {
  try {
    const reference = doc(db, "commercants", uid);
    const resultat = await getDoc(reference);

    if (!resultat.exists()) {
      $("form-setup").reset();
      afficherVue("view-setup");
      return;
    }

    commerce = resultat.data();

    if (commerce.statut === "suspendu") {
      afficherVue("view-setup");
      alert("Ce commerce est suspendu. Contactez l'administrateur.");
      return;
    }

    $("top-nom").textContent = commerce.nom || "Mon commerce";
    actualiserAbonnement();

    afficherVue("view-app");
    await chargerDonnees();
    ouvrirPage("dashboard");

  } catch (error) {
    console.error(error);
    alert("Erreur lors du chargement du commerce : " + error.message);
  }
}

async function creerCommerce(event) {
  event.preventDefault();

  const nom = $("nom").value.trim();
  const telephone = $("telephone").value.trim();

  if (!nom || !telephone) {
    alert("Veuillez renseigner le nom et le téléphone.");
    return;
  }

  try {
    const maintenant = new Date();

    const debutEssai = maintenant.toISOString();
    const finEssai = new Date(
      maintenant.getTime() + 3 * 24 * 60 * 60 * 1000
    ).toISOString();

    commerce = {
      uid,
      nom,
      telephone,
      dateCreation: serverTimestamp(),
      statut: "essai",
      debutEssai,
      finEssai
    };

    await setDoc(doc(db, "commercants", uid), commerce);

    $("top-nom").textContent = nom;
    actualiserAbonnement();

    afficherVue("view-app");
    await chargerDonnees();
    ouvrirPage("dashboard");

  } catch (error) {
    console.error(error);
    alert("Impossible de créer le commerce : " + error.message);
  }
}

/* 5. ABONNEMENT ET ESSAI */

function actualiserAbonnement() {
  if (!commerce) return;

  const fin = commerce.finEssai
    ? new Date(commerce.finEssai)
    : null;

  let texte = "Période d'essai";

  if (commerce.statut === "actif") {
    texte = "Abonnement actif";
  } else if (commerce.statut === "essai" && fin) {
    const reste = Math.max(
      0,
      Math.ceil((fin.getTime() - Date.now()) / 86400000)
    );

    texte = reste > 0
      ? `Essai gratuit : ${reste} jour(s) restant(s)`
      : "Période d'essai terminée";
  }

  $("top-abonnement").textContent = texte;
}

async function envoyerDemandeAbonnement(event) {
  event.preventDefault();

  const duree = Number($("abonnement-duree").value);
  const operateur = $("abonnement-operateur").value;
  const reference = $("abonnement-reference").value.trim();
  const preuve = $("abonnement-preuve").value.trim();

  if (!reference) {
    alert("Veuillez entrer la référence de paiement.");
    return;
  }

  const tarifs = {
    2: 200,
    7: 700,
    15: 1500,
    30: 3000,
    60: 6000
  };

  try {
    await addDoc(collectionCommerce("demandesAbonnement"), {
      duree,
      montant: tarifs[duree],
      operateur,
      reference,
      preuve,
      status: "en_attente",
      dateCreation: serverTimestamp()
    });

    $("form-abonnement").reset();
    alert("Votre demande a été envoyée. Elle attend la validation de l'administrateur.");

    await chargerDemandes();

  } catch (error) {
    console.error(error);
    alert("Erreur lors de l'envoi : " + error.message);
  }
}

async function chargerDemandes() {
  const resultat = await getDocs(collectionCommerce("demandesAbonnement"));

  demandes = resultat.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));

  demandes.sort((a, b) =>
    dateValeur(b.dateCreation) - dateValeur(a.dateCreation)
  );

  $("mes-demandes").innerHTML = demandes.length
    ? demandes.map(d => `
      <div class="item">
        <strong>${d.duree} jours — ${montant(d.montant)} FC</strong>
        <p>${escapeHTML(d.operateur)} : ${escapeHTML(d.reference)}</p>
        <p>Statut : ${escapeHTML(d.status || "en_attente")}</p>
        <small>${dateTexte(d.dateCreation)}</small>
      </div>
    `).join("")
    : "<p>Aucune demande d'abonnement.</p>";
}

/* 6. NAVIGATION */

function ouvrirPage(cible) {
  document.querySelectorAll("[id^='panel-']").forEach(panel => {
    panel.hidden = panel.id !== `panel-${cible}`;
  });

  document.querySelectorAll("nav button[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === cible);
  });

  if (cible === "clients") afficherClients();
  if (cible === "dettes") afficherDettes();
  if (cible === "remboursements") afficherRemboursements();
  if (cible === "historique") afficherHistorique();
  if (cible === "abonnement") chargerDemandes();
  if (cible === "dashboard") actualiserTableau();
}

function chargerNavigation() {
  document.querySelectorAll("nav button[data-view]").forEach(button => {
    button.addEventListener("click", () => {
      ouvrirPage(button.dataset.view);
    });
  });
}

/* 7. CHARGEMENT DES DONNÉES */

function dateValeur(value) {
  if (!value) return 0;

  const date = value.toDate
    ? value.toDate()
    : new Date(value);

  return date.getTime() || 0;
}

async function chargerDonnees() {
  try {
    const [c, d, r] = await Promise.all([
      getDocs(collectionCommerce("clients")),
      getDocs(collectionCommerce("dettes")),
      getDocs(collectionCommerce("remboursements"))
    ]);

    clients = c.docs.map(x => ({ id: x.id, ...x.data() }));
    dettes = d.docs.map(x => ({ id: x.id, ...x.data() }));
    remboursements = r.docs.map(x => ({ id: x.id, ...x.data() }));

    clients.sort((a, b) => (a.nom || "").localeCompare(b.nom || ""));

    dettes.sort((a, b) =>
      dateValeur(b.dateCreation) - dateValeur(a.dateCreation)
    );

    remboursements.sort((a, b) =>
      dateValeur(b.dateCreation) - dateValeur(a.dateCreation)
    );

    afficherClients();
    afficherDettes();
    afficherRemboursements();
    afficherHistorique();
    actualiserTableau();

  } catch (error) {
    console.error(error);
    alert("Erreur de chargement des données : " + error.message);
  }
}

/* 8. GESTION DES CLIENTS */

function afficherClients() {
  const recherche = ($("recherche-client")?.value || "").toLowerCase();

  const resultat = clients.filter(client =>
    (client.nom || "").toLowerCase().includes(recherche) ||
    (client.telephone || "").toLowerCase().includes(recherche)
  );

  $("liste-clients").innerHTML = resultat.length
    ? resultat.map(client => `
      <div class="item">
        <strong>${escapeHTML(client.nom)}</strong>
        <p>Téléphone : ${escapeHTML(client.telephone || "Non renseigné")}</p>
        <p>Adresse : ${escapeHTML(client.adresse || "Non renseignée")}</p>
        <button type="button" data-delete-client="${client.id}">
          Supprimer
        </button>
      </div>
    `).join("")
    : "<p>Aucun client trouvé.</p>";

  remplirSelectClients();
}

async function ajouterClient(event) {
  event.preventDefault();

  const nom = $("client-nom").value.trim();
  const telephone = $("client-telephone").value.trim();
  const adresse = $("client-adresse").value.trim();

  if (!nom) {
    alert("Le nom du client est obligatoire.");
    return;
  }

  try {
    await addDoc(collectionCommerce("clients"), {
      nom,
      telephone,
      adresse,
      dateCreation: serverTimestamp()
    });

    $("form-client").reset();
    $("form-client").hidden = true;

    await chargerDonnees();
    alert("Client enregistré avec succès.");

  } catch (error) {
    console.error(error);
    alert("Erreur lors de l'enregistrement du client : " + error.message);
  }
}

async function supprimerClient(id) {
  const dettesClient = dettes.some(d => d.clientId === id && Number(d.solde) > 0);

  if (dettesClient) {
    alert("Ce client possède encore une dette. Réglez-la avant de supprimer le client.");
    return;
  }

  if (!confirm("Voulez-vous vraiment supprimer ce client ?")) return;

  try {
    const { deleteDoc } = await import(
      "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js"
    );

    await deleteDoc(documentCommerce("clients", id));
    await chargerDonnees();

  } catch (error) {
    console.error(error);
    alert("Impossible de supprimer le client : " + error.message);
  }
}

/* 9. LISTE DES CLIENTS DANS LES FORMULAIRES */

function remplirSelectClients() {
  const selectDette = $("dette-client");
  const selectRemb = $("remb-client");

  if (selectDette) {
    const ancienneValeur = selectDette.value;

    selectDette.innerHTML =
      '<option value="">Choisir un client</option>' +
      clients.map(c => `
        <option value="${c.id}">${escapeHTML(c.nom)}</option>
      `).join("");

    selectDette.value = ancienneValeur;
  }

  if (selectRemb) {
    const ancienneValeur = selectRemb.value;

    selectRemb.innerHTML =
      '<option value="">Rechercher un client...</option>' +
      clients.map(c => `
        <option value="${c.id}">${escapeHTML(c.nom)}</option>
      `).join("");

    selectRemb.value = ancienneValeur;
  }
}

/* 10. GESTION DES DETTES */

function afficherDettes() {
  $("liste-dettes").innerHTML = dettes.length
    ? dettes.map(d => {
      const client = clients.find(c => c.id === d.clientId);
      const solde = Number(d.solde ?? d.montant ?? 0);

      return `
        <div class="item">
          <strong>${escapeHTML(d.produit)}</strong>
          <p>Client : ${escapeHTML(client?.nom || "Client inconnu")}</p>
          <p>Motif : ${escapeHTML(d.motif || "")}</p>
          <p>Montant initial : ${montant(d.montant)} ${escapeHTML(d.monnaie)}</p>
          <p>Déjà payé : ${montant(d.montantPaye || 0)} ${escapeHTML(d.monnaie)}</p>
          <p>Solde restant : <strong>${montant(solde)} ${escapeHTML(d.monnaie)}</strong></p>
          <p>Statut : ${solde <= 0 ? "Payée" : "En cours"}</p>
          <small>${dateTexte(d.dateCreation)}</small>
        </div>
      `;
    }).join("")
    : "<p>Aucune dette enregistrée.</p>";

  remplirSelectClients();
}

async function ajouterDette(event) {
  event.preventDefault();

  const clientId = $("dette-client").value;
  const produit = $("dette-produit").value.trim();
  const motif = $("dette-motif").value.trim();
  const montantInitial = Number($("dette-montant").value);
  const monnaie = $("dette-monnaie").value;

  if (!clientId || !produit || !motif ||
      !Number.isFinite(montantInitial) || montantInitial <= 0) {
    alert("Veuillez remplir correctement tous les champs.");
    return;
  }

  if (!clients.some(c => c.id === clientId)) {
    alert("Client introuvable.");
    return;
  }

  try {
    await addDoc(collectionCommerce("dettes"), {
      clientId,
      produit,
      motif,
      montant: montantInitial,
      monnaie,
      montantPaye: 0,
      solde: montantInitial,
      statut: "en_cours",
      dateCreation: serverTimestamp()
    });

    $("form-dette").reset();
    $("form-dette").hidden = true;

    await chargerDonnees();
    alert("Dette enregistrée avec succès.");

  } catch (error) {
    console.error(error);
    alert("Erreur lors de l'enregistrement de la dette : " + error.message);
  }
}

/* 11. REMBOURSEMENTS */

function dettesDuClient(clientId) {
  return dettes.filter(d =>
    d.clientId === clientId && Number(d.solde) > 0
  );
}

function actualiserDettesRemboursement() {
  const clientId = $("remb-client").value;
  const liste = dettesDuClient(clientId);
  const select = $("remb-dette");

  select.innerHTML = '<option value="">Choisir une dette</option>' +
    liste.map(d => `
      <option value="${d.id}">
        ${escapeHTML(d.produit)} — reste ${montant(d.solde)} ${escapeHTML(d.monnaie)}
      </option>
    `).join("");
}

function afficherRemboursements() {
  $("liste-remboursements").innerHTML = remboursements.length
    ? remboursements.map(r => {
      const client = clients.find(c => c.id === r.clientId);

      return `
        <div class="item">
          <strong>${montant(r.montant)} ${escapeHTML(r.monnaie)}</strong>
          <p>Client : ${escapeHTML(client?.nom || "Client inconnu")}</p>
          <p>Produit : ${escapeHTML(r.produit || "")}</p>
          <small>${dateTexte(r.dateCreation)}</small>
        </div>
      `;
    }).join("")
    : "<p>Aucun remboursement enregistré.</p>";

  actualiserDettesRemboursement();
}

async function enregistrerRemboursement(event) {
  event.preventDefault();

  const clientId = $("remb-client").value;
  const detteId = $("remb-dette").value;
  const somme = Number($("remb-montant").value);

  if (!clientId || !detteId || !Number.isFinite(somme) || somme <= 0) {
    alert("Veuillez remplir correctement le formulaire.");
    return;
  }

  try {
    const detteRef = documentCommerce("dettes", detteId);
    const remboursementRef = doc(collectionCommerce("remboursements"));

    await runTransaction(db, async transaction => {
      const resultat = await transaction.get(detteRef);

      if (!resultat.exists()) {
        throw new Error("Cette dette n'existe plus.");
      }

      const dette = resultat.data();

      if (dette.clientId !== clientId) {
        throw new Error("Cette dette ne correspond pas au client sélectionné.");
      }

      const soldeActuel = Number(dette.solde ?? dette.montant ?? 0);

      if (soldeActuel <= 0) {
        throw new Error("Cette dette est déjà entièrement remboursée.");
      }

      if (somme > soldeActuel) {
        throw new Error("Le remboursement dépasse le solde restant.");
      }

      const montantPaye = Number(dette.montantPaye || 0) + somme;
      const nouveauSolde = Math.max(0, soldeActuel - somme);

      transaction.update(detteRef, {
        montantPaye,
        solde: nouveauSolde,
        statut: nouveauSolde === 0 ? "payee" : "en_cours"
      });

      transaction.set(remboursementRef, {
        clientId,
        detteId,
        produit: dette.produit,
        montant: somme,
        monnaie: dette.monnaie,
        dateCreation: serverTimestamp()
      });
    });

    $("form-remboursement").reset();

    await chargerDonnees();
    alert("Remboursement enregistré avec succès.");

  } catch (error) {
    console.error(error);
    alert("Erreur : " + error.message);
  }
}

/* 12. HISTORIQUE GÉNÉRAL */

function afficherHistorique() {
  const operations = [
    ...dettes.map(d => ({
      type: "Dette",
      nom: d.produit,
      montant: d.montant,
      monnaie: d.monnaie,
      date: d.dateCreation,
      clientId: d.clientId
    })),

    ...remboursements.map(r => ({
      type: "Remboursement",
      nom: r.produit,
      montant: r.montant,
      monnaie: r.monnaie,
      date: r.dateCreation,
      clientId: r.clientId
    }))
  ];

  operations.sort((a, b) =>
    dateValeur(b.date) - dateValeur(a.date)
  );

  $("liste-historique").innerHTML = operations.length
    ? operations.map(o => {
      const client = clients.find(c => c.id === o.clientId);

      return `
        <div class="item">
          <strong>${escapeHTML(o.type)} : ${escapeHTML(o.nom || "")}</strong>
          <p>Client : ${escapeHTML(client?.nom || "Client inconnu")}</p>
          <p>Montant : ${montant(o.montant)} ${escapeHTML(o.monnaie)}</p>
          <small>${dateTexte(o.date)}</small>
        </div>
      `;
    }).join("")
    : "<p>Aucune opération enregistrée.</p>";
}

/* 13. TABLEAU DE BORD */

function actualiserTableau() {
  if ($("total-clients")) {
    $("total-clients").textContent = clients.length;
  }

  if ($("total-dettes")) {
    $("total-dettes").textContent = dettes.filter(d =>
      Number(d.solde ?? d.montant ?? 0) > 0
    ).length;
  }

  if ($("total-remboursements")) {
    $("total-remboursements").textContent = remboursements.length;
  }
}

/* 14. BOUTONS ET ÉVÉNEMENTS */

function connecterEvenements() {

  $("btn-pin").addEventListener("click", traiterPIN);

  $("form-setup").addEventListener("submit", creerCommerce);

  $("btn-lock").addEventListener("click", () => {
    $("pin-input").value = "";
    $("pin-confirm").value = "";
    initialiserPIN();
  });

  $("btn-nouveau-client").addEventListener("click", () => {
    $("form-client").hidden = !$("form-client").hidden;
  });

  $("annuler-client").addEventListener("click", () => {
    $("form-client").reset();
    $("form-client").hidden = true;
  });

  $("form-client").addEventListener("submit", ajouterClient);

  $("recherche-client").addEventListener("input", afficherClients);

  $("btn-ajouter-dette").addEventListener("click", () => {
    if (!clients.length) {
      alert("Ajoutez d'abord un client avant d'enregistrer une dette.");
      return;
    }

    $("form-dette").hidden = !$("form-dette").hidden;
  });

  $("annuler-dette").addEventListener("click", () => {
    $("form-dette").reset();
    $("form-dette").hidden = true;
  });

  $("form-dette").addEventListener("submit", ajouterDette);

  $("remb-client").addEventListener("change", actualiserDettesRemboursement);

  $("form-remboursement").addEventListener(
    "submit",
    enregistrerRemboursement
  );

  $("form-abonnement").addEventListener(
    "submit",
    envoyerDemandeAbonnement
  );

  $("liste-clients").addEventListener("click", event => {
    const bouton = event.target.closest("[data-delete-client]");
    if (bouton) supprimerClient(bouton.dataset.deleteClient);
  });

  chargerNavigation();
}

/* 15. DÉMARRAGE */

async function demarrerApplication() {
  try {
    const connexion = await signInAnonymously(auth);
    uid = connexion.user.uid;

    connecterEvenements();
    await initialiserPIN();

  } catch (error) {
    console.error(error);

    document.body.insertAdjacentHTML(
      "beforeend",
      `<p style="color:red;padding:15px">
        Connexion Firebase impossible : ${escapeHTML(error.message)}
      </p>`
    );
  }
}

demarrerApplication();
