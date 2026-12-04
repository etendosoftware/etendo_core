/*
 * New UI implementation of the client logic of: Aging Balance Process Definition for Payables.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/utilities/ob-onchange-functions.js
 */
OB.OnChange = OB.OnChange || {};

// Aging Balance Process Definition for Payables (EB4C4053F3B94A17A08D1DD7E89CEB7E)
OB.OnChange.agingProcessDefinitionOrganization = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const organization = form.getItem('Organization');
  const gl = form.getItem('AccSchema');
  OB.RemoteCallManager.call(
    'org.openbravo.common.actionhandler.AgingGeneralLedgerByOrganizationActionHandler',
    { organization: organization.getValue() },
    {},
    (response, data, request) => {
      gl.setValueFromRecord({ id: data.response.value, _identifier: data.response.identifier });
    }
  );
});
OB.OnChange.agingProcessDefinitionOverdue = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const column1 = form.getItem('Column1').getValue();
  const column2 = form.getItem('Column2').getValue();
  const column3 = form.getItem('Column3').getValue();
  const column4 = form.getItem('Column4').getValue();
  const allSet = column1 && column2 && column3 && column4;
  const ascending = column1 < column2 && column2 < column3 && column3 < column4;
  if (allSet && !ascending) {
    item.setValue('');
    view.messageBar.setMessage(
      isc.OBMessageBar.TYPE_WARNING,
      null,
      OB.I18N.getLabel('OBUIAPP_OverdueNotValid')
    );
  } else {
    view.messageBar.hide();
  }
});
