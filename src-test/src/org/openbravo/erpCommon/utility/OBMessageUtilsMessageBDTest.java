package org.openbravo.erpCommon.utility;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.openbravo.test.base.OBBaseTest;

/**
 * Checks how {@link OBMessageUtils#messageBD(String, boolean, boolean)} matches codes: exactly by
 * default, ignoring case only when requested, and never treating {@code _} or {@code %} as
 * wildcards.
 */
public class OBMessageUtilsMessageBDTest extends OBBaseTest {

  private static final String SUCCESS_TEXT = "Process completed successfully";
  private static final String CLIENT_ELEMENT_NAME = "Client";

  @Test
  public void messageIsFoundWithExactCase() {
    assertEquals(SUCCESS_TEXT, OBMessageUtils.messageBD("Success"));
  }

  @Test
  public void messageIsCaseSensitiveByDefault() {
    assertEquals("SUCCESS", OBMessageUtils.messageBD("SUCCESS"));
    assertEquals("SUCCESS", OBMessageUtils.messageBD("SUCCESS", false));
  }

  @Test
  public void messageIgnoresCaseWhenRequested() {
    assertEquals(SUCCESS_TEXT, OBMessageUtils.messageBD("SUCCESS", true, false));
  }

  @Test
  public void elementIsCaseSensitiveByDefault() {
    assertEquals(CLIENT_ELEMENT_NAME, OBMessageUtils.messageBD("AD_Client_ID"));
    assertEquals("ad_client_id", OBMessageUtils.messageBD("ad_client_id"));
  }

  @Test
  public void elementIgnoresCaseWhenRequested() {
    assertEquals(CLIENT_ELEMENT_NAME, OBMessageUtils.messageBD("ad_client_id", true, false));
  }

  @Test
  public void underscoreIsNotAWildcardWhenIgnoringCase() {
    // "AD_Client_I_" would match "AD_Client_ID" with LIKE semantics
    assertEquals("AD_Client_I_", OBMessageUtils.messageBD("AD_Client_I_", true, false));
  }
}
