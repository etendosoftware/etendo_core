/*
 * New UI adaptation of the client logic of: Valued Stock Report.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The function keeps the name the
 * Application Dictionary references for Classic, which calls it with the Classic arguments. The New UI offers
 * every member it uses, so the code is the Classic one.
 *
 * Classic counterpart: ../js/etrvs-onchange.js
 */
OB.ETRVS = {};
OB.ETRVS.OnChange = {};

OB.ETRVS.OnChange.organizationOnChange = function(item, view, form) {
  var organization = form.getItem('AD_Org_ID')
      ? form.getItem('AD_Org_ID').getValue()
      : '', callback;

  callback = function(response, data, request) {
    form.getItem('C_Currency_ID').setValue(data.currency);
    form.getItem('C_Currency_ID').valueMap[data.currency] = data.currencyIdIdentifier;

    form.redraw();
  };

  if (organization !== '') {
    OB.RemoteCallManager.call(
      'org.openbravo.advpaymentmngt.actionHandler.AddPaymentOrganizationActionHandler',
      {
        organization: organization
      },
      {},
      callback
    );
  }

};
