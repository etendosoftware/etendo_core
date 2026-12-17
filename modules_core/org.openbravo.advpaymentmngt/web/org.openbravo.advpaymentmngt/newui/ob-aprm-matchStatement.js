/*
 * New UI implementation of the client logic of: Match Statement.
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The file runs once per
 * process dialog with the process script context in scope (OB, callAction, BigDecimal, ...). Functions
 * are registered under the names the Application Dictionary already references for Classic, or by
 * process/parameter identifier under OB.NewUI when the hook has no Classic name. A function under a Classic
 * name is wrapped with OB.NewUI.newUiSignature: it was written with the New UI arguments, not the Classic ones.
 *
 * Classic counterpart: ../js/ob-aprm-matchStatement.js
 */
OB.APRM = OB.APRM || {};
OB.APRM.MatchStatement = OB.APRM.MatchStatement || {};
OB.NewUI = OB.NewUI || {};
OB.NewUI.parameters = OB.NewUI.parameters || {};
OB.NewUI.parameters["4EDC18E376BB4EEB937AE1F1EF4EB8B1"] = OB.NewUI.parameters["4EDC18E376BB4EEB937AE1F1EF4EB8B1"] || {};

// Match Statement (86F0B1EBE2BC48E3ACF458768D14CC99)
(() => {
// Selection function of the Match Statement grid (AD_Tab.EM_OBUIAPP_Selection), bound by its Classic name: it
// recomputes the visibility of Unmatch Selected with the function the grid's onGridLoad leaves on the grid.
OB.APRM = OB.APRM || {};
OB.APRM.MatchStatement = OB.APRM.MatchStatement || {};
OB.APRM.MatchStatement.selectionChanged = (grid, record, state) => {
  if (grid.refreshUnmatchVisibility) {
    grid.refreshUnmatchVisibility();
  }
};
OB.APRM.MatchStatement.onLoad = OB.NewUI.newUiSignature(async (process, view) => {
  const UNMATCH_BUTTON_VALUE = 'UN';
  const UNMATCH_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.UnMatchSelectedTransactionsActionHandler';
  const ALGORITHM_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.MatchStatementOnLoadActionHandler';
  const GET_PREFERENCE_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.MatchStatementOnLoadGetPreferenceActionHandler';
  const ADD_PREFERENCE_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.MatchStatementOnLoadPreferenceActionHandler';

  const grid = view.theForm.getItem('match_statement').canvas.viewGrid;

  const showResultMessage = function(data) {
    if (!data || !data.message) {
      return;
    }
    const severity = data.message.severity;
    if (severity === 'error') {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, data.message.title, data.message.text);
    } else if (severity === 'success') {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_SUCCESS, data.message.title, data.message.text);
    } else if (severity === 'warning') {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_WARNING, data.message.title, data.message.text);
    }
  };

  view.cancelButton.hide();
  view.parentElement.parentElement.closeButton.hide();

  // Classic sends each selected record with its bslUpdated as a Date (serialized in UTC), which the
  // handler compares with the line's update time; the grid row holds it as a string with an offset.
  const toUnmatchRecord = function(record) {
    return Object.assign({}, record, {
      bslUpdated: record.bslUpdated ? new Date(record.bslUpdated) : record.bslUpdated
    });
  };

  // Classic sends the selected records as the grid holds them now: a line that is no longer loaded
  // (e.g. filtered out after a refresh) is not sent, and the loaded ones carry their current values.
  const loadedSelectedRecords = function() {
    return (grid.getSelectedRecords() || [])
      .map(function(record) {
        return grid.getEditedRecord(grid.getRecordIndex(record));
      })
      .filter(function(record) {
        return Boolean(record);
      });
  };

  const buttons = view.popupButtons.members;
  let unmatchButton;
  for (let i = 0; i < buttons.length; i++) {
    if (buttons[i]._buttonValue === UNMATCH_BUTTON_VALUE) {
      unmatchButton = buttons[i];
      break;
    }
  }
  if (unmatchButton) {
    view.unmatchButton = unmatchButton;
    unmatchButton.hide();
    unmatchButton.action = function() {
      OB.RemoteCallManager.call(
        UNMATCH_HANDLER,
        { bankStatementLineIds: loadedSelectedRecords().map(toUnmatchRecord) },
        {},
        function(response, data) {
          view.onRefreshFunction(view);
          showResultMessage(data);
        }
      );
    };
  }

  const addPreference = function() {
    OB.RemoteCallManager.call(ADD_PREFERENCE_HANDLER, {}, {}, function() {});
  };

  // Classic holds the grid's requests until the matching algorithm has run, so the user never sees the lines
  // before they are matched.
  grid.dataSourceOrig = grid.dataSource;
  grid.dataSource = null;
  const runAlgorithm = function(ok) {
    const params = { executeMatching: ok };
    if (view.sourceView && view.sourceView.getContextInfo) {
      params.context = view.sourceView.getContextInfo();
    }
    OB.RemoteCallManager.call(ALGORITHM_HANDLER, {}, params, function(response, data) {
      if (data && data.responseActions) {
        OB.Utilities.Action.executeJSON(data.responseActions, null, null, view);
      }
      // The grid as it is now (onLoad may have run before it existed).
      const matchGrid = view.theForm.getItem('match_statement').canvas.viewGrid;
      matchGrid.dataSource = grid.dataSourceOrig;
      matchGrid.filterByEditor();
    });
  };

  OB.RemoteCallManager.call(GET_PREFERENCE_HANDLER, {}, {}, function(response, data) {
    if (data && !data.preference) {
      view.messageBar.setMessage(
        isc.OBMessageBar.TYPE_INFO,
        null,
        OB.I18N.getLabel('APRM_GRID_PERSIST_MESSAGE'),
        [
          {
            label: OB.I18N.getLabel('OBUIAPP_NeverShowMessageAgain'),
            onClick: function() {
              view.messageBar.hide();
              addPreference();
            }
          }
        ]
      );
    }
  });

  isc.confirm(OB.I18N.getLabel('APRM_AlgorithmConfirm'), runAlgorithm);
});
OB.APRM.MatchStatement.onProcess = OB.NewUI.newUiSignature(async (process, view) => {
  return undefined;
});
OB.APRM.MatchStatement.onRefresh = OB.NewUI.newUiSignature((view) => {
  const grid = view.theForm.getItem('match_statement').canvas.viewGrid;
  grid.invalidateCache();
  view.theForm.redraw();
});
OB.NewUI.parameters["4EDC18E376BB4EEB937AE1F1EF4EB8B1"].onGridLoad = (grid, view, parameters) => {
  const FIND_PROCESS_ID = '154CB4F9274A479CB38A285E16984539';
  const ADD_PROCESS_ID = 'E68790A7B65F4D45AB35E2BAE34C1F39';
  const CHECK_CHANGED_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.CheckRecordChangedActionHandler';
  const UNMATCH_TRANSACTION_HANDLER =
    'org.openbravo.advpaymentmngt.actionHandler.UnMatchTransactionActionHandler';
  const SEARCH_LABEL = 'APRM_MATCHTRANSACTION_SEARCH_BUTTON';
  const ADD_LABEL = 'APRM_MATCHTRANSACTION_ADD_BUTTON';
  const DELETE_LABEL = 'APRM_MATCHTRANSACTION_DELETE_BUTTON';

  const showError = function(data) {
    if (data && data.message && data.message.severity === 'error') {
      view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, data.message.title, data.message.text);
      return true;
    }
    return false;
  };

  const recordUpdated = function(record) {
    const updated = new Date();
    if (record.bslUpdated) {
      updated.setTime(new Date(record.bslUpdated).getTime());
    }
    return updated;
  };

  const refreshUnmatchVisibility = function() {
    const selection = grid.getSelectedRecords() || [];
    let hasCleared = false;
    for (let i = 0; i < selection.length; i++) {
      // Classic checks the loaded row (current values); a selected line no longer loaded does not count.
      const record = grid.getEditedRecord(grid.getRecordIndex(selection[i]));
      if (record && record.cleared) {
        hasCleared = true;
        break;
      }
    }
    if (!view.unmatchButton) {
      return;
    }
    if (hasCleared) {
      view.unmatchButton.show();
    } else {
      view.unmatchButton.hide();
    }
  };

  const openMatchProcess = function(record, processId, label) {
    OB.RemoteCallManager.call(
      CHECK_CHANGED_HANDLER,
      { bankStatementLineId: record.id, updated: recordUpdated(record) },
      {},
      function(response, data) {
        view.onRefreshFunction(view);
        if (showError(data)) {
          return;
        }
        view.openProcess({
          // Classic `callerField: me`: the row button's record and the grid's view.
          callerField: { record: record, view: view },
          paramWindow: true,
          processId: processId,
          windowId: view.windowId,
          externalParams: {
            bankStatementLineId: record.id,
            transactionDate: record.transactionDate
          },
          windowTitle: OB.I18N.getLabel(label)
        });
      }
    );
  };

  const clearTransaction = function(record) {
    OB.RemoteCallManager.call(
      UNMATCH_TRANSACTION_HANDLER,
      { bankStatementLineId: record.id, updated: recordUpdated(record) },
      {},
      function(response, data) {
        view.onRefreshFunction(view);
        showError(data);
      }
    );
  };

  // Classic selects the row of the button clicked (selectSingleRecord) before running its action.
  const onRow = function(record, action) {
    return function() {
      grid.selectSingleRecord(record);
      action();
    };
  };

  grid.setRowActions(function(ctx) {
    const record = ctx.record;
    return {
      buttons: [
        {
          icon: 'search',
          prompt: OB.I18N.getLabel(SEARCH_LABEL),
          disabled: !!record.cleared,
          action: onRow(record, function() {
            openMatchProcess(record, FIND_PROCESS_ID, SEARCH_LABEL);
          })
        },
        {
          icon: 'add',
          prompt: OB.I18N.getLabel(ADD_LABEL),
          disabled: !!record.cleared,
          action: onRow(record, function() {
            openMatchProcess(record, ADD_PROCESS_ID, ADD_LABEL);
          })
        },
        {
          icon: 'clearRight',
          prompt: OB.I18N.getLabel(DELETE_LABEL),
          disabled: !record.cleared,
          action: onRow(record, function() {
            clearTransaction(record);
          })
        }
      ]
    };
  });

  // The selection function of the tab (OB.APRM.MatchStatement.selectionChanged) reads it from the grid.
  grid.refreshUnmatchVisibility = refreshUnmatchVisibility;

  // Classic recomputes the Unmatch Selected visibility whenever the grid redraws its rows.
  refreshUnmatchVisibility();
};
})();
