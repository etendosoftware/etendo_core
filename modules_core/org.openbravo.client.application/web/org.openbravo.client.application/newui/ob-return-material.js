/*
 * New UI adaptation of the client logic of: RFC/RTV HQL Pick and Edit Lines.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, BigDecimal, isc, ...). The functions keep the
 * names the Application Dictionary references for Classic, which calls them with the Classic arguments: the
 * validators of the Returned and Returned UOM columns and the selection function of the lines tab. The New UI
 * offers every member they use, so the code is the Classic one. The receipt and shipment functions of the
 * Classic file belong to other processes.
 *
 * Classic counterpart: ../js/return-material/ob-return-material.js
 */
OB.RM = OB.RM || {};

/**
 * Check that entered return quantity is less than original inout qty.
 */

OB.RM.RMReturnedUOMValidate = function(item, validator, value, record) {
  var movementQty = isc.isA.Number(record.movementQuantity)
      ? new BigDecimal(String(record.movementQuantity))
      : BigDecimal.prototype.ZERO,
    returnedQty = isc.isA.Number(record.returnQtyOtherRM)
      ? new BigDecimal(String(record.returnQtyOtherRM))
      : BigDecimal.prototype.ZERO,
    newReturnedQty = isc.isA.Number(record.returned)
      ? new BigDecimal(String(record.returned))
      : BigDecimal.prototype.ZERO;

  var applyUOM =
    OB.PropertyStore.get('UomManagement') !== null &&
    OB.PropertyStore.get('UomManagement') === 'Y' &&
    record.returnedUOM !== record.uOM;

  if (applyUOM) {
    newReturnedQty = newReturnedQty.multiply(
      isc.isA.Number(record.aumConversionRate)
        ? new BigDecimal(String(record.aumConversionRate))
        : BigDecimal.prototype.ONE
    );
  }
  if (
    newReturnedQty.compareTo(movementQty.subtract(returnedQty)) <= 0 &&
    record.returned > 0
  ) {
    item.grid.view.messageBar.hide(true);
    return true;
  } else {
    if (applyUOM) {
      item.grid.view.messageBar.setMessage(
        isc.OBMessageBar.TYPE_ERROR,
        null,
        OB.I18N.getLabel('OBUIAPP_RM_OutOfRange_AUM', [
          newReturnedQty.toString(),
          record.uOM$_identifier,
          movementQty.subtract(returnedQty).toString()
        ])
      );
    } else {
      item.grid.view.messageBar.setMessage(
        isc.OBMessageBar.TYPE_ERROR,
        null,
        OB.I18N.getLabel('OBUIAPP_RM_OutOfRange', [
          movementQty.subtract(returnedQty).toString()
        ])
      );
    }
    return false;
  }
};

OB.RM.RMOrderQtyValidate = function(item, validator, value, record) {
  if (!isc.isA.Number(value)) {
    return false;
  }
  // Check if record has related shipment to skip check.
  if (record.goodsShipmentLine === null || record.goodsShipmentLine === '') {
    return value !== null && value > 0;
  }
  var movementQty =
      record.movementQuantity !== null
        ? new BigDecimal(String(record.movementQuantity))
        : BigDecimal.prototype.ZERO,
    returnedQty =
      record.returnQtyOtherRM !== null
        ? new BigDecimal(String(record.returnQtyOtherRM))
        : BigDecimal.prototype.ZERO,
    newReturnedQty = new BigDecimal(String(value));

  var applyUOM =
    OB.PropertyStore.get('UomManagement') !== null &&
    OB.PropertyStore.get('UomManagement') === 'Y' &&
    record.returnedUOM !== record.uOM;

  if (applyUOM) {
    newReturnedQty = newReturnedQty.multiply(
      new BigDecimal(String(record.aumConversionRate))
    );
  }
  if (
    value !== null &&
    newReturnedQty.compareTo(movementQty.subtract(returnedQty)) <= 0 &&
    value > 0
  ) {
    item.grid.view.messageBar.hide(true);
    return true;
  } else {
    if (applyUOM) {
      item.grid.view.messageBar.setMessage(
        isc.OBMessageBar.TYPE_ERROR,
        null,
        OB.I18N.getLabel('OBUIAPP_RM_OutOfRange_AUM', [
          newReturnedQty.toString(),
          record.uOM$_identifier,
          movementQty.subtract(returnedQty).toString()
        ])
      );
    } else {
      item.grid.view.messageBar.setMessage(
        isc.OBMessageBar.TYPE_ERROR,
        null,
        OB.I18N.getLabel('OBUIAPP_RM_OutOfRange', [
          movementQty.subtract(returnedQty).toString()
        ])
      );
    }
    return false;
  }
};

/**
 * Set quantity, storage bin and condition of the goods.
 */
OB.RM.RMOrderSelectionChange = function(grid, record, state) {
  var contextInfo = null;
  if (state) {
    contextInfo = grid.view.parentWindow.activeView.getContextInfo(
      false,
      true,
      true,
      true
    );
    if (!contextInfo.inpdateordered) {
      contextInfo = grid.view.parentWindow.activeView.parentView.getContextInfo(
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
      'org.openbravo.common.actionhandler.ServiceReturnableActionHandler',
      {
        rfcOrderDate: contextInfo.inpdateordered,
        goodsShipmentId: record.id,
        productId: record.product
      },
      {},
      function(response, data, request) {
        if (data.message) {
          if (data.message.severity === isc.OBMessageBar.TYPE_ERROR) {
            grid.view.messageBar.setMessage(
              isc.OBMessageBar.TYPE_ERROR,
              data.message.title,
              data.message.text
            );
            grid.deselectRecord(record);
          } else {
            grid.view.messageBar.setMessage(
              isc.OBMessageBar.TYPE_WARNING,
              data.message.title,
              data.message.text
            );
          }
        }
      }
    );
  }
};
