/*
 * New UI implementation of the client logic of: Create Invoices from Orders.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../createFromOrders.js
 */
OB.DJOBS = OB.DJOBS || {};
OB.DJOBS.CreateFromOrders = OB.DJOBS.CreateFromOrders || {};

// Create Invoices from Orders (C044DDAA929E40D780C36154FBB968F7)
OB.DJOBS.CreateFromOrders.onChangeLineIncludeTaxes = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const orderGrid = form.getItem('orderGrid').canvas.viewGrid;
  const newCriteria = orderGrid.addSelectedIDsToCriteria(orderGrid.getCriteria(), true);
  newCriteria.criteria = newCriteria.criteria || [];
  orderGrid.invalidateCache();
  form.redraw();
});
