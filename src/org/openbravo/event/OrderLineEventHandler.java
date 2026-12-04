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
 * All portions are Copyright (C) 2015-2020 Openbravo SLU
 * All Rights Reserved.
 * Contributor(s):  ______________________________________.
 ************************************************************************
 */
package org.openbravo.event;

import java.math.BigDecimal;
import java.util.ArrayList;

import javax.enterprise.event.Observes;

import org.apache.commons.lang3.StringUtils;
import org.openbravo.base.exception.OBException;
import org.openbravo.base.model.Entity;
import org.openbravo.base.model.ModelProvider;
import org.openbravo.client.kernel.event.EntityDeleteEvent;
import org.openbravo.client.kernel.event.EntityPersistenceEventObserver;
import org.openbravo.dal.core.OBContext;
import org.openbravo.dal.service.OBDal;
import org.openbravo.erpCommon.utility.OBError;
import org.openbravo.materialmgmt.ReservationUtils;
import org.openbravo.model.common.order.Order;
import org.openbravo.model.common.order.OrderLine;
import org.openbravo.model.materialmgmt.onhandquantity.Reservation;

class OrderLineEventHandler extends EntityPersistenceEventObserver {
  private static final String RESERVATION_DRAFT = "DR";
  private static final String RESERVATION_HOLD = "HO";
  private static final String RESERVATION_ACTION_REACTIVATE = "RE";
  private static final String RESERVATION_ACTION_UNHOLD = "UNHO";
  private static final Entity[] entities = {
      ModelProvider.getInstance().getEntity(OrderLine.ENTITY_NAME) };

  @Override
  protected Entity[] getObservedEntities() {
    return entities;
  }

  public void onDelete(final @Observes EntityDeleteEvent event) {
    if (!isValidEvent(event)) {
      return;
    }

    removeSoPoReference(event);
    removeProcessedReservations(event);
  }

  /**
   * Removes the stock reservations of a sales order line that is being deleted from an order that is
   * not processed (for instance, after being reactivated).
   * <p>
   * Reactivating an order does not modify its reservations, so they stay Completed, On Hold or Closed.
   * Those reservations cannot be deleted by the user unless they are reactivated first, and the line
   * cannot be deleted while it has any reservation. Deleting the line is an explicit request to
   * discard its reservations, so they are moved back to Draft status, which releases their stock, and
   * removed.
   * <p>
   * Reservations in Draft status are left untouched, as well as those with released quantity, which
   * cannot be removed. In both cases the database still prevents the deletion of the line and informs
   * the user about it.
   */
  private void removeProcessedReservations(final EntityDeleteEvent event) {
    final OrderLine line = (OrderLine) event.getTargetInstance();
    final Order order = line.getSalesOrder();
    if (order == null || !order.isSalesTransaction() || order.isProcessed()) {
      return;
    }
    try {
      OBContext.setAdminMode(true);
      for (final Reservation reservation : new ArrayList<>(line.getMaterialMgmtReservationList())) {
        // The status and the released quantity can have been modified by the database (for instance,
        // a reservation is closed when its line is fully delivered), so the entity may be stale
        OBDal.getInstance().refresh(reservation);
        if (isRemovableOnLineDeletion(reservation)) {
          reactivateAndRemove(reservation);
        }
      }
    } finally {
      OBContext.restorePreviousMode();
    }
  }

  private boolean isRemovableOnLineDeletion(final Reservation reservation) {
    final boolean hasReleasedQty = reservation.getReleased() != null
        && reservation.getReleased().compareTo(BigDecimal.ZERO) != 0;
    return !StringUtils.equals(reservation.getRESStatus(), RESERVATION_DRAFT) && !hasReleasedQty;
  }

  private void reactivateAndRemove(final Reservation reservation) {
    final String reservationId = reservation.getId();
    if (StringUtils.equals(reservation.getRESStatus(), RESERVATION_HOLD)) {
      // A reservation On Hold must be unheld before being reactivated
      processReservation(reservation, RESERVATION_ACTION_UNHOLD);
    }
    processReservation(reservation, RESERVATION_ACTION_REACTIVATE);

    // The reactivation modifies the reservation in the database, and it can delete its empty stock
    // lines (for instance, those of a Closed reservation). The loaded copy is stale and it cannot be
    // refreshed, so it is discarded and the reservation is removed from a fresh copy.
    OBDal.getInstance().getSession().evict(reservation);
    OBDal.getInstance().remove(OBDal.getInstance().get(Reservation.class, reservationId));
  }

  private void processReservation(final Reservation reservation, final String action) {
    final OBError result = ReservationUtils.processReserve(reservation, action);
    if (result != null && StringUtils.equals(result.getType(), "Error")) {
      throw new OBException(result.getMessage());
    }
  }

  private void removeSoPoReference(final EntityDeleteEvent event) {
    try {
      OBContext.setAdminMode(true);
      final OrderLine thisLine = (OrderLine) event.getTargetInstance();

      //@formatter:off
      final String hql =
                    "update from OrderLine ol " +
                    " set ol.sOPOReference.id = null " +
                    " where ol.sOPOReference.id = :thisLineId " +
                    "   and ol.client.id = :clientId ";
      //@formatter:on

      OBDal.getInstance()
          .getSession()
          .createQuery(hql)
          .setParameter("thisLineId", thisLine.getId())
          .setParameter("clientId", thisLine.getClient().getId())
          .executeUpdate();
    } finally {
      OBContext.restorePreviousMode();
    }
  }
}
