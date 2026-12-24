package app.quickthoughts;

import android.app.job.*;
import android.content.*;

/** Sends what waits once the phone is online, and refreshes the Today widget every half hour. */
public final class SyncJob extends JobService {
  private static final int NOW = 1, OFTEN = 2;
  static void now(Context c) {
    c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(NOW, new ComponentName(c, SyncJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
  }
  static void often(Context c) {
    JobScheduler j = c.getSystemService(JobScheduler.class);
    if (j.getPendingJob(OFTEN) == null) j.schedule(new JobInfo.Builder(OFTEN, new ComponentName(c, SyncJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(30 * 60 * 1000L).build());
  }
  @Override public boolean onStartJob(JobParameters p) {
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
