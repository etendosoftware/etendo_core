package org.openbravo.test.dal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;
import org.openbravo.dal.service.OBDal;
import org.openbravo.test.base.OBBaseTest;

/**
 * Checks that HQL can call database functions the way the Etendo database defines them, now that
 * Hibernate 6 type-checks function arguments: {@code to_number} accepts the overloads created by
 * the database prescript and {@code c_divide} is typed as numeric.
 */
public class HqlDatabaseFunctionsTest extends OBBaseTest {

  private static final String FROM_SYSTEM_CLIENT = " from ADClient c where c.id = '0'";

  private BigDecimal selectNumber(String expression) {
    return OBDal.getInstance()
        .getSession()
        .createQuery("select " + expression + FROM_SYSTEM_CLIENT, BigDecimal.class)
        .uniqueResult();
  }

  @Test
  public void toNumberAcceptsText() {
    assertEquals(0, new BigDecimal("12.5").compareTo(selectNumber("to_number('12.5')")));
  }

  @Test
  public void toNumberAcceptsTextWithFormat() {
    assertEquals(0, new BigDecimal("1234").compareTo(selectNumber("to_number('1234', '9999')")));
  }

  @Test
  public void toNumberAcceptsInteger() {
    assertEquals(0, new BigDecimal("7").compareTo(selectNumber("to_number(7)")));
  }

  @Test
  public void toNumberAcceptsNumeric() {
    assertEquals(0, new BigDecimal("2.5").compareTo(selectNumber("to_number(2.5)")));
  }

  @Test
  public void cDivideIsNumericAndAcceptedByToNumber() {
    assertEquals(0, new BigDecimal("2.5").compareTo(selectNumber("c_divide(10, 4)")));
    assertEquals(0, new BigDecimal("2.5").compareTo(selectNumber("to_number(c_divide(10, 4))")));
  }

  @Test
  public void cDivideByZeroReturnsNull() {
    assertNull(selectNumber("c_divide(10, 0)"));
  }

  @Test
  public void toNumberRejectsTypesWithoutDatabaseOverload() {
    assertThrows(IllegalArgumentException.class, () -> selectNumber("to_number(c.creationDate)"));
  }
}
