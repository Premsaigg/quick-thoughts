package app.quickthoughts;

import android.app.job.*;
import android.content.*;

/** Sends what waits once the phone is online, and refreshes the Today widget every half hour. */
public final class SyncJob extends JobService {
  private static final int NOW = 1, OFTEN = 2, CALENDAR = 3;
  static void now(Context c) {
    c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(NOW, new ComponentName(c, SyncJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
  }
  /** Runs once after the phone's calendar has changed, so that the reminder before an event is at the right time. */
  private static void calendar(Context c) {
    c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(CALENDAR, new ComponentName(c, SyncJob.class))
        .addTriggerContentUri(new JobInfo.TriggerContentUri(android.provider.CalendarContract.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS)).setTriggerContentUpdateDelay(2000).setTriggerContentMaxDelay(20000).build());
  }
  static void often(Context c) {
    JobScheduler j = c.getSystemService(JobScheduler.class);
    if (j.getPendingJob(CALENDAR) == null) calendar(c);
    if (j.getPendingJob(OFTEN) == null) j.schedule(new JobInfo.Builder(OFTEN, new ComponentName(c, SyncJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(30 * 60 * 1000L).build());
  }
  @Override public boolean onStartJob(JobParameters p) {
    if (p.getJobId() == CALENDAR) {
      Core.WORK.execute(() -> { Core.get(this).calendarChanged(); calendar(this); jobFinished(p, false); });
      return true;
    }
    if (getSystemService(JobScheduler.class).getPendingJob(CALENDAR) == null) calendar(this); // it is forgotten when the phone restarts
    Core.WORK.execute(() -> {
      Core c = Core.get(this);
      boolean ok = true;
      if (p.getJobId() == NOW) ok = c.flush(); else c.refresh();
      jobFinished(p, !ok);
    });
    return true;
  }
  @Override public boolean onStopJob(JobParameters p) { return true; }
}
