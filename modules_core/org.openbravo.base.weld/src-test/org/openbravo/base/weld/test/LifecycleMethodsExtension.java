package org.openbravo.base.weld.test;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;

import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.jupiter.api.extension.InvocationInterceptor;
import org.junit.jupiter.api.extension.ReflectiveInvocationContext;

/**
 * Runs {@code @BeforeEach} and {@code @AfterEach} methods of {@link WeldBaseTest} subclasses.
 * <p>
 * {@code ArquillianExtension} (arquillian-junit5) only runs these methods when the test runs inside
 * a container or with {@code @RunAsClient}; otherwise it skips them. With the embedded Weld
 * container used by the tests the test method runs in the same JVM but outside that "container"
 * mode, so every {@code @BeforeEach}/{@code @AfterEach} method was silently skipped.
 * <p>
 * This extension must be registered before {@code ArquillianExtension} so that it wraps it: it
 * invokes the lifecycle method directly and skips the rest of the chain. CDI injection is not
 * affected: Arquillian injects in its {@code beforeEach} callback, which JUnit runs before any
 * {@code @BeforeEach} method.
 */
public class LifecycleMethodsExtension implements InvocationInterceptor {

  @Override
  public void interceptBeforeEachMethod(Invocation<Void> invocation,
      ReflectiveInvocationContext<Method> invocationContext, ExtensionContext extensionContext)
      throws Throwable {
    invokeDirectly(invocation, invocationContext);
  }

  @Override
  public void interceptAfterEachMethod(Invocation<Void> invocation,
      ReflectiveInvocationContext<Method> invocationContext, ExtensionContext extensionContext)
      throws Throwable {
    invokeDirectly(invocation, invocationContext);
  }

  private static void invokeDirectly(Invocation<Void> invocation,
      ReflectiveInvocationContext<Method> invocationContext) throws Throwable {
    invocation.skip();
    Method method = invocationContext.getExecutable();
    method.setAccessible(true);
    try {
      method.invoke(invocationContext.getTarget().orElse(null),
          invocationContext.getArguments().toArray());
    } catch (InvocationTargetException e) {
      throw e.getCause();
    }
  }
}
