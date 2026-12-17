/*
 * New UI implementation of the client logic of: Add Transaction.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/ob-aprm-addTransaction.js
 */
OB.APRM = OB.APRM || {};
OB.APRM.AddTransaction = OB.APRM.AddTransaction || {};

// Add Transaction (E68790A7B65F4D45AB35E2BAE34C1F39)
OB.APRM.AddTransaction.onLoad = OB.NewUI.newUiSignature(async (process, view) => {
  const bankStatementLineId = view.callerField.record.id;
  view.theForm.addField({
    name: 'bankStatementLineId',
    reference: '10'
  });
  view.theForm.hideItem('bankStatementLineId');
  view.theForm
    .getItem('ad_org_id_process')
    .setValue(view.theForm.getItem('ad_org_id').getValue());
  return { bankStatementLineId: bankStatementLineId };
});
OB.APRM.AddTransaction.onProcess = OB.NewUI.newUiSignature(async (process, view) => {
  const TYPE_DEPOSIT = 'BPD';
  const TYPE_WITHDRAWAL = 'BPW';
  const record = view.callerField && view.callerField.record;

  // Classic guard: only the Match Statement launch (record.match) gates the submit.
  if (!record || !record.match) {
    return undefined;
  }

  // The process-form values must be read through `view.theForm.getItem(<columnName>)`.
  // `view.getContextInfo()` spreads `form.getValues()`, which is keyed by the parameter
  // DISPLAY name (e.g. "Deposit Amount"), NOT the column name — so `info.depositamt`
  // would be `undefined`. `getItem(columnName)` resolves columnName -> parameter.name
  // and coerces Amount references to a Number (see verification note V1).
  const form = view.theForm;
  const toNumber = (v) => (typeof v === 'number' ? v : Number(v) || 0);
  const blineAmt = toNumber(record.amount);
  const trxAmt =
    toNumber(form.getItem('depositamt').getValue()) -
    toNumber(form.getItem('withdrawalamt').getValue());
  const paymentId = form.getItem('fin_payment_id').getValue();
  const glitemId = form.getItem('c_glitem_id').getValue();
  const trxType = form.getItem('trxtype').getValue();

  if (
    (trxType === TYPE_DEPOSIT || trxType === TYPE_WITHDRAWAL) &&
    !glitemId &&
    !paymentId
  ) {
    const text = OB.I18N.getLabel('APRM_INVALID_TRANSACTION');
    view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, text);
    return { severity: 'error', text: text };
  }

  if (trxAmt === blineAmt) {
    return undefined;
  }

  const hideSplitConfirmation = OB.PropertyStore.get(
    'APRM_MATCHSTATEMENT_HIDE_PARTIALMATCH_POPUP',
    view.windowId
  );
  if (hideSplitConfirmation === 'Y') {
    return undefined;
  }

  const formatAmount = (amount) =>
    OB.Utilities.Number.JSToOBMasked(
      amount,
      OB.Format.defaultNumericMask,
      OB.Format.defaultDecimalSymbol,
      OB.Format.defaultGroupingSymbol,
      OB.Format.defaultGroupingSize
    );

  const confirmed = await confirm(
    OB.I18N.getLabel('APRM_SplitBankStatementLineConfirm', [
      formatAmount(blineAmt),
      formatAmount(trxAmt)
    ])
  );

  if (!confirmed) {
    return { severity: 'error', text: '' };
  }
  return undefined;
});
OB.APRM.AddTransaction.trxTypeOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const TYPE_DEPOSIT = 'BPD';
  const TYPE_WITHDRAWAL = 'BPW';
  const value = item.getValue();
  const depositamt = form.getItem('depositamt');
  const withdrawalamt = form.getItem('withdrawalamt');

  if (value === TYPE_WITHDRAWAL) {
    depositamt.setDisabled(true);
    withdrawalamt.setDisabled(false);
    depositamt.setValue(0);
  } else if (value === TYPE_DEPOSIT) {
    depositamt.setDisabled(false);
    withdrawalamt.setDisabled(true);
    withdrawalamt.setValue(0);
  } else {
    depositamt.setDisabled(false);
    withdrawalamt.setDisabled(false);
    form.getItem('description').setValue('');
  }
});
OB.APRM.AddTransaction.trxDateOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  form.getItem('dateacct').setValue(item.getValue());
});
OB.APRM.AddTransaction.paymentOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.AddTransactionOnChangePaymentActionHandler';

  const callback = (response, data) => {
    if (!data) {
      return;
    }
    form.getItem('description').setValue(data.description);
    form.getItem('depositamt').setValue(data.depositamt);
    form.getItem('withdrawalamt').setValue(data.paymentamt);
    form.getItem('c_bpartner_id').setValue(data.cBpartnerId);
  };

  OB.RemoteCallManager.call(
    HANDLER,
    {
      strPaymentId: item.getValue(),
      // The handler reads strDescription as a string: an empty description must be sent, not dropped.
      strDescription: form.getItem('description').getValue() ?? ''
    },
    {},
    callback
  );
});
OB.APRM.AddTransaction.glitemOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.GLItemTransactionActionHandler';

  const callback = (response, data) => {
    if (!data) {
      return;
    }
    form.getItem('description').setValue(data.description);
  };

  OB.RemoteCallManager.call(
    HANDLER,
    {
      strGLItemId: item.getValue(),
      // The handler reads strDescription as a string: an empty description must be sent, not dropped.
      strDescription: form.getItem('description').getValue() ?? ''
    },
    {},
    callback
  );
});
OB.APRM.AddTransaction.amtOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  if (form.getItem('trxtype').getValue() === 'BF') {
    if (item.name === 'depositamt') {
      form.getItem('withdrawalamt').setValue(0);
    } else if (item.name === 'withdrawalamt') {
      form.getItem('depositamt').setValue(0);
    }
  }
});
OB.APRM.AddTransaction.organizationOnChangeFunction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  form.getItem('ad_org_id_process').setValue(form.getItem('ad_org_id').getValue());
});
