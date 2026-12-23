// Publish only after every source has a persisted Process record. A fast worker
// must never see an incomplete batch when deciding whether the run is finished.
async function dispatchProcessBatch(jobs, { create, remove, send }) {
  const created = [];
  try {
    for (const job of jobs) created.push(await create(job.process));
  } catch (error) {
    await Promise.allSettled(created.map(remove));
    throw error;
  }
  for (const job of jobs) await send(job);
}

module.exports = { dispatchProcessBatch };

module.exports.resultSources = record => record.sourceIds?.length
  ? record.sourceIds.map(String) : [String(record.img_id)];
