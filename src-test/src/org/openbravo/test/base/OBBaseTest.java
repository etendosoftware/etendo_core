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
 * All portions are Copyright (C) 2014-2020 Openbravo SLU
 * All Rights Reserved.
 * Contributor(s):  ______________________________________.
 ************************************************************************
 */

package org.openbravo.test.base;

import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.config.Configuration;
import org.apache.logging.log4j.core.config.LoggerConfig;
import org.apache.logging.log4j.core.config.plugins.util.PluginManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.TestInfo;
import org.junit.jupiter.api.extension.AfterEachCallback;
import org.junit.jupiter.api.extension.BeforeTestExecutionCallback;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.jupiter.api.extension.TestWatcher;
import org.junit.platform.commons.support.AnnotationSupport;
import org.mockito.Mockito;
import org.openbravo.base.exception.OBException;
import org.openbravo.base.model.Entity;
import org.openbravo.base.model.ModelProvider;
import org.openbravo.base.provider.OBConfigFileProvider;
import org.openbravo.base.session.SessionFactoryController;
import org.openbravo.base.structure.BaseOBObject;
import org.openbravo.dal.core.DalContextListener;
import org.openbravo.dal.core.DalLayerInitializer;
import org.openbravo.dal.core.DalSessionFactoryController;
import org.openbravo.dal.core.OBContext;
import org.openbravo.dal.core.SessionHandler;
import org.openbravo.dal.service.OBCriteria;
import org.openbravo.dal.service.OBDal;
import org.openbravo.database.ConnectionProvider;
import org.openbravo.database.ExternalConnectionPool;
import org.openbravo.model.ad.access.User;
import org.openbravo.service.db.DalConnectionProvider;
import org.openbravo.test.base.TestConstants.Clients;
import org.openbravo.test.base.TestConstants.Orgs;
import org.openbravo.test.base.TestConstants.Roles;
import org.openbravo.test.base.TestConstants.Users;
import org.openbravo.test.base.mock.OBServletContextMock;

/**
 * OBBaseTest class which can/should be extended by most other test classes which want to make use
 * of the Openbravo test infrastructure.
 *
 * @author inigosanchez
 */

public class OBBaseTest {

  static {
    // Adds the package location of the plugins used by Log4j
    // in order to make them available before initialization
    PluginManager.addPackage("org.openbravo.test.base");
  }

  private static final Logger log = LogManager.getLogger();
  private static final String TEST_LOG_APPENDER_NAME = "TestLogAppender";
  private static TestLogAppender testLogAppender;
  private static List<String> disabledTestCases;

  // State that will be managed by the TestWatcher
  private boolean errorOccured = false;
  private boolean disabledTestCase = false;

  /**
   * This extension replaces the @Rule TestWatcher logic from JUnit 4.
   * Implements TestWatcher to capture success/failure and AfterEachCallback
   * to execute cleanup *after* the state is known.
   * Uses BeforeTestExecutionCallback to ensure it runs after @BeforeEach (including setUp()).
   *
   * Note: This extension is only active for JUnit 5 tests. JUnit 4 tests that extend
   * OBBaseTest will continue to work but won't use this extension.
   */
  @RegisterExtension
  final DalCleanupExtension dalCleanupWatcher = new DalCleanupExtension();

  /**
   * Called by the extension after @BeforeEach has completed (setUp() sets the test user context).
   * This ensures the test environment is fully ready before the test executes.
   */
  protected void beforeTestExecution(ExtensionContext context) {
    // Reset the error state
    errorOccured = false;

    // Check if the test is disabled
    disabledTestCase = isDisabledTest(context);
    if (!disabledTestCase) {
      log.info("*** Starting test case: " + getTestName(context));
    }

    // The DAL must be initialized even when a subclass overrides setUp() without calling
    // super.setUp(). The test user login is not done here: it is set by setUp(), so a test that
    // replaces setUp() gets no OBContext unless it sets one itself (as in Etendo 26). Logging in
    // here ran after the test's own @BeforeEach and broke tests that mock the DAL statically.
    ensureDalInitialized();
    if (shouldMockServletContext() && DalContextListener.getServletContext() == null) {
      setMockServletContext();
    }
  }

  /**
   * Called by the extension after the test completes to perform cleanup based on test result.
   * <p>
   * The DAL session and the {@link OBContext} are always reset, even when an earlier cleanup step
   * fails: otherwise one broken test would leave its session and login to the next tests of the
   * same thread, and they would fail too.
   */
  protected void afterTestExecution(ExtensionContext context) {
    log.info("*** " + (disabledTestCase ? "Skipped" : "Finished") + " test case: "
        + getTestName(context) + (errorOccured ? " - with errors" : ""));
    try {
      resetAdminMode();
      closeDalSession();
    } finally {
      try {
        if (SessionHandler.isSessionHandlerPresent(ExternalConnectionPool.READONLY_POOL)) {
          SessionHandler.getInstance().commitAndClose(ExternalConnectionPool.READONLY_POOL);
        }
      } catch (Exception ex) {
        log.error("Error cleaning up read-only session", ex);
      }
      SessionHandler.deleteSessionHandler();
      OBContext.setOBContext((OBContext) null);

      // Log appender cleanup logic (from original 'testDone')
      if (testLogAppender != null) {
        testLogAppender.reset();
        setTestLogAppenderLevel(Level.OFF);
      }

      // Mock Servlet cleanup logic (from original 'testDone')
      if (shouldMockServletContext()) {
        cleanMockServletContext();
      }

      // Defensive cleanup: avoid leaking inline static mocks between tests in the same thread.
      // Skipped when MockitoExtension manages the mocks: it validates them after this callback.
      if (!isExtendedWithMockito(context)) {
        Mockito.framework().clearInlineMocks();
      }
    }
  }

  /**
   * Leaves admin mode if the test forgot to. The context can be partial (for example a mocked
   * {@link OBContext} without user or role), so every part is checked for null.
   */
  private void resetAdminMode() {
    OBContext obContext = OBContext.getOBContext();
    if (obContext == null || !obContext.isInAdministratorMode()) {
      return;
    }
    boolean systemUser = obContext.getUser() != null && "0".equals(obContext.getUser().getId());
    boolean systemRole = obContext.getRole() != null && "0".equals(obContext.getRole().getId());
    if (!systemUser && !systemRole) {
      OBContext.clearAdminModeStack();
      OBContext.restorePreviousMode();
      // Cannot throw an exception here, but log an error
      log.error("Test case should take care of reseting admin mode correctly in a finally block, use OBContext.restorePreviousMode");
    }
  }

  /**
   * Commits the DAL session of a successful test and rolls back the one of a failed test or of a
   * test that asked for it.
   */
  private void closeDalSession() {
    try {
      if (SessionHandler.isSessionHandlerPresent()) {
        if (SessionHandler.getInstance().getDoRollback() || errorOccured) {
          SessionHandler.getInstance().rollback();
        } else if (SessionHandler.getInstance().getSession().getTransaction().isActive()) {
          SessionHandler.getInstance().commitAndClose();
        } else {
          SessionHandler.getInstance().getSession().close();
        }
      }
    } catch (final Exception e) {
      reportException(e); // Use the base class method
      throw new OBException(e);
    }
  }

  /**
   * MockitoExtension validates the stubbings of the test mocks in its own afterEach callback, which
   * runs after this class' cleanup extension. Clearing inline mocks before that turns those mocks
   * into plain objects, and MockitoExtension then fails with NotAMockException. MockitoExtension
   * manages its own mocks, so the defensive cleanup is skipped for it.
   */
  private boolean isExtendedWithMockito(ExtensionContext context) {
    return AnnotationSupport.findRepeatableAnnotations(context.getRequiredTestClass(), ExtendWith.class)
        .stream()
        .flatMap(extendWith -> Arrays.stream(extendWith.value()))
        .anyMatch(extension -> extension.getName().startsWith("org.mockito."));
  }

  private String getTestName(ExtensionContext context) {
    return context.getRequiredTestClass().getName() + "." + context.getRequiredTestMethod().getName();
  }

  private boolean isDisabledTest(ExtensionContext context) {
    // Ensure disabledTestCases is initialized
    if (disabledTestCases == null) {
      initializeDisabledTestCases();
    }

    String className = context.getRequiredTestClass().getName();
    boolean fullClassDisabled = disabledTestCases.contains(className);
    if (fullClassDisabled) {
      return true;
    }
    String methodName = context.getRequiredTestMethod().getName();
    if (methodName.endsWith("]")) {
      // parameterized tests cases suffix [desc] to method name, let's remove it
      methodName = methodName.substring(0, methodName.indexOf("["));
    }
    return disabledTestCases.contains(className + "." + methodName);
  }

  // Inner class that handles the lifecycle
  class DalCleanupExtension implements TestWatcher, BeforeTestExecutionCallback, AfterEachCallback {

    @Override
    public void beforeTestExecution(ExtensionContext context) throws Exception {
      OBBaseTest.this.beforeTestExecution(context);
    }

    @Override
    public void testSuccessful(ExtensionContext context) {
      // The test succeeded
      errorOccured = false;
    }

    @Override
    public void testFailed(ExtensionContext context, Throwable cause) {
      // The test failed
      errorOccured = true;
    }

    @Override
    public void testAborted(ExtensionContext context, Throwable cause) {
      // Treat 'aborted' as an error for rollback
      errorOccured = true;
    }

    @Override
    public void testDisabled(ExtensionContext context, java.util.Optional<String> reason) {
      // The test was disabled (e.g., @Disabled)
      disabledTestCase = true;
    }

    /**
     * This is the key logic. It runs *after* testSuccessful or testFailed
     * have set the 'errorOccured' flag.
     */
    @Override
    public void afterEach(ExtensionContext context) throws Exception {
      OBBaseTest.this.afterTestExecution(context);
    }
  }

  /**
   * Record ID of Client "F&amp;B International Group"
   */
  protected static final String TEST_CLIENT_ID = "23C59575B9CF467C9620760EB255B389";

  /**
   * Record ID of Organization "F&amp;B España - Región Norte"
   */
  protected static final String TEST_ORG_ID = Orgs.ESP_NORTE;

  /**
   * Record ID of Organization "F&amp;B US West Coast"
   */
  protected static final String TEST_US_ORG_ID = Orgs.US_WEST;

  /**
   * Record ID of Warehouse "España Región Norte"
   */
  protected static final String TEST_WAREHOUSE_ID = "B2D40D8A5D644DD89E329DC297309055";

  /**
   * Record ID of User "F&amp;BAdmin"
   */
  protected static final String TEST_USER_ID = "A530AAE22C864702B7E1C22D58E7B17B";

  /**
   * Record ID of User "F&amp;BESRNUser" - Any user with less privileges than {@link #TEST_USER_ID}
   */
  protected static final String TEST2_USER_ID = "75449AFBAE7F46029F26C85C4CCF714B";

  /**
   * Record IDs of available users different than {@link #TEST_USER_ID} Note: Initialized to null,
   * need to call {@link #getRandomUser} at least once
   */
  protected static List<User> userIds = null;

  /**
   * Record ID of Role "F&amp;B International Group Admin"
   */
  protected static final String TEST_ROLE_ID = "42D0EEB1C66F497A90DD526DC597E6F0";

  /**
   * Record ID of a Order in Draft status
   */
  protected static final String TEST_ORDER_ID = "F8492493E92C4EE5B5251AC4574778B7";

  /**
   * Record ID of Product "Zumo de Fresa Bio 0,33L"
   */
  protected static final String TEST_PRODUCT_ID = "61047A6B06B3452B85260C7BCF08E78D";

  /**
   * Map representation of current Organization tree for Client {@link #TEST_CLIENT_ID}
   */
  protected static Map<String, String[]> TEST_ORG_TREE = new HashMap<>();

  static {

    // "F&B International Group"
    TEST_ORG_TREE.put("19404EAD144C49A0AF37D54377CF452D", new String[]{ "" });

    // "F&B España, S.A."
    TEST_ORG_TREE.put("B843C30461EA4501935CB1D125C9C25A", new String[]{ "" });

    // "F&B US, Inc."
    TEST_ORG_TREE.put("2E60544D37534C0B89E765FE29BC0B43", new String[]{ "" });

  }

  /**
   * Record ID of the QA Test client
   */
  protected static final String QA_TEST_CLIENT_ID = "4028E6C72959682B01295A070852010D";

  /**
   * Record ID of the Main organization of QA Test client
   */
  protected static final String QA_TEST_ORG_ID = "43D590B4814049C6B85C6545E8264E37";

  /**
   * Record ID of the "Admin" user of QA Test client
   */
  protected static final String QA_TEST_ADMIN_USER_ID = "4028E6C72959682B01295A0735CB0120";

  /**
   * Record ID of the "Customer" Business Partner Category
   */
  protected static final String TEST_BP_CATEGORY_ID = "4028E6C72959682B01295F40C38C02EB";

  /**
   * Record ID of the geographical location "c\ de la Costa 54, San Sebastián 12784"
   */
  protected static final String TEST_LOCATION_ID = "A21EF1AB822149BEB65D055CD91F261B";

  /**
   * ISO code of the Euro currency
   */
  protected static final String EURO = "EUR";

  /**
   * Record ID of the Euro currency
   */
  protected static final String EURO_ID = "102";

  /**
   * ISO code of the US Dollar currency
   */
  protected static final String DOLLAR = "USD";

  /**
   * Record ID of the US Dollar currency
   */
  protected static final String DOLLAR_ID = "100";

  /**
   * Initializes DAL, it also creates a log appender that can be used to assert on logs. This log
   * appender is disabled by default, to activate it set the level with
   * {@link OBBaseTest#setTestLogAppenderLevel(Level)}.
   *
   * @see TestLogAppender
   */
  @BeforeAll
  @org.junit.BeforeClass
  public static void classSetUp() throws Exception {
    initializeTestLogAppender();
    ensureDalInitialized();
    initializeDisabledTestCases();
  }

  protected static void initializeTestLogAppender() {
    final LoggerContext context = LoggerContext.getContext(false);
    final Configuration config = context.getConfiguration();

    testLogAppender = config.getAppender(TEST_LOG_APPENDER_NAME);
  }

  /**
   * Sets the current user to the {@link #TEST_USER_ID} user. This method also mocks the servlet
   * context through the {@link DalContextListener} if the test case is configured to do so.
   */
  @BeforeEach
  @org.junit.Before
  public void setUp() throws Exception {
    // clear the session otherwise it keeps the old model
    ensureDalInitialized();
    setTestUserContext();
    if (shouldMockServletContext()) {
      setMockServletContext();
    }
    assumeTrue(!disabledTestCase, "Disabled test case by configuration");
  }

  /**
   * THESE @AfterEach METHODS ARE NOW EMPTY.
   * All cleanup logic (commit/rollback, admin mode, appender, etc.)
   * has been moved to the 'DalCleanupExtension.afterEach()' extension
   * to ensure it runs AFTER knowing the test result.
   *
   * We keep them (or remove them) but their original content is no longer needed here.
   */
  @AfterEach
  protected void cleanupDalSession() {
    // THIS LOGIC IS NOW IN DalCleanupExtension.afterEach()
  }

  @AfterEach
  public void testDone(TestInfo testInfo) {
    // THIS LOGIC IS NOW IN DalCleanupExtension.afterEach()
  }

  /**
   * JUnit 4/Vintage cleanup hook.
   * <p>
   * For JUnit 5, cleanup is done by {@link DalCleanupExtension}. Vintage tests do not execute that
   * extension, so they require this explicit cleanup to avoid leaking DAL session/context between
   * tests.
   */
  @org.junit.After
  public void vintageTestDone() {
    try {
      if (SessionHandler.isSessionHandlerPresent()) {
        if (SessionHandler.getInstance().getDoRollback()
            || SessionHandler.getInstance().getSession().getTransaction().isActive()) {
          SessionHandler.getInstance().rollback();
        } else {
          SessionHandler.getInstance().getSession().close();
        }
      }
    } catch (final Exception e) {
      reportException(e);
      throw new OBException(e);
    } finally {
      try {
        if (SessionHandler.isSessionHandlerPresent(ExternalConnectionPool.READONLY_POOL)) {
          SessionHandler.getInstance().commitAndClose(ExternalConnectionPool.READONLY_POOL);
        }
      } catch (Exception ex) {
        log.error("Error cleaning up read-only session", ex);
      }
      SessionHandler.deleteSessionHandler();
      OBContext.setOBContext((OBContext) null);
      if (testLogAppender != null) {
        testLogAppender.reset();
        setTestLogAppenderLevel(Level.OFF);
      }
      if (shouldMockServletContext()) {
        cleanMockServletContext();
      }
      if (!isRunWithMockitoRunner()) {
        Mockito.framework().clearInlineMocks();
      }
    }
  }

  /**
   * MockitoJUnitRunner (and its Silent/Strict variants) validates the stubbings of the class mocks
   * after the whole test class has run. Clearing inline mocks after each test turns those mocks into
   * plain objects, and the runner then fails with NotAMockException. Those runners manage their
   * own mocks, so the defensive cleanup is skipped for them.
   */
  private boolean isRunWithMockitoRunner() {
    org.junit.runner.RunWith runWith = getClass().getAnnotation(org.junit.runner.RunWith.class);
    return runWith != null && runWith.value().getName().startsWith("org.mockito.");
  }

  /**
   * @return {@code true} if the test case should mock the servlet context. Otherwise, return
   * {@code false}.
   */
  protected boolean shouldMockServletContext() {
    return false;
  }

  private void setMockServletContext() {
    OBServletContextMock mockServletContext = new OBServletContextMock();
    DalContextListener.setServletContext(mockServletContext);
  }

  private void cleanMockServletContext() {
    DalContextListener.setServletContext(null);
  }

  /**
   * Defines the threshold {@link Level} that will make messages to be tracked by
   * {@link TestLogAppender}. Note after test completion appender is reset and its level is set back
   * to Level.OFF disabling in this manner subsequent logging track.
   */
  protected void setTestLogAppenderLevel(org.apache.logging.log4j.Level level) {

    File log4jConfig = new File("src-test/src/log4j2-test.xml");

    final LoggerContext context = LoggerContext.getContext(false);
    context.setConfigLocation(log4jConfig.toURI());

    final Configuration config = context.getConfiguration();

    testLogAppender = config.getAppender(TEST_LOG_APPENDER_NAME);

    LoggerConfig rootLoggerConfig = config.getRootLogger();
    rootLoggerConfig.removeAppender(TEST_LOG_APPENDER_NAME);

    rootLoggerConfig.addAppender(testLogAppender, level, null);
    context.updateLoggers();
  }

  /**
   * Include in messages possible stack traces for logged Throwables
   */
  protected void setLogStackTraces(boolean log) {
    testLogAppender.setLogStackTraces(log);
  }

  /**
   * Returns log appender in order to be possible to do assertions on it
   */
  protected TestLogAppender getTestLogAppender() {
    return testLogAppender;
  }

  /**
   * Initializes the DAL layer, can be overridden to add specific initialization behavior.
   *
   * @throws Exception
   */
  protected void initializeDalLayer() throws Exception {
    DalLayerInitializer.getInstance().setInitialized(false);
    log.info("Creating custom DAL layer initialization...");
    staticInitializeDalLayer();
  }

  protected static void staticInitializeDalLayer() {
    if (SessionFactoryController.getInstance() == null) {
      DalSessionFactoryController controller = new DalSessionFactoryController();
      controller.initialize();
      SessionFactoryController.setInstance(controller);
    }
  }

  protected static void initializeDisabledTestCases() {
    boolean alreadyInitialized = disabledTestCases != null;
    if (alreadyInitialized) {
      return;
    }

    Path disabledTestsConfig = Paths.get(OBConfigFileProvider.getInstance().getFileLocation(),
        "disabled-tests");
    if (!Files.exists(disabledTestsConfig)) {
      disabledTestCases = new ArrayList<>();
      return;
    }
    try {
      disabledTestCases = Files.readAllLines(disabledTestsConfig, StandardCharsets.UTF_8);
    } catch (IOException e) {
      log.error("Error reading disabled test configuration", e);
      disabledTestCases = new ArrayList<>();
    }
  }

  protected ConnectionProvider getConnectionProvider() {
    return new DalConnectionProvider(false);
  }

  /**
   * Set the current user to the 0 user.
   */
  protected void setSystemAdministratorContext() {
    OBContext.setOBContext(Users.SYSTEM);
  }

  /**
   * Sets the current user to the {@link #TEST_USER_ID} user.
   */
  protected void setTestUserContext() {
    OBContext.setOBContext(TEST_USER_ID, TEST_ROLE_ID, TEST_CLIENT_ID, TEST_ORG_ID);
  }

  /**
   * Sets the current user to the 100 user as F&amp;B Group Admin
   */
  protected void setTestAdminContext() {
    OBContext.setOBContext(Users.ADMIN, Roles.FB_GRP_ADMIN, Clients.FB_GRP, Orgs.MAIN);
  }

  /**
   * Sets the current user to the 100 user as QA Admin
   */
  protected static void setQAAdminContext() {
    OBContext.setOBContext(Users.ADMIN, Roles.QA_ADMIN_ROLE, QA_TEST_CLIENT_ID, QA_TEST_ORG_ID);
  }

  /**
   * Sets the current user. For the 0, 100 and 1000000 users this method should not be used. For
   * these users one of the other context-set methods should be used: {@link #setTestAdminContext()}
   * , {@link #setTestUserContext()} or {@link #setSystemAdministratorContext()}.
   *
   * @param userId
   * the id of the user to use.
   */
  protected void setUserContext(String userId) {
    if (userId.equals("0")) {
      log.warn("Forwarding the call to setSystemAdministratorContext, "
          + "consider using that method directly");
      setSystemAdministratorContext();
    } else if (userId.equals("100")) {
      log.warn("Forwarding the call to setFBGroupAdminContext method, "
          + "consider using that method directly");
      setTestAdminContext();
    } else if (userId.equals("1000000")) {
      log.warn("User id 1000000 is not longer available, please update your test. "
          + "Forwarding call to the setTestUserContext method, "
          + "consider using that method directly");
      setTestUserContext();
    } else {
      OBContext.setOBContext(userId);
    }
  }

  /**
   * Gets a random User (Record ID) from the available ones in the test client. The ID is one
   * different than {@link #TEST_USER_ID}
   *
   * @return A record ID of a available user
   */
  protected User getRandomUser() {
    if (userIds == null) {
      setTestUserContext();

      String[] excludedUserIds = { "100", TEST_USER_ID };
      List<String> excludedList = Arrays.asList(excludedUserIds);

      String hql = "where id NOT IN (:excludedIds) and aDUserRolesList is not empty";

      List<User> users = OBDal.getInstance()
          .createQuery(User.class, hql)
          .setNamedParameter("excludedIds", excludedList)
          .list();

      if (users.isEmpty()) {
        throw new RuntimeException("Unable to initialize the list of available users");
      }
      userIds = new ArrayList<>(users);
    }

    Random r = new Random();
    return userIds.get(r.nextInt(userIds.size()));
  }

  /**
   * Prints the stacktrace of the exception to System.err. Handles the case that the exception is a
   * SQLException which has the real causing exception in the
   * {@link SQLException#getNextException()} method.
   *
   * @param e
   * the exception to report.
   */
  protected void reportException(Exception e) {
    if (e == null) {
      return;
    }
    e.printStackTrace(System.err);
    if (e instanceof SQLException) {
      reportException(((SQLException) e).getNextException());
    }
  }

  /**
   * Does a rollback of the transaction;
   */
  public void rollback() {
    OBDal.getInstance().rollbackAndClose();
  }

  /**
   * Commits the transaction to the database.
   */
  public void commitTransaction() {
    OBDal.getInstance().commitAndClose();
  }

  /**
   * Convenience method, gets an instance for the passed Class from the database. If there are no
   * records for that class then an exception is thrown. If there is more than one result then an
   * arbitrary instance is returned (the first one in the un-ordered resultset).
   *
   * @param <T>
   *     the specific class to query for.
   * @param clz
   *     instances
   * @return an instance of clz.
   */
  protected <T extends BaseOBObject> T getOneInstance(Class<T> clz) {
    final OBCriteria<T> obc = OBDal.getInstance().createCriteria(clz);
    if (obc.list().size() == 0) {
      throw new OBException("There are zero instances for class " + clz.getName());
    }
    return obc.list().get(0);
  }

  /**
   * Extends the read and write access of the current user to also include the passed class. This
   * can be used to circumvent restrictive access which is not usefull for the test itself.
   *
   * @param clz
   *     after this call the current user (in the {@link OBContext}) will have read/write
   *     access to this class.
   */
  protected void addReadWriteAccess(Class<?> clz) {
    final Entity entity = ModelProvider.getInstance().getEntity(clz);
    if (!OBContext.getOBContext().getEntityAccessChecker().getWritableEntities().contains(entity)) {
      OBContext.getOBContext().getEntityAccessChecker().getWritableEntities().add(entity);
    }
    if (!OBContext.getOBContext().getEntityAccessChecker().getReadableEntities().contains(entity)) {
      OBContext.getOBContext().getEntityAccessChecker().getReadableEntities().add(entity);
    }
  }

  /**
   * Counts the total occurences in the database for the passed class. Note that active, client and
   * organization filtering applies.
   *
   * @param <T>
   *     a class type parameter
   * @param clz
   *     the class to count occurences for
   * @return the number of occurences which are active and belong to the current client/organization
   */
  protected <T extends BaseOBObject> int count(Class<T> clz) {
    final OBCriteria<T> obc = OBDal.getInstance().createCriteria(clz);
    return obc.count();
  }

  /**
   * Ensures DAL is initialized before running tests
   */
  private static synchronized void ensureDalInitialized() {
    DalLayerInitializer initializer = DalLayerInitializer.getInstance();
    if (!initializer.isInitialized()) {
      try {
        log.info("Initializing DAL layer for test...");
        staticInitializeDalLayer();
        initializer.initialize(true);
        log.info("DAL layer initialized successfully");
      } catch (Exception e) {
        log.error("Failed to initialize DAL layer", e);
        throw new RuntimeException("Cannot initialize DAL layer", e);
      }
    }
  }
}
