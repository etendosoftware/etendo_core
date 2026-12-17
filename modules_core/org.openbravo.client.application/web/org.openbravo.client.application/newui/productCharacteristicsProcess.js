/*
 * New UI adaptation of the client logic of: Manage Variants and UpdateInvariants (manual process, handler
 * OB.ProductCharacteristics.updateInvariants).
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, isc, ...). The function keeps the name the
 * Application Dictionary references for Classic, which calls it with the Classic arguments. The New UI offers
 * every member it uses, so the code of testOnGridLoad is the Classic one. Adapted from Classic in UpdateInvariants:
 * Classic shows an UpdateInvariantCharacteristicsPopup (a SmartClient popup with a tree combo per invariant
 * characteristic); the New UI asks with openDynamicForm, one LIST field per characteristic with its values (the field
 * key is the characteristic id, its title the label), and the handler returns a promise so the process dialog waits.
 *
 * Classic counterpart: ../../../../../web/js/productCharacteristicsProcess.js
 */
OB.ProductCharacteristics = OB.ProductCharacteristics || {};

//Shows a message in order to notify that number of records is too high, so
//product characteristics should be changed.
OB.ProductCharacteristics.testOnGridLoad = function (grid) {
  var nRecordsReceived = grid.getData().getLength(),
      messageBar = grid.view.messageBar;
  if (nRecordsReceived == 0) {
    messageBar.setMessage(isc.OBMessageBar.TYPE_INFO, OB.I18N.getLabel('NoVariants'));
  }
};

OB.ProductCharacteristics.execute = function (params, view) {
  var selection = params.button.contextView.viewGrid.getSelectedRecords(),
    productId;

  // Retrieves the productId and sends it to the handler to obtain the product invariant characteristic data
  productId = selection[0].id;
  return callAction(params.actionHandler, {
    productId: productId,
    action: params.action
  }).then(function (response) {
    var data = (response && response.data) || {};
    // When the product invariant characteristic data is received, the popup can be created
    return OB.ProductCharacteristics.openPopup(data.productId || productId, data.productCharList || [], params, view);
  });
};

OB.ProductCharacteristics.updateInvariants = function (params, view) {
  params.actionHandler = 'org.openbravo.client.application.event.UpdateInvariantCharacteristicsHandler';
  params.adTabId = view.activeView.tabId;
  params.processId = 'A832A5DA28FB4BB391BDE883E928DFC5';
  params.action = 'INITIALIZE';
  return OB.ProductCharacteristics.execute(params, view);
};

/** Classic UpdateInvariantCharacteristicsPopup: one value per invariant characteristic, then the update. */
OB.ProductCharacteristics.openPopup = async function (productId, characteristicList, params, view) {
  var i,
    characteristic,
    fields = [],
    existingProdChValueById = {},
    collected,
    updatedValues = {},
    existingProdChValues = {},
    response,
    toRefList;

  toRefList = function (valueMap) {
    return Object.keys(valueMap || {}).map(function (value) {
      return { value: value, label: String(valueMap[value]) };
    });
  };
  for (i = 0; i < characteristicList.length; i++) {
    characteristic = characteristicList[i];
    existingProdChValueById[characteristic.id] = characteristic.existingProdChValue;
    fields.push({
      name: characteristic.id,
      id: characteristic.id,
      label: characteristic.title || characteristic.name,
      inputType: 'LIST',
      refList: toRefList(characteristic.valueMap),
      defaultValue: characteristic.selectedValue
    });
  }

  collected = await openDynamicForm({ title: 'Update Characteristics', fields: fields });
  // Cancel: Classic closes the popup and posts nothing.
  if (!collected) {
    return;
  }
  // Saves in updatedValues the product invariant values selected by the user
  for (i = 0; i < collected.length; i++) {
    updatedValues[collected[i].id] = collected[i].value;
    existingProdChValues[collected[i].id] = existingProdChValueById[collected[i].id];
  }
  // Send the updated values to the handler so that the product invariant selected values are updated
  response = await callAction(params.actionHandler, {
    productId: productId,
    updatedValues: updatedValues,
    existingProdChValues: existingProdChValues,
    action: 'UPDATE'
  });
  view.refresh(false, false);
  if (response && response.data && response.data.message) {
    view.view.messageBar.setMessage(response.data.message.severity, null, response.data.message.text);
  }
};
