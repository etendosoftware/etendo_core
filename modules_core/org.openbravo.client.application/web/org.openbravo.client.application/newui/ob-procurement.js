/*
 * New UI adaptation of the client logic of: Create Lines From Order.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The function keeps the name the
 * Application Dictionary references for Classic, which calls it with the Classic arguments (the view). The New UI
 * offers every member it uses, so the code is the Classic one.
 *
 * Classic counterpart: ../js/procurement/ob-procurement.js
 */
OB.PROC = OB.PROC || {};

OB.PROC.CLFROnload = function(item, view, form, grid) {
  item.messageBar.setMessage(
    isc.OBMessageBar.TYPE_INFO,
    null,
    OB.I18N.getLabel('CreateFromMatchPOQtys')
  );
};
