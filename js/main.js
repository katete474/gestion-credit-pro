
/* =========================================================
   GESTION CRÉDIT PRO
   Version : restauration de session et identifiant commerçant
   ========================================================= */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { initialiserVentes, afficherRapportVentes, obtenirVentesHistorique } from "./ventes.js?v=3";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  EmailAuthProvider,
  linkWithCredential,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  addDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  deleteDoc,
  Timestamp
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
let identifiantCompte = "";

let clients = [];
let dettes = [];
let remboursements = [];
let demandes = [];

let abonnementBloque = false;
let demarrageTermine = false;

let coordonneesPaiement = {
  beneficiaire: "ALBERT KATETE KABANGO",
  orange: "0985699830",
  airtel: "0895356974"
};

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

function normaliserRecherche(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normaliserTelephone(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function texteRechercheClient(client) {
  if (!client) return "";
  return Object.values(client)
    .filter(value => value !== null && value !== undefined && typeof value !== "object")
    .join(" ");
}

function operationCorrespondRecherche(operation, terme) {
  const client = clients.find(c => c.id === operation.clientId);
  const contenu = [
    texteRechercheClient(client),
    operation.produit,
    operation.nom,
    operation.clientNom,
    operation.clientTelephone,
    (operation.produits || []).map(p => p.nom).join(" "),
    operation.motif,
    operation.type,
    operation.montant,
    operation.monnaie,
    operation.solde,
    operation.statut,
    dateTexte(operation.dateCreation || operation.date)
  ].join(" ");
  return normaliserRecherche(contenu).includes(normaliserRecherche(terme));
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

function dateValeur(value) {
  if (!value) return 0;

  const date = value.toDate
    ? value.toDate()
    : new Date(value);

  return date.getTime() || 0;
}


/* Impression indépendante de chaque rubrique */
function imprimerTableauRubrique(titre, entetes, lignes) {
  const fenetre = window.open("", "_blank");
  if (!fenetre) { alert("Autorisez les fenêtres pop-up pour imprimer ou enregistrer le PDF."); return; }
  const th = entetes.map(x => "<th>" + escapeHTML(x) + "</th>").join("");
  const tbody = lignes.length ? lignes.map(l => "<tr>" + l.map(v => "<td>" + escapeHTML(v ?? "—") + "</td>").join("") + "</tr>").join("") : "<tr><td colspan='" + entetes.length + "'>Aucun enregistrement</td></tr>";
  fenetre.document.write("<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>" + escapeHTML(titre) + "</title><style>body{font-family:Arial,sans-serif;padding:22px;color:#172b45}h1{color:#123c69}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #aaa;padding:8px;text-align:left;font-size:12px}th{background:#edf2f7}p{color:#555}@media print{body{padding:0}}</style></head><body><h1>GESTION CRÉDIT PRO</h1><h2>" + escapeHTML(titre) + "</h2><p>Commerce : " + escapeHTML(commerce?.nom || "Mon commerce") + "</p><p>Imprimé le : " + escapeHTML(new Date().toLocaleString("fr-FR")) + "</p><p>Nombre d'enregistrements : " + lignes.length + "</p><table><thead><tr>" + th + "</tr></thead><tbody>" + tbody + "</tbody></table></body></html>");
  fenetre.document.close(); fenetre.focus(); fenetre.print();
}
function imprimerClients() {
  const q=$("recherche-client")?.value||"", nq=normaliserRecherche(q), digits=normaliserTelephone(q);
  const rows=clients.filter(c=>{const t=normaliserRecherche([c.nom,c.telephone,c.adresse].join(" "));return !nq||t.includes(nq)||(digits&&normaliserTelephone(c.telephone).includes(digits));});
  imprimerTableauRubrique("Liste des clients",["Nom","Téléphone","Adresse","Date d'inscription"],rows.map(c=>[c.nom,c.telephone,c.adresse,dateTexte(c.dateCreation)]));
}
function imprimerDettes() {
  const q=$("recherche-dettes")?.value||"", rows=dettes.filter(d=>operationCorrespondRecherche(d,q));
  imprimerTableauRubrique("Liste des dettes",["Client","Téléphone","Produit","Motif","Montant initial","Déjà payé","Solde","Monnaie","Statut","Date"],rows.map(d=>{const c=clients.find(x=>x.id===d.clientId),solde=Number(d.solde??d.montant??0);return[c?.nom,c?.telephone,d.produit,d.motif,montant(d.montant),montant(d.montantPaye||0),montant(solde),d.monnaie||"FC",solde<=0?"Payée":"En cours",dateTexte(d.dateCreation)];}));
}
function imprimerRemboursements() {
  const q=$("recherche-remboursements")?.value||"", rows=remboursements.filter(r=>operationCorrespondRecherche(r,q));
  imprimerTableauRubrique("Historique des remboursements",["Client","Téléphone","Produit / crédit","Montant reçu","Monnaie","Date"],rows.map(r=>{const c=clients.find(x=>x.id===r.clientId);return[c?.nom,c?.telephone,r.produit,montant(r.montant),r.monnaie||"FC",dateTexte(r.dateCreation)];}));
}
function imprimerDemandesAbonnement() {
  imprimerTableauRubrique("Demandes d'abonnement",["Durée","Montant","Opérateur","Référence","Statut","Date"],demandes.map(d=>[d.duree+" jours",montant(d.montant)+" FC",d.operateur,d.reference,d.status||"en_attente",dateTexte(d.dateCreation)]));
}
function imprimerTableauBord() {
  imprimerTableauRubrique("Résumé du commerce",["Indicateur","Nombre"],[["Clients",clients.length],["Dettes en cours",dettes.filter(d=>Number(d.solde??d.montant??0)>0).length],["Remboursements",remboursements.length],["Demandes d'abonnement",demandes.length]]);
}

function collectionCommerce(nom) {
  return collection(db, "commercants", uid, nom);
}

function documentCommerce(nom, id) {
  return doc(db, "commercants", uid, nom, id);
}

/* 3. COORDONNÉES DE PAIEMENT */

async function chargerCoordonneesPaiement() {
  try {
    const ref = doc(db, "parametres", "paiements");
    const resultat = await getDoc(ref);

    if (resultat.exists()) {
      const data = resultat.data();

      coordonneesPaiement = {
        beneficiaire: data.beneficiaire || coordonneesPaiement.beneficiaire,
        orange: data.orange || coordonneesPaiement.orange,
        airtel: data.airtel || coordonneesPaiement.airtel
      };
    }
  } catch (error) {
    console.error("Chargement des coordonnées :", error);
  }

  afficherCoordonneesPaiement();
}

function afficherCoordonneesPaiement() {
  const select = $("abonnement-operateur");
  if (!select) return;

  let bloc = $("coordonnees-paiement");

  if (!bloc) {
    bloc = document.createElement("div");
    bloc.id = "coordonnees-paiement";
    bloc.className = "item";
    select.insertAdjacentElement("afterend", bloc);
  }

  const operateur = select.value;
  const tarifsAbonnement = { "2": 200, "7": 700, "15": 1500, "30": 3000, "60": 6000 };
  const dureeChoisie = $("abonnement-duree")?.value || "2";
  const montantChoisi = tarifsAbonnement[dureeChoisie] || 200;

  const numero = operateur === "Orange Money"
    ? coordonneesPaiement.orange
    : operateur === "Airtel Money"
      ? coordonneesPaiement.airtel
      : "";

  const instructions = operateur === "Orange Money"
    ? "<h4>Comment payer avec Orange Money ?</h4>" +
      "<ol><li>Sur votre téléphone Orange, composez <strong>*144#</strong>.</li>" +
      "<li>Choisissez votre compte en Francs (FC).</li>" +
      "<li>Choisissez <strong>Je transfère l'argent (1)</strong>, puis <strong>Transfert national (1)</strong>.</li>" +
      "<li>Saisissez le numéro ci-dessus, vérifiez le nom du bénéficiaire et le montant, puis confirmez avec votre code secret.</li></ol>" +
      "<p><strong>Autre possibilité :</strong> rendez-vous auprès d'un agent Orange Money, demandez un dépôt sur le numéro indiqué, remettez le montant et attendez le SMS de confirmation.</p>"
    : "<h4>Comment payer avec Airtel Money ?</h4>" +
      "<ol><li>Sur votre téléphone Airtel, composez <strong>*501#</strong>.</li>" +
      "<li>Choisissez la monnaie <strong>FC/CDF</strong>, puis l'option d'envoi/transfert d'argent.</li>" +
      "<li>Saisissez le numéro ci-dessus et le montant de votre abonnement.</li>" +
      "<li>Vérifiez le nom du bénéficiaire et le montant, puis confirmez avec votre code secret.</li></ol>" +
      "<p><strong>Autre possibilité :</strong> rendez-vous auprès d'un agent ou dans un shop Airtel Money et demandez-lui d'effectuer un transfert vers le numéro indiqué. Vérifiez le bénéficiaire et attendez le SMS de confirmation.</p>";

  bloc.innerHTML = numero
    ? "<div style='background:#eef7ff;border:1px solid #b8d8f5;border-radius:10px;padding:14px'>" +
      "<h3>Avant d'envoyer votre demande : effectuez d'abord le paiement</h3>" +
      "<p>Envoyez exactement <strong>" + montant(montantChoisi) + " FC</strong> pour la formule de <strong>" + dureeChoisie + " jours</strong>.</p>" +
      "<p><strong>Bénéficiaire : " + escapeHTML(coordonneesPaiement.beneficiaire) + "</strong></p>" +
      "<p style='font-size:20px'><strong>" + escapeHTML(operateur) + " : " + escapeHTML(numero) + "</strong></p>" +
      instructions +
      "<p><strong>Important :</strong> vérifiez le nom affiché avant de confirmer. Ne communiquez jamais votre code secret. Après le paiement, gardez le SMS reçu et recopiez son numéro/référence de transaction dans le formulaire ci-dessous. La demande sera activée après vérification par l'administrateur.</p>" +
      "</div>"
    : "<p>Choisissez un opérateur pour afficher le numéro et les instructions de paiement.</p>";
}

$("abonnement-operateur")?.addEventListener("change", afficherCoordonneesPaiement);
$("abonnement-duree")?.addEventListener("change", afficherCoordonneesPaiement);

/* 4. IDENTIFIANT ET CONNEXION COMMERÇANT */

const DOMAINE_CONNEXION = "login.gestioncreditpro.app";
let modeAuth = "login";

function emailTechnique(identifiant) {
  return identifiant.toLowerCase().replace("-", "") +
    "@" + DOMAINE_CONNEXION;
}

function nouvelIdentifiant() {
  const nombre = Math.floor(100000 + Math.random() * 900000);
  return "GCP-" + nombre;
}

function afficherLienRecuperation() {
  const formulaire = $("form-auth");
  if (!formulaire) return;

  let lien = $("lien-recuperation");

  if (!lien) {
    lien = document.createElement("p");
    lien.id = "lien-recuperation";
    lien.style.textAlign = "center";
    lien.style.marginTop = "15px";
    formulaire.insertAdjacentElement("afterend", lien);
  }

  const texte = encodeURIComponent(
    "Bonjour, je suis commerçant sur GESTION CRÉDIT PRO. " +
    "J'ai oublié mon identifiant ou mon code PIN. " +
    "Pouvez-vous m'aider à retrouver mon compte après vérification ?"
  );

  lien.innerHTML =
    '<a href="https://wa.me/243816419442?text=' + texte +
    '" target="_blank" rel="noopener noreferrer">' +
    "Identifiant ou PIN oublié ? Contacter l'assistance WhatsApp" +
    "</a>";
}

function afficherAuth(mode = "login", texte = "", erreur = false) {
  modeAuth = mode;

  $("auth-title").textContent = mode === "create"
    ? "Créer votre compte commerçant"
    : "Se connecter";

  $("auth-confirm-zone").hidden = mode !== "create";

  $("auth-pin").value = "";
  $("auth-pin-confirm").value = "";

  if (mode === "create") {
    $("auth-identifiant").value = "";
  }

  $("btn-auth-submit").textContent = mode === "create"
    ? "Créer mon compte"
    : "Me connecter";

  message("auth-message", texte, erreur);
  afficherLienRecuperation();
  afficherVue("view-auth");
}

function messageErreurAuth(error) {
  console.error(error);

  const code = error?.code || "";

  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "Identifiant ou code PIN incorrect.";
  }

  if (
    code === "auth/email-already-in-use" ||
    code === "auth/credential-already-in-use"
  ) {
    return "Cet identifiant est déjà utilisé. Réessayez.";
  }

  if (code === "auth/weak-password") {
    return "Le code PIN doit contenir au moins 6 caractères.";
  }

  if (code === "auth/too-many-requests") {
    return "Trop de tentatives. Patientez un moment.";
  }

  if (code === "auth/network-request-failed") {
    return "Connexion Internet faible. Réessayez lorsque le réseau sera stable.";
  }

  return "Connexion impossible. Vérifiez Internet puis réessayez. (" +
    code + ")";
}

async function creerCompteCommercant(event) {
  event.preventDefault();

  const pin = $("auth-pin").value.trim();
  const confirmation = $("auth-pin-confirm").value.trim();

  if (!/^\d{6}$/.test(pin)) {
    message(
      "auth-message",
      "Le code PIN doit contenir exactement 6 chiffres.",
      true
    );
    return;
  }

  if (pin !== confirmation) {
    message(
      "auth-message",
      "Les deux codes PIN ne correspondent pas.",
      true
    );
    return;
  }

  $("btn-auth-submit").disabled = true;
  message("auth-message", "Préparation de votre identifiant...");

  try {
    // Un compte commerçant doit être créé directement avec identifiant + PIN.
    // Aucun compte anonyme ou session temporaire ne peut être converti en commerce.
    const ancienCompteAnonyme = null;

    let compteCree = false;

    // Le compte Firebase n'est PAS créé à ce stade.
    // L'identifiant et le PIN sont d'abord présentés trois fois.
    while (!compteCree) {
      const identifiant = nouvelIdentifiant();

      const premierMessage =
        "PREMIER RAPPEL — NOTE ET CONSERVE TES ACCÈS\n\n" +
        "Ton identifiant : " + identifiant + "\n" +
        "Ton mot de passe (PIN) : " + pin + "\n\n" +
        "Écris immédiatement ces deux informations dans un cahier " +
        "ou enregistre-les dans ton téléphone, dans un endroit sûr. " +
        "Ne partage jamais ton PIN avec quelqu'un.";

      const deuxiemeMessage =
        "DEUXIÈME RAPPEL — VÉRIFIE TON ENREGISTREMENT\n\n" +
        "Ton identifiant : " + identifiant + "\n" +
        "Ton mot de passe (PIN) : " + pin + "\n\n" +
        "As-tu bien enregistré ces deux informations dans ton cahier " +
        "ou dans ton téléphone ? Vérifie-les avant de continuer.";

      const troisiemeMessage =
        "TROISIÈME ET DERNIER RAPPEL\n\n" +
        "Ton identifiant : " + identifiant + "\n" +
        "Ton mot de passe (PIN) : " + pin + "\n\n" +
        "Ces deux informations te serviront chaque fois que tu voudras " +
        "te connecter à GESTION CRÉDIT PRO. Assure-toi de les avoir " +
        "conservées.\n\n" +
        "Après avoir cliqué sur OK, ton compte sera créé.";

      alert(premierMessage);
      alert(deuxiemeMessage);
      alert(troisiemeMessage);

      // La création réelle ne commence qu'après le troisième OK.
      message("auth-message", "Enregistrement sécurisé de votre compte en cours...");

      const email = emailTechnique(identifiant);

      try {
        let resultat;

        resultat = await createUserWithEmailAndPassword(auth, email, pin);

        uid = resultat.user.uid;
        identifiantCompte = identifiant;
        compteCree = true;

      } catch (error) {
        if (
          error.code === "auth/email-already-in-use" ||
          error.code === "auth/credential-already-in-use"
        ) {
          if (ancienCompteAnonyme) throw error;

          // Collision très rare : présenter un nouvel identifiant
          // et refaire les trois confirmations avant toute création.
          alert(
            "Cet identifiant est déjà utilisé. Nous allons en proposer un autre. " +
            "Enregistre bien le nouvel identifiant et ton PIN."
          );
          continue;
        }

        throw error;
      }
    }

    await ouvrirCommerce(identifiantCompte);

  } catch (error) {
    message("auth-message", messageErreurAuth(error), true);

  } finally {
    $("btn-auth-submit").disabled = false;
  }
}

async function connecterCompteCommercant(event) {
  event.preventDefault();

  const identifiant = $("auth-identifiant").value.trim().toUpperCase();
  const pin = $("auth-pin").value.trim();

  if (!/^GCP-\d{6}$/.test(identifiant)) {
    message(
      "auth-message",
      "Entrez un identifiant au format GCP-123456.",
      true
    );
    return;
  }

  if (!/^\d{6}$/.test(pin)) {
    message(
      "auth-message",
      "Le PIN doit contenir exactement 6 chiffres.",
      true
    );
    return;
  }

  $("btn-auth-submit").disabled = true;
  message("auth-message", "Connexion en cours...");

  try {
    const resultat = await signInWithEmailAndPassword(
      auth,
      emailTechnique(identifiant),
      pin
    );

    uid = resultat.user.uid;
    identifiantCompte = identifiant;

    await ouvrirCommerce(identifiant);

  } catch (error) {
    message("auth-message", messageErreurAuth(error), true);

  } finally {
    $("btn-auth-submit").disabled = false;
  }
}

async function traiterFormulaireAuth(event) {
  if (modeAuth === "create") {
    await creerCompteCommercant(event);
  } else {
    await connecterCompteCommercant(event);
  }
}

async function deconnecterCommerce() {
  if (!confirm("Voulez-vous vraiment vous déconnecter ?")) return;

  try {
    await signOut(auth);

    uid = null;
    commerce = null;
    identifiantCompte = "";
    clients = [];
    dettes = [];
    remboursements = [];
    demandes = [];
    abonnementBloque = false;

    $("form-auth").reset();
    afficherAuth("login", "Vous êtes déconnecté.");

  } catch (error) {
    alert("Déconnexion impossible : " + error.message);
  }
}

/* 4 bis. DÉCONNEXION AUTOMATIQUE APRÈS INACTIVITÉ */
const DELAI_INACTIVITE_MS = 3 * 60 * 1000;
let derniereActiviteCommercant = Date.now();
let surveillanceInactiviteInstallee = false;
let deconnexionInactiviteEnCours = false;

function enregistrerActiviteCommercant() {
  if (!auth.currentUser || auth.currentUser.isAnonymous || !commerce || !uid) return;
  derniereActiviteCommercant = Date.now();
}

async function fermerSessionApresInactivite() {
  if (deconnexionInactiviteEnCours) return;
  deconnexionInactiviteEnCours = true;

  try {
    // Fermer réellement la session Firebase : la prochaine ouverture exigera le PIN.
    await signOut(auth);
    uid = null;
    commerce = null;
    identifiantCompte = "";
    clients = [];
    dettes = [];
    remboursements = [];
    demandes = [];
    abonnementBloque = false;
    document.querySelectorAll("[id^='panel-']").forEach(panel => {
      panel.hidden = true;
    });
    afficherAuth("login", "Session fermée automatiquement après 3 minutes d'inactivité. Reconnectez-vous avec votre identifiant et votre PIN.");
  } catch (error) {
    console.error("Déconnexion automatique impossible :", error);
    alert("La fermeture automatique a échoué. Veuillez vous déconnecter manuellement.");
  } finally {
    deconnexionInactiviteEnCours = false;
  }
}

function installerSurveillanceInactivite() {
  if (surveillanceInactiviteInstallee) return;
  surveillanceInactiviteInstallee = true;

  ["pointerdown", "keydown", "touchstart", "click", "scroll"].forEach(type => {
    document.addEventListener(type, enregistrerActiviteCommercant, { passive: true });
  });

  // Quand l'utilisateur revient dans l'application, vérifier aussi le temps passé en arrière-plan.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    verifierInactiviteCommercant();
  });

  window.addEventListener("focus", verifierInactiviteCommercant);

  window.setInterval(verifierInactiviteCommercant, 5000);
}

function verifierInactiviteCommercant() {
  if (!auth.currentUser || auth.currentUser.isAnonymous || !commerce || !uid) return;
  if (Date.now() - derniereActiviteCommercant >= DELAI_INACTIVITE_MS) {
    fermerSessionApresInactivite();
  }
}

/* 5. VÉRIFICATION AUTOMATIQUE DE L'ABONNEMENT */

function dateFinAbonnement() {
  if (!commerce) return null;

  // Les abonnements validés utilisent l'heure officielle de Firebase
  // et la durée achetée. Les anciens champs restent lus pour compatibilité.
  if (
    commerce.statut === "actif" &&
    commerce.debutAbonnementTimestamp &&
    Number.isInteger(Number(commerce.dureeAbonnementJours)) &&
    Number(commerce.dureeAbonnementJours) > 0
  ) {
    const debut = typeof commerce.debutAbonnementTimestamp.toDate === "function"
      ? commerce.debutAbonnementTimestamp.toDate()
      : new Date(commerce.debutAbonnementTimestamp);
    if (!Number.isNaN(debut.getTime())) {
      return new Date(
        debut.getTime() + Number(commerce.dureeAbonnementJours) * 24 * 60 * 60 * 1000
      );
    }
  }

  let valeur = null;
  if (commerce.statut === "actif") {
    valeur = commerce.finAbonnementTimestamp || commerce.finAbonnement;
  } else if (commerce.statut === "essai") {
    valeur = commerce.finEssaiTimestamp || commerce.finEssai;
  } else {
    valeur = commerce.finAbonnementTimestamp || commerce.finAbonnement ||
      commerce.finEssaiTimestamp || commerce.finEssai;
  }

  // Pour l'essai, dateCreation est horodatée par Firebase.
  if (!valeur && commerce.statut === "essai" && commerce.dateCreation) {
    const creation = typeof commerce.dateCreation.toDate === "function"
      ? commerce.dateCreation.toDate()
      : new Date(commerce.dateCreation);
    if (!Number.isNaN(creation.getTime())) {
      return new Date(creation.getTime() + 3 * 24 * 60 * 60 * 1000);
    }
  }

  if (!valeur) return null;
  const date = typeof valeur.toDate === "function" ? valeur.toDate() : new Date(valeur);
  return Number.isNaN(date.getTime()) ? null : date;
}

function abonnementDoitEtreBloque() {
  if (!commerce) return false;

  if (
    commerce.statut === "suspendu" ||
    commerce.statut === "expire"
  ) {
    return true;
  }

  if (
    commerce.statut === "actif" ||
    commerce.statut === "essai"
  ) {
    const fin = dateFinAbonnement();
    return !fin || Date.now() >= fin.getTime();
  }

  return true;
}

function bloquerAccesAbonnement() {
  abonnementBloque = true;

  const fin = dateFinAbonnement();

  let texte = "Votre abonnement est arrivé à expiration.";

  if (commerce?.statut === "essai") {
    texte = "Votre période d'essai gratuit de 3 jours est terminée.";
  }

  if (commerce?.statut === "suspendu") {
    texte = "Votre abonnement a été suspendu ou annulé par l'administration.";
  }

  document.querySelectorAll("nav button[data-view]").forEach(button => {
    button.hidden = button.dataset.view !== "abonnement";
  });

  afficherVue("view-app");

  const panneau = $("panel-abonnement");

  if (panneau) {
    let avis = $("avis-abonnement-bloque");

    if (!avis) {
      avis = document.createElement("div");
      avis.id = "avis-abonnement-bloque";
      avis.className = "item";
      avis.style.border = "2px solid #c62828";
      avis.style.background = "#fff3f3";

      panneau.insertBefore(avis, panneau.firstChild);
    }

    avis.innerHTML =
      "<strong style='color:#c62828'>ACCÈS BLOQUÉ</strong>" +
      "<p>" + escapeHTML(texte) + "</p>" +
      (fin
        ? "<p>Date de fin : " + escapeHTML(dateTexte(fin)) + "</p>"
        : "") +
      "<p>Pour continuer à utiliser GESTION CRÉDIT PRO, choisissez une durée et envoyez une demande de renouvellement ci-dessous. Vos données sont conservées.</p>";
  }

  ouvrirPage("abonnement");
}

async function verifierExpirationEnCours() {
  if (!commerce) return;

  const fin = dateFinAbonnement();
  const doitResynchroniser = abonnementBloque || !fin || Date.now() >= fin.getTime();
  if (!doitResynchroniser) return;

  abonnementBloque = false;
  try {
    await synchroniserFileAbonnements();
  } catch (error) {
    console.warn("Vérification de la file des abonnements impossible :", error);
  }

  if (abonnementDoitEtreBloque()) {
    bloquerAccesAbonnement();
    return;
  }

  if (abonnementBloque === false) {
    document.querySelectorAll("nav button[data-view]").forEach(button => {
      button.hidden = false;
    });
    actualiserAbonnement();
    if (auth.currentUser && commerce) {
      try { await chargerDonnees(); } catch (error) {
        console.warn("Actualisation des données après renouvellement :", error);
      }
    }
  }
}

function actualiserAbonnement() {
  if (!commerce) return;

  const fin = dateFinAbonnement();
  let texte = "Abonnement non actif";

  if (commerce.statut === "actif" && fin) {
    const reste = Math.max(
      0,
      Math.ceil((fin.getTime() - Date.now()) / 86400000)
    );

    texte = reste > 0
      ? `Abonnement actif : ${reste} jour(s) restant(s)`
      : "Abonnement expiré";

  } else if (commerce.statut === "essai" && fin) {
    const reste = Math.max(
      0,
      Math.ceil((fin.getTime() - Date.now()) / 86400000)
    );

    texte = reste > 0
      ? `Essai gratuit : ${reste} jour(s) restant(s)`
      : "Période d'essai terminée";

  } else if (commerce.statut === "suspendu") {
    texte = "Abonnement suspendu";
  }

  if ($("top-abonnement")) {
    $("top-abonnement").textContent = texte;
  }
}

/* 6. OUVERTURE ET CRÉATION DU COMMERCE */

async function ouvrirCommerce(identifiant = identifiantCompte) {
  try {
    const utilisateur = auth.currentUser;

    if (
      !utilisateur ||
      utilisateur.isAnonymous ||
      !utilisateur.providerData?.some(fournisseur => fournisseur.providerId === "password") ||
      !utilisateur.email?.endsWith("@" + DOMAINE_CONNEXION) ||
      !/^GCP-\d{6}$/.test(identifiant || identifiantCompte)
    ) {
      commerce = null;
      uid = null;
      afficherAuth("login", "Accès refusé : créez d'abord un compte commerçant ou connectez-vous avec votre identifiant et votre PIN.", true);
      return;
    }

    uid = utilisateur.uid;

    const reference = doc(db, "commercants", uid);
    const resultat = await getDoc(reference);

    if (!resultat.exists()) {
      $("form-setup").reset();
      afficherVue("view-setup");
      return;
    }

    commerce = resultat.data();
    await synchroniserFileAbonnements();

    // Enregistrer l'identifiant GCP dans la fiche du commerce.
    if (identifiant && commerce.identifiant !== identifiant) {
      await updateDoc(reference, {
        identifiant: identifiant
      });

      commerce.identifiant = identifiant;
    }

    // Enregistrer la dernière activité.
    try {
      await updateDoc(reference, {
        derniereActivite: serverTimestamp()
      });

      commerce.derniereActivite = new Date();

    } catch (erreurActivite) {
      console.warn(
        "Dernière activité non enregistrée :",
        erreurActivite
      );
    }

    $("top-nom").textContent = commerce.nom || "Mon commerce";
    derniereActiviteCommercant = Date.now();

    abonnementBloque = false;

    if (abonnementDoitEtreBloque()) {
      afficherVue("view-app");
      bloquerAccesAbonnement();

      await chargerCoordonneesPaiement();
      await chargerDemandes();

      return;
    }

    document.querySelectorAll("nav button[data-view]").forEach(button => {
      button.hidden = false;
    });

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

  const utilisateur = auth.currentUser;

  if (
    !utilisateur ||
    utilisateur.isAnonymous ||
    utilisateur.uid !== uid ||
    !utilisateur.providerData?.some(fournisseur => fournisseur.providerId === "password") ||
    !utilisateur.email?.endsWith("@" + DOMAINE_CONNEXION) ||
    !/^GCP-\d{6}$/.test(identifiantCompte)
  ) {
    alert("Création refusée : vous devez d'abord créer un compte commerçant ou vous connecter avec votre identifiant et votre PIN.");
    afficherAuth("login", "Connexion obligatoire avant toute création de commerce.", true);
    return;
  }

  uid = utilisateur.uid;

  const nom = $("nom").value.trim();
  const telephone = $("telephone").value.trim();

  if (!nom || !telephone) {
    alert("Veuillez renseigner le nom et le téléphone.");
    return;
  }

  try {
    abonnementBloque = false;

    // Firebase attribue l'heure officielle du serveur à dateCreation.
    // Aucun calcul de date locale n'intervient dans la création du commerce.
    await setDoc(doc(db, "commercants", uid), {
      uid,
      identifiant: identifiantCompte || "",
      nom,
      telephone,
      identifiantsRappeles: true,
      nombreRappelsIdentifiants: 3,
      dateRappelIdentifiants: serverTimestamp(),
      dateCreation: serverTimestamp(),
      statut: "essai",
      derniereActivite: serverTimestamp()
    });

    // Relire le document pour récupérer l'horodatage réel attribué par Firebase.
    const commerceCree = await getDoc(doc(db, "commercants", uid));
    if (!commerceCree.exists()) {
      throw new Error("Le commerce a été créé mais sa confirmation est introuvable.");
    }
    commerce = commerceCree.data();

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

/* 7. DEMANDES ET RENOUVELLEMENTS */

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

  if (!tarifs[duree]) {
    alert("Veuillez choisir une durée d'abonnement valide.");
    return;
  }

  if (
    operateur !== "Orange Money" &&
    operateur !== "Airtel Money"
  ) {
    alert("Veuillez choisir un opérateur de paiement.");
    return;
  }

  try {
    await chargerCoordonneesPaiement();

    const numeroPaiement = operateur === "Orange Money"
      ? coordonneesPaiement.orange
      : coordonneesPaiement.airtel;

    await addDoc(collectionCommerce("demandesAbonnement"), {
      duree,
      montant: tarifs[duree],
      operateur,
      numeroPaiement,
      beneficiairePaiement: coordonneesPaiement.beneficiaire,
      reference,
      preuve,
      status: "en_attente",
      dateCreation: serverTimestamp()
    });

    $("form-abonnement").reset();
    afficherCoordonneesPaiement();

    alert(
      "Votre demande a été envoyée. Elle attend la validation de l'administrateur."
    );

    await chargerDemandes();

  } catch (error) {
    console.error(error);
    alert("Erreur lors de l'envoi : " + error.message);
  }
}

function dateDepuis(value) {
  if (!value) return null;
  const d = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function synchroniserFileAbonnements() {
  if (!uid || !commerce || commerce.statut === "suspendu") return;
  const snap = await getDocs(collectionCommerce("demandesAbonnement"));
  const maintenant = Date.now();
  const approuves = snap.docs.map(x => ({ id: x.id, ...x.data() }))
    .filter(x => x.status === "approuve" && dateDepuis(x.dateActivationPrevue) && dateDepuis(x.dateExpirationPrevue))
    .sort((a, b) => dateDepuis(a.dateActivationPrevue) - dateDepuis(b.dateActivationPrevue));

  const actif = approuves.find(x =>
    maintenant >= dateDepuis(x.dateActivationPrevue).getTime() &&
    maintenant < dateDepuis(x.dateExpirationPrevue).getTime()
  );

  if (actif) {
    const debut = dateDepuis(actif.dateActivationPrevue);
    const fin = dateDepuis(actif.dateExpirationPrevue);
    commerce = {
      ...commerce,
      statut: "actif",
      demandeAbonnementActiveId: actif.id,
      debutAbonnementTimestamp: debut,
      finAbonnementTimestamp: fin,
      dureeAbonnementJours: Number(actif.duree)
    };
    // Le règlement Firestore autorise cette synchronisation uniquement
    // si l'identifiant désigne une demande approuvée dont la période est en cours.
    try {
      await updateDoc(doc(db, "commercants", uid), {
        statut: "actif",
        demandeAbonnementActiveId: actif.id,
        debutAbonnementTimestamp: debut,
        finAbonnementTimestamp: fin,
        dureeAbonnementJours: Number(actif.duree)
      });
    } catch (e) {
      console.warn("Synchronisation du renouvellement à appliquer avec les règles Firestore mises à jour :", e);
    }
    return;
  }

  // Compatibilité : conserver un ancien abonnement actif déjà enregistré
  // avant la mise en place de la file cumulative.
  const ancienneFin = dateDepuis(commerce.finAbonnementTimestamp) ||
    (() => {
      const debut = dateDepuis(commerce.debutAbonnementTimestamp);
      const jours = Number(commerce.dureeAbonnementJours || 0);
      return debut && jours > 0 ? new Date(debut.getTime() + jours * 86400000) : null;
    })();
  if (commerce.statut === "actif" && ancienneFin && maintenant < ancienneFin.getTime()) {
    return;
  }

  const creation = dateDepuis(commerce.dateCreation);
  const finEssai = creation ? new Date(creation.getTime() + 3 * 86400000) : null;
  if (finEssai && maintenant < finEssai.getTime()) {
    commerce.statut = "essai";
    commerce.finEssaiTimestamp = finEssai;
    return;
  }

  commerce.statut = "expire";
}


function actualiserResumeAbonnements() {
  const zone = $("top-abonnements-liste");
  if (!zone || !commerce) return;

  const maintenant = Date.now();
  const delaiHistorique = 4 * 86400000;
  const lignes = [];
  const finEssai = dateFinAbonnement();

  if (commerce.statut === "essai" && finEssai && maintenant < finEssai.getTime()) {
    const jours = Math.max(0, Math.ceil((finEssai.getTime() - maintenant) / 86400000));
    lignes.push({ texte: "Essai gratuit : " + jours + " jour(s) restant(s)", couleur: "#16803c" });
  }

  demandes
    .map(d => {
      const debut = dateDepuis(d.dateActivationPrevue);
      const fin = dateDepuis(d.dateExpirationPrevue);
      const refus = dateDepuis(d.dateRefus);
      const annulation = dateDepuis(d.dateAnnulation || d.dateValidation);
      const estApprouve = d.status === "approuve";
      const estActif = estApprouve && debut && fin &&
        maintenant >= debut.getTime() && maintenant < fin.getTime();
      const estProgramme = estApprouve && fin && maintenant < fin.getTime() &&
        debut && maintenant < debut.getTime();
      const estExpire = estApprouve && fin && maintenant >= fin.getTime();
      const dateFinAffichage = estExpire ? fin :
        d.status === "refuse" ? (refus || dateDepuis(d.dateCreation)) :
        d.status === "annule" ? (annulation || dateDepuis(d.dateCreation)) : null;
      const estHistoriqueRecent = dateFinAffichage &&
        maintenant - dateFinAffichage.getTime() <= delaiHistorique;
      return { d, debut, fin, estActif, estProgramme, estExpire, dateFinAffichage, estHistoriqueRecent };
    })
    .filter(x =>
      x.d.status === "en_attente" ||
      x.estActif ||
      x.estProgramme ||
      (x.estExpire && x.estHistoriqueRecent) ||
      ((x.d.status === "refuse" || x.d.status === "annule") && x.estHistoriqueRecent)
    )
    .sort((a,b) => dateValeur(a.debut || a.d.dateCreation) - dateValeur(b.debut || b.d.dateCreation))
    .forEach(x => {
      const d = x.d;
      let statut = "En attente de validation";
      let couleur = "#9a6500";

      if (x.estActif) {
        statut = "Actif";
        couleur = "#16803c";
      } else if (x.estProgramme) {
        statut = "Validé — activation après l'abonnement actuel";
        couleur = "#16803c";
      } else if (x.estExpire) {
        statut = "Expiré";
        couleur = "#c62828";
      } else if (d.status === "refuse") {
        statut = "Refusé";
        couleur = "#c62828";
      } else if (d.status === "annule") {
        statut = "Annulé";
        couleur = "#c62828";
      }

      const periode = x.debut && x.fin
        ? " · " + x.debut.toLocaleDateString("fr-FR") + " au " + x.fin.toLocaleDateString("fr-FR")
        : "";
      lignes.push({
        texte: "Abonnement " + Number(d.duree || 0) + " j : " + statut + periode,
        couleur
      });
    });

  zone.innerHTML = lignes.length
    ? lignes.map(x => '<div class="top-abonnement-ligne" style="color:' + x.couleur + '">' + escapeHTML(x.texte) + '</div>').join("")
    : '<div class="top-abonnement-ligne">Aucun abonnement actif ou en attente</div>';
}

async function chargerDemandes() {
  const resultat = await getDocs(
    collectionCommerce("demandesAbonnement")
  );

  demandes = resultat.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));

  demandes.sort((a, b) =>
    dateValeur(b.dateCreation) - dateValeur(a.dateCreation)
  );

  const demandesVisibles = demandes.filter(d => {
    if (d.status !== "refuse") return true;
    const dateRefus = dateDepuis(d.dateRefus);
    return !dateRefus || Date.now() - dateRefus.getTime() <= 7 * 86400000;
  }).sort((a, b) => {
    const rang = d => d.status === "approuve" ? 0 : d.status === "en_attente" ? 1 : 2;
    if (rang(a) !== rang(b)) return rang(a) - rang(b);
    if (a.status === "approuve" && b.status === "approuve") {
      return dateValeur(a.dateActivationPrevue) - dateValeur(b.dateActivationPrevue);
    }
    return dateValeur(a.dateCreation) - dateValeur(b.dateCreation);
  });

  actualiserResumeAbonnements();

  $("mes-demandes").innerHTML = demandesVisibles.length
    ? demandesVisibles.map(d => {
        const statut = d.status || "en_attente";
        const actif = statut === "approuve" && dateDepuis(d.dateActivationPrevue) &&
          Date.now() >= dateDepuis(d.dateActivationPrevue).getTime() &&
          dateDepuis(d.dateExpirationPrevue) && Date.now() < dateDepuis(d.dateExpirationPrevue).getTime();
        const couleur = (statut === "refuse" || statut === "annule") ? "#c62828" : statut === "en_attente" ? "#b7791f" : "#16803c";
        const libelle = statut === "en_attente" ? "En attente de validation" :
          statut === "refuse" ? "Rejeté" :
          statut === "annule" ? "Annulé par l'administrateur" :
          actif ? "Actif" : "Validé — en attente de son tour";
        return `<details class="fiche-ligne" style="border-left:4px solid ${couleur}">
          <summary class="ligne-resume"><strong>${d.duree} jours — ${montant(d.montant)} FC</strong><span style="color:${couleur};font-weight:bold">${libelle}</span><small>Toucher pour voir le détail ▾</small></summary>
          <div class="fiche-details"><p><strong>Opérateur :</strong> ${escapeHTML(d.operateur)}</p><p><strong>Référence :</strong> ${escapeHTML(d.reference)}</p><p><strong>Statut :</strong> ${escapeHTML(libelle)}</p>
          ${d.dateActivationPrevue ? `<p>Activation prévue : ${escapeHTML(dateTexte(d.dateActivationPrevue))}</p>` : ""}
          ${d.dateExpirationPrevue ? `<p>Expiration prévue : ${escapeHTML(dateTexte(d.dateExpirationPrevue))}</p>` : ""}
          <small>Demande : ${escapeHTML(dateTexte(d.dateCreation))}</small></div>
        </details>`;
      }).join("")
    : "<p>Aucune demande d'abonnement à afficher.</p>";
}

/* 8. NAVIGATION */

function ouvrirPage(cible) {
  // Verrou de sécurité : aucune rubrique commerçant sans compte Firebase
  // authentifié (non anonyme) et commerce effectivement chargé.
  const utilisateur = auth.currentUser;
  if (!utilisateur || utilisateur.isAnonymous || utilisateur.uid !== uid || !commerce) {
    document.querySelectorAll("[id^='panel-']").forEach(panel => {
      panel.hidden = true;
    });
    afficherAuth("login", "Connectez-vous ou créez votre compte pour accéder à votre commerce.", true);
    return;
  }

  if (abonnementBloque && cible !== "abonnement") {
    cible = "abonnement";
  }

  document.querySelectorAll("[id^='panel-']").forEach(panel => {
    panel.hidden = panel.id !== `panel-${cible}`;
  });

  document.querySelectorAll("nav button[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === cible);
  });

  if (cible === "clients") afficherClients();
  if (cible === "dettes") afficherDettes();
  if (cible === "remboursements") afficherRemboursements();
  if (cible === "ventes") afficherRapportVentes();
  if (cible === "historique") afficherHistorique();

  if (cible === "abonnement") {
    chargerCoordonneesPaiement();
    chargerDemandes();
  }

  if (cible === "dashboard") actualiserTableau();
}

function chargerNavigation() {
  document.querySelectorAll("nav button[data-view]").forEach(button => {
    button.addEventListener("click", () => {
      ouvrirPage(button.dataset.view);
    });
  });
}

/* 9. CHARGEMENT DES DONNÉES */

async function chargerDonnees() {
  const utilisateur = auth.currentUser;
  if (!utilisateur || utilisateur.isAnonymous || utilisateur.uid !== uid || !commerce) {
    throw new Error("Connexion obligatoire avant de charger les données du commerce.");
  }

  try {
    const [c, d, r] = await Promise.all([
      getDocs(collectionCommerce("clients")),
      getDocs(collectionCommerce("dettes")),
      getDocs(collectionCommerce("remboursements"))
    ]);

    clients = c.docs.map(x => ({
      id: x.id,
      ...x.data()
    }));

    dettes = d.docs.map(x => ({
      id: x.id,
      ...x.data()
    }));

    remboursements = r.docs.map(x => ({
      id: x.id,
      ...x.data()
    }));

    // Les clients les plus anciens restent en haut ; chaque nouveau client s'ajoute en bas.
    clients.sort((a, b) =>
      dateValeur(a.dateCreation) - dateValeur(b.dateCreation)
    );

    dettes.sort((a, b) =>
      dateValeur(b.dateCreation) - dateValeur(a.dateCreation)
    );

    remboursements.sort((a, b) =>
      dateValeur(b.dateCreation) - dateValeur(a.dateCreation)
    );

    afficherClients();
    afficherDettes();
    afficherRemboursements();
    await initialiserVentes(uid);
    await chargerDemandes();
    afficherHistorique();
    actualiserTableau();

  } catch (error) {
    console.error(error);
    alert("Erreur de chargement des données : " + error.message);
  }
}

/* 10. GESTION DES CLIENTS */

function afficherClients() {
  const q = $("recherche-client")?.value || "";
  const nq = normaliserRecherche(q), digits = normaliserTelephone(q);
  const rows = clients.filter(c => {
    const t = normaliserRecherche([c.nom,c.telephone,c.adresse].join(" "));
    return !nq || t.includes(nq) || (digits && normaliserTelephone(c.telephone).includes(digits));
  });
  $("liste-clients").innerHTML = rows.length ? rows.map(c => `
    <details class="fiche-ligne">
      <summary class="ligne-resume"><strong>${escapeHTML(c.nom || "Client sans nom")}</strong><span>${escapeHTML(c.telephone || "Numéro non renseigné")}</span><small>Toucher pour ouvrir le dossier ▾</small></summary>
      <div class="fiche-details">
        <p><strong>Nom :</strong> ${escapeHTML(c.nom || "—")}</p>
        <p><strong>Téléphone :</strong> ${escapeHTML(c.telephone || "Non renseigné")}</p>
        <p><strong>Adresse :</strong> ${escapeHTML(c.adresse || "Non renseignée")}</p>
        <small>Enregistré le : ${escapeHTML(dateTexte(c.dateCreation))}</small>
        <button type="button" data-delete-client="${escapeHTML(c.id)}">Supprimer ce client</button>
      </div>
    </details>`).join("") : "<p>Aucun client trouvé.</p>";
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
  const dettesClient = dettes.some(d =>
    d.clientId === id && Number(d.solde) > 0
  );

  if (dettesClient) {
    alert(
      "Ce client possède encore une dette. Réglez-la avant de supprimer le client."
    );
    return;
  }

  if (!confirm("Voulez-vous vraiment supprimer ce client ?")) return;

  try {
    await deleteDoc(documentCommerce("clients", id));
    await chargerDonnees();

  } catch (error) {
    console.error(error);
    alert("Impossible de supprimer le client : " + error.message);
  }
}

/* 11. LISTE DES CLIENTS DANS LES FORMULAIRES */

function remplirSelectClients() {
  const selectDette = $("dette-client");
  const selectRemb = $("remb-client");

  if (selectDette) filtrerClientsPourDette();

  if (selectRemb) filtrerClientsPourRemboursement();
}

function filtrerClientsPourRemboursement() {
  const recherche = $("remb-recherche-client");
  const select = $("remb-client");
  const compteur = $("remb-resultats-clients");
  if (!select) return;

  const terme = (recherche?.value || "").trim();
  const normalise = normaliserRecherche(terme);
  const chiffres = normaliserTelephone(terme);

  // Ne proposer que les clients ayant encore un solde à payer.
  const resultat = terme
    ? clients.filter(client => {
        const aUneDette = dettes.some(d =>
          d.clientId === client.id &&
          Number(d.solde ?? (Number(d.montant || 0) - Number(d.montantPaye || 0))) > 0
        );
        const texte = normaliserRecherche(texteRechercheClient(client));
        const telephone = normaliserTelephone(client.telephone || "");
        return aUneDette && (texte.includes(normalise) || (chiffres && telephone.includes(chiffres)));
      }).slice(0, 50)
    : [];

  const ancienneValeur = select.value;
  select.innerHTML = '<option value="">' +
    (terme ? "Sélectionner le client correspondant..." : "Tapez un nom ou un numéro ci-dessus...") +
    '</option>' +
    resultat.map(client => {
      const details = [client.telephone, client.adresse].filter(Boolean).join(" · ");
      return '<option value="' + escapeHTML(client.id) + '">' +
        escapeHTML(client.nom || "Client sans nom") +
        (details ? " — " + escapeHTML(details) : "") +
        '</option>';
    }).join("");

  if (resultat.some(client => client.id === ancienneValeur)) {
    select.value = ancienneValeur;
  } else {
    select.value = "";
    actualiserDettesRemboursement();
  }

  if (compteur) {
    compteur.textContent = !terme
      ? "Saisissez le nom, le téléphone ou une autre information pour retrouver un client ayant une dette."
      : resultat.length
        ? resultat.length + " client(s) trouvé(s) avec une dette impayée" +
          (resultat.length === 50 ? " — précisez la recherche pour affiner." : "") + "."
        : "Aucun client avec une dette impayée ne correspond à cette recherche.";
  }
}

function filtrerClientsPourDette() {
  const recherche = $("dette-recherche-client");
  const select = $("dette-client");
  const compteur = $("dette-resultats-clients");
  if (!select) return;

  const terme = (recherche?.value || "").trim();
  const normalise = normaliserRecherche(terme);
  const chiffres = normaliserTelephone(terme);

  const resultat = terme.length
    ? clients.filter(client => {
        const texte = normaliserRecherche(texteRechercheClient(client));
        const telephone = normaliserTelephone(client.telephone || "");
        return texte.includes(normalise) || (chiffres && telephone.includes(chiffres));
      }).slice(0, 50)
    : [];

  const ancienneValeur = select.value;
  select.innerHTML = '<option value="">'+
    (terme ? "Sélectionner le client correspondant..." : "Tapez un nom ou un numéro ci-dessus...") +
    '</option>' +
    resultat.map(client => {
      const details = [client.telephone, client.adresse].filter(Boolean).join(" · ");
      return '<option value="'+escapeHTML(client.id)+'">'+
        escapeHTML(client.nom || "Client sans nom")+
        (details ? " — "+escapeHTML(details) : "")+
        '</option>';
    }).join("");

  if (resultat.some(client => client.id === ancienneValeur)) select.value = ancienneValeur;

  if (compteur) {
    compteur.textContent = !terme
      ? "Saisissez au moins une partie du nom, du téléphone ou de l'adresse du client."
      : resultat.length
        ? resultat.length+" résultat(s) affiché(s)"+(resultat.length === 50 ? " — précisez la recherche pour affiner." : "")+"."
        : "Aucun client trouvé. Vérifiez l'orthographe ou le numéro.";
  }
}

/* 12. GESTION DES DETTES */

function afficherDettes() {
  const q = $("recherche-dettes")?.value || "";
  const rows = dettes.filter(d => operationCorrespondRecherche(d,q));
  $("liste-dettes").innerHTML = rows.length ? rows.map(d => {
    const cl = clients.find(c => c.id === d.clientId), solde = Number(d.solde ?? d.montant ?? 0);
    return `<details class="fiche-ligne">
      <summary class="ligne-resume"><strong>${escapeHTML(d.produit || "Crédit")}</strong><span>${escapeHTML(cl?.nom || "Client inconnu")} · Reste : ${montant(solde)} ${escapeHTML(d.monnaie || "FC")}</span><small>Toucher pour ouvrir le dossier ▾</small></summary>
      <div class="fiche-details">
        <p><strong>Client :</strong> ${escapeHTML(cl?.nom || "Client inconnu")}</p>
        <p><strong>Téléphone :</strong> ${escapeHTML(cl?.telephone || "Non renseigné")}</p>
        <p><strong>Motif :</strong> ${escapeHTML(d.motif || "—")}</p>
        <p><strong>Montant initial :</strong> ${montant(d.montant)} ${escapeHTML(d.monnaie || "FC")}</p>
        <p><strong>Déjà payé :</strong> ${montant(d.montantPaye || 0)} ${escapeHTML(d.monnaie || "FC")}</p>
        <p><strong>Solde :</strong> ${montant(solde)} ${escapeHTML(d.monnaie || "FC")}</p>
        <p><strong>Statut :</strong> ${solde <= 0 ? "Payée" : "En cours"}</p>
        <small>${escapeHTML(dateTexte(d.dateCreation))}</small>
      </div></details>`;
  }).join("") : "<p>Aucune dette trouvée.</p>";
  remplirSelectClients();
}

async function ajouterDette(event) {
  event.preventDefault();

  const clientId = $("dette-client").value;
  const produit = $("dette-produit").value.trim();
  const motif = $("dette-motif").value.trim();
  const montantInitial = Number($("dette-montant").value);
  const monnaie = $("dette-monnaie").value;

  if (
    !clientId ||
    !produit ||
    !motif ||
    !Number.isFinite(montantInitial) ||
    montantInitial <= 0
  ) {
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

/* 13. REMBOURSEMENTS */

function dettesDuClient(clientId) {
  return dettes.filter(d =>
    d.clientId === clientId && Number(d.solde ?? (Number(d.montant || 0) - Number(d.montantPaye || 0))) > 0
  );
}

function actualiserDettesRemboursement() {
  const clientId = $("remb-client").value;
  const liste = dettesDuClient(clientId);
  const select = $("remb-dette");

  select.innerHTML =
    '<option value="">Choisir une dette</option>' +
    liste.map(d => `
      <option value="${d.id}">
        ${escapeHTML(d.produit)} — reste ${montant(d.solde ?? (Number(d.montant || 0) - Number(d.montantPaye || 0)))} ${escapeHTML(d.monnaie)}
      </option>
    `).join("");
}

function afficherDossiersPourRemboursement() {
  const zone = $("resultats-recherche-remboursement");
  if (!zone) return;

  const rechercheBrute = $("recherche-remboursements")?.value || "";
  const recherche = normaliserRecherche(rechercheBrute);
  const chiffres = normaliserTelephone(rechercheBrute);

  const resultat = clients.filter(client => {
    const dettesClient = dettes.filter(d => d.clientId === client.id);
    const texteClient = normaliserRecherche(texteRechercheClient(client));
    const correspondClient = !recherche ||
      texteClient.includes(recherche) ||
      (chiffres && normaliserTelephone(client.telephone).includes(chiffres));
    const correspondDette = dettesClient.some(d =>
      operationCorrespondRecherche(d, recherche)
    );
    return correspondClient || correspondDette;
  });

  zone.innerHTML = resultat.length
    ? resultat.map(client => {
      const dettesClient = dettes
        .filter(d => d.clientId === client.id)
        .sort((a,b) => dateValeur(b.dateCreation)-dateValeur(a.dateCreation));
      const dettesClientHtml = dettesClient.length
        ? dettesClient.map(d => {
          const initial = Number(d.montant || 0);
          const paye = Number(d.montantPaye || 0);
          const solde = Math.max(0, Number(d.solde ?? initial-paye));
          const monnaie = d.monnaie || "FC";
          const payee = solde <= 0;
          return `
            <div class="item">
              <strong>${escapeHTML(d.produit || "Crédit sans nom")}</strong>
              <p>Motif : ${escapeHTML(d.motif || "Non précisé")}</p>
              <p>Montant initial : ${montant(initial)} ${escapeHTML(monnaie)}</p>
              <p>Déjà payé : ${montant(paye)} ${escapeHTML(monnaie)}</p>
              <p>Reste à payer : <strong>${montant(solde)} ${escapeHTML(monnaie)}</strong></p>
              <p>État : <strong>${payee ? "Entièrement payé — OK" : "Paiement en cours"}</strong></p>
              <small>Enregistré le : ${escapeHTML(dateTexte(d.dateCreation))}</small>
              ${payee ? "" : `<button type="button" data-choisir-remboursement="${escapeHTML(d.id)}" data-client-remboursement="${escapeHTML(client.id)}">Encaisser un paiement sur ce crédit</button>`}
            </div>
          `;
        }).join("")
        : "<p>Aucun crédit enregistré pour ce client.</p>";

      const autresRemboursements = remboursements
        .filter(r => r.clientId === client.id)
        .sort((a,b) => dateValeur(b.dateCreation)-dateValeur(a.dateCreation));

      const paiementsHtml = autresRemboursements.length
        ? "<h4>Historique des paiements reçus</h4>" + autresRemboursements.map(r => `
          <p>+ ${montant(r.montant)} ${escapeHTML(r.monnaie || "FC")} — ${escapeHTML(r.produit || "Crédit")} — ${escapeHTML(dateTexte(r.dateCreation))}</p>
        `).join("")
        : "<p>Aucun paiement reçu pour le moment.</p>";

      return `
        <details class="item dossier-remboursement">
          <summary style="cursor:pointer">
            <strong>${escapeHTML(client.nom || "Client sans nom")}</strong>
            <p>Téléphone : <strong>${escapeHTML(client.telephone || "Non renseigné")}</strong></p>
            <p>${dettesClient.length} crédit(s) enregistré(s)</p>
            <small>Toucher pour voir les dettes et encaisser un paiement</small>
          </summary>
          <div>
            <h4>Dossier du client</h4>
            <p>Nom : ${escapeHTML(client.nom || "Non renseigné")}</p>
            <p>Numéro : ${escapeHTML(client.telephone || "Non renseigné")}</p>
            <p>Adresse : ${escapeHTML(client.adresse || "Non renseignée")}</p>
            <h4>Crédits, paiements et soldes</h4>
            ${dettesClientHtml}
            ${paiementsHtml}
          </div>
        </details>
      `;
    }).join("")
    : "<p>Aucun client ou crédit trouvé. Essayez avec un nom, un numéro, un produit ou un motif.</p>";
}

function afficherApercuRemboursement() {
  const zone = $("apercu-remboursement");
  if (!zone) return;
  const dette = dettes.find(d => d.id === $("remb-dette")?.value);
  const somme = Number($("remb-montant")?.value || 0);

  if (!dette) {
    zone.innerHTML = "<p>Choisissez un crédit pour voir le calcul du solde.</p>";
    return;
  }

  const initial = Number(dette.montant || 0);
  const dejaPaye = Number(dette.montantPaye || 0);
  const solde = Math.max(0, Number(dette.solde ?? initial-dejaPaye));
  const monnaie = dette.monnaie || "FC";
  const nouveauSolde = Math.max(0, solde - (Number.isFinite(somme) && somme > 0 ? somme : 0));

  zone.innerHTML = `
    <div class="item">
      <p>Montant initial : <strong>${montant(initial)} ${escapeHTML(monnaie)}</strong></p>
      <p>Total déjà payé : <strong>${montant(dejaPaye)} ${escapeHTML(monnaie)}</strong></p>
      <p>Solde avant paiement : <strong>${montant(solde)} ${escapeHTML(monnaie)}</strong></p>
      <p>Montant remis aujourd'hui : <strong>${montant(somme)} ${escapeHTML(monnaie)}</strong></p>
      <p>Nouveau solde après paiement : <strong>${montant(nouveauSolde)} ${escapeHTML(monnaie)}</strong></p>
      <p><strong>${nouveauSolde === 0 ? "Dette entièrement payée — elle sera marquée OK." : "Paiement partiel — le solde restera dû."}</strong></p>
    </div>
  `;
}

function afficherRemboursements() {
  afficherDossiersPourRemboursement();
  const q = $("recherche-remboursements")?.value || "";
  const rows = remboursements.filter(r => operationCorrespondRecherche(r,q));
  $("liste-remboursements").innerHTML = rows.length ? rows.map(r => {
    const cl = clients.find(c => c.id === r.clientId);
    return `<details class="fiche-ligne">
      <summary class="ligne-resume"><strong>${escapeHTML(cl?.nom || "Client inconnu")}</strong><span>${montant(r.montant)} ${escapeHTML(r.monnaie || "FC")} · ${escapeHTML(r.produit || "Crédit")}</span><small>Toucher pour voir le paiement ▾</small></summary>
      <div class="fiche-details">
        <p><strong>Téléphone :</strong> ${escapeHTML(cl?.telephone || "Non renseigné")}</p>
        <p><strong>Crédit :</strong> ${escapeHTML(r.produit || "—")}</p>
        <p><strong>Montant reçu :</strong> ${montant(r.montant)} ${escapeHTML(r.monnaie || "FC")}</p>
        <small>Enregistré le : ${escapeHTML(dateTexte(r.dateCreation))}</small>
      </div></details>`;
  }).join("") : "<p>Aucun remboursement trouvé.</p>";
  actualiserDettesRemboursement();
  afficherApercuRemboursement();
}

async function enregistrerRemboursement(event) {
  event.preventDefault();

  const clientId = $("remb-client").value;
  const detteId = $("remb-dette").value;
  const somme = Number($("remb-montant").value);

  if (
    !clientId ||
    !detteId ||
    !Number.isFinite(somme) ||
    somme <= 0
  ) {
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

      const soldeActuel = Math.max(0, Number(dette.solde ?? (Number(dette.montant || 0) - Number(dette.montantPaye || 0))));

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
    $("remb-montant").removeAttribute("max");

    await chargerDonnees();

    const detteApresPaiement = dettes.find(d => d.id === detteId);
    const soldeFinal = Number(detteApresPaiement?.solde ?? 0);
    alert(soldeFinal <= 0
      ? "Paiement enregistré. Cette dette est entièrement payée : OK."
      : "Paiement enregistré. Nouveau solde restant : " + montant(soldeFinal) + " " + (detteApresPaiement?.monnaie || ""));


  } catch (error) {
    console.error(error);
    alert("Erreur : " + error.message);
  }
}

/* 14. HISTORIQUE ET INVENTAIRES */

function obtenirPeriodeHistorique() {
  const type = $("historique-periode")?.value || "tout";
  const valeur = $("historique-date")?.value;
  const morceaux = valeur ? valeur.split("-").map(Number) : [];
  const annee = morceaux[0] || new Date().getFullYear();
  const mois = morceaux[1] || new Date().getMonth() + 1;
  const jour = morceaux[2] || new Date().getDate();
  const reference = new Date(annee, mois - 1, jour);
  let debut = 0, fin = Number.MAX_SAFE_INTEGER, libelle = "Toutes les périodes";

  if (type === "jour") {
    debut = new Date(annee, mois - 1, jour).getTime();
    fin = new Date(annee, mois - 1, jour + 1).getTime();
    libelle = "Journalier — " + new Date(debut).toLocaleDateString("fr-FR");
  } else if (type === "semaine") {
    const d = new Date(reference);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    d.setHours(0, 0, 0, 0);
    debut = d.getTime();
    const f = new Date(d); f.setDate(f.getDate() + 7); fin = f.getTime();
    libelle = "Hebdomadaire — du " + d.toLocaleDateString("fr-FR") +
      " au " + new Date(fin - 1).toLocaleDateString("fr-FR");
  } else if (type === "mois") {
    debut = new Date(annee, mois - 1, 1).getTime();
    fin = new Date(annee, mois, 1).getTime();
    libelle = "Mensuel — " + new Date(debut).toLocaleDateString("fr-FR", {month:"long",year:"numeric"});
  } else if (type === "annee") {
    debut = new Date(annee, 0, 1).getTime();
    fin = new Date(annee + 1, 0, 1).getTime();
    libelle = "Annuel — " + annee;
  }
  return {debut, fin, libelle};
}

function operationsHistorique() {
  const operations = [
    ...clients.map(c => ({
      type:"Client créé", nom:c.nom, clientNom:c.nom, clientTelephone:c.telephone,
      montant:0, monnaie:"", date:c.dateCreation, clientId:c.id, solde:null
    })),
    ...dettes.map(d => ({
      type:"Dette / vente à crédit", nom:d.produit, montant:Number(d.montant || 0),
      monnaie:d.monnaie || "FC", date:d.dateCreation, clientId:d.clientId,
      solde:Number(d.solde ?? d.montant ?? 0), motif:d.motif
    })),
    ...remboursements.map(r => ({
      type:"Remboursement", nom:r.produit, montant:Number(r.montant || 0),
      monnaie:r.monnaie || "FC", date:r.dateCreation, clientId:r.clientId,
      solde:null
    })),
    ...(obtenirVentesHistorique() || []).map(v => ({
      type:"Vente au comptant", nom:(v.produits || []).map(p=>p.nom).join(", "),
      produits:v.produits || [], clientNom:v.clientNom, clientTelephone:v.clientTelephone,
      montant:Number(v.montantTotal || 0), monnaie:v.monnaie || "FC",
      date:v.dateCreation, clientId:v.clientId, solde:null
    })),
    ...demandes.map(d => ({
      type:"Demande d'abonnement", nom:(d.duree || "") + " jours — " + (d.operateur || ""),
      clientNom:commerce?.nom || "Mon commerce", montant:Number(d.montant || 0),
      monnaie:"FC", date:d.dateCreation, solde:null,
      statut:d.status || "en_attente", reference:d.reference
    }))
  ];
  return operations.sort((a,b) => dateValeur(b.date)-dateValeur(a.date));
}

function filtrerHistorique() {
  const periode = obtenirPeriodeHistorique();
  const recherche = $("recherche-historique")?.value || "";
  return operationsHistorique().filter(o => {
    const date = dateValeur(o.date);
    return date >= periode.debut && date < periode.fin &&
      operationCorrespondRecherche(o, recherche);
  });
}


function resumeHistorique(operations) {
  const compteurs = {
    "Client créé":0,
    "Dette / vente à crédit":0,
    "Remboursement":0,
    "Vente au comptant":0,
    "Demande d'abonnement":0
  };
  const totaux = {};
  operations.forEach(o => {
    if (Object.prototype.hasOwnProperty.call(compteurs,o.type)) compteurs[o.type]++;
    if (!o.monnaie) return;
    if (!totaux[o.monnaie]) totaux[o.monnaie] = {credits:0, remboursements:0, ventes:0, abonnements:0};
    if (o.type === "Dette / vente à crédit") totaux[o.monnaie].credits += Number(o.montant || 0);
    if (o.type === "Remboursement") totaux[o.monnaie].remboursements += Number(o.montant || 0);
    if (o.type === "Vente au comptant") totaux[o.monnaie].ventes += Number(o.montant || 0);
    if (o.type === "Demande d'abonnement") totaux[o.monnaie].abonnements += Number(o.montant || 0);
  });
  return {compteurs,totaux};
}

function afficherHistorique() {
  const zone = $("liste-historique");
  if (!zone) return;
  const periode = obtenirPeriodeHistorique();
  const operations = filtrerHistorique();
  const resume = resumeHistorique(operations);
  const blocs = Object.entries(resume.compteurs).map(([type,nombre]) =>
    "<div class='item'><strong>" + escapeHTML(type) + "</strong><p>" + nombre + " opération(s)</p></div>"
  ).join("");
  const finances = Object.entries(resume.totaux).map(([monnaie,t]) =>
    "<div class='item'><strong>Totaux en " + escapeHTML(monnaie) + "</strong><p>Ventes à crédit : " + montant(t.credits) +
    " | Remboursements : " + montant(t.remboursements) +
    " | Ventes comptant : " + montant(t.ventes) +
    " | Demandes abonnement : " + montant(t.abonnements) + "</p></div>"
  ).join("");
  zone.innerHTML = "<h3>" + escapeHTML(periode.libelle) + "</h3>" +
    "<p><strong>Inventaire général :</strong> " + operations.length + " opération(s) toutes rubriques confondues.</p>" +
    "<h3>Répartition des opérations</h3>" + blocs +
    "<h3>Résumé financier par monnaie</h3>" + (finances || "<p>Aucun montant pour cette période.</p>") +
    "<h3>Détail chronologique de toutes les rubriques</h3>" +
    (operations.length ? operations.map(o => {
      const client = clients.find(c => c.id === o.clientId);
      const produits = (o.produits || []).map(p =>
        escapeHTML(p.nom || "Produit") + " × " + escapeHTML(p.quantite ?? 1) +
        " — " + montant(Number(p.sousTotal ?? (Number(p.prix || 0) * Number(p.quantite || 1))))
      ).join("<br>");
      return "<div class='item'><strong>" + escapeHTML(o.type) + " : " +
        escapeHTML(o.nom || "") + "</strong>" +
        "<p>Client : " + escapeHTML(client?.nom || o.clientNom || "Non précisé") + "</p>" +
        ((client?.telephone || o.clientTelephone) ? "<p>Téléphone : " + escapeHTML(client?.telephone || o.clientTelephone) + "</p>" : "") +
        (o.montant ? "<p>Montant : " + montant(o.montant) + " " + escapeHTML(o.monnaie || "") + "</p>" : "") +
        (produits ? "<p>Articles :<br>" + produits + "</p>" : "") +
        (o.solde === null || o.solde === undefined ? "" : "<p>Solde restant : " + montant(o.solde) + " " + escapeHTML(o.monnaie || "") + "</p>") +
        (o.motif ? "<p>Motif : " + escapeHTML(o.motif) + "</p>" : "") +
        (o.statut ? "<p>Statut : " + escapeHTML(o.statut) + "</p>" : "") +
        (o.reference ? "<p>Référence : " + escapeHTML(o.reference) + "</p>" : "") +
        "<small>" + escapeHTML(dateTexte(o.date)) + "</small></div>";
    }).join("") : "<p>Aucun enregistrement pour cette période ou cette recherche.</p>");
}

function imprimerInventaire() {
  const periode = obtenirPeriodeHistorique();
  const operations = filtrerHistorique();
  const resume = resumeHistorique(operations);
  const compteurs = Object.entries(resume.compteurs).map(([type,n]) =>
    "<tr><td>" + escapeHTML(type) + "</td><td>" + n + "</td></tr>"
  ).join("");
  const finances = Object.entries(resume.totaux).map(([monnaie,t]) =>
    "<tr><td>" + escapeHTML(monnaie) + "</td><td>" + montant(t.credits) +
    "</td><td>" + montant(t.remboursements) + "</td><td>" + montant(t.ventes) +
    "</td><td>" + montant(t.abonnements) + "</td></tr>"
  ).join("");
  const lignes = operations.map(o => {
    const client = clients.find(c => c.id === o.clientId);
    const detailProduits = (o.produits || []).map(p =>
      (p.nom || "Produit") + " × " + (p.quantite ?? 1) + " (" +
      montant(Number(p.sousTotal ?? (Number(p.prix || 0) * Number(p.quantite || 1)))) + ")"
    ).join("; ");
    const detail = [o.nom, o.motif, detailProduits].filter(Boolean).join(" — ");
    return "<tr><td>" + escapeHTML(dateTexte(o.date)) + "</td><td>" +
      escapeHTML(o.type) + "</td><td>" + escapeHTML(client?.nom || o.clientNom || "Non précisé") +
      "</td><td>" + escapeHTML(client?.telephone || o.clientTelephone || "—") +
      "</td><td>" + escapeHTML(detail) + "</td><td>" +
      (o.montant ? montant(o.montant) + " " + escapeHTML(o.monnaie || "") : "—") +
      "</td><td>" + (o.solde === null || o.solde === undefined ? "—" :
      montant(o.solde) + " " + escapeHTML(o.monnaie || "")) + "</td><td>" +
      escapeHTML(o.statut || "—") + "</td></tr>";
  }).join("");
  const fenetre = window.open("", "_blank");
  if (!fenetre) {
    alert("Autorisez les fenêtres pop-up pour imprimer l'historique.");
    return;
  }
  fenetre.document.write("<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>Inventaire général GESTION CRÉDIT PRO</title><style>body{font-family:Arial;padding:20px;color:#172b45}h1{color:#123c69}table{width:100%;border-collapse:collapse;margin:12px 0 22px}th,td{border:1px solid #bbb;padding:7px;text-align:left;font-size:11px}th{background:#edf2f7}h2,h3{margin-top:22px}@media print{body{padding:0}tr{break-inside:avoid}}</style></head><body><h1>GESTION CRÉDIT PRO</h1><h2>Inventaire général — " +
    escapeHTML(periode.libelle) + "</h2><p>Commerce : " +
    escapeHTML(commerce?.nom || "Mon commerce") + "</p><p>Imprimé le : " +
    new Date().toLocaleString("fr-FR") + "</p><p><strong>Total : " +
    operations.length + " opération(s) toutes rubriques confondues.</strong></p>" +
    "<h3>Répartition de toutes les rubriques</h3><table><thead><tr><th>Rubrique</th><th>Nombre</th></tr></thead><tbody>" +
    (compteurs || "<tr><td colspan='2'>Aucune opération</td></tr>") +
    "</tbody></table><h3>Résumé financier (monnaies séparées)</h3><table><thead><tr><th>Monnaie</th><th>Ventes à crédit</th><th>Remboursements</th><th>Ventes comptant</th><th>Abonnements</th></tr></thead><tbody>" +
    (finances || "<tr><td colspan='5'>Aucun montant</td></tr>") +
    "</tbody></table><h3>Détail chronologique</h3><table><thead><tr><th>Date</th><th>Rubrique</th><th>Client / commerce</th><th>Téléphone</th><th>Détail / produits / quantités</th><th>Montant</th><th>Solde</th><th>Statut</th></tr></thead><tbody>" +
    (lignes || "<tr><td colspan='8'>Aucun enregistrement pour cette période.</td></tr>") +
    "</tbody></table></body></html>");
  fenetre.document.close();
  fenetre.focus();
  fenetre.print();
}

/* 15. TABLEAU DE BORD */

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

/* 16. ÉVÉNEMENTS */

function connecterEvenements() {
  $("form-auth").addEventListener("submit", traiterFormulaireAuth);

  $("btn-mode-create").addEventListener("click", () => {
    afficherAuth("create");
  });

  $("btn-mode-login").addEventListener("click", () => {
    afficherAuth("login");
  });

  $("btn-lock").addEventListener("click", deconnecterCommerce);

  $("form-setup").addEventListener("submit", creerCommerce);

  $("btn-nouveau-client").addEventListener("click", () => {
    $("form-client").hidden = !$("form-client").hidden;
  });

  $("annuler-client").addEventListener("click", () => {
    $("form-client").reset();
    $("form-client").hidden = true;
  });

  $("form-client").addEventListener("submit", ajouterClient);

  $("recherche-client").addEventListener("input", afficherClients);
  $("recherche-dettes")?.addEventListener("input", afficherDettes);
  $("recherche-remboursements")?.addEventListener("input", afficherRemboursements);
  $("remb-recherche-client")?.addEventListener("input", filtrerClientsPourRemboursement);
  $("remb-client")?.addEventListener("change", actualiserDettesRemboursement);
  $("remb-montant")?.addEventListener("input", afficherApercuRemboursement);
  $("remb-dette")?.addEventListener("change", afficherApercuRemboursement);

  $("resultats-recherche-remboursement")?.addEventListener("click", event => {
    const bouton = event.target.closest("[data-choisir-remboursement]");
    if (!bouton) return;
    const clientId = bouton.dataset.clientRemboursement;
    const detteId = bouton.dataset.choisirRemboursement;
    $("remb-client").value = clientId;
    actualiserDettesRemboursement();
    $("remb-dette").value = detteId;
    const dette = dettes.find(d => d.id === detteId);
    if (dette) {
      $("remb-montant").max = String(Math.max(0, Number(dette.solde ?? dette.montant ?? 0)));
      $("remb-montant").focus();
    }
    afficherApercuRemboursement();
    $("form-remboursement").scrollIntoView({behavior:"smooth", block:"center"});
  });
  $("recherche-historique")?.addEventListener("input", afficherHistorique);
  $("btn-nouvelle-vente")?.addEventListener("click", () => { $("form-vente").hidden = !$("form-vente").hidden; });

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
  $("dette-recherche-client")?.addEventListener("input", filtrerClientsPourDette);

  $("remb-client").addEventListener(
    "change",
    actualiserDettesRemboursement
  );

  $("form-remboursement").addEventListener(
    "submit",
    enregistrerRemboursement
  );

  $("form-abonnement").addEventListener(
    "submit",
    envoyerDemandeAbonnement
  );

  const dateHistorique = $("historique-date");
  if (dateHistorique) {
    const maintenant = new Date();
    dateHistorique.value = [
      maintenant.getFullYear(),
      String(maintenant.getMonth() + 1).padStart(2, "0"),
      String(maintenant.getDate()).padStart(2, "0")
    ].join("-");
  }
  $("historique-periode")?.addEventListener("change", afficherHistorique);
  $("historique-date")?.addEventListener("change", afficherHistorique);
  $("btn-imprimer-inventaire")?.addEventListener("click", imprimerInventaire);
  $("btn-imprimer-clients")?.addEventListener("click", imprimerClients);
  $("btn-imprimer-dettes")?.addEventListener("click", imprimerDettes);
  $("btn-imprimer-remboursements")?.addEventListener("click", imprimerRemboursements);
  $("btn-imprimer-demandes")?.addEventListener("click", imprimerDemandesAbonnement);
  $("btn-imprimer-tableau")?.addEventListener("click", imprimerTableauBord);


  $("abonnement-operateur").addEventListener(
    "change",
    afficherCoordonneesPaiement
  );

  $("liste-clients").addEventListener("click", event => {
    const bouton = event.target.closest("[data-delete-client]");

    if (bouton) {
      supprimerClient(bouton.dataset.deleteClient);
    }
  });

  chargerNavigation();
}


/* Aide de compatibilité pour les navigateurs intégrés Meta */
function afficherConseilNavigateurIntegre() {
  const ua = navigator.userAgent || "";
  const facebook = /FBAN|FBAV|Instagram/i.test(ua);
  if (!facebook || document.getElementById("conseil-navigateur-integre")) return;
  const avis = document.createElement("aside");
  avis.id = "conseil-navigateur-integre";
  avis.style.cssText = "margin:10px;padding:12px;border-radius:8px;background:#fff4d6;color:#5b4300;font:14px Arial,sans-serif;line-height:1.45";
  avis.textContent = "Vous utilisez le navigateur intégré de Facebook/Instagram. L'application peut fonctionner ici avec Internet. Pour une meilleure conservation de session et l'installation, ouvrez le menu ⋮ puis choisissez « Ouvrir dans un navigateur externe » (Chrome).";
  document.body.insertBefore(avis, document.body.firstChild);
}


/* 18. INSTALLATION ET MISES À JOUR AUTOMATIQUES */

let invitationInstallation = null;
let enregistrementApplication = null;
let miseAJourDisponible = false;

function afficherAvisMiseAJour() {
  const avis = $("app-update-notice");
  if (!avis) return;
  avis.hidden = false;
}

function afficherConseilsInstallation() {
  const ua = navigator.userAgent || "";
  let texte = "Ce navigateur ne propose pas l'installation automatique. Vous pouvez continuer à utiliser l'application directement dans ce navigateur.";

  if (/iPhone|iPad|iPod/i.test(ua)) {
    texte = "Pour installer l'application sur iPhone/iPad : ouvrez le menu Partager de Safari, puis choisissez « Sur l'écran d'accueil ». Si vous utilisez un autre navigateur, ouvrez le lien dans Safari.";
  } else if (/Firefox/i.test(ua)) {
    texte = "Dans Firefox, ouvrez le menu ⋮ puis choisissez « Installer » ou « Ajouter à l'écran d'accueil » si cette option est proposée. Sinon, vous pouvez utiliser l'application directement dans Firefox.";
  } else if (/Edg/i.test(ua)) {
    texte = "Dans Edge, ouvrez le menu ⋯ puis choisissez « Applications » et « Installer ce site comme une application », si l'option est disponible.";
  } else if (/Chrome|CriOS/i.test(ua)) {
    texte = "Dans Chrome, ouvrez le menu ⋮ puis choisissez « Installer l'application » ou « Ajouter à l'écran d'accueil ».";
  } else if (/Safari/i.test(ua)) {
    texte = "Dans Safari, ouvrez le menu de partage puis choisissez « Ajouter à l'écran d'accueil », si cette option est disponible.";
  }

  alert(texte);
}

async function proposerInstallationApplication() {
  if (invitationInstallation) {
    try {
      await invitationInstallation.prompt();
      const choix = await invitationInstallation.userChoice;
      if (choix && choix.outcome === "accepted") {
        const bouton = $("btn-install-app");
        if (bouton) bouton.textContent = "Application installée";
      }
    } catch (error) {
      console.warn("Installation non terminée :", error);
      afficherConseilsInstallation();
    } finally {
      invitationInstallation = null;
    }
    return;
  }

  afficherConseilsInstallation();
}

function installerGestionPWA() {
  const boutonInstaller = $("btn-install-app");
  const boutonActualiser = $("btn-reload-update");

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    invitationInstallation = event;
    if (boutonInstaller) boutonInstaller.textContent = "Installer l'application";
  });

  window.addEventListener("appinstalled", () => {
    if (boutonInstaller) boutonInstaller.textContent = "Application installée";
    invitationInstallation = null;
  });

  boutonInstaller?.addEventListener("click", proposerInstallationApplication);
  boutonActualiser?.addEventListener("click", () => {
    window.location.reload();
  });

  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    if (boutonActualiser) boutonActualiser.hidden = true;
    return;
  }

  let premierControleurInstalle = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (premierControleurInstalle) {
      miseAJourDisponible = true;
      afficherAvisMiseAJour();
    } else {
      premierControleurInstalle = true;
    }
  });

  navigator.serviceWorker.register("./service-worker.js?v=20", {
    updateViaCache: "none"
  }).then(registration => {
    enregistrementApplication = registration;

    registration.addEventListener("updatefound", () => {
      const nouveauWorker = registration.installing;
      if (!nouveauWorker) return;

      nouveauWorker.addEventListener("statechange", () => {
        if (
          nouveauWorker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          miseAJourDisponible = true;
          afficherAvisMiseAJour();
        }
      });
    });

    if (registration.waiting && navigator.serviceWorker.controller) {
      miseAJourDisponible = true;
      afficherAvisMiseAJour();
    }

    registration.update().catch(error =>
      console.warn("Vérification de mise à jour différée :", error)
    );
  }).catch(error => {
    console.warn("Installation hors ligne indisponible dans ce navigateur :", error);
  });

  window.addEventListener("focus", () => {
    enregistrementApplication?.update().catch(() => {});
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      enregistrementApplication?.update().catch(() => {});
    }
  });

  window.setInterval(() => {
    enregistrementApplication?.update().catch(() => {});
  }, 60 * 60 * 1000);
}

/* 17. DÉMARRAGE ET RESTAURATION DE SESSION */

async function demarrerApplication() {
  try {
    // Certains navigateurs intégrés (Facebook/Instagram) bloquent parfois
    // le stockage local. On tente plusieurs persistances sans empêcher le démarrage.
    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch (localError) {
      console.warn("Persistance locale indisponible, essai session :", localError);
      try {
        await setPersistence(auth, browserSessionPersistence);
      } catch (sessionError) {
        console.warn("Persistance de session indisponible, mode mémoire :", sessionError);
        await setPersistence(auth, inMemoryPersistence);
      }
    }

    afficherConseilNavigateurIntegre();
    installerGestionPWA();
    connecterEvenements();
    installerSurveillanceInactivite();

    // Attendre que Firebase confirme l'état réel de la session.
    onAuthStateChanged(auth, async utilisateur => {
      if (!demarrageTermine) {
        demarrageTermine = true;
      }

      if (utilisateur && !utilisateur.isAnonymous) {
        uid = utilisateur.uid;

        try {
          await ouvrirCommerce(identifiantCompte);
        } catch (error) {
          console.error("Restauration de session impossible :", error);
          afficherAuth("login", "Impossible de restaurer la session. Vérifiez Internet.", true);
        }

      } else if (utilisateur && utilisateur.isAnonymous) {
        // Refuser les anciennes sessions anonymes : elles ne donnent aucun droit.
        uid = null;
        commerce = null;
        try { await signOut(auth); } catch (erreur) {
          console.warn("Fermeture de l'ancienne session anonyme impossible :", erreur);
        }
        identifiantCompte = "";
        afficherAuth("login", "Ancienne session temporaire refusée. Créez un compte commerçant ou connectez-vous avec votre identifiant et votre PIN.", true);

      } else {
        uid = null;
        commerce = null;
        identifiantCompte = "";

        afficherAuth("login", "Connectez-vous avec votre identifiant et votre PIN.");
      }
    });

    // Vérifier l'expiration toutes les 15 secondes.
    setInterval(verifierExpirationEnCours, 15000);

  } catch (error) {
    console.error(error);

    document.body.insertAdjacentHTML(
      "beforeend",
      `<p style="color:red;padding:15px">
        Démarrage impossible : ${escapeHTML(error.message)}
      </p>`
    );
  }
}

demarrerApplication();
