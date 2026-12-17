/*
 * New UI adaptation of the client logic of: Reserved Good Movement Pick and Edit.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, BigDecimal, isc, ...). The functions keep the names
 * the Application Dictionary references for Classic (validators and selection functions of the Pick and Edit
 * grids), which calls them with the Classic arguments. The New UI offers every member they use, so the code is the
 * Classic one.
 *
 * Classic counterpart: ../js/materialmgmt/ob-reservedGoodMovement.js
 */
OB.ReservedGoodMovement = OB.ReservedGoodMovement || {};

/**
 * Check that entered movementqty is not higher than (ReservedQty-releasedQty).
 * Check that entered movementqty is higher than 0
 */
OB.ReservedGoodMovement.QuantityValidate = function(
  item,
  validator,
  value,
  record
) {
  var movementQty = null,
    releasedQty = isc.isA.Number(record.releasedqty)
      ? new BigDecimal(String(record.releasedqty))
      : BigDecimal.prototype.ZERO,
    quantity = isc.isA.Number(record.quantity)
      ? new BigDecimal(String(record.quantity))
      : BigDecimal.prototype.ZERO;
  if (!isc.isA.Number(value)) {
    return false;
  }
  if (value === null || value < 0) {
    return false;
  }
  movementQty = new BigDecimal(String(value));
  //if movementQty>quantity-releasedqty ERROR
  if (movementQty.compareTo(quantity.subtract(releasedQty)) > 0) {
    isc.warn(OB.I18N.getLabel('OBUIAPP_MoveQtyLowerthanReserved'));
    return false;
  }
  //Cannot move qty 0
  if (movementQty.compareTo(BigDecimal.prototype.ZERO) === 0) {
    isc.warn(OB.I18N.getLabel('OBUIAPP_DefineQtyToMove'));
    return false;
  }

  return true;
};

/**
 * Check that entered storageBin is different from actual storageBin.
 * Check that entered storageBin is not null
 */

OB.ReservedGoodMovement.StorageValidate = function(
  item,
  validator,
  value,
  record
) {
  if (value === null) {
    isc.warn(OB.I18N.getLabel('OBUIAPP_DefineStorageBin'));
    return false;
  }
  //if storageBien == NewStorageBin ERROR
  if (record.storageBin === value) {
    isc.warn(OB.I18N.getLabel('OBUIAPP_DifferentSB'));
    return false;
  }

  return true;
};
