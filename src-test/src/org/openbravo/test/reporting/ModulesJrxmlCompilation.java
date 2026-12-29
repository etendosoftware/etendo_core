package org.openbravo.test.reporting;

import java.io.IOException;
import java.nio.file.Path;
import java.util.stream.Stream;

/**
 * Compiles only the reports of the modules folder. The bundles pipeline runs it by its name, so it is
 * not part of any suite: core CI has no modules and checks its own reports with
 * {@link AllJrxmlCompilation}.
 */
public class ModulesJrxmlCompilation extends AllJrxmlCompilation {

  static Stream<Path> parameters() throws IOException {
    return getJrxmlTemplates("modules").stream();
  }
}
