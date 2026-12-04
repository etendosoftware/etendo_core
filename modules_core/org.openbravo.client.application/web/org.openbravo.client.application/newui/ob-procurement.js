/*
 * New UI implementation of the client logic of: Create Lines From Order.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/procurement/ob-procurement.js
 */
OB.PROC = OB.PROC || {};

// Create Lines From Order (AB2EFCAABB7B4EC0A9B30CFB82963FB6)
OB.PROC.CLFROnload = OB.NewUI.newUiSignature(async (process, view) => {
  view.messageBar.setMessage(
    isc.OBMessageBar.TYPE_INFO,
    null,
    OB.I18N.getLabel('CreateFromMatchPOQtys')
  );
});
