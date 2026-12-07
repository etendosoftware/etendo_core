/*
 * New UI adaptation of the client logic of: Manage Variants.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The function keeps the name the
 * Application Dictionary references for Classic, which calls it with the Classic arguments. The New UI offers
 * every member it uses, so the code is the Classic one. The rest of the Classic file belongs to the Update
 * Invariants manual process.
 *
 * Classic counterpart: ../../../../../web/js/productCharacteristicsProcess.js
 */
OB.ProductCharacteristics = OB.ProductCharacteristics || {};

//Shows a message in order to notify that number of records is too high, so
//product characteristics should be changed.
OB.ProductCharacteristics.testOnGridLoad = function (grid) {
  var nRecordsReceived = grid.getData().getLength(),
      messageBar = grid.view.messageBar;
  if (nRecordsReceived == 0) {
    messageBar.setMessage(isc.OBMessageBar.TYPE_INFO, OB.I18N.getLabel('NoVariants'));
  }
};
