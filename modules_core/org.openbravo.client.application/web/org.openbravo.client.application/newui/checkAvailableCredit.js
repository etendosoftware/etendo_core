/*
 * New UI implementation of the client logic of: Set New Currency.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../../../../../web/js/checkAvailableCredit.js
 */
OB.CheckAvailableCredit = OB.CheckAvailableCredit || {};

// Set New Currency (B5C942145F354ABEBC9F16235D80D776)
OB.CheckAvailableCredit.onLoad = OB.NewUI.newUiSignature(async (process, view) => {
  const GL_ITEM_PARAM = 'c_glitem_id';
  const HANDLER = 'org.openbravo.common.actionhandler.CheckAvailableCreditActionHandler';
  const form = view.theForm;
  const context = view.parentWindow.view.getContextInfo();
  const businessPartnerId = context.C_BPartner_ID || context.inpcBpartnerId;
  // The Currency parameter defaults to the BP currency (@BP_Currency_ID@). Its form value may
  // not be synced yet when onLoad runs, so fall back to the launching record's currency from the
  // context (keyed by inputName, e.g. inpbpCurrencyId — the same key onProcess reads). `null`
  // (not undefined) keeps the key in the JSON payload; the handler treats null/empty as
  // availableCredit:false. Classic always sends the key.
  const currencyId = form.getItem('C_Currency_ID').getValue() || context.inpbpCurrencyId || null;
  const glItem = form.getItem(GL_ITEM_PARAM);

  const callback = (response, data) => {
    if (data.availableCredit) {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_WARNING, null, OB.I18N.getLabel('BPCurrencyChange'));
      glItem.show();
      glItem.setRequired(true);
    } else {
      glItem.hide();
    }
    form.redraw();
    view.handleButtonsStatus();
  };

  OB.RemoteCallManager.call(HANDLER, {
    businessPartnerId: businessPartnerId,
    currencyId: currencyId
  }, {}, callback);
});
OB.CheckAvailableCredit.onProcess = OB.NewUI.newUiSignature(async (process, view) => {
  const form = view.theForm;
  const context = view.parentWindow.view.getContextInfo();
  const currencyFromId = context.inpbpCurrencyId;
  const currencyToId = form.getItem('C_Currency_ID').getValue();
  const glItemId = form.getItem('c_glitem_id').getValue();
  const setAmount = form.getItem('Amount').getValue();
  const currentBalance = context.inpsoCreditused;
  const foreignAmount = form.getItem('Foreign_Amount').getValue();

  if (currencyFromId !== currencyToId && glItemId && setAmount === true && currentBalance === 0 && foreignAmount !== 0) {
    const text = OB.I18N.getLabel('BPCurrencyChangeRate');
    view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, null, text);
    return { severity: 'error', text };
  }

  const response = await view.executeProcess();
  return response && response.message;
});
