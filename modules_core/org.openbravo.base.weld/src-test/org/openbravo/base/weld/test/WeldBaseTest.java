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
 * All portions are Copyright (C) 2010-2019 Openbravo SLU
 * All Rights Reserved.
 * Contributor(s):  ______________________________________.
 ************************************************************************
 */
package org.openbravo.base.weld.test;

import jakarta.enterprise.inject.Any;
import jakarta.enterprise.inject.Instance;
import jakarta.enterprise.inject.spi.Bean;
import jakarta.enterprise.inject.spi.BeanManager;
import jakarta.enterprise.util.AnnotationLiteral;
import jakarta.inject.Inject;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.jboss.arquillian.container.test.api.Deployment;
import org.jboss.shrinkwrap.api.Filters;
import org.jboss.shrinkwrap.api.ShrinkWrap;
import org.jboss.shrinkwrap.api.asset.StringAsset;
import org.jboss.shrinkwrap.api.importer.ExplodedImporter;
import org.jboss.shrinkwrap.api.spec.JavaArchive;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Order;
import org.openbravo.base.session.OBPropertiesProvider;
import org.openbravo.base.session.SessionFactoryController;
import org.openbravo.base.weld.WeldUtils;
import org.openbravo.client.kernel.KernelInitializer;
import org.openbravo.dal.core.OBInterceptor;
import org.openbravo.dal.core.SQLFunctionRegister;
import org.openbravo.test.base.OBBaseTest;
import org.jboss.arquillian.junit5.ArquillianExtension;
import org.junit.jupiter.api.extension.ExtendWith;

/**
 * Base test for weld, provides access to the weld container.
 *
 * @author mtaal
 */
// LifecycleMethodsExtension must come first: it wraps ArquillianExtension, which otherwise skips
// @BeforeEach/@AfterEach methods when running with the embedded Weld container.
@ExtendWith(LifecycleMethodsExtension.class)
@ExtendWith(ArquillianExtension.class)
@ExtendWith(WeldInitializerExtension.class)
public class WeldBaseTest extends OBBaseTest {
  private static final Logger log = LogManager.getLogger();

  private static boolean initialized = false;
  private static JavaArchive archive = null;

  @Deployment
  public static JavaArchive createTestArchive() {
    if (archive == null) {

      // Setting this property to "true" is avoided throwing an error when this class is used with
      // analytics module. It is a workaround for Weld proxy bug. See issue:
      // https://issues.openbravo.com/view.php?id=32704
      System.setProperty("com.sun.jersey.server.impl.cdi.lookupExtensionInBeanManager", "true");

      log.info("Creating cdi archive...");
      final String sourcePath = OBPropertiesProvider.getInstance()
          .getOpenbravoProperties()
          .getProperty("source.path");
      archive = ShrinkWrap.create(JavaArchive.class);

      // In CDI 4.0 (Jakarta), an empty beans.xml defaults to bean-discovery-mode="annotated",
      // which only discovers classes with bean-defining annotations. We need "all" mode to
      // discover event handlers and other beans without explicit CDI annotations on them.
      archive.addAsManifestResource(
          new StringAsset("<beans bean-discovery-mode=\"all\" version=\"4.0\""
              + " xmlns=\"https://jakarta.ee/xml/ns/jakartaee\""
              + " xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\""
              + " xsi:schemaLocation=\"https://jakarta.ee/xml/ns/jakartaee"
              + " https://jakarta.ee/xml/ns/jakartaee/beans_4_0.xsd\"/>"),
          "beans.xml");

      // include all classes deployed in webapp container
      archive.as(ExplodedImporter.class).importDirectory(sourcePath + "/build/classes/", Filters.exclude("/groovy/*"));

      // ...and all the jUnit ones
      archive.as(ExplodedImporter.class).importDirectory(sourcePath + "/src-test/build/classes/", Filters.exclude("/groovy/*"));

      // include all libraries deployed in webapp container
      archive.addAsDirectory(sourcePath + "/WebContent/WEB-INF/lib");

      log.debug(archive.toString(true));
      log.info("... cdi archive created");
    }
    return archive;
  }

  @SuppressWarnings("serial")
  private static final AnnotationLiteral<Any> ANY = new AnnotationLiteral<Any>() {
  };

  @Inject
  private BeanManager beanManager;

  @Inject
  private WeldUtils weldUtils;

  @Inject
  private KernelInitializer kernelInitializer;

  @Inject
  @Any
  private Instance<SQLFunctionRegister> sqlFunctionRegisters;

  /**
   * Sets static instance bean manager in WeldUtils so it is globally accessible and initializes
   * kernel.
   * 
   * Arquillian creates a new cdi container for each test class but keeps existent one for all tests
   * within same class, let's initialize it once per class but we cannot use @BeforeClass at this
   * point because we require of beanManager to be injected.
   */
  @Override
  @BeforeEach
  public void setUp() throws Exception {
    super.setUp();
    // Note: beanManager, kernelInitializer, weldUtils are still null here in JUnit 5
    // They will be injected by Arquillian after this method completes
  }

  /**
   * Only JUnit 4 (Vintage) runs this method: JUnit 5 ignores {@code org.junit.Before}. Under JUnit 4
   * there is no CDI injection and {@link #setUp()} is not called, so the test would fail later with
   * misleading errors (null OBContext, WELD-001333). Fail fast with the actual cause instead.
   */
  @org.junit.Before
  public void failWhenRunWithJUnit4() {
    throw new IllegalStateException(getClass().getName()
        + " extends WeldBaseTest, which requires JUnit 5: use org.junit.jupiter.api.Test and the"
        + " JUnit 5 lifecycle annotations (see the Hibernate 6 & Jakarta migration guide).");
  }

  /**
   * Ensures Weld components are initialized. This is called automatically before each test.
   * With JUnit 5 + Arquillian, CDI injection happens between @BeforeEach and @Test,
   * so this method checks if beans are available and initializes if needed.
   *
   * Child classes that override setUp() don't need to call this manually - it's called
   * automatically via @BeforeEach with higher priority.
   */
  @BeforeEach
  @Order(1)
  protected void ensureWeldInitialized() {
    initializeWeldComponents();
  }

  /**
   * Initialize Weld components once the CDI beans have been injected.
   * This is safe to call multiple times - it only initializes once.
   *
   * Note: We do NOT call initializeDalLayer() here because:
   * 1. The DAL is already initialized by @BeforeAll classSetUp() -> ensureDalInitialized()
   * 2. initializeDalLayer() resets DalLayerInitializer.initialized to false, which causes
   *    ensureDalInitialized() in DalCleanupExtension.beforeTestExecution() to reinitialize
   *    the SessionFactory with a NEW OBInterceptor that doesn't have the listener set.
   * 3. Since DalCleanupExtension is a @RegisterExtension (field-level) and WeldInitializerExtension
   *    is @ExtendWith (class-level), this callback runs BEFORE DalCleanupExtension, so the
   *    interceptor listener we set here would be lost on the new OBInterceptor.
   */
  protected void initializeWeldComponents() {
    if (!initialized && beanManager != null && kernelInitializer != null && weldUtils != null) {
      try {
        WeldUtils.setStaticInstanceBeanManager(beanManager);
        kernelInitializer.setInterceptor();
        weldUtils.setBeanManager(beanManager);
        initialized = true;
        log.info("Weld components initialized successfully");
      } catch (Exception e) {
        log.error("Error initializing Weld components", e);
        throw new RuntimeException("Failed to initialize Weld components", e);
      }
    }
  }

  /**
   * Once we are done with the class execution, OBInterceptor needs to be reset other case when
   * executing a suite it will reuse the container created for the previous classes instead of the
   * new one.
   */
  @AfterAll
  public static void resetOBInterceptors() {
    if (SessionFactoryController.getInstance() != null) {
      final OBInterceptor interceptor = (OBInterceptor) SessionFactoryController.getInstance()
          .getConfiguration()
          .getInterceptor();
      interceptor.setInterceptorListener(null);
    }
    initialized = false;
  }

  @SuppressWarnings("unchecked")
  protected <U extends Object> U getWeldComponent(Class<U> clz) {

    final Bean<?> bean = beanManager.getBeans(clz, ANY).iterator().next();

    return (U) beanManager.getReference(bean, clz, beanManager.createCreationalContext(bean));
  }
}
