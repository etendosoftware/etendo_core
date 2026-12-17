/*
 * New UI adaptation of the client logic of: Open Close Periods (manual process, handler OB.OpenClose.openClose).
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The handler keeps the name the
 * Application Dictionary references for Classic, which calls it as handler(params, view) with no dialog of its own.
 * Adapted from Classic:
 * - Classic shows an OpenClosePeriodProcessPopup (a SmartClient popup with an Action combo); the New UI asks for the
 *   action with openDynamicForm, a LIST field filled by the same ACTION_COMBO call.
 * - The handler returns a promise that ends when the user answered and the server replied, so the process dialog
 *   waits for it.
 * - The period status field classes of the Classic file (PeriodControlStatus_Field, PeriodStatus_Field) belong to a
 *   window, not to the process, and are not adapted here.
 *
 * Classic counterpart: web/js/periodControlStatus.js (core)
 */
OB.OpenClose = OB.OpenClose || {};

OB.OpenClose.execute = function (params, view) {
  var i,
    selection = params.button.contextView.viewGrid.getSelectedRecords(),
    recordIdList = [];

  for (i = 0; i < selection.length; i++) {
    recordIdList.push(selection[i].id);
  }

  return OB.OpenClose.openPopup(recordIdList, view, params);
};

OB.OpenClose.openClose = function (params, view) {
  params.actionHandler = 'org.openbravo.client.application.event.OpenClosePeriodHandler';
  params.adTabId = view.activeView.tabId;
  params.processId = 'A832A5DA28FB4BB391BDE883E928DFC5';
  return OB.OpenClose.execute(params, view);
};

/** Classic OpenClosePeriodProcessPopup: the action combo, then the request with the chosen action. */
OB.OpenClose.openPopup = async function (recordIdList, view, params) {
  var combo, data, valueMap, refList, collected, response;

  // Classic getActionList
  combo = await callAction(params.actionHandler, { recordIdList: recordIdList, action: 'ACTION_COMBO' });
  data = combo && combo.data;
  if (!data) {
    return;
  }
  valueMap = (data.actionComboBox && data.actionComboBox.valueMap) || {};
  refList = Object.keys(valueMap).map(function (value) {
    return { value: value, label: String(valueMap[value]) };
  });

  collected = await openDynamicForm({
    title: 'Process Request',
    fields: [
      {
        name: 'Action',
        label: OB.I18N.getLabel('Action'),
        inputType: 'LIST',
        refList: refList,
        // Classic defaultToFirstOption
        defaultValue: data.actionComboBox.defaultValue || (refList[0] && refList[0].value)
      }
    ]
  });
  // Cancel: Classic closes the popup and posts nothing.
  if (!collected) {
    return;
  }

  response = await callAction(params.actionHandler, {
    closePeriodStepId: data.nextStepId,
    recordIdList: recordIdList,
    action: collected[0].value
  });
  if (response && response.data && response.data.message) {
    view.getView(params.adTabId).messageBar.setMessage(
      response.data.message.severity,
      null,
      response.data.message.text
    );
  }
  view.refresh(false, false);
};
