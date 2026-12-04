/*
 * New UI implementation of the client logic of: Validate Costing Rule.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../../../../../web/js/validateCostingRuleProcess.js
 */
OB.ValidateCostingRule = OB.ValidateCostingRule || {};

// Validate Costing Rule (45ED6D0400FD42BEA9771C549A9AE8AB)
OB.ValidateCostingRule.onLoad = OB.NewUI.newUiSignature(async (process, view) => {
  view.messageBar.setMessage("info", null, OB.I18N.getLabel("CostingRuleHelp"));
});
OB.ValidateCostingRule.onProcess = OB.NewUI.newUiSignature(async (process, view) => {
  const PRECHECK_HANDLER = "org.openbravo.costing.CostingRuleProcessOnProcessHandler";
  const EXECUTE_HANDLER = "org.openbravo.costing.CostingRuleProcessActionHandler";
  view.messageBar.setMessage("info", null, OB.I18N.getLabel("CostingRuleHelp"));
  const ruleId = view.recordIds && view.recordIds[0];
  const runExecution = async () => {
    const response = await callAction(EXECUTE_HANDLER, { M_Costing_Rule_ID: ruleId }, { queryParams: { processId: process.id } });
    return response.data && response.data.message;
  };
  const precheck = await callAction(PRECHECK_HANDLER, { ruleId });
  const precheckMessage = precheck.data && precheck.data.message;
  const confirmText = precheckMessage && precheckMessage.text;
  if (!confirmText) {
    return await runExecution();
  }
  const accepted = await confirm(confirmText);
  if (!accepted) {
    return { severity: "info", text: "" };
  }
  return await runExecution();
});
