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
package org.openbravo.translate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Checks which labels are found in the reports and where the modules are looked for. */
public class TranslateTest {
  @TempDir
  private Path root;

  @Test
  void findsLabelsOfJasper7Reports() throws Exception {
    assertEquals(Set.of("Static label", "Tax ID :", "Return Receipt", "Return Shipment", "In a frame"),
        labelsOf("""
            <jasperReport name="r" language="java">
              <parameter name="P" class="java.lang.String">
                <defaultValueExpression><![CDATA["parameter default"]]></defaultValueExpression>
              </parameter>
              <parameter name="Q" class="java.lang.String"><expression><![CDATA["parameter"]]></expression></parameter>
              <query language="sql"><![CDATA[select "column" from t]]></query>
              <variable name="V" class="java.lang.String"><expression><![CDATA["variable"]]></expression></variable>
              <group name="G"><expression><![CDATA["group"]]></expression></group>
              <title height="50">
                <element kind="staticText" x="0" y="0" width="9" height="9">
                  <text><![CDATA[Static label]]></text>
                </element>
                <element kind="textField" x="0" y="0" width="9" height="9">
                  <printWhenExpression><![CDATA["Y".equals("condition")]]></printWhenExpression>
                  <expression><![CDATA["Tax ID :"]]></expression>
                  <patternExpression><![CDATA["pattern"]]></patternExpression>
                  <box><pen lineWidth="1.0"/></box>
                </element>
                <element kind="textField" x="0" y="0" width="9" height="9">
                  <box><pen lineWidth="1.0"/></box>
                  <expression><![CDATA[$F{x} ? "Return Receipt" : "Return Shipment"]]></expression>
                </element>
                <element kind="image" x="0" y="0" width="9" height="9">
                  <expression><![CDATA[showImageLogo("yourcompanylegal")]]></expression>
                </element>
                <element kind="subreport" x="0" y="0" width="9" height="9">
                  <expression><![CDATA[$P{DIR} + "Lines.jasper"]]></expression>
                </element>
                <element kind="frame" x="0" y="0" width="9" height="9">
                  <element kind="textField" x="0" y="0" width="9" height="9">
                    <expression><![CDATA["In a frame"]]></expression>
                  </element>
                </element>
              </title>
            </jasperReport>
            """));
  }

  @Test
  void findsLabelsOfJasper6Reports() throws Exception {
    assertEquals(Set.of("Static label", "Tax ID :"), labelsOf("""
        <jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r">
          <variable name="V"><variableExpression><![CDATA["variable"]]></variableExpression></variable>
          <title><band height="50">
            <staticText><text><![CDATA[Static label]]></text></staticText>
            <textField><textFieldExpression><![CDATA["Tax ID :"]]></textFieldExpression></textField>
            <image><imageExpression><![CDATA["logo.png"]]></imageExpression></image>
          </band></title>
        </jasperReport>
        """));
  }

  @Test
  void looksForModulesInModulesCore() throws Exception {
    Path module = Files.createDirectories(root.resolve("modules/com.my.module/src"));
    Path coreModule = Files.createDirectories(root.resolve("modules_core/com.my.core.module/src"));
    Files.createDirectories(root.resolve("modules/com.my.data"));

    assertEquals(root.resolve("src"), Translate.getSourcePath(root, "0", "org.openbravo"));
    assertEquals(module, Translate.getSourcePath(root, "1", "com.my.module"));
    assertEquals(coreModule, Translate.getSourcePath(root, "2", "com.my.core.module"));
    assertNull(Translate.getSourcePath(root, "3", "com.my.data"));
  }

  private Set<String> labelsOf(String report) throws Exception {
    Path file = Files.writeString(root.resolve("report.jrxml"), report);
    LabelCollector translate = new LabelCollector();
    translate.moduleBasePath = root;
    translate.parseFile(file);
    return translate.labels;
  }

  private static class LabelCollector extends Translate {
    private final Set<String> labels = new TreeSet<>();

    LabelCollector() throws Exception {
      super("jrxml");
    }

    @Override
    void registerLabel(String txt) {
      labels.add(txt);
    }
  }
}
