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

import org.eclipse.jdt.internal.compiler.env.INameEnvironment;
import org.eclipse.jdt.internal.compiler.env.NameEnvironmentAnswer;
import org.eclipse.jdt.internal.compiler.lookup.LookupEnvironment;
import org.eclipse.jdt.internal.compiler.lookup.ModuleBinding;

import net.sf.jasperreports.engine.JasperReportsContext;
import net.sf.jasperreports.engine.design.JRCompilationUnit;
import net.sf.jasperreports.jdt.JRJdtCompiler;

/**
 * Compiles the expressions of the reports with current versions of the Eclipse compiler (ECJ).
 *
 * Since ECJ 3.42 every source must tell its Java module when it is compiled for Java 9 or later.
 * The sources that {@link JRJdtCompiler} creates don't, and the compilation fails with a
 * NullPointerException in ProblemReporter.moduleNotFound. This class places them in the unnamed
 * module, which is where report code belongs. It is set in jasperreports.properties and can be
 * removed when JasperReports supports these ECJ versions.
 */
public class ReportJdtCompiler extends JRJdtCompiler {

  public ReportJdtCompiler(JasperReportsContext jasperReportsContext) {
    super(jasperReportsContext);
  }

  @Override
  protected CompilerRequestor getCompilerRequestor(JRCompilationUnit[] units) {
    return new CompilerRequestor(jasperReportsContext, this, units) {
      @Override
      public CompilationUnit[] processCompilationUnits() {
        CompilationUnit[] sources = super.processCompilationUnits();
        for (int i = 0; i < sources.length; i++) {
          sources[i] = new UnnamedModuleUnit(sources[i]);
        }
        return sources;
      }
    };
  }

  @Override
  protected INameEnvironment getNameEnvironment(JRCompilationUnit[] units) {
    INameEnvironment environment = super.getNameEnvironment(units);
    return new INameEnvironment() {
      @Override
      public NameEnvironmentAnswer findType(char[][] compoundTypeName) {
        return inUnnamedModule(environment.findType(compoundTypeName));
      }

      @Override
      public NameEnvironmentAnswer findType(char[] typeName, char[][] packageName) {
        return inUnnamedModule(environment.findType(typeName, packageName));
      }

      @Override
      public boolean isPackage(char[][] parentPackageName, char[] packageName) {
        return environment.isPackage(parentPackageName, packageName);
      }

      @Override
      public void cleanup() {
        environment.cleanup();
      }
    };
  }

  private static NameEnvironmentAnswer inUnnamedModule(NameEnvironmentAnswer answer) {
    if (answer == null || !answer.isCompilationUnit()) {
      return answer;
    }
    return new NameEnvironmentAnswer(
        new UnnamedModuleUnit((CompilationUnit) answer.getCompilationUnit()), null);
  }

  private static class UnnamedModuleUnit extends CompilationUnit {
    UnnamedModuleUnit(CompilationUnit source) {
      super(new String(source.getContents()), new String(source.getFileName()));
    }

    @Override
    public ModuleBinding module(LookupEnvironment environment) {
      return environment.UnNamedModule;
    }
  }
}
