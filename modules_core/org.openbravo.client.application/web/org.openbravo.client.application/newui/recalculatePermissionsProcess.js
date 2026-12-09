/*
 * New UI adaptation of the client logic of: Recalculate Role Permissions (manual process, handler
 * OB.RoleInheritance.recalculatePermissions).
 *
 * Loaded by the New UI (not by Classic) from this module's newui/manifest.json. The handler keeps the name the
 * Application Dictionary references for Classic, which calls it as handler(params, view) with no dialog of its own.
 * The New UI offers the members it uses (isc.confirm, isc.showPrompt, OB.RemoteCallManager, the window message bar),
 * so the code is the Classic one. Adapted from Classic: the handler returns a promise that ends when the user
 * answered and the server replied, so the process dialog waits for it, and the processing prompt has no SmartClient
 * loading image (the New UI shows its own indicator).
 *
 * Classic counterpart: web/js/recalculatePermissionsProcess.js (core)
 */
OB.RoleInheritance = OB.RoleInheritance || {};

/**
 * A generic function used to make a remote call to the server side using the passed parameters
 */
OB.RoleInheritance.execute = function (params, view, done) {
  var callback;
  callback = function (rpcResponse, data, rpcRequest) {
    isc.clearPrompt();
    if (data.message.severity === 'success') {
      view.view.messageBar.setMessage(isc.OBMessageBar.TYPE_SUCCESS, data.message.title, data.message.text);
    } else {
      view.view.messageBar.setMessage(isc.OBMessageBar.TYPE_ERROR, data.message.title, data.message.text);
    }
    //refresh child tabs
    view.view.refresh();
    if (done) {
      done();
    }
  };
  // Retrieves the role id and sends it to the handler to recalculate
  OB.RemoteCallManager.call(
    params.actionHandler,
    {
      roles: params.roles
    },
    {},
    callback
  );
  isc.showPrompt(OB.I18N.getLabel('OBUIAPP_PROCESSING'));
};

/**
 * Retrieves the list of roles selected by the user and performs a request to the server in order to
 * recalculate their permissions
 */
OB.RoleInheritance.recalculatePermissions = function (params, view) {
  var i,
    isTemplate,
    message,
    messagetxt,
    name,
    selection = params.button.contextView.viewGrid.getSelectedRecords(),
    roles = [];
  for (i = 0; i < selection.length; i++) {
    roles.push(selection[i].id);
  }
  params.roles = roles;
  params.actionHandler = 'org.openbravo.role.inheritance.RecalculatePermissionsHandler';
  if (selection.length == 1) {
    name = selection[0].name;
    isTemplate = selection[0].template;
    if (isTemplate) {
      message = 'RecalculateTemplateRolePermissions';
    } else {
      message = 'RecalculateRolePermissions';
    }
    messagetxt = OB.I18N.getLabel(message, [name]);
  } else {
    messagetxt = OB.I18N.getLabel('RecalculateMultipleRolesPermissions');
  }
  return new Promise(function (resolve) {
    isc.confirm(
      messagetxt,
      {
        isModal: true,
        showModalMask: true,
        title: OB.I18N.getLabel('RecalculatePermissions')
      },
      function (clickedOK) {
        if (clickedOK) {
          OB.RoleInheritance.execute(params, view, resolve);
        } else {
          resolve();
        }
      }
    );
  });
};
