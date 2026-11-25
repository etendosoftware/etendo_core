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
 * All portions are Copyright (C) 2018-2020 Openbravo SLU
 * All Rights Reserved.
 * Contributor(s):  ______________________________________.
 ************************************************************************
 */

package org.openbravo.common.actionhandler.createlinesfromprocess;

/**
 * MIGRATED TO HIBERNATE 6
 * - Replaced org.hibernate.criterion.* with jakarta.persistence.criteria.*
 * - This file was automatically migrated from Criteria API to JPA Criteria API
 * - Review and test thoroughly before committing
 */

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.codehaus.jettison.json.JSONArray;
import org.codehaus.jettison.json.JSONException;
import org.codehaus.jettison.json.JSONObject;
import org.openbravo.base.exception.OBException;
import org.openbravo.base.provider.OBProvider;
import org.openbravo.base.structure.BaseOBObject;
import org.openbravo.client.kernel.ComponentProvider;
import org.openbravo.dal.core.OBContext;
import org.openbravo.dal.service.OBCriteria;
import org.openbravo.dal.service.OBDal;
import org.openbravo.dal.service.Projections;
import org.openbravo.dal.service.Restrictions;
import org.openbravo.model.common.invoice.Invoice;
import org.openbravo.model.common.invoice.InvoiceLine;
import org.openbravo.model.common.order.OrderLine;
import org.openbravo.model.materialmgmt.transaction.ShipmentInOutLine;

import jakarta.enterprise.context.Dependent;
import jakarta.enterprise.inject.Any;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;

@Dependent
public class CreateInvoiceLinesFromProcess {
  private static final Logger log = LogManager.getLogger();

  @Inject
  @Any
  private Instance<CreateLinesFromProcessHook> createLinesFromProcessHooks;

  // The class of the objects from which the invoice lines will be created
  private Class<? extends BaseOBObject> linesFromClass;
  // Last Line number of the Processing Line
  private Long lastLineNo = 0L;

  /**
   * This process copies the selected Lines into the Invoice that is being processed by this same
   * Process
   * <ul>
   * <li>1. Update Invoice and Invoice Line related information</li>
   * <li>2. Copy product and attributes</li>
   * <li>3. Calculate amounts and UOM's</li>
   * <li>4. Calculate Prices based on price list</li>
   * <li>5. Calculate Acc and Def Plan from Product</li>
   * <li>6. Recalculate Taxes</li>
   * </ul>
   *
   * @param selectedLinesParam
   *          Order/InOut Lines selected by the user from which the invoice lines will be created
   * @param currentInvoice
   *          The invoice currently being created
   * @param selectedLinesFromClass
   *          The class of the lines being copied (Order/InOut)
   *
   * @return The number of invoice lines created by the process
   */
  public int createInvoiceLinesFromDocumentLines(final JSONArray selectedLinesParam,
      final Invoice currentInvoice, final Class<? extends BaseOBObject> selectedLinesFromClass) {
    OBContext.setAdminMode(true);
    try {
      validateAndSetLinesFromClassOrThrowException(selectedLinesFromClass);
      // Initialize the line number with the last one in the processing invoice.
      lastLineNo = getLastLineNoOfCurrentInvoice(currentInvoice);
      return createInvoiceLines(currentInvoice,
          getLinesToProcess(selectedLinesParam, currentInvoice));
    } catch (Exception e) {
      OBDal.getInstance().rollbackAndClose();
      throw new OBException(e);
    } finally {
      OBContext.restorePreviousMode();
    }
  }

  private void validateAndSetLinesFromClassOrThrowException(
      final Class<? extends BaseOBObject> clazz) {
    if (clazz.isAssignableFrom(OrderLine.class)
        || clazz.isAssignableFrom(ShipmentInOutLine.class)) {
      this.linesFromClass = clazz;
    } else {
      throw new OBException("CreateLinesFromProccessInvalidDocumentType");
    }
  }

  private Long getLastLineNoOfCurrentInvoice(final Invoice currentInvoice) {
    OBCriteria<InvoiceLine> obc = OBDal.getInstance().createCriteria(InvoiceLine.class);
    obc.add(Restrictions.eq(InvoiceLine.PROPERTY_INVOICE, currentInvoice));
    obc.setProjection(Projections.max(InvoiceLine.PROPERTY_LINENO));
    Long lineNumber = 0L;
    obc.setMaxResults(1);
    Long o = obc.uniqueResult(Long.class);
    if (o != null) {
      lineNumber = o;
    }
    return lineNumber;
  }

  /**
   * Loop over the lines selected by the user and returns a JSONArray with the lines from which an
   * invoice line will be created.
   *
   * If either the line is an order not related to an InOut or if the line is an InOut line, it
   * directly adds it to the lines to be processed.
   *
   * When the line belongs to an order linked to an InOut, it adds any related InOut line (instead
   * of the order line itself) to the lines to be processed.
   *
   *
   */
  private JSONArray getLinesToProcess(final JSONArray selectedLinesParam,
      final Invoice currentInvoice) throws JSONException {
    final JSONArray linesToProcess = new JSONArray();
    for (int index = 0; index < selectedLinesParam.length(); index++) {
      JSONObject selectedLine = selectedLinesParam.getJSONObject(index);
      BaseOBObject copiedLine = OBDal.getInstance()
          .get(linesFromClass, selectedLine.getString("id"));
      List<JSONObject> relatedInOutLinesNotAlreadyInvoiced = getRelatedInOutLinesNotAlreadyInvoiced(
          selectedLine, copiedLine, currentInvoice);
      if (relatedInOutLinesNotAlreadyInvoiced != null
          && !relatedInOutLinesNotAlreadyInvoiced.isEmpty()) {
        for (JSONObject inOutLineRelatedToOrderLine : relatedInOutLinesNotAlreadyInvoiced) {
          linesToProcess.put(inOutLineRelatedToOrderLine);
        }
      } else {
        // Two possibilities: Order line not linked to InOut line or InOut line
        linesToProcess.put(selectedLine);
      }
    }
    return orderByBOM(linesToProcess);
  }

  /**
   * Orders a JSONArray of lines to process based on the parent_bom_id of each JSONObject.
   *
   * @param linesToProcess
   *     the JSONArray of lines to be processed
   * @return a sorted JSONArray based on the parent_bom_id of each JSONObject
   * @throws JSONException
   *     if there is an issue with JSON processing
   */
  private JSONArray orderByBOM(JSONArray linesToProcess) throws JSONException {
    // Map from id to JSONObject for direct access
    // Map a BOM_Parent_Id to a list of its child JSONObjects (related lines)
    Map<String, List<JSONObject>> parentIdToChildrenMap = new HashMap<>();
    // List containing root elements (those that have BOM_Parent_Id = null)
    List<JSONObject> roots = new ArrayList<>();

    // Fill previous mappings
    for (int i = 0; i < linesToProcess.length(); i++) {
      JSONObject object = linesToProcess.getJSONObject(i);
      String id = object.getString("id");
      String bomParentId = (linesFromClass.equals(ShipmentInOutLine.class)) ? getBOMParentIdByShipmentLineId(
          id) : getBOMParentIdByOrderLineId(id);

      // If the element does not have a BOM_Parent_Id, then it is a "root element"
      // (there can be other lines that have it as BOM Parent)
      if (bomParentId == null) {
        roots.add(object);
      } else {
        parentIdToChildrenMap.computeIfAbsent(bomParentId, k -> new ArrayList<>()).add(object);
      }
    }

    // Order and construct the structure
    List<JSONObject> sortedObjects = new ArrayList<>();
    for (JSONObject root : roots) {
      sortedObjects.add(root);
      addChildrenRecursively(root.getString("id"), sortedObjects, parentIdToChildrenMap);
    }

    // Convert the ordered list to a JSONArray
    JSONArray sortedJsonArray = new JSONArray();
    sortedObjects.forEach(sortedJsonArray::put);

    return sortedJsonArray;
  }

  /**
   * Retrieves the BOM Parent ID based on the given Shipment Line ID.
   *
   * @param shipmentLineId
   *     the ID of the shipment line to retrieve the BOM Parent ID from
   * @return the BOM Parent ID associated with the given Shipment Line ID
   */
  private String getBOMParentIdByShipmentLineId(String shipmentLineId) {
    ShipmentInOutLine shipmentLineBOM = OBDal.getInstance().get(ShipmentInOutLine.class, shipmentLineId).getBOMParent();
    if (shipmentLineBOM == null) {
      return null;
    }
    return shipmentLineBOM.getId();
  }

  /**
   * Recursively adds children to the sorted list based on the parent ID.
   *
   * @param parentId
   *     the parent ID to retrieve children for
   * @param sortedList
   *     the list to add the sorted children to
   * @param parentIdToChildrenMap
   *     the mapping of parent IDs to their children
   * @throws JSONException
   *     if there is an issue with JSON processing
   */
  private static void addChildrenRecursively(String parentId, List<JSONObject> sortedList,
      Map<String, List<JSONObject>> parentIdToChildrenMap) throws JSONException {
    List<JSONObject> children = parentIdToChildrenMap.getOrDefault(parentId, new ArrayList<>());
    for (JSONObject child : children) {
      sortedList.add(child);
      addChildrenRecursively(child.getString("id"), sortedList, parentIdToChildrenMap);
    }
  }

  /**
   * Retrieves the BOM Parent ID based on the given Order Line ID.
   *
   * @param orderLineId
   *     the ID of the order line to retrieve the BOM Parent ID from
   * @return the BOM Parent ID associated with the given Order Line ID
   */
  private String getBOMParentIdByOrderLineId(String orderLineId) {
    OrderLine orderLineBOM = OBDal.getInstance().get(OrderLine.class, orderLineId).getBOMParent();
    if (orderLineBOM == null) {
      return null;
    }
    return orderLineBOM.getId();
  }

  private List<JSONObject> getRelatedInOutLinesNotAlreadyInvoiced(JSONObject selectedLine,
      BaseOBObject copiedLine, Invoice currentInvoice) {
    boolean isOrderLineWithRelatedShipmentReceiptLines = CreateLinesFromUtil
        .isOrderLineWithRelatedShipmentReceiptLines(copiedLine, selectedLine);
    List<JSONObject> relatedInOutLinesNotAlreadyInvoiced = null;
    if (isOrderLineWithRelatedShipmentReceiptLines) {
      relatedInOutLinesNotAlreadyInvoiced = getRelatedNotInvoicedInOutLinesAsJSONObjects(
          (OrderLine) copiedLine, currentInvoice);
    }
    return relatedInOutLinesNotAlreadyInvoiced;
  }

  private List<JSONObject> getRelatedNotInvoicedInOutLinesAsJSONObjects(final OrderLine orderLine,
      final Invoice currentInvoice) {
    final List<JSONObject> relatedShipmentLinesToOrderLine = new ArrayList<>();
    for (InOutLineData shipmentInOutLineData : CreateLinesFromUtil
        .getRelatedNotInvoicedInOutLines(orderLine)) {
      if (!subtractQuantityAlreadyLinkedInCurrentInvoice(shipmentInOutLineData, currentInvoice)) {
        continue;
      }
      relatedShipmentLinesToOrderLine
          .add(getInOutLineJson((OrderLine) orderLine, shipmentInOutLineData));
      OBDal.getInstance()
          .getSession()
          .evict(OBDal.getInstance()
              .getProxy(ShipmentInOutLine.class, shipmentInOutLineData.getShipmentInOutLineId()));
    }
    return relatedShipmentLinesToOrderLine;
  }

  private boolean subtractQuantityAlreadyLinkedInCurrentInvoice(
      final InOutLineData shipmentInOutLineData, final Invoice currentInvoice) {
    final BigDecimal alreadyLinkedQuantity = currentInvoice.getInvoiceLineList()
        .stream()
        .filter(invoiceLine -> invoiceLine.getGoodsShipmentLine() != null
            && shipmentInOutLineData.getShipmentInOutLineId()
                .equals(invoiceLine.getGoodsShipmentLine().getId()))
        .map(InvoiceLine::getInvoicedQuantity)
        .filter(Objects::nonNull)
        .reduce(BigDecimal.ZERO, BigDecimal::add);
    if (alreadyLinkedQuantity.signum() == 0) {
      return true;
    }

    final ShipmentInOutLine shipmentInOutLine = OBDal.getInstance()
        .get(ShipmentInOutLine.class, shipmentInOutLineData.getShipmentInOutLineId());
    final BigDecimal remainingQuantity = shipmentInOutLineData.getMovementQuantity()
        .subtract(alreadyLinkedQuantity);
    if (remainingQuantity.signum() == 0
        || remainingQuantity.signum() != shipmentInOutLine.getMovementQuantity().signum()) {
      return false;
    }

    final BigDecimal remainingRatio = remainingQuantity
        .divide(shipmentInOutLine.getMovementQuantity(), MathContext.DECIMAL128);
    shipmentInOutLineData.setMovementQuantity(remainingQuantity);
    if (shipmentInOutLine.getOrderQuantity() != null) {
      shipmentInOutLineData
          .setOrderQuantity(shipmentInOutLine.getOrderQuantity().multiply(remainingRatio));
    }
    if (shipmentInOutLine.getOperativeQuantity() != null) {
      shipmentInOutLineData
          .setOperativeQuantity(shipmentInOutLine.getOperativeQuantity().multiply(remainingRatio));
    }
    return true;
  }

  private JSONObject getInOutLineJson(OrderLine orderLine, InOutLineData shipmentInOutLineData) {
    JSONObject line = new JSONObject();
    try {
      line.put("uOM", shipmentInOutLineData.getUOMId());
      line.put("product", orderLine.getProduct().getId());
      line.put("lineNo", orderLine.getLineNo());
      line.put("orderedQuantity", shipmentInOutLineData.getMovementQuantity());
      line.put("operativeQuantity", shipmentInOutLineData.getOperativeQuantity());
      line.put("id", orderLine.getId());
      line.put("salesOrder", orderLine.getSalesOrder().getId());
      line.put("operativeUOM", shipmentInOutLineData.getOperativeUOMId());
      line.put("orderQuantity", shipmentInOutLineData.getOrderQuantity());
      line.put("shipmentInOutLine", shipmentInOutLineData.getShipmentInOutLineId());
      return line;
    } catch (JSONException e) {
      throw new OBException(e);
    }
  }

  private int createInvoiceLines(final Invoice currentInvoice, final JSONArray linesToProcess)
      throws JSONException {
    int createdInvoiceLinesCount = 0;
    for (int index = 0; index < linesToProcess.length(); index++) {
      JSONObject selectedLineJS = linesToProcess.getJSONObject(index);
      BaseOBObject createdFromLine = OBDal.getInstance()
          .get(linesFromClass, selectedLineJS.getString("id"));
      InvoiceLine newInvoiceLine = createLineFromSelectedLineAndRunHooks(currentInvoice,
          createdFromLine, selectedLineJS);
      currentInvoice.getInvoiceLineList().add(newInvoiceLine);
      OBDal.getInstance().save(newInvoiceLine);
      OBDal.getInstance().save(currentInvoice);
      new InsertAcctDimensions(newInvoiceLine, createdFromLine).createAndSaveAcctDimensionLines();
      // Flush is needed to persist this created invoice line in the database to be taken into
      // account when the invoice's order reference is updated at document level
      OBDal.getInstance().flush();
      createdInvoiceLinesCount++;
    }
    return createdInvoiceLinesCount;
  }

  /**
   * Creates a new invoice line from an existing line
   * 
   * @param currentInvoice
   *          The invoice currently being created
   * @param createdFromLine
   *          The BaseOBObject representing the selected object in the PE
   * @param selectedLine
   *          The JSONOBject representing the selected object in the PE
   * @return The created invoice line
   */
  private InvoiceLine createLineFromSelectedLineAndRunHooks(final Invoice currentInvoice,
      final BaseOBObject createdFromLine, final JSONObject pickExecuteLineValues) {
    InvoiceLine newInvoiceLine = OBProvider.getInstance().get(InvoiceLine.class);

    // Always increment the lineNo when adding a new invoice line
    newInvoiceLine.setLineNo(nextLineNo());
    newInvoiceLine.setInvoice(currentInvoice);

    // Execute Hooks to perform operations
    executeHooks(pickExecuteLineValues, createdFromLine, newInvoiceLine);

    return newInvoiceLine;
  }

  private Long nextLineNo() {
    lastLineNo = lastLineNo + 10L;
    return lastLineNo;
  }

  private void executeHooks(JSONObject pickExecuteLineValues, final BaseOBObject createdFromLine,
      InvoiceLine newInvoiceLine) {
    try {
      if (createLinesFromProcessHooks != null) {
        final List<CreateLinesFromProcessHook> hooks = new ArrayList<>();
        for (CreateLinesFromProcessHook hook : createLinesFromProcessHooks
            .select(new ComponentProvider.Selector(
                CreateLinesFromProcessHook.CREATE_LINES_FROM_PROCESS_HOOK_QUALIFIER))) {
          if (hook != null) {
            hooks.add(hook);
          }
        }

        Collections.sort(hooks, new CreateLinesFromHookComparator());
        for (CreateLinesFromProcessHook hook : hooks) {
          hook.initAndExecute(newInvoiceLine, pickExecuteLineValues, createdFromLine);
        }
      }
    } catch (Exception e) {
      log.error("Error in CreateLinesFromProcess executing hooks.", e);
      throw new OBException(e);
    }
  }

  private static class CreateLinesFromHookComparator
      implements Comparator<CreateLinesFromProcessHook> {
    @Override
    public int compare(CreateLinesFromProcessHook a, CreateLinesFromProcessHook b) {
      return a.getOrder() < b.getOrder() ? -1 : a.getOrder() == b.getOrder() ? 0 : 1;
    }
  }
}
