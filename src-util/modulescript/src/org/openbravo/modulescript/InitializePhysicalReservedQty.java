/*
 *************************************************************************
 * The contents of this file are subject to the Etendo License
 * (the "License"), you may not use this file except in compliance with
 * the License.
 * You may obtain a copy of the License at
 * https://github.com/etendosoftware/etendo_core/blob/main/legal/Etendo_license.txt
 * Software distributed under the License is distributed on an
 * "AS IS" basis, WITHOUT WARRANTY OF ANY KIND, either express or
 * implied. See the License for the specific language governing rights
 * and limitations under the License.
 * All portions are Copyright © 2021–2026 FUTIT SERVICES, S.L
 * All Rights Reserved.
 * Contributor(s): Futit Services S.L.
 *************************************************************************
 */

package org.openbravo.modulescript;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.openbravo.database.ConnectionProvider;

/**
 * Initializes C_ORDERLINE.QTYPHYSICALRESERVED for the order lines that already had reservations
 * before the column existed. The value is taken from the completed or on hold reservations of the
 * line or, if there are none, from the last closed one. A draft reservation updated after that
 * closed one holds no stock, so the line is left with zero.
 */
public class InitializePhysicalReservedQty extends ModuleScript {

  private static final Logger log4j = LogManager.getLogger();

  @Override
  public void execute() {
    try {
      ConnectionProvider cp = getConnectionProvider();
      int updated = InitializePhysicalReservedQtyData.initializePhysicalReservedQty(cp);
      log4j.info("Initialized the physical reserved quantity of " + updated + " order line(s).");
    } catch (Exception e) {
      handleError(e);
    }
  }

  @Override
  protected ModuleScriptExecutionLimits getModuleScriptExecutionLimits() {
    return new ModuleScriptExecutionLimits("0", null, new OpenbravoVersion(26, 4, 0));
  }

  @Override
  protected boolean executeOnInstall() {
    return false;
  }
}
