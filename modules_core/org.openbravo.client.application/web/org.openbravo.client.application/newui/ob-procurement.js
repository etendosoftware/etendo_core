/*
 * New UI adaptation of the client logic of: Create Lines From Order and Create Purchase Order Lines.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The function keeps the name the
 * Application Dictionary references for Classic, which calls it with the Classic arguments. Adapted from Classic in
 * the alternative unit (AUM) change functions of Create Purchase Order Lines: the edited row is `item.record` /
 * `item.rowNum` (Classic reads the grid selection and the form items of the edit row), the unit picked is
 * `item.getValue()` (Classic reads the pick list) and the row number stays in the callback instead of travelling in
 * the request.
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

/**
 * Modify base Quantity when the Aum Quantity changes
 */
OB.PROC.CreateLinesOnChangeQuantityAum = function(item, view, form, grid) {
  var aumQty = item.getValue();
  var record = item.record;
  var aum = item.grid.getEditedCell(item.rowNum, 'aum');
  var rowNum = item.rowNum;
  if (aumQty !== undefined) {
    OB.RemoteCallManager.call(
      'org.openbravo.common.actionhandler.GetConvertedQtyActionHandler',
      {
        mProductId: record.product,
        qty: aumQty,
        toUOM: aum,
        reverse: false,
        rowNum: rowNum
      },
      {},
      function(response, data, request) {
        if (data.qty) {
          item.grid.setEditValue(rowNum, 'orderedQuantity', data.qty);
        }
      }
    );
  }
};

/**
 * Modify base Aum Quantity when the base Quantity changes
 */
OB.PROC.CreateLinesOnChangeQuantity = function(item, view, form, grid) {
  var qty = item.getValue();
  var record = item.record;
  var aum = item.grid.getEditValues(item.rowNum).aum;
  var rowNum = item.rowNum;
  if (qty !== undefined) {
    OB.RemoteCallManager.call(
      'org.openbravo.common.actionhandler.GetConvertedQtyActionHandler',
      {
        mProductId: record.product,
        qty: qty,
        toUOM: aum,
        reverse: true,
        rowNum: rowNum
      },
      {},
      function(response, data, request) {
        if (data.qty) {
          item.grid.setEditValue(rowNum, 'aumQuantity', data.qty);
        }
      }
    );
  }
};

/**
 * Modify base Quantity when the Aum selected changes
 */
OB.PROC.CreateLinesOnChangeAum = function(item, validator, value, record) {
  var aum = item.getValue();
  var changed_record = item.record;
  var aumQty = item.grid.getEditValues(item.rowNum).aumQuantity;
  var rowNum = item.rowNum;
  if (aumQty !== undefined) {
    OB.RemoteCallManager.call(
      'org.openbravo.common.actionhandler.GetConvertedQtyActionHandler',
      {
        mProductId: changed_record.product,
        qty: aumQty,
        toUOM: aum,
        reverse: false,
        rowNum: rowNum
      },
      {},
      function(response, data, request) {
        if (data.qty) {
          item.grid.setEditValue(rowNum, 'orderedQuantity', data.qty);
        }
      }
    );
  }
};
