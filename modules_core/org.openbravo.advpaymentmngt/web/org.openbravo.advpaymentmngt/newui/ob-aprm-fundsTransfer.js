/*
 * New UI adaptation of the client logic of: Funds Transfer.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, BigDecimal, isc, ...). The functions keep the
 * names the Application Dictionary references for Classic, which calls them with the Classic arguments. The New UI
 * offers every member they use, so the code is the Classic one.
 *
 * Classic counterpart: ../js/ob-aprm-fundsTransfer.js
 */
OB.APRM = OB.APRM || {};

OB.APRM.FundsTranfer = {
  depositToOnChange: function(item, view, form, grid) {
    // the callback called after the server side call returns
    var callback = function(response, data, request) {
      var currencyTo = form.getItem('c_currency_to_id');
      if (!currencyTo.valueMap) {
        currencyTo.valueMap = {};
      }
      currencyTo.valueMap[data.currencyID] = data.currencyISO;
      currencyTo.setValue(data.currencyID);

      // redraw popup after field change to update display logic
      form.redraw();
    };
    // do a server side call and on return call the callback
    OB.RemoteCallManager.call(
      'org.openbravo.advpaymentmngt.actionHandler.FundsTransferOnChangeDepositToActionHandler',
      {
        accountID: item.getValue()
      },
      {},
      callback
    );
  },
  onLoad: function(view) {
    var form = view.theForm,
      description = form.getItem('description');

    description.setValue(OB.I18N.getLabel('FundsTransfer'));
  }
};
