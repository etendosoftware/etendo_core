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
package org.openbravo.common.datasource;

import static org.junit.Assert.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.hibernate.Session;
import org.hibernate.query.Query;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.openbravo.dal.service.OBDal;
import org.openbravo.model.common.enterprise.Locator;
import org.openbravo.model.common.enterprise.Warehouse;
import org.openbravo.model.common.order.OrderLine;
import org.openbravo.model.common.plm.Product;
import org.openbravo.model.common.uom.UOM;
import org.openbravo.model.materialmgmt.onhandquantity.InventoryStatus;
import org.openbravo.model.materialmgmt.onhandquantity.Reservation;
import org.openbravo.model.materialmgmt.onhandquantity.ReservationStock;

/**
 * Tests the row ids that {@link StockReservationPickAndEditDataSource} returns for reserved stock.
 * The pick and execute grid tracks the selection by row id, so the id of a stock line created by the
 * auto reservation must not depend on the id of that temporary line.
 */
public class StockReservationPickAndEditDataSourceTest {

  private static final String STORAGE_DETAIL_ID = "storageDetail";
  private static final String ORDER_LINE_ID = "orderLine";
  private static final String OTHER_STORAGE_DETAIL_ID = "otherStorageDetail";
  private static final String PERSISTED_ID = "persisted";
  private static final String FIRST_TEMPORARY_ID = "temporary1";
  private static final String SECOND_TEMPORARY_ID = "temporary2";

  private MockedStatic<OBDal> mockedOBDal;
  private Query<ReservationStock> stockQuery;
  private Query<String> storageDetailQuery;
  private Reservation reservation;

  /** Mocks the data access layer used to build the reserved stock rows. */
  @BeforeEach
  @SuppressWarnings("unchecked")
  public void setUp() {
    mockedOBDal = Mockito.mockStatic(OBDal.class);
    OBDal obDal = mock(OBDal.class);
    mockedOBDal.when(OBDal::getInstance).thenReturn(obDal);

    Session session = mock(Session.class);
    when(obDal.getSession()).thenReturn(session);

    stockQuery = mock(Query.class, Mockito.RETURNS_SELF);
    when(session.createQuery(anyString(), eq(ReservationStock.class))).thenReturn(stockQuery);

    storageDetailQuery = mock(Query.class, Mockito.RETURNS_SELF);
    when(session.createQuery(anyString(), eq(String.class))).thenReturn(storageDetailQuery);
    when(storageDetailQuery.uniqueResult()).thenReturn(STORAGE_DETAIL_ID);

    Query<BigDecimal> quantityQuery = mock(Query.class, Mockito.RETURNS_SELF);
    when(session.createQuery(anyString(), eq(BigDecimal.class))).thenReturn(quantityQuery);
    when(quantityQuery.uniqueResult()).thenReturn(BigDecimal.TEN);

    reservation = mock(Reservation.class);
    Product product = mock(Product.class);
    when(product.getId()).thenReturn("product");
    UOM uom = mock(UOM.class);
    when(uom.getId()).thenReturn("uom");
    when(reservation.getId()).thenReturn("reservation");
    when(reservation.getProduct()).thenReturn(product);
    when(reservation.getUOM()).thenReturn(uom);
    when(reservation.getQuantity()).thenReturn(BigDecimal.ONE);
  }

  /** Releases the static mock. */
  @AfterEach
  public void tearDown() {
    mockedOBDal.close();
  }

  /**
   * The same stock gets the same row id although each request creates a new stock line.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void autoReservedStockKeepsItsRowIdBetweenRequests() throws Exception {
    List<String> firstRequest = fetchRowIds(Collections.emptySet(), Collections.emptyList(),
        storageStock(FIRST_TEMPORARY_ID));
    List<String> secondRequest = fetchRowIds(Collections.emptySet(), Collections.emptyList(),
        storageStock(SECOND_TEMPORARY_ID));

    assertEquals(Collections.singletonList(STORAGE_DETAIL_ID), firstRequest);
    assertEquals(firstRequest, secondRequest);
  }

  /**
   * Delivered stock without storage detail also keeps its row id between requests.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void autoReservedStockWithoutStorageDetailKeepsItsRowId() throws Exception {
    when(storageDetailQuery.uniqueResult()).thenReturn(null);

    List<String> firstRequest = fetchRowIds(Collections.emptySet(), Collections.emptyList(),
        storageStock(FIRST_TEMPORARY_ID));
    List<String> secondRequest = fetchRowIds(Collections.emptySet(), Collections.emptyList(),
        storageStock(SECOND_TEMPORARY_ID));

    assertEquals(Collections.singletonList("locator_0"), firstRequest);
    assertEquals(firstRequest, secondRequest);
  }

  /**
   * Released and pending stock of the same storage detail are two different rows.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void releasedAndPendingStockOfSameStorageDetailAreKeptApart() throws Exception {
    ReservationStock released = storageStock(FIRST_TEMPORARY_ID);
    when(released.getReleased()).thenReturn(BigDecimal.ONE);

    List<String> ids = fetchRowIds(Collections.emptySet(), Collections.emptyList(), released,
        storageStock(SECOND_TEMPORARY_ID));

    assertEquals(Arrays.asList(STORAGE_DETAIL_ID + "_released", STORAGE_DETAIL_ID), ids);
  }

  /**
   * Several selected rows do not duplicate the auto reserved one.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void selectedRowsDoNotDuplicateAutoReservedStock() throws Exception {
    List<String> rowIds = fetchRowIds(Collections.emptySet(),
        Arrays.asList(STORAGE_DETAIL_ID, OTHER_STORAGE_DETAIL_ID), storageStock("temporary"));

    assertEquals(Collections.singletonList(STORAGE_DETAIL_ID), rowIds);
  }

  /**
   * Stock lines that already existed keep their own id, used to update released lines.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void persistedStockKeepsItsOwnId() throws Exception {
    List<String> rowIds = fetchRowIds(Collections.singleton(PERSISTED_ID), Collections.emptyList(),
        storageStock(PERSISTED_ID));

    assertEquals(Collections.singletonList(PERSISTED_ID), rowIds);
  }

  /**
   * Without auto reservation the ids are not replaced.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void stockKeepsItsOwnIdWithoutAutoReservation() throws Exception {
    List<String> rowIds = fetchRowIds(null, Collections.emptyList(), storageStock(PERSISTED_ID));

    assertEquals(Collections.singletonList(PERSISTED_ID), rowIds);
  }

  /**
   * Stock reserved against a purchase order line uses the id of that line.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void autoReservedPurchaseOrderStockUsesTheOrderLineId() throws Exception {
    ReservationStock stock = mock(ReservationStock.class);
    OrderLine orderLine = mock(OrderLine.class);
    when(orderLine.getId()).thenReturn(ORDER_LINE_ID);
    when(orderLine.getOrderedQuantity()).thenReturn(BigDecimal.ONE);
    when(stock.getId()).thenReturn("temporary");
    when(stock.getSalesOrderLine()).thenReturn(orderLine);

    List<String> rowIds = fetchRowIds(Collections.emptySet(), Collections.emptyList(), stock);

    assertEquals(Collections.singletonList(ORDER_LINE_ID), rowIds);
  }

  /**
   * A selected storage detail already listed as reserved stock is not listed twice.
   *
   * @throws Exception
   *     if the datasource method cannot be invoked
   */
  @Test
  public void selectedStorageDetailIsNotListedTwice() throws Exception {
    Method addMissingRows = StockReservationPickAndEditDataSource.class
        .getDeclaredMethod("addMissingRows", List.class, List.class);
    addMissingRows.setAccessible(true);
    List<Map<String, Object>> result = new ArrayList<>();
    result.add(Collections.singletonMap("id", STORAGE_DETAIL_ID));

    addMissingRows.invoke(new StockReservationPickAndEditDataSource(), result,
        Arrays.asList(Collections.singletonMap("id", STORAGE_DETAIL_ID),
            Collections.singletonMap("id", OTHER_STORAGE_DETAIL_ID)));

    assertEquals(Arrays.asList(STORAGE_DETAIL_ID, OTHER_STORAGE_DETAIL_ID),
        result.stream().map(row -> row.get("id")).collect(Collectors.toList()));
  }

  private ReservationStock storageStock(String id) {
    InventoryStatus status = mock(InventoryStatus.class);
    Warehouse warehouse = mock(Warehouse.class);
    Locator locator = mock(Locator.class);
    when(locator.getId()).thenReturn("locator");
    when(locator.getWarehouse()).thenReturn(warehouse);
    when(locator.getInventoryStatus()).thenReturn(status);
    ReservationStock stock = mock(ReservationStock.class);
    when(stock.getId()).thenReturn(id);
    when(stock.getStorageBin()).thenReturn(locator);
    return stock;
  }

  @SuppressWarnings("unchecked")
  private List<String> fetchRowIds(Set<String> persistedStockIds, List<String> selectedIds,
      ReservationStock... stocks) throws Exception {
    when(stockQuery.list()).thenReturn(Arrays.asList(stocks));

    Map<String, Object> filtersCriteria = new HashMap<>();
    filtersCriteria.put("reservation", reservation);
    filtersCriteria.put("selectedIds", new ArrayList<>(selectedIds));
    filtersCriteria.put("persistedStockIds", persistedStockIds);

    Method getSelectedLines = StockReservationPickAndEditDataSource.class
        .getDeclaredMethod("getSelectedLines", Map.class);
    getSelectedLines.setAccessible(true);
    List<Map<String, Object>> rows = (List<Map<String, Object>>) getSelectedLines
        .invoke(new StockReservationPickAndEditDataSource(), filtersCriteria);

    return rows.stream().map(row -> (String) row.get("id")).collect(Collectors.toList());
  }
}
