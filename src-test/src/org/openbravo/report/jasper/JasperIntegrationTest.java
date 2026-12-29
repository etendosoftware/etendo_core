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
package org.openbravo.report.jasper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JRException;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.SimpleJasperReportsContext;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import net.sf.jasperreports.engine.design.JRDesignField;
import net.sf.jasperreports.engine.fill.JRFillContext;
import net.sf.jasperreports.engine.fill.JRSubreportRunnerFactory;
import net.sf.jasperreports.engine.xml.JRXmlLoader;

/** Checks the classes that connect Etendo to JasperReports, without a database. */
public class JasperIntegrationTest {
  private static final String FACTORY = JRSubreportRunnerFactory.SUBREPORT_RUNNER_FACTORY;

  @Test
  void compilesExpressionsWithCurrentJavaSyntax() throws JRException {
    String expression = "(switch ((Object) \"a\") { case String s when s.length() == 1 -> \"ñ €\"; default -> \"no\"; })";
    JasperPrint print = fill(compile(textField(expression)), null, null);
    assertEquals("ñ €", ((JRPrintText) print.getPages().get(0).getElements().get(0)).getFullText());
    assertTrue(JasperExportManager.exportReportToPdf(print).length > 0);
  }

  @Test
  void subreportsOfAReportShareOneExecutor() throws JRException {
    JasperReport child = compile(textField("\"child\""));
    JasperReport parent = compile(subreport(0) + subreport(20));
    CountingFactory.EXECUTORS.set(0);

    JasperPrint print = fill(parent, child, CountingFactory.class);
    assertEquals(2, print.getPages().get(0).getElements().size());
    assertEquals(1, CountingFactory.EXECUTORS.get());

    fill(parent, child, CountingFactory.class);
    assertEquals(2, CountingFactory.EXECUTORS.get(), "each report has its own executor");
  }

  @Test
  void readsJavaBeans() throws JRException {
    JRDesignField field = new JRDesignField();
    field.setName("name");
    field.setValueClass(String.class);
    JRBeanCollectionDataSource beans = new JRBeanCollectionDataSource(List.of(new Bean()));
    assertTrue(beans.next());
    assertEquals("etendo", beans.getFieldValue(field));
  }

  public static class Bean {
    public String getName() {
      return "etendo";
    }
  }

  @Test
  void drawsBarcodes() throws JRException {
    JasperPrint print = fill(compile("<element kind=\"component\" x=\"0\" y=\"0\" width=\"200\" height=\"40\">"
        + "<component kind=\"barcode4j:Code128\"><codeExpression><![CDATA[\"ETENDO27\"]]></codeExpression>"
        + "</component></element>"), null, null);
    assertEquals(1, print.getPages().get(0).getElements().size());
    assertTrue(JasperExportManager.exportReportToPdf(print).length > 0);
  }

  /** Reports use fonts that the server may not have, such as Courier New, or even an empty font name. */
  @Test
  void printsTextsWithAMissingFont() throws JRException {
    JasperPrint print = fill(compile(textField("\"missing\"", " fontName=\"No such font\"")
        + textField("\"empty\"", " fontName=\"\"")), null, null);
    assertEquals(2, print.getPages().get(0).getElements().size());
    assertTrue(JasperExportManager.exportReportToPdf(print).length > 0);
  }

  /** Counts the executors that {@link SubreportRunnerFactory} creates. */
  public static class CountingFactory extends SubreportRunnerFactory {
    static final AtomicInteger EXECUTORS = new AtomicInteger();

    @Override
    protected ExecutorService createThreadExecutor(JRFillContext fillContext) {
      EXECUTORS.incrementAndGet();
      return super.createThreadExecutor(fillContext);
    }
  }

  private static JasperPrint fill(JasperReport report, JasperReport child, Class<?> factory)
      throws JRException {
    SimpleJasperReportsContext context = new SimpleJasperReportsContext();
    if (factory != null) {
      context.setProperty(FACTORY, factory.getName());
    }
    Map<String, Object> parameters = new HashMap<>();
    parameters.put("CHILD", child);
    return JasperFillManager.getInstance(context).fill(report, parameters, new JREmptyDataSource());
  }

  private static JasperReport compile(String elements) throws JRException {
    String jrxml = "<jasperReport name=\"test\" pageWidth=\"300\" pageHeight=\"200\" columnWidth=\"300\" "
        + "leftMargin=\"0\" rightMargin=\"0\" topMargin=\"0\" bottomMargin=\"0\">"
        + "<parameter name=\"CHILD\" class=\"net.sf.jasperreports.engine.JasperReport\"/>"
        + "<title height=\"100\">" + elements + "</title></jasperReport>";
    return JasperCompileManager.compileReport(
        JRXmlLoader.load(new ByteArrayInputStream(jrxml.getBytes(StandardCharsets.UTF_8))));
  }

  private static String textField(String expression) {
    return textField(expression, "");
  }

  private static String textField(String expression, String attributes) {
    return "<element kind=\"textField\" x=\"0\" y=\"0\" width=\"200\" height=\"20\"" + attributes
        + "><expression><![CDATA[" + expression + "]]></expression></element>";
  }

  private static String subreport(int y) {
    return "<element kind=\"subreport\" x=\"0\" y=\"" + y + "\" width=\"200\" height=\"20\">"
        + "<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.JREmptyDataSource()]]></dataSourceExpression>"
        + "<expression><![CDATA[$P{CHILD}]]></expression></element>";
  }
}
