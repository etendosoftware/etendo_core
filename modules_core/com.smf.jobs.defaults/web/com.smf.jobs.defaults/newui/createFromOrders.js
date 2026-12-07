/*
 * New UI adaptation of the client logic of: Create Invoices from Orders.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The function keeps the name the
 * Application Dictionary references for Classic, which calls it with the Classic arguments. Adapted from
 * Classic: the first line (OB = OB || {}) is left out, the dialog's OB being given to the file.
 *
 * Classic counterpart: ../createFromOrders.js
 */
OB.DJOBS = OB.DJOBS || {};
OB.DJOBS.CreateFromOrders = {};

OB.DJOBS.CreateFromOrders.onChangeLineIncludeTaxes = function(item, view, form, grid) {
    const orderGrid = form.getItem('orderGrid').canvas.viewGrid;
    let newCriteria = orderGrid.addSelectedIDsToCriteria(
                            orderGrid.getCriteria(),
                            true
                          )
    newCriteria.criteria = newCriteria.criteria || [];
    // add dummy criterion to force fetch
    newCriteria.criteria.push(isc.OBRestDataSource.getDummyCriterion());
    orderGrid.invalidateCache();
    form.redraw();
};
