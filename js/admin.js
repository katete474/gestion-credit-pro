
async function nettoyerComptesSelectionnes() {
  const uids = Array.from(selectedMerchantUids);

  if (!uids.length) {
    alert("Veuillez cocher au moins un commerce dans la liste.");
    return;
  }

  const confirmation = confirm(
    "ATTENTION ! Vous allez supprimer les données Firestore de " +
    uids.length + " commerce(s).\n\n" +
    "Les clients, dettes, remboursements, demandes d'abonnement " +
    "et le document principal seront supprimés.\n\n" +
    "Cette opération est irréversible. Continuer ?"
  );

  if (!confirmation) {
    return;
  }

  deleteSelectedBtn.disabled = true;
  deleteSelectedBtn.textContent = "Nettoyage en cours...";

  let succes = 0;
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
      succes++;

    } catch (error) {
      console.error("Erreur suppression du commerce :", uid, error);
      erreurs.push(uid + " : " + expliquerErreur(error));
    }
  }

  await chargerCommercants();
  actualiserSelection();

  if (erreurs.length) {
    alert(
      succes + " commerce(s) nettoyé(s).\n\nErreurs :\n" +
      erreurs.join("\n")
    );
  } else {
    alert(
      succes + " commerce(s) nettoyé(s) avec succès.\n\n" +
      "Les données Firestore ont été supprimées.\n" +
      "Les comptes Firebase Authentication ne sont pas supprimés."
    );
  }
}
