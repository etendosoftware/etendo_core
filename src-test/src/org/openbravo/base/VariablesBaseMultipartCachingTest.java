package org.openbravo.base;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collection;
import java.util.Collections;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.Part;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Unit tests for the multipart handling of {@link VariablesBase}.
 *
 * <p>Covers the scenario of ETP-3613: when a multipart request carries an
 * {@code Authorization: Bearer} header, {@code VariablesBase} can be instantiated more than once
 * in the same request lifecycle (e.g., once in the auth filter and again in the servlet). With the
 * Jakarta Servlet native multipart API the parts are parsed and cached by the container, so every
 * instantiation must read them through {@link HttpServletRequest#getParts()} and get the same
 * content, without re-reading the request InputStream.
 */
public class VariablesBaseMultipartCachingTest {

  private static final String MULTIPART_CONTENT_TYPE = "multipart/form-data; boundary=----test";
  private static final String FILE_PARAMETER = "inpFile";

  @Mock
  private HttpServletRequest mockRequest;

  @Mock
  private HttpSession mockSession;

  @Mock
  private Part mockFilePart;

  private AutoCloseable mocks;

  /**
   * Initializes Mockito mocks and stubs common request behavior before each test.
   */
  @Before
  public void setUp() {
    mocks = MockitoAnnotations.openMocks(this);
    when(mockRequest.getSession(false)).thenReturn(mockSession);
    when(mockRequest.getParameter("stateless")).thenReturn(null);
    when(mockRequest.getAttribute("stateless")).thenReturn(null);
    when(mockFilePart.getName()).thenReturn(FILE_PARAMETER);
    when(mockFilePart.getContentType()).thenReturn("application/pdf");
  }

  /**
   * Closes all Mockito resources after each test.
   *
   * @throws Exception
   *     if an error occurs while closing mocks
   */
  @After
  public void tearDown() throws Exception {
    if (mocks != null) {
      mocks.close();
    }
  }

  /**
   * Verifies that a multipart request is parsed with the Servlet API and its file part is
   * available through {@link VariablesBase#getMultiFile(String)}.
   *
   * @throws Exception
   *     if an error occurs during mock setup or assertion
   */
  @Test
  public void testMultipartPartsReadFromServletApi() throws Exception {
    Collection<Part> parts = Collections.singletonList(mockFilePart);
    when(mockRequest.getContentType()).thenReturn(MULTIPART_CONTENT_TYPE);
    when(mockRequest.getParts()).thenReturn(parts);

    VariablesBase variables = new VariablesBase(mockRequest);

    assertTrue("Request should be detected as multipart", variables.isMultipart);
    assertSame("File part should be returned", mockFilePart, variables.getMultiFile(FILE_PARAMETER));
    verify(mockRequest).getParts();
  }

  /**
   * Verifies that instantiating {@code VariablesBase} twice on the same multipart request (the
   * ETP-3613 scenario) gives the same parts in both instances, as they are cached by the container.
   *
   * @throws Exception
   *     if an error occurs during mock setup or assertion
   */
  @Test
  public void testSecondInstantiationGetsSameParts() throws Exception {
    Collection<Part> parts = Collections.singletonList(mockFilePart);
    when(mockRequest.getContentType()).thenReturn(MULTIPART_CONTENT_TYPE);
    when(mockRequest.getParts()).thenReturn(parts);

    VariablesBase first = new VariablesBase(mockRequest);
    VariablesBase second = new VariablesBase(mockRequest);

    assertSame(first.getMultiFile(FILE_PARAMETER), second.getMultiFile(FILE_PARAMETER));
    verify(mockRequest, times(2)).getParts();
    verify(mockRequest, never()).getInputStream();
  }

  /**
   * Verifies that for non-multipart requests the parts are not read.
   *
   * @throws Exception
   *     if an error occurs during mock setup or assertion
   */
  @Test
  public void testNonMultipartRequestSkipsParsing() throws Exception {
    when(mockRequest.getContentType()).thenReturn("application/x-www-form-urlencoded");

    VariablesBase variables = new VariablesBase(mockRequest);

    assertFalse("Request should not be multipart", variables.isMultipart);
    assertNull("No file should be returned", variables.getMultiFile(FILE_PARAMETER));
    verify(mockRequest, never()).getParts();
  }
}
