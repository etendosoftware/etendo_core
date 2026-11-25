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
 * All portions are Copyright (C) 2011-2020 Openbravo SLU
 * All Rights Reserved.
 * Contributor(s):  ______________________________________.
 *************************************************************************
 */
package org.openbravo.erpCommon.ad_callouts;

import java.math.BigDecimal;
import java.math.MathContext;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;

import jakarta.servlet.ServletException;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import org.openbravo.base.secureApp.VariablesSecureApp;
import org.openbravo.base.session.OBPropertiesProvider;
import org.openbravo.dal.core.OBContext;
import org.openbravo.dal.service.OBCriteria;
import org.openbravo.dal.service.OBDal;
import org.openbravo.dal.service.Restrictions;
import org.openbravo.model.common.currency.ConversionRate;
import org.openbravo.model.common.currency.Currency;
import org.openbravo.model.common.enterprise.Organization;
import org.openbravo.model.financialmgmt.payment.FIN_FinancialAccount;

public class SE_Payment_MultiCurrency extends SimpleCallout {

  private static final Logger sePaymentMultiCurrencyLog4j = LogManager.getLogger();
  private static final String FINACC_TXN_AMOUNT = "inpfinaccTxnAmount";

  @Override
  protected void execute(CalloutInfo info) throws ServletException {
    VariablesSecureApp vars = info.vars;
    String lastFieldChanged = info.getLastFieldChanged();

    // Read input fields
    String strFinaccTxnAmount = vars.getNumericParameter(FINACC_TXN_AMOUNT);
    String strConvertRate = vars.getNumericParameter("inpfinaccTxnConvertRate");
    String paymentDate = vars.getStringParameter("inppaymentdate");
    String strAmount = vars.getNumericParameter("inpgeneratedCredit").isEmpty() || (BigDecimal.ZERO)
        .compareTo(new BigDecimal(vars.getNumericParameter("inpgeneratedCredit"))) == 0
            ? vars.getNumericParameter("inpamount")
            : vars.getNumericParameter("inpgeneratedCredit");
    String currencyId = vars.getStringParameter("inpcCurrencyId");
    String strOrgId = vars.getStringParameter("inpadOrgId");
    String financialAccountId = vars.getStringParameter("inpfinFinancialAccountId");

    if ("inpcCurrencyId".equals(lastFieldChanged) || "inppaymentdate".equals(lastFieldChanged)) {
      FIN_FinancialAccount financialAccount = OBDal.getInstance()
          .get(FIN_FinancialAccount.class, financialAccountId);
      Currency currency = OBDal.getInstance().get(Currency.class, currencyId);
      BigDecimal finAccConvertRate = BigDecimal.ONE;
      BigDecimal finAccTxnAmount = BigDecimal.ZERO;
      if (financialAccount != null && currency != null) { // Multicurrency
        final Currency financialAccountCurrency = financialAccount.getCurrency();
        if (!currency.equals(financialAccountCurrency)) {
          final ConversionRate conversionRate = getConversionRate(currency,
              financialAccountCurrency, toDate(paymentDate),
              OBDal.getInstance().get(Organization.class, strOrgId));
          if (conversionRate != null) {
            finAccConvertRate = conversionRate.getMultipleRateBy();
          }
          info.addResult("inpfinaccTxnConvertRate", finAccConvertRate);
          if (!strAmount.isEmpty() && conversionRate != null) {
            BigDecimal amount = new BigDecimal(strAmount);
            BigDecimal converted = amount.multiply(conversionRate.getMultipleRateBy());
            finAccTxnAmount = converted;
            info.addResult(FINACC_TXN_AMOUNT, finAccTxnAmount);
          } else {
            addFinaccTxnAmount(info, strAmount);
          }
        } else {
          info.addResult("inpfinaccTxnConvertRate", finAccConvertRate);
          addFinaccTxnAmount(info, strAmount);
        }
      }

    } else if ("inpamount".equals(lastFieldChanged) || "inpgeneratedCredit".equals(lastFieldChanged)
        || "inpfinaccTxnConvertRate".equals(lastFieldChanged)) {
      if (!strConvertRate.isEmpty() && !strAmount.isEmpty()) {
        BigDecimal convertRate = new BigDecimal(strConvertRate);
        BigDecimal amount = new BigDecimal(strAmount);
        BigDecimal converted = amount.multiply(convertRate);
        info.addResult(FINACC_TXN_AMOUNT, converted);
      }
    } else if (FINACC_TXN_AMOUNT.equals(lastFieldChanged)) {
      if (!strFinaccTxnAmount.isEmpty() && !strAmount.isEmpty()) {
        BigDecimal amount = new BigDecimal(strAmount);
        if (amount.compareTo(BigDecimal.ZERO) != 0) {
          BigDecimal finaccTxnAmount = new BigDecimal(strFinaccTxnAmount);
          BigDecimal convertRate = finaccTxnAmount.divide(amount, new MathContext(16));
          info.addResult("inpfinaccTxnConvertRate", convertRate);
        }
      }
    } else {
      sePaymentMultiCurrencyLog4j.error(
          "SE_Payment_MultiCurrency. The following field executed the callout" + lastFieldChanged);
    }

  }

  /**
   * Sets the financial account transaction amount as a BigDecimal, so the client does not parse it
   * again with the user's number format.
   *
   * @param info
   *          Callout info where the result is added
   * @param strAmount
   *          Amount in internal numeric format, or empty if there is no amount
   */
  private void addFinaccTxnAmount(CalloutInfo info, String strAmount) {
    if (!strAmount.isEmpty()) {
      info.addResult(FINACC_TXN_AMOUNT, new BigDecimal(strAmount));
    }
  }

  /**
   * Determine the conversion rate from one currency to another on a given date. Will use the spot
   * conversion rate defined by the system for that date
   * 
   * @param fromCurrency
   *          Currency to convert from
   * @param toCurrency
   *          Currency being converted to
   * @param conversionDate
   *          Date conversion is being performed
   * @return A valid conversion rate for the parameters, or null if no conversion rate can be found
   */
  private ConversionRate getConversionRate(Currency fromCurrency, Currency toCurrency,
      Date conversionDate, Organization org) {
    java.util.List<ConversionRate> conversionRateList;
    ConversionRate conversionRate;
    OBContext.setAdminMode(true);
    try {
      final OBCriteria<ConversionRate> obcConvRate = OBDal.getInstance()
          .createCriteria(ConversionRate.class);
      obcConvRate.setFilterOnReadableOrganization(false);
      obcConvRate.add(Restrictions.eq(ConversionRate.PROPERTY_ORGANIZATION, org));
      obcConvRate.add(Restrictions.eq(ConversionRate.PROPERTY_CURRENCY, fromCurrency));
      obcConvRate.add(Restrictions.eq(ConversionRate.PROPERTY_TOCURRENCY, toCurrency));
      obcConvRate.add(Restrictions.le(ConversionRate.PROPERTY_VALIDFROMDATE, conversionDate));
      obcConvRate.add(Restrictions.ge(ConversionRate.PROPERTY_VALIDTODATE, conversionDate));
      conversionRateList = obcConvRate.list();
      if ((conversionRateList != null) && (conversionRateList.size() != 0)) {
        conversionRate = conversionRateList.get(0);
      } else {
        if ("0".equals(org.getId())) {
          conversionRate = null;
        } else {
          return getConversionRate(fromCurrency, toCurrency, conversionDate,
              OBDal.getInstance()
                  .get(Organization.class,
                      OBContext.getOBContext()
                          .getOrganizationStructureProvider()
                          .getParentOrg(org.getId())));
        }
      }
    } catch (Exception e) {
      sePaymentMultiCurrencyLog4j.error(e);
      return null;
    } finally {
      OBContext.restorePreviousMode();
    }
    return conversionRate;
  }

  /**
   * Convert a string to a Date object using the standard java date format
   * 
   * @param strDate
   *          String with date in java date format
   * @return valid Date object, or null if string cannot be parsed into a date
   */
  public static Date toDate(String strDate) {
    if (strDate == null || strDate.isEmpty()) {
      return null;
    }
    try {
      String dateFormat = OBPropertiesProvider.getInstance()
          .getOpenbravoProperties()
          .getProperty("dateFormat.java");
      SimpleDateFormat outputFormat = new SimpleDateFormat(dateFormat);
      return (outputFormat.parse(strDate));
    } catch (ParseException e) {
      sePaymentMultiCurrencyLog4j.error(e.getMessage(), e);
      return null;
    }
  }
}
