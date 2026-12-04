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
 * All portions are Copyright (C) 2021-2026 FUTIT SERVICES, S.L
 * All Rights Reserved.
 * Contributor(s): Futit Services S.L.
 *************************************************************************
 */
package org.openbravo.test.stockReservation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;
import static org.openbravo.test.stockReservation.StockReservationTestUtils.createOrder;
import static org.openbravo.test.stockReservation.StockReservationTestUtils.stockReservationPreference;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import javax.inject.Inject;

import org.apache.commons.lang3.StringUtils;
import org.hibernate.criterion.Restrictions;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.openbravo.advpaymentmngt.ProcessOrderUtil;
import org.openbravo.base.provider.OBProvider;
import org.openbravo.base.weld.WeldUtils;
import org.openbravo.base.weld.test.WeldBaseTest;
import org.openbravo.client.kernel.RequestContext;
import org.openbravo.dal.service.OBCriteria;
import org.openbravo.dal.service.OBDal;
import org.openbravo.materialmgmt.ReservationUtils;
import org.openbravo.model.ad.domain.Preference;
import org.openbravo.model.common.enterprise.Locator;
import org.openbravo.model.common.order.Order;
import org.openbravo.model.common.order.OrderLine;
import org.openbravo.model.materialmgmt.onhandquantity.Reservation;
import org.openbravo.model.materialmgmt.transaction.ShipmentInOut;
import org.openbravo.model.materialmgmt.transaction.ShipmentInOutLine;
import org.openbravo.service.db.CallStoredProcedure;
import org.openbravo.service.db.DalConnectionProvider;
import org.openbravo.test.materialMgmt.invoiceFromShipment.TestUtils;
import org.openbravo.test.utils.Utils;

/**
 * Tests the behavior of the Re-activate action of a Sales Order regarding its deliveries and stock
 * reservations:
 * <ul>
 * <li>A Sales Order can be reactivated even if it has been delivered, as long as none of its
 * reservations has released quantity.</li>
 * <li>Voiding a shipment of a reactivated order does not leave reserved quantity in its lines.</li>
 * <li>Deleting a line of a reactivated order removes its Completed, On Hold or Closed reservations,
 * but not the Draft ones.</li>
 * </ul>
 * <p>
 * Completing an order commits it (and its reservation), so each created order is tracked and
 * removed in {@link #cleanUp()}. Shipments, reactivations and line deletions are rolled back.
 */
public class ReactivateOrderWithReservationTest extends WeldBaseTest {

  private static final String ORDER_POST_PROCEDURE = "c_order_post1";
  private static final String COMPLETE_SHIPMENT_ACTION = "CO";
  private static final String VOID_SHIPMENT_ACTION = "RC";
  private static final String CLOSE_RESERVATION = "CL";
  private static final String HOLD_RESERVATION = "HO";
  private static final String UNHOLD_RESERVATION = "UNHO";
  private static final String SHIPMENT_MOVEMENT_TYPE = "C-";
  private static final String NO_RESERVATION = null;
  private static final String MSG_RELEASED_RESERVATIONS = "ReactivateOrderWithReleasedReservations";
  private static final String MSG_DELETE_RELATED_RESERVATION = "DeleteRelatedReservation";
  private static final BigDecimal ORDERED_QTY = BigDecimal.TEN;
  private final List<String> createdOrderIds = new ArrayList<>();

  @Inject
  private WeldUtils weldUtils;

  private static boolean messageChainContains(Throwable error, String text) {
    Throwable current = error;
    while (current != null) {
      if (current.getMessage() != null && current.getMessage().contains(text)) {
        return true;
      }
      current = current.getCause();
    }
    return false;
  }

  /**
   * Sets up the test environment, initializing the OBContext and the stock reservation preference.
   *
   * @throws Exception
   *     if an error occurs during setup
   */
  @Override
  @Before
  public void setUp() throws Exception {
    super.setUp();
    Utils.initializeTestContext();
    stockReservationPreference();
  }

  /**
   * Discards any pending change, removes the orders committed by the test and the preference
   * created in the setup.
   */
  @After
  public void cleanUp() {
    OBDal.getInstance().rollbackAndClose();
    for (String orderId : createdOrderIds) {
      cleanUpOrder(orderId);
    }
    createdOrderIds.clear();
    Preference pref = (Preference) OBDal.getInstance().createCriteria(Preference.class).add(
        Restrictions.eq(Preference.PROPERTY_PROPERTY, StockReservationTestUtils.PREFERENCE_PROPERTY)).add(
        Restrictions.eq(Preference.PROPERTY_SELECTED, true)).setMaxResults(1).uniqueResult();
    if (pref != null) {
      OBDal.getInstance().remove(pref);
      OBDal.getInstance().flush();
    }
    OBDal.getInstance().commitAndClose();
  }

  /**
   * A completed Sales Order with an active reservation and no deliveries can be reactivated.
   * C_ORDER_POST1 leaves a reactivated order in Draft status.
   */
  @Test
  public void reactivateOrderWithReservationAndNoDeliveries() {
    Order order = createCompletedOrder("RAR - 001", StockReservationTestUtils.AUTOMATIC_RESERVATION);
    findReservation(order);

    reactivate(order);

    assertEquals(StockReservationTestUtils.DRAFT, order.getDocumentStatus());
  }

  /**
   * A delivered Sales Order without reservations can be reactivated, as there is no consumed
   * reservation that would prevent its lines from being removed.
   */
  @Test
  public void reactivateDeliveredOrderWithoutReservation() {
    Order order = createCompletedOrder("RAR - 002", NO_RESERVATION);
    createAndProcessShipment(order);

    reactivate(order);

    assertEquals(StockReservationTestUtils.DRAFT, order.getDocumentStatus());
  }

  /**
   * Voiding the shipment of a reactivated order must not leave reserved quantity in the order line,
   * otherwise the line could not be deleted.
   */
  @Test
  public void voidShipmentOfReactivatedOrderKeepsReservedQtyAtZero() {
    Order order = createCompletedOrder("RAR - 003", NO_RESERVATION);
    ShipmentInOut shipment = createAndProcessShipment(order);
    reactivate(order);

    voidShipment(shipment);

    OrderLine line = order.getOrderLineList().get(0);
    OBDal.getInstance().refresh(line);
    assertEquals("The line should have no reserved quantity", 0,
        line.getReservedQuantity().compareTo(BigDecimal.ZERO));
    assertEquals("The line should have no delivered quantity", 0,
        line.getDeliveredQuantity().compareTo(BigDecimal.ZERO));
  }

  /**
   * A Sales Order whose reservation has released quantity, as it has been consumed by a delivery,
   * cannot be reactivated.
   */
  @Test
  public void reactivateOrderWithReleasedReservationFails() {
    Order order = createCompletedOrder("RAR - 004", StockReservationTestUtils.AUTOMATIC_RESERVATION);
    createAndProcessShipment(order);

    Reservation reservation = findReservation(order);
    OBDal.getInstance().refresh(reservation);
    assertTrue("The reservation should have released quantity",
        reservation.getReleased().compareTo(BigDecimal.ZERO) > 0);

    assertReactivationFails(order, MSG_RELEASED_RESERVATIONS);
  }

  /**
   * Deleting a line of a reactivated order removes its Completed reservation.
   */
  @Test
  public void deleteLineRemovesCompletedReservation() {
    Order order = createCompletedOrder("RAR - 005", StockReservationTestUtils.AUTOMATIC_RESERVATION);
    Reservation reservation = findReservation(order);
    assertEquals(StockReservationTestUtils.COMPLETED, reservation.getRESStatus());

    assertDeletingLineRemovesReservation(order);
  }

  /**
   * Deleting a line of a reactivated order removes its On Hold reservation.
   */
  @Test
  public void deleteLineRemovesOnHoldReservation() {
    Order order = createCompletedOrder("RAR - 006", StockReservationTestUtils.AUTOMATIC_RESERVATION);
    moveReservation(order, HOLD_RESERVATION, HOLD_RESERVATION);

    assertDeletingLineRemovesReservation(order);
  }

  /**
   * Closed reservations without released quantity do not prevent the reactivation of the order, and
   * deleting the line removes them.
   */
  @Test
  public void deleteLineRemovesClosedReservation() {
    Order order = createCompletedOrder("RAR - 007", StockReservationTestUtils.AUTOMATIC_RESERVATION);
    moveReservation(order, CLOSE_RESERVATION, CLOSE_RESERVATION);

    assertDeletingLineRemovesReservation(order);
  }

  /**
   * Reservations in Draft status are not removed when the line is deleted: the user has to delete
   * them explicitly, and the database informs about it.
   */
  @Test
  public void deleteLineKeepsBlockedByDraftReservation() {
    Order order = createCompletedOrder("RAR - 008", StockReservationTestUtils.AUTOMATIC_RESERVATION);
    reactivate(order);
    Reservation reservation = StockReservationTestUtils.findReservationForOrder(order);
    ReservationUtils.processReserve(reservation, StockReservationTestUtils.REACTIVATE);
    OBDal.getInstance().refresh(reservation);
    assertEquals(StockReservationTestUtils.DRAFT, reservation.getRESStatus());

    try {
      deleteFirstLine(order);
    } catch (Exception e) {
      assertTrue("Unexpected error: " + e.getMessage() + " (expected " + MSG_DELETE_RELATED_RESERVATION + ")",
          messageChainContains(e, MSG_DELETE_RELATED_RESERVATION));
      return;
    }
    fail("The line deletion should have failed with " + MSG_DELETE_RELATED_RESERVATION);
  }

  /**
   * Reactivates the order and deletes its line, checking that the reservation of the line is
   * removed along with it.
   */
  private void assertDeletingLineRemovesReservation(Order order) {
    String lineId = order.getOrderLineList().get(0).getId();
    assertEquals("The line should have one reservation", 1, countReservations(lineId));

    reactivate(order);
    assertEquals(StockReservationTestUtils.DRAFT, order.getDocumentStatus());
    deleteFirstLine(order);

    assertEquals("The reservation should be removed with the line", 0, countReservations(lineId));
  }

  /**
   * Returns the reservation of the order, checking that it exists.
   */
  private Reservation findReservation(Order order) {
    Reservation reservation = StockReservationTestUtils.findReservationForOrder(order);
    assertNotNull("The order should have a reservation", reservation);
    return reservation;
  }

  /**
   * Executes the given action on the reservation of the order and checks the resulting status.
   */
  private void moveReservation(Order order, String action, String expectedStatus) {
    Reservation reservation = findReservation(order);
    ReservationUtils.processReserve(reservation, action);
    OBDal.getInstance().refresh(reservation);
    assertEquals(expectedStatus, reservation.getRESStatus());
  }

  private int countReservations(String orderLineId) {
    OBCriteria<Reservation> criteria = OBDal.getInstance().createCriteria(Reservation.class);
    criteria.add(Restrictions.eq(Reservation.PROPERTY_SALESORDERLINE + ".id", orderLineId));
    return criteria.count();
  }

  /**
   * Deletes the first line of the order through the DAL, which executes the event handlers and the
   * database triggers associated with the deletion.
   * <p>
   * The pending changes are committed first and the line is loaded in a new session, as the user
   * interface does. This way the order does not hold the line in its collection, and removing it
   * does not trigger an orphan removal while the session is being flushed.
   */
  private void deleteFirstLine(Order order) {
    String lineId = order.getOrderLineList().get(0).getId();
    OBDal.getInstance().commitAndClose();

    OBDal.getInstance().remove(OBDal.getInstance().get(OrderLine.class, lineId));
    OBDal.getInstance().flush();
  }

  /**
   * Creates a Sales Order with the given reservation type for its line and completes it.
   */
  private Order createCompletedOrder(String docNo, String reservationType) {
    Order order = createOrder(docNo, StockReservationTestUtils.DRAFT, StockReservationTestUtils.COMPLETED, ORDERED_QTY,
        StockReservationTestUtils.TAX_ID, reservationType);
    createdOrderIds.add(order.getId());
    processOrder(order.getId(), StockReservationTestUtils.COMPLETED);
    order = OBDal.getInstance().get(Order.class, order.getId());
    assertEquals(StockReservationTestUtils.COMPLETED, order.getDocumentStatus());
    return order;
  }

  /**
   * Executes a document action on the order through {@link ProcessOrderUtil}, which commits the
   * transaction.
   */
  private void processOrder(String orderId, String docAction) {
    var processor = weldUtils.getInstance(ProcessOrderUtil.class);
    processor.process(orderId, docAction, RequestContext.get().getVariablesSecureApp(),
        new DalConnectionProvider(false));
  }

  /**
   * Removes an order committed by a test, following the same steps as
   * StockReservationTest#cleanUpData: the reservation is reactivated (only Draft reservations can
   * be deleted) and removed, then the order is reactivated and removed.
   */
  private void cleanUpOrder(String orderId) {
    Order order = OBDal.getInstance().get(Order.class, orderId);
    if (order == null) {
      return;
    }
    Reservation reservation = StockReservationTestUtils.findReservationForOrder(order);
    if (reservation != null) {
      if (!StringUtils.equals(reservation.getRESStatus(), StockReservationTestUtils.DRAFT)) {
        if (StringUtils.equals(reservation.getRESStatus(), HOLD_RESERVATION)) {
          // A reservation On Hold must be unheld before being reactivated
          ReservationUtils.processReserve(reservation, UNHOLD_RESERVATION);
        }
        ReservationUtils.processReserve(reservation, StockReservationTestUtils.REACTIVATE);
        OBDal.getInstance().refresh(reservation);
      }
      OBDal.getInstance().remove(reservation);
      OBDal.getInstance().flush();
    }
    if (StringUtils.equals(order.getDocumentStatus(), StockReservationTestUtils.COMPLETED)) {
      processOrder(orderId, StockReservationTestUtils.REACTIVATE);
      order = OBDal.getInstance().get(Order.class, orderId);
    }
    OBDal.getInstance().remove(order);
    OBDal.getInstance().flush();
    OBDal.getInstance().commitAndClose();
  }

  /**
   * Creates a Goods Shipment linked to the order lines and completes it.
   */
  private ShipmentInOut createAndProcessShipment(Order order) {
    Locator locator = OBDal.getInstance().get(Locator.class, StockReservationTestUtils.LOCATOR_RN_ID);
    Date now = new Date();

    ShipmentInOut shipment = OBProvider.getInstance().get(ShipmentInOut.class);
    shipment.setClient(order.getClient());
    shipment.setOrganization(order.getOrganization());
    shipment.setDocumentNo(order.getDocumentNo() + "-SHP");
    shipment.setDocumentStatus(StockReservationTestUtils.DRAFT);
    shipment.setDocumentAction(COMPLETE_SHIPMENT_ACTION);
    shipment.setDocumentType(order.getTransactionDocument().getDocumentTypeForShipment());
    shipment.setMovementType(SHIPMENT_MOVEMENT_TYPE);
    shipment.setMovementDate(now);
    shipment.setAccountingDate(now);
    shipment.setBusinessPartner(order.getBusinessPartner());
    shipment.setPartnerAddress(order.getPartnerAddress());
    shipment.setWarehouse(order.getWarehouse());
    shipment.setSalesTransaction(true);
    shipment.setSalesOrder(order);
    shipment.setProcessed(false);
    shipment.setPosted("N");
    OBDal.getInstance().save(shipment);

    List<ShipmentInOutLine> shipmentLines = new ArrayList<>();
    for (OrderLine orderLine : order.getOrderLineList()) {
      ShipmentInOutLine line = OBProvider.getInstance().get(ShipmentInOutLine.class);
      line.setClient(shipment.getClient());
      line.setOrganization(shipment.getOrganization());
      line.setShipmentReceipt(shipment);
      line.setLineNo(orderLine.getLineNo());
      line.setProduct(orderLine.getProduct());
      line.setUOM(orderLine.getUOM());
      line.setMovementQuantity(orderLine.getOrderedQuantity());
      line.setStorageBin(locator);
      line.setSalesOrderLine(orderLine);
      OBDal.getInstance().save(line);
      shipmentLines.add(line);
    }
    shipment.setMaterialMgmtShipmentInOutLineList(shipmentLines);
    OBDal.getInstance().flush();

    TestUtils.processShipmentReceipt(shipment);
    OBDal.getInstance().refresh(shipment);
    assertEquals(StockReservationTestUtils.COMPLETED, shipment.getDocumentStatus());
    OBDal.getInstance().refresh(order);
    return shipment;
  }

  /**
   * Voids a completed Goods Shipment.
   */
  private void voidShipment(ShipmentInOut shipment) {
    shipment.setDocumentAction(VOID_SHIPMENT_ACTION);
    OBDal.getInstance().save(shipment);
    OBDal.getInstance().flush();

    TestUtils.processShipmentReceipt(shipment);
    OBDal.getInstance().refresh(shipment);
  }

  /**
   * Executes the Re-activate action of the order through C_ORDER_POST1.
   */
  private void reactivate(Order order) {
    order.setDocumentAction(StockReservationTestUtils.REACTIVATE);
    OBDal.getInstance().save(order);
    OBDal.getInstance().flush();

    final List<Object> params = new ArrayList<>();
    params.add(null);
    params.add(order.getId());
    CallStoredProcedure.getInstance().call(ORDER_POST_PROCEDURE, params, null, true, false);
    OBDal.getInstance().refresh(order);
  }

  /**
   * Asserts that the reactivation of the order fails with the given message key.
   */
  private void assertReactivationFails(Order order, String expectedMessageKey) {
    try {
      reactivate(order);
    } catch (Exception e) {
      assertTrue("Unexpected error: " + e.getMessage() + " (expected " + expectedMessageKey + ")",
          messageChainContains(e, expectedMessageKey));
      return;
    }
    fail("The reactivation should have failed with " + expectedMessageKey);
  }
}
