/*
 * New UI implementation of the client logic of: Manage Variants.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../../../../../web/js/productCharacteristicsProcess.js
 */
OB.ProductCharacteristics = OB.ProductCharacteristics || {};

// Manage Variants (FE3A8C134D41488DB3A69837BD54B56A)
OB.ProductCharacteristics.testOnGridLoad = OB.NewUI.newUiSignature((grid, view, parameters) => {
  const NO_VARIANTS = 'NoVariants';
  const recordCount = grid.getData().getLength();
  if (recordCount === 0) {
    view.messageBar.setMessage(isc.OBMessageBar.TYPE_INFO, null, OB.I18N.getLabel(NO_VARIANTS));
  }
});
