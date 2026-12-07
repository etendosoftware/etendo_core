/*
 * New UI adaptation of the client logic of: Validate Costing Rule.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The functions keep the names the
 * Application Dictionary references for Classic, which calls them with the Classic arguments. The New UI
 * offers every member it uses, so the code is the Classic one.
 *
 * Classic counterpart: ../../../../../web/js/validateCostingRuleProcess.js
 */
OB.ValidateCostingRule = {};


OB.ValidateCostingRule.onLoad = function (view) {
  view.messageBar.setMessage(isc.OBMessageBar.TYPE_INFO, null, OB.I18N.getLabel('CostingRuleHelp'));
};


OB.ValidateCostingRule.onProcess = function (view, actionHandlerCall, clientSideValidationFail) {
  var callbackOnProcessActionHandler, execute;
  callbackOnProcessActionHandler = function (response, data, request) {
    execute = function (ok) {
      if (ok) {
        actionHandlerCall();
      } else {
        view.parentElement.parentElement.closeClick();
      }
    };
    if (data.message.text) {
      isc.confirm(data.message.text, execute);
    } else {
      actionHandlerCall();
    }
  };
  view.messageBar.setMessage(isc.OBMessageBar.TYPE_INFO, null, OB.I18N.getLabel('CostingRuleHelp'));
  OB.RemoteCallManager.call('org.openbravo.costing.CostingRuleProcessOnProcessHandler', {
    ruleId: view.parentWindow.view.lastRecordSelected.id
  }, {}, callbackOnProcessActionHandler);
};
