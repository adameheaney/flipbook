const jobs = new Map();

export const JOB_HEADER = 'x-flipbook-job';
export const JOB_ENV = 'FLIPBOOK_JOB';

export const openJob = (key, job) => void jobs.set(key, job);
export function closeJob(key) {
  const job = jobs.get(key);
  if (job) job.over = true;
  jobs.delete(key);
}
export const JOB_OVER = 'This job was stopped, so nothing was changed. End here.';
export const jobOf = (key) => jobs.get(key) ?? null;
