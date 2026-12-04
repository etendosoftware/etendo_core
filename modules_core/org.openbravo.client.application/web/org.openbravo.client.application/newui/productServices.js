/*
 * New UI implementation of the client logic of: Service Order Line Relation Pick and Edit.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../../../../../web/js/productServices.js
 */
OB.ProductServices = OB.ProductServices || {};

// Service Order Line Relation Pick and Edit (C4265E27C8134096B49DFBF69369DFC6)
(() => {
const RFC_WINDOW_ID = 'FF808081330213E60133021822E40007';
const SERVICE_PRICE_HANDLER = 'org.openbravo.common.actionhandler.ServiceRelatedLinePriceActionHandler';

const ZERO = () => BigDecimal.prototype.ZERO;
const bd = (value) => new BigDecimal(String(value));

const grid = (view) => view.theForm.getItem('grid').canvas.viewGrid;

const updateTotalLinesAmount = (view) => {
  const form = view.theForm;
  const g = grid(view);
  const amountField = g.getFieldByColumnName('amount');
  const discountField = g.getFieldByColumnName('discountsAmt');
  const priceField = g.getFieldByColumnName('price');
  const relatedQtyField = g.getFieldByColumnName('relatedQuantity');
  const unitDiscountAmtField = g.getFieldByColumnName('unitDiscountsAmt');
  const selectedRecords = g.getSelectedRecords();

  let totalLinesAmt = ZERO();
  let totalLinesDiscountAmt = ZERO();
  let totalLinesPriceAmt = ZERO();
  let totalLinesRelatedQty = ZERO();
  let totalLinesUnitDiscountAmt = ZERO();

  selectedRecords.forEach((record) => {
    const index = g.getRecordIndex(record);
    totalLinesAmt = totalLinesAmt.add(bd(g.getEditedCell(index, amountField)));
    totalLinesDiscountAmt = totalLinesDiscountAmt.add(bd(g.getEditedCell(index, discountField)));
    totalLinesPriceAmt = totalLinesPriceAmt.add(bd(g.getEditedCell(index, priceField)));
    totalLinesRelatedQty = totalLinesRelatedQty.add(bd(g.getEditedCell(index, relatedQtyField)));
    totalLinesUnitDiscountAmt = totalLinesUnitDiscountAmt.add(bd(g.getEditedCell(index, unitDiscountAmtField)));
  });

  form.getItem('totallinesamount').setValue(Number(totalLinesAmt.toString()));
  form.getItem('totaldiscountsamount').setValue(Number(totalLinesDiscountAmt.toString()));
  form.getItem('totapriceamount').setValue(Number(totalLinesPriceAmt.toString()));
  form.getItem('totalrelatedqty').setValue(Number(totalLinesRelatedQty.toString()));
  form.getItem('totalUnitDiscountsAmt').setValue(Number(totalLinesUnitDiscountAmt.toString()));
};

const buildRelatedLinesInfo = (g) => {
  const info = {
    lineAmount: [],
    lineDiscounts: [],
    linePriceamount: [],
    lineRelatedqty: [],
    lineUnitdiscountsamt: [],
    relatedLines: []
  };
  g.getSelectedRecords().forEach((selectedRecord) => {
    info.lineAmount.push(g.getEditedCell(selectedRecord, g.getFieldByColumnName('amount')));
    info.lineDiscounts.push(g.getEditedCell(selectedRecord, g.getFieldByColumnName('discountsAmt')));
    info.linePriceamount.push(g.getEditedCell(selectedRecord, g.getFieldByColumnName('price')));
    info.lineRelatedqty.push(g.getEditedCell(selectedRecord, g.getFieldByColumnName('relatedQuantity')));
    info.lineUnitdiscountsamt.push(g.getEditedCell(selectedRecord, g.getFieldByColumnName('unitDiscountsAmt')));
    info.relatedLines.push(selectedRecord.id);
  });
  return info;
};

const updateServicePrice = (view, record, state) => {
  const form = view.theForm;
  const g = grid(view);
  const totalServiceAmount = form.getItem('totalserviceamount');
  const recordId = record ? record.id : null;

  let contextInfo = view.parentWindow.activeView.getContextInfo();
  if (!contextInfo.inpTabId) {
    contextInfo = view.parentWindow.activeView.parentView.getContextInfo();
  }

  const parameters = {
    orderlineId: form.getItem('orderlineId').getValue(),
    amount: form.getItem('totallinesamount').getValue(),
    discounts: form.getItem('totaldiscountsamount').getValue(),
    priceamount: form.getItem('totapriceamount').getValue(),
    relatedqty: form.getItem('totalrelatedqty').getValue(),
    unitdiscountsamt: form.getItem('totalUnitDiscountsAmt').getValue(),
    orderLineToRelateId: recordId,
    tabId: contextInfo.inpTabId,
    state: state,
    relatedLinesInfo: buildRelatedLinesInfo(g)
  };

  OB.RemoteCallManager.call(SERVICE_PRICE_HANDLER, parameters, {}, (response, data) => {
    if (data.amount || data.amount === 0) {
      totalServiceAmount.setValue(Number(data.amount));
      if (data.message) {
        view.messageBar.setMessage(isc.OBMessageBar.TYPE_WARNING, data.message.title, data.message.text);
      }
    } else {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, data.message.title, data.message.text);
      if (record) {
        g.deselectRecord(g.getRecordIndex(record));
      }
    }
  });
};

const relatedQuantityOnSelect = (view, record, state) => {
  const g = grid(view);
  const index = g.getRecordIndex(record);
  if (view.windowId !== RFC_WINDOW_ID && state) {
    g.setEditValue(index, 'relatedQuantity', Number(bd(record.originalOrderedQuantity).toString()));
  } else {
    g.setEditValue(index, 'relatedQuantity', 0);
  }
  updateTotalLinesAmount(view);
  updateServicePrice(view, record, state);
};

const quantityCellOnChange = (item, view, form, g) => {
  const index = g.getRecordIndex(item.record);
  const newQty = bd(item.getValue());
  const precision = form.getItem('pricePrecision').getValue();
  const newAmount = newQty.multiply(bd(item.record.price)).setScale(precision, BigDecimal.prototype.ROUND_HALF_UP);
  const newDiscount = newQty.multiply(bd(item.record.unitDiscountsAmt)).setScale(precision, BigDecimal.prototype.ROUND_HALF_UP);
  g.setEditValue(index, 'amount', Number(newAmount.toString()));
  g.setEditValue(index, 'discountsAmount', Number(newDiscount.toString()));
  updateTotalLinesAmount(view);
  updateServicePrice(view, item.record, null);
};

const isNumber = (value) => typeof value === 'number' && !isNaN(value);

const quantityValidate = (item, validator, value, record) => {
  if (!isNumber(value)) {
    return false;
  }
  const quantity = bd(value);
  const returnedQty = bd(record.returnQtyOtherRM);
  const recordQty = bd(record.originalOrderedQuantity);
  const windowId = item.grid.view.windowId;
  const messageBar = item.grid.view.messageBar;
  const isRfc = windowId === RFC_WINDOW_ID;

  if (isRfc && (value < 0 || quantity.compareTo(recordQty.subtract(returnedQty)) > 0)) {
    messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('OBUIAPP_RM_OutOfRange', [recordQty.subtract(returnedQty).toString()]));
    return false;
  }
  if (!isRfc && recordQty.compareTo(ZERO()) < 0 && (quantity.compareTo(recordQty) < 0 || value > 0)) {
    messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('ServiceQuantityLessThanOrdered', [recordQty.toString()]));
    return false;
  }
  if (!isRfc && recordQty.compareTo(ZERO()) > 0 && (quantity.compareTo(recordQty) > 0 || value < 0)) {
    messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('ServiceQuantityMoreThanOrdered', [recordQty.toString()]));
    return false;
  }
  return true;
};
OB.ProductServices.onLoadGrid = OB.NewUI.newUiSignature((grid, view, parameters) => {
  grid.onSelectionToggle((record, state) => {
    grid.fireOnPause('selectionChanged' + record.id, () => {
      relatedQuantityOnSelect(view, record, state);
    }, 200);
  });
  grid.setColumnOnChange('relatedQuantity', quantityCellOnChange);
  grid.setColumnValidator('relatedQuantity', quantityValidate);
  updateTotalLinesAmount(view);
  updateServicePrice(view, null, null);
});
})();
