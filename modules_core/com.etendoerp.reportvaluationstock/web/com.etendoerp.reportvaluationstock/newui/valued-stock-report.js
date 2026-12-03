/*
 * New UI implementation of the Valued Stock Report client logic.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the same names the Application Dictionary already references for Classic, so
 * OBUIAPP_Parameter.OnChangeFunction = 'OB.ETRVS.OnChange.organizationOnChange' resolves to this code.
 *
 * Classic counterpart: ../js/etrvs-onchange.js
 */
OB.ETRVS = OB.ETRVS || {};
OB.ETRVS.OnChange = OB.ETRVS.OnChange || {};

/**
 * When the organization changes, sets the currency of that organization.
 */
OB.ETRVS.OnChange.organizationOnChange = (item, view, form, grid) => {
  const ORG_FIELD = 'AD_Org_ID';
  const CURRENCY_FIELD = 'C_Currency_ID';
  const ACTION_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.AddPaymentOrganizationActionHandler';

  const orgItem = form.getItem(ORG_FIELD);
  const organization = orgItem ? orgItem.getValue() : '';

  if (!organization) {
    console.log('There is no organization');
    console.log('organization: ', organization);
    return;
  }

  const callback = (response, data) => {
    console.log('response: ', response);
    console.log('data: ', data);
    const currencyItem = form.getItem(CURRENCY_FIELD);
    currencyItem.setValue(data.currency);

    const valueMap = currencyItem.getValueMap() || [];
    const nextMap = valueMap.filter(option => option.value !== data.currency);
    nextMap.push({
      id: data.currency,
      value: data.currency,
      label: data.currencyIdIdentifier,
    });
    currencyItem.setValueMap(nextMap);

    form.redraw();
  };

  OB.RemoteCallManager.call(
    ACTION_HANDLER,
    { organization: organization },
    {},
    callback,
  );
};
