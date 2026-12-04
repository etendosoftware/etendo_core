/*
 * New UI implementation of the client logic of: Find Transactions to Match.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/ob-aprm-findTransaction.js
 */
OB.APRM = OB.APRM || {};
OB.APRM.FindTransactions = OB.APRM.FindTransactions || {};

// Find Transactions to Match (154CB4F9274A479CB38A285E16984539)
OB.APRM.FindTransactions.onProcess = OB.NewUI.newUiSignature(async (process, view) => {
  const HIDE_POPUP_PROPERTY = 'APRM_MATCHSTATEMENT_HIDE_PARTIALMATCH_POPUP';
  const NO_RECORD_LABEL = 'APRM_SELECT_RECORD_ERROR';
  const SPLIT_CONFIRM_LABEL = 'APRM_SplitBankStatementLineConfirm';

  const formatAmount = (amount) =>
    OB.Utilities.Number.JSToOBMasked(
      amount,
      OB.Format.defaultNumericMask,
      OB.Format.defaultDecimalSymbol,
      OB.Format.defaultGroupingSymbol,
      OB.Format.defaultGroupingSize
    );

  const contextInfo = view.getContextInfo();
  const trxParameter = contextInfo && contextInfo.findtransactiontomatch;
  const trxSelection = trxParameter && trxParameter._selection;

  if (!trxSelection || !trxSelection[0]) {
    view.messageBar.setMessage(
      isc.OBMessageBar.TYPE_ERROR,
      null,
      OB.I18N.getLabel(NO_RECORD_LABEL)
    );
    return { severity: 'error', text: OB.I18N.getLabel(NO_RECORD_LABEL) };
  }

  const blineAmt = new BigDecimal(String(view.callerField.record.amount));
  let totalTrxAmt = BigDecimal.prototype.ZERO;
  for (const trx of trxSelection) {
    const trxDepositAmt = new BigDecimal(String(trx.depositAmount));
    const trxPaymentAmt = new BigDecimal(String(trx.paymentAmount));
    totalTrxAmt = totalTrxAmt.add(trxDepositAmt.subtract(trxPaymentAmt));
  }

  const splitRequired = totalTrxAmt.compareTo(blineAmt) !== 0;
  if (!splitRequired) {
    return (await view.executeProcess())?.message;
  }

  const hideSplitConfirmation =
    OB.PropertyStore.get(HIDE_POPUP_PROPERTY, view.windowId) === 'Y';
  if (hideSplitConfirmation) {
    return (await view.executeProcess())?.message;
  }

  const confirmed = await confirm(
    OB.I18N.getLabel(SPLIT_CONFIRM_LABEL, [
      formatAmount(blineAmt),
      formatAmount(totalTrxAmt)
    ])
  );
  if (!confirmed) {
    return { severity: 'error', text: '' };
  }
  return (await view.executeProcess())?.message;
});
