/*
 * New UI implementation of the client logic of: Valued Stock Report.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/etrvs-onchange.js
 */
OB.ETRVS = OB.ETRVS || {};
OB.ETRVS.OnChange = OB.ETRVS.OnChange || {};

// Valued Stock Report (71E00A0E964E43AE81C5AFBCDCA5F87C)
OB.ETRVS.OnChange.organizationOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const ORG_FIELD = 'AD_Org_ID';
  const CURRENCY_FIELD = 'C_Currency_ID';
  const ACTION_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.AddPaymentOrganizationActionHandler';

  const orgItem = form.getItem(ORG_FIELD);
  const organization = orgItem ? orgItem.getValue() : '';

  if (!organization) {
    console.log("There is no organization");
    console.log("organization: ", organization);
    return;
  }

  const callback = (response, data) => {
    console.log("response: ", response);
    console.log("data: ", data);
    const currencyItem = form.getItem(CURRENCY_FIELD);
    currencyItem.setValue(data.currency);

    const valueMap = currencyItem.getValueMap() || [];
    const nextMap = valueMap.filter((option) => option.value !== data.currency);
    nextMap.push({
      id: data.currency,
      value: data.currency,
      label: data.currencyIdIdentifier,
    });
    currencyItem.setValueMap(nextMap);

    form.redraw();
  };

  OB.RemoteCallManager.call(ACTION_HANDLER, { organization: organization }, {}, callback);
});
