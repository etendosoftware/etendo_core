/*
 * New UI implementation of the client logic of: Add Payment.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/ob-aprm-addPayment.js
 */
OB.APRM = OB.APRM || {};
OB.APRM.AddPayment = OB.APRM.AddPayment || {};

// Add Payment (9BED7889E1034FE68BD85D5D16857320)
(() => {
const ZERO = () => BigDecimal.prototype.ZERO;
const bd = (v) => new BigDecimal(String(v === undefined || v === null || v === '' ? 0 : v));
const isNum = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
const num = (v) => Number(v);

const GRID_SETTLE_ID = 'aprmGridSettle';
const GRID_SETTLE_DELAY = 0;

const MC_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.PaymentMethodMulticurrencyActionHandler';
const DOCNO_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.AddPaymentDocumentNoActionHandler';
const ORG_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.AddPaymentOrganizationActionHandler';
const RECEIVEDFROM_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.ReceivedFromPaymentMethodActionHandler';
const DISPLAYLOGIC_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.AddPaymentDisplayLogicActionHandler';
const LABELS_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.AddPaymentReloadLabelsActionHandler';
const ONPROCESS_HANDLER = 'org.openbravo.advpaymentmngt.actionHandler.AddPaymentOnProcessActionHandler';

const AP = {};

// The parameter grids whose first load ended in this opening of the dialog.
const loadedGrids = new Set();

/**
 * Classic tryToUpdateActualExpected: the amounts are recomputed from the selected rows only once the Order/Invoices
 * grid has loaded. Before that nothing is selected yet, so the G/L items or credit grid (which may load first) would
 * reset Actual Payment to 0 and the invoices grid would then distribute 0 instead of the document's pending amount.
 */
AP.tryToUpdateActualExpected = (form, view, loadedGrid) => {
  loadedGrids.add(loadedGrid);
  if (loadedGrids.has('order_invoice')) {
    AP.updateActualExpected(form, view);
  }
};

AP.trxtype = (form) => (form.getItem('trxtype') ? form.getItem('trxtype').getValue() : '');
AP.grid = (form, param) => form.getItem(param).canvas.viewGrid;

AP.isMultiCurrency = (form) => {
  const fromId = form.getItem('c_currency_id') ? form.getItem('c_currency_id').getValue() : undefined;
  const toId = form.getItem('c_currency_to_id') ? form.getItem('c_currency_to_id').getValue() : undefined;
  return !!fromId && !!toId && fromId !== toId;
};

AP.hasBslAmount = (form) => {
  const item = form.getItem('bslamount');
  if (!item) return false;
  const val = item.getValue();
  if (val === null || val === undefined || val === '') return false;
  return bd(val).compareTo(ZERO()) !== 0;
};

AP.getConvertedAmount = (form, amount, directConversion) => {
  const currencyPrecision = form.getItem('StdPrecision').getValue();
  const exchangeRate = bd(form.getItem('conversion_rate').getValue() || 1);
  if (directConversion) {
    return amount.multiply(exchangeRate).setScale(currencyPrecision, BigDecimal.prototype.ROUND_HALF_UP);
  }
  return amount.divide(exchangeRate, currencyPrecision, BigDecimal.prototype.ROUND_HALF_UP);
};

AP.updateConvertedAmount = (view, form, recalcExchangeRate) => {
  const actualPayment = bd(form.getItem('actual_payment').getValue() || 0);
  const actualConvertedItem = form.getItem('converted_amount');
  const exchangeRateItem = form.getItem('conversion_rate');
  let newConvertedAmount = ZERO();
  let newExchangeRate = BigDecimal.prototype.ONE;
  const exchangeRate = bd(exchangeRateItem.getValue() || 1);
  const actualConverted = bd(actualConvertedItem.getValue() || 0);
  if (!actualConverted || !exchangeRate) return;
  if (recalcExchangeRate) {
    if (actualConverted && actualPayment) {
      if (actualPayment.compareTo(newConvertedAmount) !== 0) {
        newExchangeRate = actualConverted.divide(actualPayment, 15, 2);
        exchangeRateItem.setValue(num(newExchangeRate.toString()));
      }
    } else {
      exchangeRateItem.setValue(num(newExchangeRate.toString()));
    }
  } else if (exchangeRate) {
    newConvertedAmount = AP.getConvertedAmount(form, actualPayment, true);
    exchangeRateItem.setValue(num(exchangeRate.toString()));
    actualConvertedItem.setValue(num(newConvertedAmount.toString()));
  } else {
    actualConvertedItem.setValue(num(actualConverted.toString()));
  }
};

AP.applyBankAmountToConverted = (form) => {
  if (!AP.hasBslAmount(form)) return;
  const bsl = bd(form.getItem('bslamount').getValue() || 0);
  const convItem = form.getItem('converted_amount');
  if (!convItem) return;
  if (bsl.compareTo(ZERO()) === 0) return;
  form._bslApplying = true;
  convItem.setValue(num(bsl.abs().toString()));
  const act = bd(form.getItem('actual_payment').getValue() || 0);
  if (act.compareTo(ZERO()) > 0) {
    AP.updateConvertedAmount(null, form, true);
    form._pendingRecalcRateFromBSL = false;
  } else {
    form._pendingRecalcRateFromBSL = true;
  }
  form._bslApplying = false;
};

AP.syncActualWithExpectedIfMC = (form) => {
  if (!AP.isMultiCurrency(form)) return;
  const expected = num(form.getItem('expected_payment').getValue() || 0);
  form._mcAutoSync = true;
  form.getItem('actual_payment').setValue(expected);
  form._mcAutoSync = false;
  if (form.getItem('issotrx').getValue()) {
    AP.distributeAmount(null, form, true);
  }
  AP.updateDifference(form);
  AP.updateConvertedAmount(null, form, false);
  AP.applyBankAmountToConverted(form);
};

AP.recalcDisplayLogicOrReadOnlyLogic = (form, view, affectedParams) => {
  const params = {};
  const thisform = form;
  const thisview = view;
  const creditUseGrid = AP.grid(form, 'credit_to_use');
  params.context = view.getContextInfo();
  // Classic adds the window of the launching tab.
  params.context.inpwindowId = form.paramWindow.parentWindow.windowId;
  delete params.context.order_invoice;
  delete params.context.credit_to_use;
  delete params.context.glitem;

  const callback = (response, data) => {
    if (!data || data.values === null || data.values === undefined) {
      return;
    }
    const values = data.values;
    for (const i in values) {
      if (Object.prototype.hasOwnProperty.call(values, i)) {
        const def = values[i];
        const field = thisform.getItem(i);
        if (field) {
          if (def && typeof def === 'object') {
            if (def.identifier && def.value) {
              field.setValueFromRecord({ id: def.value, _identifier: def.identifier });
            }
          } else {
            field.setValue(def);
          }
        }
      }
    }
    if (thisview && thisview.handleReadOnlyLogic) thisview.handleReadOnlyLogic();
    if (values.credit_to_use_display_logic && values.credit_to_use_display_logic === 'Y') {
      creditUseGrid.fetchData();
    }
    if (thisview && thisview.handleButtonsStatus) thisview.handleButtonsStatus();
  };

  view.fireOnPause('recalcDisplayLogicOrReadOnlyLogic' + affectedParams, () => {
    OB.RemoteCallManager.call(
      DISPLAYLOGIC_HANDLER,
      { affectedParams: AP.paramIds(form, affectedParams), params },
      {},
      callback
    );
  }, 200);
};

// The handlers receive parameters by id (Classic `form.getField(name).paramId`), not by name.
AP.paramIds = (form, names) => names.map((name) => form.getItem(name).paramId || name);

AP.reloadLabels = (form) => {
  const params = {
    businessPartner: form.getItem('received_from').paramId,
    financialAccount: form.getItem('fin_financial_account_id').paramId,
    issotrx: form.getItem('issotrx').getValue()
  };
  const callback = (response, data) => {
    if (!data || data.values === null || data.values === undefined) {
      return;
    }
    form.getItem('received_from').setTitle(data.values.businessPartner);
    form.getItem('fin_financial_account_id').setTitle(data.values.financialAccount);
  };
  OB.RemoteCallManager.call(LABELS_HANDLER, {}, params, callback);
};

AP.paymentMethodMulticurrency = (view, form, recalcConvRate) => {
  const financialAccountId = form.getItem('fin_financial_account_id').getValue();
  const paymentMethodId = form.getItem('fin_paymentmethod_id').getValue();
  const isSOTrx = form.getItem('issotrx').getValue();
  let currencyId = form.getItem('c_currency_id').getValue();
  const paymentDate = form.getItem('payment_date').getValue();
  const orgId = form.getItem('ad_org_id').getValue();
  const trxtype = AP.trxtype(form);

  if (paymentDate === undefined) {
    view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_PAYMENTDATE_MISSING'));
    return false;
  }

  const callback = (response, data) => {
    if (!data) {
      return;
    }
    let isShown = false;
    if (data.currencyId) {
      form.getItem('c_currency_id').setValueFromRecord({ id: data.currencyId, _identifier: data.currencyIdIdentifier });
    }
    isShown = data.isPayIsMulticurrency && currencyId !== data.currencyToId && currencyId !== undefined;
    if (data.isWrongFinancialAccount && trxtype === '') {
      form.getItem('fin_financial_account_id').setValue('');
    } else if (!data.isWrongFinancialAccount) {
      form.getItem('c_currency_to_id').setValueFromRecord({ id: data.currencyToId, _identifier: data.currencyToIdentifier });
      if (recalcConvRate) {
        form.getItem('conversion_rate').setValue(data.conversionrate);
        form.getItem('converted_amount').setValue(data.convertedamount);
        AP.updateConvertedAmount(view, form, false);
      }
    }
    if (isShown) {
      form.getItem('conversion_rate').show();
      form.getItem('converted_amount').show();
      form.getItem('c_currency_to_id').show();
    } else {
      form.getItem('conversion_rate').hide();
      form.getItem('converted_amount').hide();
      form.getItem('c_currency_to_id').hide();
    }
    const becameVisible = isShown && !form._mcShownPrev;
    if (!isShown) {
      form._mcSyncedOnce = false;
      form._mcPendingSyncMC = false;
    }
    currencyId = form.getItem('c_currency_id').getValue();
    if (becameVisible) {
      form._mcPendingSyncMC = true;
      form._mcSyncedOnce = false;
    }
    form._mcShownPrev = isShown;
  };

  OB.RemoteCallManager.call(MC_HANDLER, {
    paymentMethodId, currencyId, isSOTrx, financialAccountId, paymentDate, orgId
  }, {}, callback);
};

// Classic asks the selector for its actions again (they depend on the financial account and the payment method) and
// selects the only one available.
AP.checkSingleActionAvailable = (form) => {
  const documentAction = form.getItem('document_action');
  documentAction.fetchData((item, dsResponse, data) => {
    if (dsResponse.totalRows === 1) {
      item.setValueFromRecord(data[0]);
    } else {
      item.clearValue();
    }
  });
};

AP.updateInvOrderTotal = (form, grid) => {
  let totalAmt = ZERO();
  const selectedRecords = grid.getSelectedRecords();
  const invOrdTotalItem = form.getItem('amount_inv_ords');
  for (const rec of selectedRecords) {
    const amt = grid.getEditedCell(rec, 'amount');
    totalAmt = totalAmt.add(bd(amt));
  }
  invOrdTotalItem.setValue(num(totalAmt.toString()));
  AP.updateTotal(form);
};

AP.updateTotal = (form) => {
  const invOrdTotalItem = form.getItem('amount_inv_ords');
  const glItemsTotalItem = form.getItem('amount_gl_items');
  const totalItem = form.getItem('total');
  let totalAmt = bd(invOrdTotalItem.getValue() || 0);
  totalAmt = totalAmt.add(bd(glItemsTotalItem.getValue() || 0));
  totalItem.setValue(num(totalAmt.toString()));
  AP.updateDifference(form);
};

AP.updateDifference = (form, view) => {
  const total = bd(form.getItem('total').getValue() || 0);
  const actualPayment = bd(form.getItem('actual_payment').getValue() || 0);
  const expectedPayment = bd(form.getItem('expected_payment').getValue() || 0);
  const credit = bd(form.getItem('used_credit').getValue() || 0);
  const differenceItem = form.getItem('difference');
  const expectedDifferenceItem = form.getItem('expectedDifference');
  const totalGLItems = bd(form.getItem('amount_gl_items').getValue() || 0);
  const diffAmt = actualPayment.add(credit).subtract(total);
  const expectedDiffAmt = expectedPayment.add(credit).subtract(total).add(totalGLItems);
  differenceItem.setValue(num(diffAmt.toString()));
  if (expectedDiffAmt.signum() === 0) {
    expectedDifferenceItem.setValue(num(diffAmt.toString()));
  } else {
    expectedDifferenceItem.setValue(num(expectedDiffAmt.toString()));
  }
  if (diffAmt.signum() !== 0) {
    AP.updateDifferenceActions(form);
  }
  // As Classic, always: a change of Actual Payment reaches here without a view.
  const paramWindow = view || form.paramWindow;
  if (paramWindow) {
    AP.recalcDisplayLogicOrReadOnlyLogic(form, paramWindow, ['overpayment_action_display_logic']);
  }
};

AP.updateDifferenceActions = (form) => {
  const issotrx = form.getItem('issotrx').getValue();
  const overpaymentAction = form.getItem('overpayment_action');
  const actualPayment = bd(form.getItem('actual_payment').getValue() || 0);
  const newValueMap = {};
  let defaultValue = '';
  const trxtype = AP.trxtype(form);
  if (trxtype !== '') {
    form.isCreditAllowed = form.getItem('received_from').getValue() !== undefined && form.getItem('received_from').getValue() !== null;
  }
  const original = form._overpaymentOriginalValueMap || {};
  if (form.isCreditAllowed) {
    if (original.CR !== undefined) newValueMap.CR = original.CR;
    if (issotrx || actualPayment.signum() === 0) {
      if (original.RE !== undefined) newValueMap.RE = original.RE;
    } else {
      defaultValue = 'CR';
    }
  }
  overpaymentAction.setValueMap(newValueMap);
  overpaymentAction.setValue(defaultValue);
};

AP.updateActualExpected = (form, view) => {
  const orderInvoice = AP.grid(form, 'order_invoice');
  const issotrx = form.getItem('issotrx').getValue();
  let totalAmountoutstanding = ZERO();
  let totalAmount = ZERO();
  const actualPayment = form.getItem('actual_payment');
  const expectedPayment = form.getItem('expected_payment');
  const generateCredit = bd(form.getItem('generateCredit').getValue() || 0);
  const glitemtotal = bd(form.getItem('amount_gl_items').getValue() || 0);
  const credit = bd(form.getItem('used_credit').getValue() || 0);
  const bslamount = bd(form.getItem('bslamount').getValue() || 0);
  const selectedRecords = orderInvoice.getSelectedRecords();
  for (const rec of selectedRecords) {
    totalAmountoutstanding = totalAmountoutstanding.add(bd(orderInvoice.getEditedCell(rec, 'outstandingAmount')));
    totalAmount = totalAmount.add(bd(orderInvoice.getEditedCell(rec, 'amount')));
  }
  if (selectedRecords.length > 0) {
    expectedPayment.setValue(num(totalAmountoutstanding.toString()));
  } else {
    expectedPayment.setValue(num('0'));
  }
  if (!issotrx) {
    let actpayment = totalAmount.add(glitemtotal).add(generateCredit);
    actualPayment.setValue(num(actpayment.toString()));
    if (credit.compareTo(ZERO()) > 0) {
      if (credit.compareTo(actpayment) > 0) {
        actualPayment.setValue(num('0'));
      } else {
        actualPayment.setValue(num(actpayment.subtract(credit).toString()));
      }
    }
    if (bslamount.compareTo(ZERO()) !== 0) {
      const bslAmountConverted = AP.getConvertedAmount(form, bslamount, false);
      if (actpayment.compareTo(bslAmountConverted.abs()) <= 0) {
        actpayment = bslAmountConverted.abs();
        actualPayment.setValue(num(actpayment.toString()));
      }
    }
    AP.updateDifference(form, view);
    AP.updateConvertedAmount(null, form, false);
  }
  if (form._mcSyncInProgress) {
    // no-op while a multicurrency sync is already running
  } else if (form._mcPendingSyncMC && AP.isMultiCurrency(form)) {
    const expNow = num(form.getItem('expected_payment').getValue() || 0);
    const actNow = num(form.getItem('actual_payment').getValue() || 0);
    // only inherit the expected payment when no amount was entered at all: an amount already set in the
    // document header must not be overwritten (Classic #1131)
    if (expNow > 0 && actNow === 0) {
      form._mcPendingSyncMC = false;
      form._mcSyncInProgress = true;
      AP.syncActualWithExpectedIfMC(form);
      form._mcSyncInProgress = false;
      form._mcSyncedOnce = true;
    }
  }
  AP.applyBankAmountToConverted(form);
};

AP.updateGLItemsTotal = (form, view, rowNum, remove) => {
  let totalAmt = ZERO();
  const grid = AP.grid(form, 'glitem');
  const glItemTotalItem = form.getItem('amount_gl_items');
  const issotrx = form.getItem('issotrx').getValue();
  const allRows = (grid.data && grid.data.allRows) ? grid.data.allRows : [];
  const allRecords = allRows.length;
  for (let i = 0; i < allRecords; i++) {
    if (remove && i === rowNum) continue;
    const receivedInAmt = bd(grid.getEditedCell(i, grid.getFieldByColumnName('received_in')) || 0);
    const paidOutAmt = bd(grid.getEditedCell(i, grid.getFieldByColumnName('paid_out')) || 0);
    if (issotrx) {
      totalAmt = totalAmt.add(receivedInAmt).subtract(paidOutAmt);
    } else {
      totalAmt = totalAmt.subtract(receivedInAmt).add(paidOutAmt);
    }
  }
  if (allRecords === 0) totalAmt = ZERO();
  glItemTotalItem.setValue(num(totalAmt.toString()));
  AP.updateTotal(form);
  if (view) {
    AP.recalcDisplayLogicOrReadOnlyLogic(form, view, ['overpayment_action_display_logic']);
  }
  return true;
};

AP.updateCreditTotal = (form) => {
  let totalAmt = ZERO();
  const grid = AP.grid(form, 'credit_to_use');
  const selectedRecords = grid.getSelectedRecords();
  const creditTotalItem = form.getItem('used_credit');
  for (const rec of selectedRecords) {
    totalAmt = totalAmt.add(bd(grid.getEditedCell(rec, 'paymentAmount')));
  }
  creditTotalItem.setValue(num(totalAmt.toString()));
  AP.updateTotal(form);
  return true;
};

// Classic distributeAmount: the amount is only distributed over the loaded order/invoice records, so while
// the grid still has records to load the user is told why (APRM_NoDistributeMsg), unless they turned the
// message off with "Never show this message again" (APRM_ShowNoDistributeMsg = N).
const NO_DISTRIBUTE_MSG = 'APRM_NoDistributeMsg';
const SHOW_NO_DISTRIBUTE_MSG = 'APRM_ShowNoDistributeMsg';
const NEVER_SHOW_AGAIN_MSG = 'OBUIAPP_NeverShowMessageAgain';
let noDistributeMessageShown = false;

AP.showNoDistributeMessage = (orderInvoice) => {
  const data = orderInvoice.data || {};
  if (!(data.cachedRows < data.totalRows)) {
    if (noDistributeMessageShown) {
      messageBar.hide();
      noDistributeMessageShown = false;
    }
    return;
  }
  const showMessage = OB.PropertyStore.get(SHOW_NO_DISTRIBUTE_MSG);
  if (showMessage === 'N' || showMessage === '"N"') return;
  Promise.all([OB.I18N.getLabelFromServer(NO_DISTRIBUTE_MSG), OB.I18N.getLabelFromServer(NEVER_SHOW_AGAIN_MSG)])
    .then(([text, neverShowAgain]) => {
      if (!text) return;
      const neverShowAction = {
        label: neverShowAgain,
        onClick: () => {
          messageBar.hide();
          noDistributeMessageShown = false;
          OB.PropertyStore.set(SHOW_NO_DISTRIBUTE_MSG, 'N');
        },
      };
      messageBar.setMessage('info', null, text, neverShowAgain ? [neverShowAction] : []);
      noDistributeMessageShown = true;
    });
};

AP.distributeAmount = (view, form, onActualPaymentChange) => {
  let amount = bd(form.getItem('actual_payment').getValue() || 0);
  const orderInvoice = AP.grid(form, 'order_invoice');
  const issotrx = form.getItem('issotrx').getValue();
  const payment = form.getItem('fin_payment_id').getValue();
  let negativeamt = ZERO();
  let differenceamt = ZERO();
  const creditamt = bd(form.getItem('used_credit').getValue() || 0);
  const glitemamt = bd(form.getItem('amount_gl_items').getValue() || 0);
  const orderInvoiceData = (orderInvoice.data && orderInvoice.data.localData) ? orderInvoice.data.localData : [];
  const total = orderInvoiceData.length;
  const autoDistributeAmt = OB.PropertyStore.get('APRM_AutoDistributeAmt');

  if (autoDistributeAmt !== 'N' && autoDistributeAmt !== '"N"') {
    AP.showNoDistributeMessage(orderInvoice);
    amount = amount.subtract(glitemamt);
    amount = amount.add(creditamt);
    if (issotrx && AP.isMultiCurrency(form)) {
      if (amount.compareTo(ZERO()) === 0) {
        const exp = bd(form.getItem('expected_payment').getValue() || 0);
        if (exp.compareTo(ZERO()) > 0) amount = exp;
      }
    }
    for (let i = 0; i < total; i++) {
      const row = orderInvoiceData[i];
      if (row && typeof row === 'object' && Object.keys(row).length > 0) {
        const outstandingAmount = bd(row.outstandingAmount);
        if (outstandingAmount.signum() < 0) {
          negativeamt = negativeamt.add(outstandingAmount.abs());
        }
      }
    }
    if (amount.compareTo(negativeamt.negate()) > 0 && (onActualPaymentChange || payment)) {
      amount = amount.add(negativeamt);
    }
    // do not distribute again when the selection function runs for the rows selected here (Classic)
    orderInvoice.preventDistributingOnSelectionChanged = true;
    for (let i = 0; i < total; i++) {
      const row = orderInvoiceData[i];
      if (!row || typeof row !== 'object' || Object.keys(row).length === 0) continue;
      const editValues = orderInvoice.getEditValues(i);
      let writeoff = editValues ? editValues.writeoff : undefined;
      let amt = bd((editValues ? editValues.amount : 0) || 0);
      if (writeoff === null || writeoff === undefined) {
        writeoff = orderInvoice.getRecord(i).writeoff;
        amt = bd(orderInvoice.getRecord(i).amount || 0);
      }
      if (writeoff && issotrx) {
        amount = amount.subtract(amt);
        continue;
      }
      let outstandingAmount = bd(orderInvoice.getRecord(i).outstandingAmount);
      if (payment && !onActualPaymentChange && orderInvoice.getRecord(i).obSelected) {
        outstandingAmount = bd(orderInvoice.getRecord(i).amount);
      } else if (outstandingAmount.signum() < 0 && amount.signum() < 0) {
        if (outstandingAmount.abs().compareTo(amount.abs()) > 0) {
          differenceamt = outstandingAmount.subtract(amount);
          outstandingAmount = amount;
          amount = amount.subtract(differenceamt);
        }
      } else if (outstandingAmount.signum() > -1 && amount.signum() > -1 && outstandingAmount.compareTo(amount) > 0) {
        outstandingAmount = amount;
      }
      if (amount.signum() === 0) {
        if (outstandingAmount.signum() < 0 && (onActualPaymentChange || payment)) {
          orderInvoice.setEditValue(i, 'amount', num(outstandingAmount.toString()));
          orderInvoice.selectRecord(i);
        } else {
          orderInvoice.deselectRecord(i);
          orderInvoice.setEditValue(i, 'amount', num('0'));
        }
      } else if (amount.signum() === 1) {
        orderInvoice.setEditValue(i, 'amount', num(outstandingAmount.toString()));
        orderInvoice.selectRecord(i);
        if (outstandingAmount.signum() >= 0 || amount.signum() <= 0) {
          amount = amount.subtract(outstandingAmount);
        }
      } else if (outstandingAmount.signum() < 0) {
        orderInvoice.setEditValue(i, 'amount', num(outstandingAmount.toString()));
        orderInvoice.selectRecord(i);
        if (outstandingAmount.signum() <= 0 || amount.signum() <= 0) {
          amount = amount.subtract(outstandingAmount);
        }
      } else {
        orderInvoice.deselectRecord(i);
        orderInvoice.setEditValue(i, 'amount', num('0'));
      }
    }
    delete orderInvoice.preventDistributingOnSelectionChanged;
    AP.updateActualExpected(form, view);
  }
  // Classic #866: with an amount left over a grid that is not fully loaded, ask for its next page; its arrival
  // (orderInvoiceOnLoadGrid) distributes the rest of the amount.
  const loaded = orderInvoice.data || {};
  orderInvoice._aprmAutoDistributeInProgress = loaded.cachedRows < loaded.totalRows && amount.signum() !== 0;
  if (orderInvoice._aprmAutoDistributeInProgress && loaded.getRange) {
    loaded.getRange(loaded.cachedRows, loaded.cachedRows + 1);
  }
  AP.updateInvOrderTotal(form, orderInvoice);
};

AP.doSelectionChanged = (record, state, view) => {
  const form = view.theForm;
  const orderInvoice = AP.grid(form, 'order_invoice');
  let amount = bd(form.getItem('actual_payment').getValue() || 0);
  const distributedAmount = bd(form.getItem('amount_inv_ords').getValue() || 0);
  const issotrx = form.getItem('issotrx').getValue();
  let outstandingAmount = bd(record.outstandingAmount);
  const glitem = bd(form.getItem('amount_gl_items').getValue() || 0);
  const credit = bd(form.getItem('used_credit').getValue() || 0);
  const bslamount = bd(form.getItem('bslamount').getValue() || 0);

  // Exclude this row's own already-distributed amount from the pool so a re-fire of
  // selectionChanged on an already-assigned row stays idempotent (otherwise the row's
  // own amount, folded into amount_inv_ords, is subtracted from its own pool and the row
  // collapses to the leftover/overpayment).
  const ownCurrent = bd(orderInvoice.getEditedCell(record, 'amount') || 0);
  amount = amount.subtract(distributedAmount.subtract(ownCurrent)).subtract(glitem).add(credit);

  if (issotrx) {
    if (amount.signum() !== 0 && state) {
      if (outstandingAmount.signum() < 0 && amount.signum() < 0) {
        if (outstandingAmount.abs().compareTo(amount.abs()) > 0) outstandingAmount = amount;
      } else if (outstandingAmount.compareTo(amount) > 0) {
        outstandingAmount = amount;
      }
      orderInvoice.setEditValue(orderInvoice.getRecordIndex(record), 'amount', num(outstandingAmount.toString()));
    }
  } else if (state) {
    if (bslamount.compareTo(ZERO()) !== 0) {
      if (outstandingAmount.compareTo(amount) > 0) {
        orderInvoice.setEditValue(orderInvoice.getRecordIndex(record), 'amount', num(amount.toString()));
      } else {
        orderInvoice.setEditValue(orderInvoice.getRecordIndex(record), 'amount', num(outstandingAmount.toString()));
      }
    } else {
      orderInvoice.setEditValue(orderInvoice.getRecordIndex(record), 'amount', num(outstandingAmount.toString()));
    }
  }
  // Classic computes the totals once on a select all (for its last row); the New UI computes them on every row, with
  // the same result.
  AP.updateInvOrderTotal(form, orderInvoice);
  AP.updateActualExpected(form, view);
  AP.updateDifference(form, view);
  AP.applyBankAmountToConverted(form);
};

AP.doSelectionChangedCredit = (record, state, view) => {
  const form = view.theForm;
  const issotrx = form.getItem('issotrx').getValue();
  const grid = AP.grid(form, 'credit_to_use');
  const outstanding = bd(record.outstandingAmount);
  if (state) {
    grid.setEditValue(grid.getRecordIndex(record), 'paymentAmount', num(outstanding.toString()));
  } else {
    grid.setEditValue(grid.getRecordIndex(record), 'paymentAmount', num('0'));
  }
  AP.updateCreditTotal(form);
  AP.updateActualExpected(form, view);
  if (issotrx) {
    AP.distributeAmount(view, form, true);
  }
};

// Defers `fn` until after the freshly delivered grid rows have committed to the
// grid controller's read store. At onGridLoad firing time the controller-backed
// reads/writes (getRecord/getSelectedRecords/setEditValue) still see the pre-fetch
// rows, so any settling that reads or writes edited cells must run on the next
// tick. This mirrors the classic ordInvDataArrived deferral (isc.Timer.setTimeout).
AP.afterGridSettle = (grid, paramName, fn) => {
  if (grid && grid.fireOnPause) {
    grid.fireOnPause(GRID_SETTLE_ID + ':' + paramName, fn, GRID_SETTLE_DELAY);
  } else {
    fn();
  }
};

// Mirrors classic ordInvDataArrived: for each backend pre-selected order/invoice row
// (read from grid.getSelectedRecords() AFTER the deferral — classic also reads
// getSelectedRecords() after dataArrived), keep/seed its editable `amount` (its own
// amount, falling back to the outstanding) and re-assert selection, then refresh the
// invoice/order total.
AP.seedPreselectedOrderInvoice = (form, grid, selectedRecords) => {
  const selected = selectedRecords || (grid.getSelectedRecords ? grid.getSelectedRecords() : []);
  for (let i = 0; i < selected.length; i++) {
    const record = selected[i];
    if (!record || typeof record !== 'object') continue;
    const idx = grid.getRecordIndex(record);
    const ownAmount = bd(record.amount || 0);
    const outstanding = bd(record.outstandingAmount || 0);
    const delivered = grid._aprmDeliveredAmounts;
    let amount = ownAmount.compareTo(ZERO()) !== 0 ? ownAmount : outstanding;
    if (delivered && delivered.has(record.id)) {
      // A row selected again after a transaction type change takes the amount the server sent, not the one the user
      // edited before the change, as Classic (ordInvTransformData).
      amount = bd(delivered.get(record.id));
      delivered.delete(record.id);
    }
    grid.setEditValue(idx, 'amount', num(amount.toString()));
    grid.selectRecord(idx);
  }
  AP.updateInvOrderTotal(form, grid);
};

// Mirrors classic selectionChangedCredit for backend pre-selected credit rows: seed
// each selected credit's editable paymentAmount from its outstanding amount (classic
// creditOnLoadGrid leaves seeding to selectionChanged, which never fires for rows the
// datasource delivers already selected → new-#8).
AP.seedPreselectedCredit = (form, grid, selectedRecords) => {
  const selected = selectedRecords || (grid.getSelectedRecords ? grid.getSelectedRecords() : []);
  for (let i = 0; i < selected.length; i++) {
    const record = selected[i];
    if (!record || typeof record !== 'object') continue;
    const idx = grid.getRecordIndex(record);
    const outstanding = bd(record.outstandingAmount || 0);
    grid.setEditValue(idx, 'paymentAmount', num(outstanding.toString()));
  }
};

AP.orderInvoiceGridValidation = (item, validator, value, record) => {
  const view = item.grid ? item.grid.view : null;
  const messageBar = view ? view.messageBar : null;
  const outstanding = bd(record.outstandingAmount);
  const paidamount = bd(record.amount);
  if (!isNum(record.amount)) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_NotValidNumber'));
    return false;
  }
  if (outstanding.abs().compareTo(paidamount.abs()) < 0) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_MoreAmountThanOutstanding'));
    return false;
  }
  if (paidamount.signum() === 0 && record.writeoff === false) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_JSZEROUNDERPAYMENT'));
    return false;
  }
  if ((paidamount.signum() < 0 && outstanding.signum() > 0) || (paidamount.signum() > 0 && outstanding.signum() < 0)) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_ValueOutOfRange'));
    return false;
  }
  return true;
};

AP.creditValidation = (item, validator, value, record) => {
  const view = item.grid ? item.grid.view : null;
  const messageBar = view ? view.messageBar : null;
  const outstanding = bd(record.outstandingAmount);
  const paidamount = bd(record.paymentAmount);
  if (!isNum(record.paymentAmount)) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_NotValidNumber'));
    return false;
  }
  if (outstanding.abs().compareTo(paidamount.abs()) < 0) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('APRM_MoreAmountThanOutstanding'));
    return false;
  }
  if (paidamount.signum() === 0) {
    if (messageBar) messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('aprm_biggerthanzero'));
    return false;
  }
  return true;
};

AP.glItemAmountOnChange = (item, view, form, grid) => {
  const receivedInAmt = bd(grid.getEditedCell(item.rowNum, grid.getFieldByColumnName('received_in')) || 0);
  const paidOutAmt = bd(grid.getEditedCell(item.rowNum, grid.getFieldByColumnName('paid_out')) || 0);
  if (item.columnName === 'received_in' && receivedInAmt.signum() !== 0) {
    grid.setEditValue(item.rowNum, 'paidOut', num('0'));
  } else if (item.columnName === 'paid_out' && paidOutAmt.signum() !== 0) {
    grid.setEditValue(item.rowNum, 'receivedIn', num('0'));
  }
  AP.updateGLItemsTotal(form, view, item.rowNum, false);
  AP.updateActualExpected(form, view);
  AP.updateDifference(form, view);
  return true;
};

AP.orderInvoiceAmountOnChange = (item, view, form, grid) => {
  AP.updateActualExpected(form, view);
  AP.updateInvOrderTotal(form, grid);
};

AP.updateCreditOnChange = (item, view, form, grid) => {
  const issotrx = form.getItem('issotrx').getValue();
  AP.updateCreditTotal(form);
  if (issotrx) {
    AP.distributeAmount(view, form, true);
  }
  AP.updateDifference(form, view);
  AP.updateActualExpected(form, view);
  return true;
};

AP.refetchOrderInvoiceGrid = (form) => {
  const ordinvgrid = AP.grid(form, 'order_invoice');
  ordinvgrid.invalidateCache();
};

// Classic selectionChanged / selectionChangedCredit of the grids: skipped while the script itself selects rows
// (preventDistributingOnSelectionChanged) and paused per row.
AP.selectionFunction = (grid, pauseId, apply) => (record, state) => {
  if (grid.preventDistributingOnSelectionChanged) {
    return;
  }
  grid.fireOnPause(pauseId + record.id, () => apply(record, state), 200);
};

AP.registerGridHooks = (grid, paramName, view) => {
  if (paramName === 'order_invoice') {
    grid.onSelectionToggle(
      AP.selectionFunction(grid, 'selectionChanged', (record, state) => AP.doSelectionChanged(record, state, view))
    );
    grid.setColumnOnChange('amount', (item, v, form, g) => AP.orderInvoiceAmountOnChange(item, view, form, g));
    grid.setColumnValidator('amount', (item, validator, value, record) => AP.orderInvoiceGridValidation(item, validator, value, record));
  } else if (paramName === 'glitem') {
    // Received In / Paid Out run the change function the dictionary names (OB.APRM.AddPayment.glItemAmountOnChange).
  } else if (paramName === 'credit_to_use') {
    grid.onSelectionToggle(
      AP.selectionFunction(grid, 'selectionChangedCredit', (record, state) =>
        AP.doSelectionChangedCredit(record, state, view)
      )
    );
    grid.setColumnOnChange('paymentAmount', (item, v, form, g) => AP.updateCreditOnChange(item, view, form, g));
    grid.setColumnValidator('paymentAmount', (item, validator, value, record) => AP.creditValidation(item, validator, value, record));
  }
};

OB.APRM = OB.APRM || {};
OB.APRM.AddPayment = AP;
OB.APRM.AddPayment.onLoad = OB.NewUI.newUiSignature(async (process, view) => {
  const form = view.theForm;
  const payment = form.getItem('fin_payment_id').getValue();
  const issotrx = form.getItem('issotrx').getValue();
  const trxtype = AP.trxtype(form);

  form._mcShownPrev = false;
  form._mcSyncedOnce = false;

  const caller = view.callerField;
  const parentRecord =
    caller && caller.view && caller.view.callerField && caller.view.callerField.record
      ? caller.view.callerField.record
      : null;
  if (
    parentRecord &&
    typeof parentRecord.affinity !== 'undefined' &&
    typeof parentRecord.matchingType !== 'undefined'
  ) {
    view.theForm.addField({ name: 'bankStatementLineId', value: parentRecord.id });
    view.theForm.hideItem('bankStatementLineId');
  }

  AP.paymentMethodMulticurrency(view, form, !payment);
  AP.reloadLabels(form);

  AP.grid(form, 'glitem').fetchData();
  AP.grid(form, 'credit_to_use').fetchData();
  // Classic: every delivery of documents goes through ordInvTransformData, from the first one.
  AP.grid(form, 'order_invoice').dataProperties.transformData = AP.ordInvTransformData;

  form.isCreditAllowed =
    form.getItem('received_from').getValue() !== undefined &&
    form.getItem('received_from').getValue() !== null;
  AP.checkSingleActionAvailable(form);

  const overpaymentAction = form.getItem('overpayment_action');
  const map = overpaymentAction.getValueMap() || [];
  const original = {};
  for (const opt of map) {
    // A list option's value is its search key (CR, RE); its id is the record id.
    original[opt.value || opt.id] = opt.label;
  }
  form._overpaymentOriginalValueMap = original;

  if (issotrx) {
    form.focusInItem(form.getItem('actual_payment'));
  }
});
OB.APRM.AddPayment.onProcess = OB.NewUI.newUiSignature(async (process, view) => {
  const form = view.theForm;
  const orderInvoiceGrid = AP.grid(form, 'order_invoice');
  const glitemGrid = AP.grid(form, 'glitem');
  const receivedFrom = form.getItem('received_from').getValue();
  const currencyId = form.getItem('c_currency_id').getValue();
  const issotrx = form.getItem('issotrx').getValue();
  const finFinancialAccount = form.getItem('fin_financial_account_id').getValue();
  const amountInvOrds = bd(form.getItem('amount_inv_ords').getValue() || 0);
  const amountGLItem = bd(form.getItem('amount_gl_items').getValue() || 0);
  const total = bd(form.getItem('total').getValue() || 0);
  const actualPayment = bd(form.getItem('actual_payment').getValue() || 0);
  const overpaymentField = form.getItem('overpayment_action');
  const overpaymentAction = overpaymentField.getValue();
  const creditTotalItem = bd(form.getItem('used_credit').getValue() || 0);
  const document = AP.trxtype(form);
  const selectedRecords = orderInvoiceGrid.getSelectedRecords();
  const writeOffLimitPreference = OB.PropertyStore.get('WriteOffLimitPreference', view.windowId);

  let totalWriteOffAmount = ZERO();
  let totalOustandingAmount = ZERO();

  for (const rec of selectedRecords) {
    totalOustandingAmount = totalOustandingAmount.add(bd(rec.outstandingAmount));
  }

  const ordInvRows = (orderInvoiceGrid.data && orderInvoiceGrid.data.localData) ? orderInvoiceGrid.data.localData : [];
  for (let i = 0; i < ordInvRows.length; i++) {
    const editValues = orderInvoiceGrid.getEditValues(i);
    let writeoff = editValues ? editValues.writeoff : undefined;
    if (writeoff === null || writeoff === undefined) {
      writeoff = orderInvoiceGrid.getRecord(i).writeoff;
    }
    if (writeoff) {
      const writeOffLineAmount = bd(orderInvoiceGrid.getRecord(i).outstandingAmount || 0)
        .subtract(bd(orderInvoiceGrid.getEditedRecord(i).amount || 0));
      totalWriteOffAmount = totalWriteOffAmount.add(writeOffLineAmount);
    }
  }

  const fail = (label, title, text) => {
    view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, title || null, text || OB.I18N.getLabel(label));
    return { severity: 'error', text: text || OB.I18N.getLabel(label) };
  };

  if (overpaymentAction && receivedFrom === null) {
    return fail('APRM_CreditWithoutBPartner');
  }
  if (total.compareTo(ZERO()) < 0 && creditTotalItem.signum() !== 0) {
    return fail('APRM_CreditWithNegativeAmt');
  }
  if (
    actualPayment.compareTo(total.subtract(creditTotalItem)) > 0 &&
    totalOustandingAmount.compareTo(amountInvOrds.add(totalWriteOffAmount)) > 0
  ) {
    return fail('APRM_JSNOTALLAMOUTALLOCATED');
  }
  if (total.compareTo(actualPayment.add(creditTotalItem)) > 0) {
    return fail('APRM_JSMOREAMOUTALLOCATED');
  }
  if (
    creditTotalItem.compareTo(ZERO()) !== 0 &&
    total.compareTo(creditTotalItem) < 0 &&
    overpaymentField.isVisible && overpaymentField.isVisible() && overpaymentAction === 'CR'
  ) {
    return fail('APRM_MORECREDITAMOUNT');
  }
  if (
    document !== null && document !== '' &&
    (actualPayment.compareTo(ZERO()) === 0 || totalOustandingAmount.compareTo(ZERO()) === 0) &&
    amountGLItem.compareTo(ZERO()) === 0 &&
    view.parentWindow && view.parentWindow.windowId &&
    !overpaymentAction
  ) {
    return fail('APRM_ZEROAMOUNTPAYMENTTRANSACTION');
  }

  const glRows = (glitemGrid.data && glitemGrid.data.allRows) ? glitemGrid.data.allRows : [];
  for (let i = 0; i < glRows.length; i++) {
    const receivedInAmt = bd(glitemGrid.getEditedCell(i, glitemGrid.getFieldByColumnName('received_in')) || 0);
    const paidOutAmt = bd(glitemGrid.getEditedCell(i, glitemGrid.getFieldByColumnName('paid_out')) || 0);
    if (receivedInAmt.signum() === 0 && paidOutAmt.signum() === 0) {
      return fail('APRM_GLITEMSDIFFERENTZERO');
    }
  }

  const response = await callAction('org.openbravo.advpaymentmngt.actionHandler.AddPaymentOnProcessActionHandler', {
    issotrx,
    receivedFrom,
    currencyId,
    usesCredit: creditTotalItem.compareTo(ZERO()) !== 0,
    generatesCredit: overpaymentField.isVisible && overpaymentField.isVisible() && overpaymentAction === 'CR',
    selectedRecords,
    finFinancialAccount
  });
  const data = response && response.data ? response.data : {};

  if (data.message && data.message.severity === 'error') {
    return fail(null, data.message.title, data.message.text);
  }
  if (writeOffLimitPreference === 'Y' && num(totalWriteOffAmount.toString()) > num(data.writeofflimit)) {
    return fail('APRM_NotAllowWriteOff');
  }

  // All validations passed (client-side + the server pre-submit round-trip).
  // The grid parameters are Window-Reference, so the platform submits the
  // selection itself; returning undefined lets it proceed (do not call
  // view.executeProcess here, which would double-submit).
  return undefined;
});
OB.APRM.AddPayment.documentOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const document = AP.trxtype(form);
  const issotrx = form.getItem('issotrx');
  if (document === 'RCIN') {
    issotrx.setValue(true);
  } else {
    issotrx.setValue(false);
  }
  form.getItem('fin_paymentmethod_id').setValue(null);
  form.getItem('received_from').setValue(null);
  if (!view.parentWindow) {
    form.getItem('fin_financial_account_id').setValue(null);
  }
  AP.reloadLabels(form);
  AP.recalcDisplayLogicOrReadOnlyLogic(form, view, ['credit_to_use_display_logic', 'actual_payment_readonly_logic']);
  if (document !== '') {
    AP.refetchOrderInvoiceGrid(form);
    OB.RemoteCallManager.call(
      'org.openbravo.advpaymentmngt.actionHandler.AddPaymentDocumentNoActionHandler',
      { organization: form.getItem('ad_org_id').getValue(), issotrx: issotrx.getValue() },
      {},
      (response, data) => {
        if (!data || data.payment_documentno === null || data.payment_documentno === undefined) {
          return;
        }
        form.getItem('payment_documentno').setValue(data.payment_documentno);
      }
    );
  }
});
OB.APRM.AddPayment.organizationOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const organization = form.getItem('ad_org_id') ? form.getItem('ad_org_id').getValue() : '';
  form.getItem('fin_paymentmethod_id').setValue(null);
  form.getItem('received_from').setValue(null);
  form.getItem('fin_financial_account_id').setValue(null);
  if (organization !== '') {
    OB.RemoteCallManager.call(
      'org.openbravo.advpaymentmngt.actionHandler.AddPaymentOrganizationActionHandler',
      { organization },
      {},
      (response, data) => {
        if (!data || data.currency === null || data.currency === undefined) {
          return;
        }
        form.getItem('c_currency_id').setValueFromRecord({ id: data.currency, _identifier: data.currencyIdIdentifier });
        AP.refetchOrderInvoiceGrid(form);
      }
    );
  }
});
OB.APRM.AddPayment.currencyOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const trxtype = AP.trxtype(form);
  if (trxtype !== '') {
    AP.paymentMethodMulticurrency(view, form, true);
    AP.refetchOrderInvoiceGrid(form);
  }
});
OB.APRM.AddPayment.receivedFromOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const trxtype = AP.trxtype(form);
  const receivedFrom = form.getItem('received_from').getValue();
  const isSOTrx = form.getItem('issotrx').getValue();
  const financialAccount = form.getItem('fin_financial_account_id').getValue();
  const creditToUseGrid = form.getItem('credit_to_use');
  const creditGrid = creditToUseGrid && creditToUseGrid.canvas ? creditToUseGrid.canvas.viewGrid : null;

  if (creditGrid && creditGrid.getSelectedRecords().length > 0) {
    creditGrid.deselectAllRecords();
  }
  AP.recalcDisplayLogicOrReadOnlyLogic(form, view, ['credit_to_use_display_logic']);

  if (trxtype !== '') {
    OB.RemoteCallManager.call(
      'org.openbravo.advpaymentmngt.actionHandler.ReceivedFromPaymentMethodActionHandler',
      { receivedFrom, isSOTrx, financialAccount },
      {},
      (response, data) => {
        if (!data || data.paymentMethodId === null || data.paymentMethodId === undefined) {
          return;
        }
        if (data.paymentMethodId !== '') {
          const paymentMethodItem = form.getItem('fin_paymentmethod_id');
          paymentMethodItem.setValueFromRecord({ id: data.paymentMethodId, _identifier: data.paymentMethodName });
          OB.APRM.AddPayment.paymentMethodOnChange(paymentMethodItem, view, form, grid);
        }
      }
    );
    AP.refetchOrderInvoiceGrid(form);
  }
});
OB.APRM.AddPayment.paymentMethodOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const ordinvgrid = AP.grid(form, 'order_invoice');
  // Classic filters the documents by the payment method in the grid's Payment Method column filter.
  const defaultFilter = ordinvgrid.filterEditor.getEditForm().getValues();
  defaultFilter.paymentMethodName = item.getElementValue();
  AP.paymentMethodMulticurrency(view, form, true);
  AP.checkSingleActionAvailable(form);
  const trxtype = AP.trxtype(form);
  if (trxtype !== '') {
    ordinvgrid.setFilterEditorCriteria(defaultFilter);
    ordinvgrid.filterByEditor();
  }
  AP.recalcDisplayLogicOrReadOnlyLogic(form, view, ['c_currency_id_readonly_logic']);
});
OB.APRM.AddPayment.actualPaymentOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const issotrx = form.getItem('issotrx').getValue();
  if (issotrx) {
    AP.distributeAmount(view, form, true);
    AP.updateConvertedAmount(view, form, false);
  }
  if (form._pendingRecalcRateFromBSL) {
    const act = bd(form.getItem('actual_payment').getValue() || 0);
    if (act.compareTo(ZERO()) > 0) {
      form._bslApplying = true;
      AP.updateConvertedAmount(null, form, true);
      form._bslApplying = false;
      form._pendingRecalcRateFromBSL = false;
    }
  }
  AP.applyBankAmountToConverted(form);
});
OB.APRM.AddPayment.convertedAmountOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  AP.updateConvertedAmount(view, form, true);
});
OB.APRM.AddPayment.paymentDateOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  AP.paymentMethodMulticurrency(view, form, true);
});
OB.APRM.AddPayment.financialAccountOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  AP.paymentMethodMulticurrency(view, form, true);
  AP.checkSingleActionAvailable(form);
  AP.recalcDisplayLogicOrReadOnlyLogic(form, view, ['c_currency_id_readonly_logic']);
});
OB.APRM.AddPayment.conversionRateOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  if (form._bslApplying) return;
  AP.updateConvertedAmount(view, form, false);
});
OB.APRM.AddPayment.transactionTypeOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  if (item.getValue() === item.oldSelectedValue) {
    return;
  }
  item.oldSelectedValue = item.getValue();
  // Classic keeps the selected documents with their amounts, to select them again and redistribute their amounts
  // on the rows the new transaction type brings (ordInvTransformData).
  const ordinvgrid = AP.grid(form, 'order_invoice');
  const selectedRecords = ordinvgrid.getSelectedRecords();
  const editedSelectedRecords = [];
  for (let i = 0; i < selectedRecords.length; i++) {
    const editedRecord = Object.assign({}, ordinvgrid.getEditedRecord(ordinvgrid.getRecordIndex(selectedRecords[i])));
    editedRecord.ids = String(selectedRecords[i].id).replaceAll(' ', '').split(',');
    editedSelectedRecords.push(editedRecord);
  }
  ordinvgrid.editedSelectedRecords = editedSelectedRecords;
  ordinvgrid.changedTrxType = true;
  AP.refetchOrderInvoiceGrid(form);
});
OB.APRM.AddPayment.orderInvoiceOnLoadGrid = OB.NewUI.newUiSignature((grid, view, parameters) => {
  AP.registerGridHooks(grid, 'order_invoice', view);
  const form = view.theForm;
  const issotrx = form.getItem('issotrx').getValue();
  const payment = form.getItem('fin_payment_id').getValue();
  // Defer the settling work: at firing time the controller still holds the pre-fetch
  // rows (rowCount=0 phantom) and the selection is not yet committed. Re-read rows AND
  // selection INSIDE the deferral, once the delivered rows + pre-selection have landed.
  // This mirrors classic ordInvDataArrived, which reads getSelectedRecords() after
  // dataArrived (and defers distributeAmount via isc.Timer.setTimeout).
  AP.afterGridSettle(grid, 'order_invoice', () => {
    if (grid._aprmAutoDistributeInProgress) {
      // Classic #866 (ordInvDataArrived): the page asked for while distributing arrived: distribute the rest.
      AP.distributeAmount(view, form, false);
      return;
    }
    const selected = grid.getSelectedRecords ? grid.getSelectedRecords() : [];
    if (selected.length > 0) {
      AP.seedPreselectedOrderInvoice(form, grid, selected);
    } else if (issotrx || !payment) {
      AP.distributeAmount(view, form, false);
    } else {
      AP.updateInvOrderTotal(form, grid);
    }
    AP.tryToUpdateActualExpected(form, view, 'order_invoice');
  });
});
OB.APRM.AddPayment.glitemsOnLoadGrid = OB.NewUI.newUiSignature((grid, view, parameters) => {
  AP.registerGridHooks(grid, 'glitem', view);
  const form = view.theForm;
  // Classic (onLoad): the G/L items total follows the rows the user removes.
  grid.removeRecordClick = AP.removeRecordClick;
  if (!grid._aprmGlitemsLoaded) {
    grid._aprmGlitemsLoaded = true;
    // If the G/L Items grid contains records when first opened, its section is expanded (Classic).
    if (grid.getSelectedRecords() && grid.getSelectedRecords().length > 0) {
      form.getItem('7B6B5F5475634E35A85CF7023165E50B').expandSection();
    }
  }
  AP.afterGridSettle(grid, 'glitem', () => {
    AP.updateGLItemsTotal(form, null, 0, false);
    AP.tryToUpdateActualExpected(form, view, 'glitem');
  });
});
OB.APRM.AddPayment.creditOnLoadGrid = OB.NewUI.newUiSignature((grid, view, parameters) => {
  AP.registerGridHooks(grid, 'credit_to_use', view);
  const form = view.theForm;
  // Defer, then seed any backend pre-selected credit row's editable paymentAmount
  // (classic creditOnLoadGrid does not seed; selectionChangedCredit does, but never
  // fires for rows delivered already selected by the datasource → new-#8).
  AP.afterGridSettle(grid, 'credit_to_use', () => {
    const selected = grid.getSelectedRecords ? grid.getSelectedRecords() : [];
    AP.seedPreselectedCredit(form, grid, selected);
    AP.updateCreditTotal(form);
    AP.tryToUpdateActualExpected(form, view, 'credit_to_use');
  });
});
// Classic: removing a G/L item row recomputes the G/L items total.
AP.removeRecordClick = function (rowNum, record) {
  this.Super('removeRecordClick', rowNum, record);
  AP.updateGLItemsTotal(this.view.theForm, this.view, rowNum, true);
  AP.updateActualExpected(this.view.theForm, this.view);
};

// Classic new-row function of the G/L Item tab (AD_Tab.EM_OBUIAPP_NewFn): a copy of the first row with no amounts.
OB.APRM.AddPayment.addNewGLItem = function (grid) {
  const returnObject = Object.assign({}, grid.getRecord(0));
  returnObject.paidOut = 0;
  returnObject.receivedIn = 0;
  return returnObject;
};

/** Sorts a comma-separated list and removes its duplicates (Classic orderAndRemoveDuplicates). */
AP.orderAndRemoveDuplicates = (value) => {
  if (value === undefined || value === null || value === '') {
    return value;
  }
  return [...new Set(String(value).replaceAll(' ', '').split(','))].sort().join(', ');
};

/**
 * Classic ordInvTransformData: the document lists of each row sorted and without duplicates and, after a transaction
 * type change, the documents that were selected selected again. Classic means to redistribute their amounts on the new
 * rows, but the grid restores the copy of each row it saved before the amount was set, so the rows come back with the
 * amount the server sends (0): the New UI shows the same (decided 2026-12-08).
 */
AP.ordInvTransformData = function (newData) {
  const data = this.Super('transformData', arguments) || newData;
  const grid = this.dataSource.view.viewGrid;
  const checkContainsAny = (base, arrayCompare) => {
    const arrayBase = String(base).replaceAll(' ', '').split(',');
    return arrayCompare.some((id) => arrayBase.includes(String(id).trim()));
  };
  const reselected = grid.changedTrxType && grid.editedSelectedRecords && grid.editedSelectedRecords.length >= 1;
  grid._aprmDeliveredAmounts = new Map();
  for (let i = 0; i < data.length; i++) {
    const record = data[i];
    const ids = AP.orderAndRemoveDuplicates(record.id);
    record.id = ids;
    record.invoiceNo = AP.orderAndRemoveDuplicates(record.invoiceNo);
    record.salesOrderNo = AP.orderAndRemoveDuplicates(record.salesOrderNo);
    if (!reselected) {
      continue;
    }
    const matches = grid.editedSelectedRecords.filter((selected) => checkContainsAny(ids, selected.ids));
    if (matches.length > 0) {
      // Delivered as selected, as Classic adds it to the grid's selection, with the amount the server sends.
      record.obSelected = true;
      grid._aprmDeliveredAmounts.set(ids, isNum(record.amount) ? record.amount : 0);
      if (matches.some((selected) => selected.Writeoff)) {
        record.Writeoff = true;
      }
    }
  }
  grid.changedTrxType = false;
  return data;
};

OB.APRM.AddPayment.glItemTotalAmountOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  AP.updateActualExpected(form, view);
  AP.updateTotal(form);
});
OB.APRM.AddPayment.orderInvoiceTotalAmountOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  AP.updateActualExpected(form, view);
  AP.updateTotal(form);
});
})();
