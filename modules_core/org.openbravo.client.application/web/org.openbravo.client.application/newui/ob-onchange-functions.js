/*
 * New UI adaptation of the client logic of: Aging Balance Process Definition for Payables and Receivables.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The functions keep the names the
 * Application Dictionary references for Classic, which calls them with the Classic arguments. The New UI offers
 * every member they use, so the code is the Classic one. The other functions of the Classic file belong to
 * windows, not to processes.
 *
 * Classic counterpart: ../js/utilities/ob-onchange-functions.js
 */
OB.OnChange = OB.OnChange || {};

OB.OnChange.agingProcessDefinitionOverdue = function(item, view, form, grid) {
  var column1 = form.getItem('Column1').getValue();
  var column2 = form.getItem('Column2').getValue();
  var column3 = form.getItem('Column3').getValue();
  var column4 = form.getItem('Column4').getValue();
  if (
    column1 &&
    column2 &&
    column3 &&
    column4 &&
    !(column1 < column2 && column2 < column3 && column3 < column4)
  ) {
    item.setValue('');
    view.messageBar.setMessage(
      isc.OBMessageBar.TYPE_WARNING,
      null,
      OB.I18N.getLabel('OBUIAPP_OverdueNotValid')
    );
  } else {
    view.messageBar.hide();
  }
};

//**  {{{OB.OnChange.agingProcessDefinitionOrganization}}}**
//Used to select the General Ledger in use by the selected Organization
OB.OnChange.agingProcessDefinitionOrganization = function(
  item,
  view,
  form,
  grid
) {
  var organization = form.getItem('Organization');
  var gl = form.getItem('AccSchema');
  var callbackGetGLbyOrganization;
  callbackGetGLbyOrganization = function(response, data, request) {
    gl.valueMap = gl.valueMap || {};
    gl.valueMap[data.response.value] = data.response.identifier;
    gl.setValue(data.response.value);
  };

  OB.RemoteCallManager.call(
    'org.openbravo.common.actionhandler.AgingGeneralLedgerByOrganizationActionHandler',
    {
      organization: organization.getValue()
    },
    {},
    callbackGetGLbyOrganization
  );
};
