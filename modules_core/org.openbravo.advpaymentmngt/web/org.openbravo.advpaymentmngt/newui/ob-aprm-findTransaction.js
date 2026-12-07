/*
 * New UI adaptation of the client logic of: Find Transactions to Match.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, BigDecimal, isc, ...). The functions keep the
 * names the Application Dictionary references for Classic, which calls them with the Classic arguments. The New UI
 * offers every member they use, so the code is the Classic one.
 *
 * Classic counterpart: ../js/ob-aprm-findTransaction.js
 */
OB.APRM = OB.APRM || {};

OB.APRM.FindTransactions = {};

OB.APRM.FindTransactions.onProcess = function(
  view,
  actionHandlerCall,
  clientSideValidationFail
) {
  var execute;

  execute = function(ok) {
    if (ok) {
      actionHandlerCall();
    } else {
      clientSideValidationFail();
    }
  };

  if (
    view &&
    typeof view.getContextInfo === 'function' &&
    view.callerField &&
    view.callerField.view &&
    typeof view.callerField.view.getContextInfo === 'function'
  ) {
    var i,
      trxSelection = view.getContextInfo().findtransactiontomatch._selection;

    if (trxSelection && trxSelection[0]) {
      var totalTrxAmt = BigDecimal.prototype.ZERO,
        blineAmt = new BigDecimal(String(view.callerField.record.amount)),
        hideSplitConfirmation = OB.PropertyStore.get(
          'APRM_MATCHSTATEMENT_HIDE_PARTIALMATCH_POPUP',
          view.windowId
        );
      for (i = 0; i < trxSelection.length; i++) {
        var trxDepositAmt = new BigDecimal(
            String(trxSelection[i].depositAmount)
          ),
          trxPaymentAmt = new BigDecimal(String(trxSelection[i].paymentAmount)),
          trxAmt = trxDepositAmt.subtract(trxPaymentAmt);
        totalTrxAmt = totalTrxAmt.add(trxAmt);
      }
      if (totalTrxAmt.compareTo(blineAmt) !== 0) {
        // Split required
        if (hideSplitConfirmation === 'Y') {
          // Continue with the match
          actionHandlerCall();
        } else {
          if (isc.isA.emptyObject(OB.TestRegistry.registry)) {
            isc.confirm(
              OB.I18N.getLabel('APRM_SplitBankStatementLineConfirm', [
                OB.Utilities.Number.JSToOBMasked(
                  blineAmt,
                  OB.Format.defaultNumericMask,
                  OB.Format.defaultDecimalSymbol,
                  OB.Format.defaultGroupingSymbol,
                  OB.Format.defaultGroupingSize
                ),
                OB.Utilities.Number.JSToOBMasked(
                  totalTrxAmt,
                  OB.Format.defaultNumericMask,
                  OB.Format.defaultDecimalSymbol,
                  OB.Format.defaultGroupingSymbol,
                  OB.Format.defaultGroupingSize
                )
              ]),
              execute
            );
          } else {
            execute(true);
          }
        }
      } else {
        // Continue with the match
        actionHandlerCall();
      }
    } else {
      // No Transaction selected
      view.messageBar.setMessage(
        isc.OBMessageBar.TYPE_ERROR,
        null,
        OB.I18N.getLabel('APRM_SELECT_RECORD_ERROR')
      );
      clientSideValidationFail();
    }
  }
};
