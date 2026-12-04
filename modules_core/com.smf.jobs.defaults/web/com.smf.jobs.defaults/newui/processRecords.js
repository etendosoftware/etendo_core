/*
 * New UI implementation of the client logic of: Process Invoices, Process Orders, Process Shipment.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../processRecords.js
 */
OB.Jobs = OB.Jobs || {};
OB.Jobs.ProcessInvoices = OB.Jobs.ProcessInvoices || {};
OB.Jobs.ProcessOrders = OB.Jobs.ProcessOrders || {};
OB.Jobs.ProcessShipment = OB.Jobs.ProcessShipment || {};

// Process Invoices (272C8D38EF3245BF882E623CE92AB4E7)
OB.Jobs.ProcessInvoices.onLoad = OB.NewUI.newUiSignature((_process, view) => {
  const INVOICE_DEFAULTS_HANDLER = 'com.smf.jobs.defaults.ProcessInvoicesDefaults';
  const INVOICE_TABLE_ID = '318';
  const form = view.theForm;
  const docActionField = form.getItem('DocAction');
  const voidDateField = form.getItem('VoidDate');
  const voidAcctDateField = form.getItem('VoidAccountingDate');
  const supplierReferenceField = form.getItem('POReference');
  const selectedRecords = view.selectedRecords || [];
  const documentStatuses = [];
  const documentActions = [];

  for (let i = 0; i < selectedRecords.length; i++) {
    const record = selectedRecords[i];
    if (!documentStatuses.includes(record.documentStatus)) {
      documentStatuses.push(record.documentStatus);
    }
    if (!documentActions.includes(record.documentAction)) {
      documentActions.push(record.documentAction);
    }
  }

  voidDateField.hide();
  voidAcctDateField.hide();
  supplierReferenceField.hide();

  OB.RemoteCallManager.call(
    INVOICE_DEFAULTS_HANDLER,
    { documentStatuses: documentStatuses, isProcessing: '', tableId: INVOICE_TABLE_ID },
    {},
    (response, data, request) => {
      const actions = data.actions || [];
      const currentValues = docActionField.getValueMap();
      const newValues = {};

      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        const match = currentValues.find((option) => option.value === action || option.id === action);
        if (match) {
          newValues[action] = match.label;
        }
      }

      docActionField.setValueMap(newValues);
      // Avoid setting an action that is on the record(s) but not in the dropdown list.
      if (newValues[documentActions[0]]) {
        docActionField.setValueProgrammatically(documentActions[0]);
      } else {
        docActionField.setValueProgrammatically(docActionField.getFirstOptionValue());
      }
    }
  );
});
OB.Jobs.ProcessInvoices.onChangeDocumentAction = OB.NewUI.newUiSignature((item, view, form, grid) => {
  const PURCHASE_INVOICE_WINDOW_ID = '183';
  const VOID = 'VO';
  const REVERSE_CORRECT = 'RC';
  const docActionField = form.getItem('DocAction');
  const docAction = docActionField.getValue();
  const selectedRecords = (view.getSelection && view.getSelection()) || [];
  const isVoidLikeAction = docAction === VOID || docAction === REVERSE_CORRECT;

  if (view.windowId === PURCHASE_INVOICE_WINDOW_ID && isVoidLikeAction) {
    form.getItem('VoidDate').show();
    form.getItem('VoidAccountingDate').show();
    if (selectedRecords.length < 2) {
      form.getItem('POReference').show();
    }
  }
});

// Process Orders (8DF818E471394C01A6546A4AB7F5E529)
OB.Jobs.ProcessOrders.onLoad = OB.NewUI.newUiSignature(async (process, context) => {
  const selectedRecords = context.selectedRecords;
  const tabId = context?.tabId || '';

  const values = Object.values(selectedRecords);

  const documentStatuses = Array.from(new Set(values.map(record => record.documentStatus)));

  const isProcessing = values.some(record => (record.processing || record.isprocessing || 'N') === 'Y') ? 'Y' : '';

  const queryParams = new URLSearchParams({
    _action: 'com.smf.jobs.defaults.ProcessOrdersDefaults',
  });

  const payload = {
    documentStatuses,
    isProcessing,
    tabId,
  };

  const { ok, data, status } = await Metadata.kernelClient.post(`?${queryParams}`, payload);

  if (!ok) {
    throw new Error(`HTTP error! status: ${status}`);
  }

  return {
    DocAction: data.actions,
  };
});

// Process Shipment (33338B1F2C4F499EBA4F5547BE0B2A4E)
OB.Jobs.ProcessShipment.onLoad = OB.NewUI.newUiSignature((_process, view) => {
  const SHIPMENT_DEFAULTS_HANDLER = 'com.smf.jobs.defaults.ProcessShipmentDefaults';
  const SHIPMENT_TABLE_ID = '319';
  const form = view.theForm;
  const docActionField = form.getItem('DocAction');
  const selectedRecords = view.selectedRecords || [];
  const documentStatuses = [];
  const documentActions = [];

  for (let i = 0; i < selectedRecords.length; i++) {
    const record = selectedRecords[i];
    if (!documentStatuses.includes(record.documentStatus)) {
      documentStatuses.push(record.documentStatus);
    }
  }

  OB.RemoteCallManager.call(
    SHIPMENT_DEFAULTS_HANDLER,
    { documentStatuses: documentStatuses, isProcessing: '', tableId: SHIPMENT_TABLE_ID },
    {},
    (response, data, request) => {
      const actions = data.actions || [];
      const currentValues = docActionField.getValueMap();
      const newValues = {};

      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        const match = currentValues.find((option) => option.value === action || option.id === action);
        if (match) {
          newValues[action] = match.label;
        }
      }

      docActionField.setValueMap(newValues);
      // Avoid setting an action that is on the record(s) but not in the dropdown list.
      if (newValues[documentActions[0]]) {
        docActionField.setValueProgrammatically(documentActions[0]);
      } else {
        docActionField.setValueProgrammatically(docActionField.getFirstOptionValue());
      }

      // If the OK button is not enabled but there are actions to select, enable it.
      if (actions.length > 0 && view.okButton && !view.okButton.isEnabled()) {
        view.okButton.enable();
      }
    }
  );
});
