/*
 * New UI implementation of the client logic of: Funds Transfer.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name.
 *
 * Classic counterpart: ../js/ob-aprm-fundsTransfer.js
 */
OB.APRM = OB.APRM || {};
OB.APRM.FundsTranfer = OB.APRM.FundsTranfer || {};

// Funds Transfer (CC73C4845CDC487395804946EACB225F)
OB.APRM.FundsTranfer.onLoad = async (process, view) => {
  const label = OB.I18N.getLabel('FundsTransfer');
  view.theForm.getItem('description').setValue(label);
};
OB.APRM.FundsTranfer.depositToOnChange = (item, view, form, grid) => {
  const HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.FundsTransferOnChangeDepositToActionHandler';

  const callback = (response, data) => {
    if (!data || !data.currencyID) {
      return;
    }
    const currencyTo = form.getItem('c_currency_to_id');
    currencyTo.setValueFromRecord({
      id: data.currencyID,
      _identifier: data.currencyISO
    });
    form.redraw();
  };

  OB.RemoteCallManager.call(HANDLER, { accountID: item.getValue() }, {}, callback);
};
