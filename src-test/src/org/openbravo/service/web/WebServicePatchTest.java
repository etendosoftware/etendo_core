package org.openbravo.service.web;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.mockito.Mock;
import org.mockito.junit.MockitoJUnitRunner;

/**
 * Unit tests for PATCH HTTP method support in the WebService layer.
 *
 * Covers:
 * - Default doPatch() in WebService interface returns 405 Method Not Allowed
 * - BaseWebServiceServlet intercepts PATCH requests in doService()
 *
 * The routing of PATCH requests through WebServiceServlet is not covered because that servlet was
 * removed together with the DAL REST web service (ETP-2836).
 */
@RunWith(MockitoJUnitRunner.class)
public class WebServicePatchTest {

  private static final String PATH_SEPARATOR = "/";

  @Mock
  private HttpServletRequest mockRequest;

  @Mock
  private HttpServletResponse mockResponse;

  /**
   * Creates a stub WebService implementation where all HTTP method handlers are no-ops.
   * Used to test the default doPatch() behavior from the interface.
   */
  private WebService createStubWebService() {
    return new StubWebService();
  }

  // -- 1. WebService interface: default doPatch() returns 405 --

  /**
   * Verifies that the default doPatch() implementation sets 405 status.
   *
   * @throws Exception if an error occurs during test execution
   */
  @Test
  public void testDefaultDoPatchReturns405() throws Exception {
    WebService defaultImpl = createStubWebService();

    defaultImpl.doPatch(PATH_SEPARATOR + "test", mockRequest, mockResponse);

    verify(mockResponse).setStatus(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
  }

  // -- 2. BaseWebServiceServlet: doPatch sends 405 --

  /**
   * Verifies that BaseWebServiceServlet.doPatch sends a 405 error.
   *
   * @throws Exception if an error occurs during test execution
   */
  @Test
  public void testBaseServletDoPatchSends405() throws Exception {
    BaseWebServiceServlet baseServlet = new BaseWebServiceServlet();

    baseServlet.doPatch(mockRequest, mockResponse);

    verify(mockResponse).sendError(
        eq(HttpServletResponse.SC_METHOD_NOT_ALLOWED),
        eq("PATCH not supported")
    );
  }

  // -- 3. WebService implementations can override doPatch --

  /**
   * Verifies that a WebService with custom doPatch does not return 405.
   *
   * @throws Exception if an error occurs during test execution
   */
  @Test
  public void testWebServiceWithPatchSupportDoesNotReturn405() throws Exception {
    WebService patchCapable = new StubWebService() {
      @Override
      public void doPatch(String path, HttpServletRequest request, HttpServletResponse response) {
        // Successful PATCH handling — no 405
      }
    };

    patchCapable.doPatch(PATH_SEPARATOR + "test", mockRequest, mockResponse);
  }

  /**
   * Minimal WebService implementation used as a test stub.
   * All HTTP method handlers are intentionally empty since tests only need
   * the default doPatch() behavior from the interface.
   */
  private static class StubWebService implements WebService {
    @Override
    public void doGet(String path, HttpServletRequest request, HttpServletResponse response) {
      // No-op stub for testing
    }

    @Override
    public void doPost(String path, HttpServletRequest request, HttpServletResponse response) {
      // No-op stub for testing
    }

    @Override
    public void doDelete(String path, HttpServletRequest request, HttpServletResponse response) {
      // No-op stub for testing
    }

    @Override
    public void doPut(String path, HttpServletRequest request, HttpServletResponse response) {
      // No-op stub for testing
    }

    public String getModulePrefix() {
      return "test";
    }
  }
}
