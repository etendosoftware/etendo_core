/*
 *************************************************************************
 * The contents of this file are subject to the Openbravo  Public  License
 * Version  1.1  (the  "License"),  being   the  Mozilla   Public  License
 * Version 1.1  with a permitted attribution clause; you may not  use this
 * file except in compliance with the License. You  may  obtain  a copy of
 * the License at http://www.openbravo.com/legal/license.html
 * Software distributed under the License  is  distributed  on  an "AS IS"
 * basis, WITHOUT WARRANTY OF ANY KIND, either express or implied. See the
 * License for the specific  language  governing  rights  and  limitations
 * under the License.
 * The Original Code is Openbravo ERP.
 * The Initial Developer of the Original Code is Openbravo SLU
 * All portions are Copyright (C) 2026 Openbravo SLU
 * All Rights Reserved.
 * Contributor(s):  ______________________________________.
 ************************************************************************
 */
package org.openbravo.buildvalidation;

import java.util.ArrayList;
import java.util.List;

import org.openbravo.database.ConnectionProvider;

/**
 * This validation is related to the race condition in M_UPDATE_INVENTORY that could create several
 * M_STORAGE_DETAIL records for the same product, locator, attribute set instance, UOM and product
 * UOM when the product UOM is null.
 * 
 * The M_STORAGE_DETAIL_UN unique index now treats a null product UOM as a single value, so it
 * cannot be created if the table already contains duplicated records. This validation stops the
 * update and lists the affected records so they can be fixed before applying the new index.
 */
public class DuplicatedStorageDetail extends BuildValidation {

  @Override
  public List<String> execute() {
    ConnectionProvider cp = getConnectionProvider();
    ArrayList<String> errors = new ArrayList<String>();
    try {
      if (DuplicatedStorageDetailData.existsDuplicatedStorageDetail(cp)) {
        DuplicatedStorageDetailData[] duplicates = DuplicatedStorageDetailData
            .duplicatedStorageDetail(cp);
        errors.add("Due to a database constraint modification, it is no longer allowed to have "
            + "more than one record in M_STORAGE_DETAIL (Stock) for the same product, storage bin, "
            + "attribute set instance, UOM and product UOM, even when the product UOM is null. "
            + "There exists data in your database that does not fit this new constraint. "
            + "Please merge the quantities of the duplicated records and remove the extra ones. "
            + "Review the following:");
        for (DuplicatedStorageDetailData duplicate : duplicates) {
          errors.add(" Client: " + duplicate.client + ", Product: " + duplicate.product
              + ", Storage Bin: " + duplicate.locator + ", Records: " + duplicate.duplicates);
        }
      }
    } catch (Exception e) {
      return handleError(e);
    }
    return errors;
  }
}
