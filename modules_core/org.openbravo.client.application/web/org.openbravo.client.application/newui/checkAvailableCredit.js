/*
 * New UI adaptation of the client logic of: Set New Currency.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The functions keep the names the
 * Application Dictionary references for Classic, which calls them with the Classic arguments. The New UI
 * offers every member it uses, so the code is the Classic one.
 *
 * Classic counterpart: ../../../../../web/js/checkAvailableCredit.js
 */
OB.CheckAvailableCredit = {};

OB.CheckAvailableCredit.onLoad = function (view) {
  var callback, form = view.theForm,
      businessPartnerId = view.parentWindow.view.getContextInfo().C_BPartner_ID,
      currencyId = form.getItem('C_Currency_ID').getValue();

  callback = function (response, data, request) {
    if (data.availableCredit) {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_WARNING, null, OB.I18N.getLabel('BPCurrencyChange'));
      form.getItem('c_glitem_id').visible = true;
      form.getItem('c_glitem_id').setRequired(true);
      if (form.getItem('c_glitem_id').textBoxStyle.indexOf('Required') == -1) {
        form.getItem('c_glitem_id').textBoxStyle += 'Required';
      }
    } else {
      form.getItem('c_glitem_id').visible = false;
    }
    form.redraw();
    if (view) {
      view.handleButtonsStatus();
    }
  };

  OB.RemoteCallManager.call('org.openbravo.common.actionhandler.CheckAvailableCreditActionHandler', {
    businessPartnerId: businessPartnerId,
    currencyId: currencyId
  }, {}, callback);
};

OB.CheckAvailableCredit.onProcess = function (view, actionHandlerCall, clientSideValidationFail) {
  var form = view.theForm,
      currencyFromId = view.parentWindow.view.getContextInfo().inpbpCurrencyId,
      currencyToId = form.getItem('C_Currency_ID').getValue(),
      glItemId = form.getItem('c_glitem_id').getValue(),
      setAmount = form.getItem("Amount").getValue(),
      currentBalance = view.parentWindow.view.getContextInfo().inpsoCreditused,
      foreignAmount = form.getItem('Foreign_Amount').getValue();

  if (currencyFromId !== currencyToId && glItemId && setAmount === true && currentBalance === 0 && foreignAmount !== 0) {
    view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, OB.I18N.getLabel('BPCurrencyChangeRate'));
    return clientSideValidationFail();
  } else {
    actionHandlerCall();
  }
};
