/*
 * New UI implementation of the client logic of: RFC/RTV HQL Pick and Edit Lines.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name.
 *
 * Classic counterpart: ../js/return-material/ob-return-material.js
 */
OB.NewUI = OB.NewUI || {};
OB.NewUI.parameters = OB.NewUI.parameters || {};
OB.NewUI.parameters["0AC32C93E78E47FBA10B62CB1AE72303"] = OB.NewUI.parameters["0AC32C93E78E47FBA10B62CB1AE72303"] || {};
OB.NewUI.parameters.D18581DE288A4E3891A8F047355D1CE5 = OB.NewUI.parameters.D18581DE288A4E3891A8F047355D1CE5 || {};

// RFC/RTV HQL Pick and Edit Lines (A2C19D0EF6594D14A64BC62E99A89CC3)
(() => {
OB.NewUI.parameters["0AC32C93E78E47FBA10B62CB1AE72303"].onGridLoad = (grid, view, parameters) => {
  grid.setColumnValidator('returned', orderQtyValidate);
  grid.setColumnValidator('returnedUOM', returnedUomValidate);
  grid.onSelectionToggle((record, state) => {
    orderSelectionChange(grid, view, record, state);
  });
};
OB.NewUI.parameters.D18581DE288A4E3891A8F047355D1CE5.onGridLoad = (grid, view, parameters) => {
  grid.onSelectionToggle((record, state) => {
    orderSelectionChange(grid, view, record, state);
  });
};
const UOM_MANAGEMENT = 'UomManagement';
const RETURNABLE_HANDLER =
  'org.openbravo.common.actionhandler.ServiceReturnableActionHandler';
const LABEL_OUT_OF_RANGE = 'OBUIAPP_RM_OutOfRange';
const LABEL_OUT_OF_RANGE_AUM = 'OBUIAPP_RM_OutOfRange_AUM';

const ZERO = () => BigDecimal.prototype.ZERO;
const ONE = () => BigDecimal.prototype.ONE;
const bd = (value) => new BigDecimal(String(value));

// Faithful reproduction of the classic SmartClient `isc.isA.Number(x)` type-check,
// which the new-UI `isc` shim does not expose. Pure, self-contained, no platform dependency.
const isNum = (value) => typeof value === 'number' && isFinite(value);

const isUomManagementEnabled = () =>
  OB.PropertyStore.get(UOM_MANAGEMENT) === 'Y';

const appliesUom = (record) =>
  isUomManagementEnabled() && record.returnedUOM !== record.uOM;

const showOutOfRange = (view, record, remaining, newReturnedQty) => {
  if (appliesUom(record)) {
    view.messageBar.setMessage(
      isc.OBMessageBar.TYPE_ERROR,
      null,
      OB.I18N.getLabel(LABEL_OUT_OF_RANGE_AUM, [
        newReturnedQty.toString(),
        record.uOM$_identifier,
        remaining.toString()
      ])
    );
  } else {
    view.messageBar.setMessage(
      isc.OBMessageBar.TYPE_ERROR,
      null,
      OB.I18N.getLabel(LABEL_OUT_OF_RANGE, [remaining.toString()])
    );
  }
};

const returnedUomValidate = (item, validator, value, record) => {
  const view = item.grid.view;
  const movementQty = isNum(record.movementQuantity)
    ? bd(record.movementQuantity)
    : ZERO();
  const returnedQty = isNum(record.returnQtyOtherRM)
    ? bd(record.returnQtyOtherRM)
    : ZERO();
  let newReturnedQty = isNum(record.returned) ? bd(record.returned) : ZERO();

  if (appliesUom(record)) {
    newReturnedQty = newReturnedQty.multiply(
      isNum(record.aumConversionRate) ? bd(record.aumConversionRate) : ONE()
    );
  }

  const remaining = movementQty.subtract(returnedQty);
  if (newReturnedQty.compareTo(remaining) <= 0 && record.returned > 0) {
    view.messageBar.hide(true);
    return true;
  }
  showOutOfRange(view, record, remaining, newReturnedQty);
  return false;
};

const orderQtyValidate = (item, validator, value, record) => {
  const view = item.grid.view;
  if (!isNum(value)) {
    return false;
  }
  if (record.goodsShipmentLine === null || record.goodsShipmentLine === '') {
    return value !== null && value > 0;
  }
  const movementQty =
    record.movementQuantity !== null ? bd(record.movementQuantity) : ZERO();
  const returnedQty =
    record.returnQtyOtherRM !== null ? bd(record.returnQtyOtherRM) : ZERO();
  let newReturnedQty = bd(value);

  if (appliesUom(record)) {
    newReturnedQty = newReturnedQty.multiply(bd(record.aumConversionRate));
  }

  const remaining = movementQty.subtract(returnedQty);
  if (value !== null && newReturnedQty.compareTo(remaining) <= 0 && value > 0) {
    view.messageBar.hide(true);
    return true;
  }
  showOutOfRange(view, record, remaining, newReturnedQty);
  return false;
};

const orderSelectionChange = (grid, view, record, state) => {
  if (!state) {
    return;
  }
  let contextInfo = view.parentWindow.activeView.getContextInfo(
    false,
    true,
    true,
    true
  );
  if (!contextInfo.inpdateordered) {
    contextInfo = view.parentWindow.activeView.parentView.getContextInfo(
      false,
      true,
      true,
      true
    );
  }
  if (!record.returnReason) {
    record.returnReason = contextInfo.inpcReturnReasonId;
  }
  OB.RemoteCallManager.call(
    RETURNABLE_HANDLER,
    {
      rfcOrderDate: contextInfo.inpdateordered,
      goodsShipmentId: record.id,
      productId: record.product
    },
    {},
    (response, data) => {
      if (!data.message) {
        return;
      }
      if (data.message.severity === isc.OBMessageBar.TYPE_ERROR) {
        view.messageBar.setMessage(
          isc.OBMessageBar.TYPE_ERROR,
          data.message.title,
          data.message.text
        );
        grid.deselectRecord(grid.getRecordIndex(record));
      } else {
        view.messageBar.setMessage(
          isc.OBMessageBar.TYPE_WARNING,
          data.message.title,
          data.message.text
        );
      }
    }
  );
};

return {
  returnedUomValidate,
  orderQtyValidate,
  orderSelectionChange
};
})();
