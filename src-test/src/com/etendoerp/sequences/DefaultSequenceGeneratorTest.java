package com.etendoerp.sequences;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.mockito.Mockito.when;

import org.hibernate.Session;
import org.hibernate.engine.spi.SessionImplementor;
import org.hibernate.generator.EventType;
import org.hibernate.generator.EventTypeSets;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.mockito.Mock;
import org.mockito.junit.MockitoJUnitRunner;

import com.etendoerp.sequences.annotations.Sequence;

/**
 * Tests for {@link DefaultSequenceGenerator}.
 * Uses a concrete inner subclass to test the abstract class methods.
 */
@RunWith(MockitoJUnitRunner.class)
public class DefaultSequenceGeneratorTest {

  private TestSequenceGenerator instance;

  @Mock
  private Sequence mockSequence;

  @Mock
  private SessionImplementor mockSession;
  /** Sets up test fixtures. */

  @Before
  public void setUp() {
    instance = new TestSequenceGenerator("testProperty");
  }
  /** Get property value returns constructor value. */

  @Test
  public void testGetPropertyValueReturnsConstructorValue() {
    assertEquals("testProperty", instance.getPropertyValue());
  }
  /** Initialize sets property value from annotation. */

  @Test
  public void testInitializeSetsPropertyValueFromAnnotation() {
    // Arrange
    when(mockSequence.propertyName()).thenReturn("annotatedProperty");

    // Act
    instance.initialize(mockSequence, null, null);

    // Assert
    assertEquals("annotatedProperty", instance.getPropertyValue());
  }
  /** Get event types returns insert only. */

  @Test
  public void testGetEventTypesReturnsInsertOnly() {
    assertEquals(EventTypeSets.INSERT_ONLY, instance.getEventTypes());
  }
  /** Value is generated in memory, not by the database. */

  @Test
  public void testGeneratedOnExecutionReturnsFalse() {
    assertFalse(instance.generatedOnExecution());
  }
  /** Generate delegates to generateValue with the same session and owner. */

  @Test
  public void testGenerateDelegatesToGenerateValue() {
    Object owner = new Object();

    Object result = instance.generate(mockSession, owner, null, EventType.INSERT);

    assertEquals("generated-testProperty", result);
    assertSame(mockSession, instance.lastSession);
    assertSame(owner, instance.lastOwner);
  }

  /**
   * Concrete test implementation of the abstract DefaultSequenceGenerator.
   */
  private static class TestSequenceGenerator extends DefaultSequenceGenerator {
    private Session lastSession;
    private Object lastOwner;

    TestSequenceGenerator(String propertyValue) {
      super(propertyValue);
    }
    /** Generate value. */

    @Override
    public String generateValue(Session session, Object owner) {
      lastSession = session;
      lastOwner = owner;
      return "generated-" + propertyValue;
    }
  }
}
