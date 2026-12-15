package org.openbravo.service.json;

import static org.junit.Assert.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.withSettings;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.codehaus.jettison.json.JSONObject;
import org.junit.Test;
import org.openbravo.base.model.Entity;
import org.openbravo.base.structure.BaseOBObject;
import org.openbravo.base.structure.Traceable;

/**
 * The optimistic-locking check of {@link JsonToDataConverter#setData} must not report a stale
 * record when several threads write at once with a valid {@code updated} token (issue #1145: the
 * date parser used to be a single {@code SimpleDateFormat} shared by every thread).
 */
public class JsonToDataConverterConcurrencyTest {

  private static final int THREADS = 8;
  private static final int WRITES_PER_THREAD = 2_000;
  private static final String UPDATED = "2026-12-15T08:19:47+00:00";
  /** The stored value: same second as {@link #UPDATED}, with milliseconds the check ignores. */
  private static final long STORED_MILLIS = 1797322787317L;

  @Test
  public void concurrentWritesWithAValidTokenAreNeverStale() throws Exception {
    ExecutorService pool = Executors.newFixedThreadPool(THREADS);
    CountDownLatch start = new CountDownLatch(1);
    List<Future<Integer>> results = new ArrayList<>();
    try {
      for (int t = 0; t < THREADS; t++) {
        BaseOBObject record = traceableRecord();
        JSONObject body = new JSONObject().put("updated", UPDATED);
        results.add(pool.submit(writer(start, record, body)));
      }
      start.countDown();
      int failed = 0;
      for (Future<Integer> result : results) {
        failed += result.get(2, TimeUnit.MINUTES);
      }
      assertEquals("writes refused or broken although nobody changed the record", 0, failed);
    } finally {
      pool.shutdownNow();
    }
  }

  private static Callable<Integer> writer(CountDownLatch start, BaseOBObject record,
      JSONObject body) {
    return () -> {
      start.await();
      int failed = 0;
      for (int i = 0; i < WRITES_PER_THREAD; i++) {
        try {
          new JsonToDataConverter().setData(body, record);
        } catch (RuntimeException e) {
          failed++;
        }
      }
      return failed;
    };
  }

  /** A record with no properties of its own, so setData only runs the version check. */
  private static BaseOBObject traceableRecord() {
    Entity entity = mock(Entity.class, withSettings().stubOnly());
    BaseOBObject record = mock(BaseOBObject.class,
        withSettings().stubOnly().extraInterfaces(Traceable.class));
    when(record.getEntity()).thenReturn(entity);
    when(((Traceable) record).getUpdated()).thenReturn(new Timestamp(STORED_MILLIS));
    return record;
  }
}
