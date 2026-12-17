/*
 * New UI implementation of the client logic of: Etendo Payment Execution.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/received_in-paid_out-onchange.js
 */
OB.EAPM = OB.EAPM || {};
OB.EAPM.OnChangeFunctions = OB.EAPM.OnChangeFunctions || {};

// Etendo Payment Execution (60F1E2DEB1B544908CDD4CF99ACA80EB)
(() => {
// @module-scope
const EAPM_POPUP_ACTION = "EAPM_Popup";
const SECOND_HANDLER = "com.etendoerp.advpaymentmngt.actionHandler.PaymentExecutionProcessActionHandler";
const PAYMENT_PICK_GRID = "payment_pick";
const SEVERITY_SUCCESS = "success";
const SEVERITY_ERROR = "error";
const GENERIC_ERROR = "Error executing the process";

const refreshPaymentGrid = () => {
  OB.Utilities.Action.executeJSON([{ refreshGrid: {} }, { refreshGridParameter: { gridName: PAYMENT_PICK_GRID } }]);
};

const handleExecutionResponse = (data) => {
  if (!data) {
    messageBar.setMessage(SEVERITY_ERROR, null, GENERIC_ERROR);
    return;
  }
  if (data.success) {
    refreshPaymentGrid();
    messageBar.setMessage(SEVERITY_SUCCESS, null, data.message);
  } else {
    messageBar.setMessage(SEVERITY_ERROR, null, data.error || GENERIC_ERROR);
  }
};

OB.Utilities.Action.set(EAPM_POPUP_ACTION, async (actionData) => {
  const collected = await openDynamicForm({
    title: actionData.executionProcessName,
    fields: actionData.processParameters,
  });
  if (!collected) {
    return;
  }
  OB.RemoteCallManager.call(
    SECOND_HANDLER,
    { _params: actionData, processParameters: collected },
    {},
    (rpcResponse, data) => handleExecutionResponse(data)
  );
});
OB.EAPM.OnChangeFunctions.ReceivedInPaidOutOnChange = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const RECEIVED_IN = "received_in";
  const PAID_OUT = "paid_out";

  const itemName = item.name;
  const itemValue = item.getValue();

  if (itemName === RECEIVED_IN) {
    form.getItem(PAID_OUT).setValue(!itemValue);
  }

  if (itemName === PAID_OUT) {
    form.getItem(RECEIVED_IN).setValue(!itemValue);
  }
});
})();
