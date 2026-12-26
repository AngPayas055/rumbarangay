// Optional operator-side monitor. Never use recovery or deployment credentials.
const { execFileSync } = require("node:child_process");
function summarize(metric, points, now) {
  const sum = ["CPUCreditUsage", "CPUSurplusCreditsCharged"].includes(metric);
  const key = sum ? "Sum" : "Average";
  const samples = points.filter(p => Number.isFinite(p[key]) && Number.isFinite(Date.parse(p.Timestamp)))
    .sort((a,b) => Date.parse(a.Timestamp) - Date.parse(b.Timestamp));
  if (!samples.length) return {metric, unavailable:true};
  const last = samples.at(-1);
  const row = {metric, latest:last[key], timestamp:last.Timestamp, samples:samples.length,
    stale:now-Date.parse(last.Timestamp)>900000};
  if (sum) row.observedCredits = samples.reduce((n,p)=>n+p.Sum,0);
  if (metric === "CPUSurplusCreditsCharged")
    row.estimatedUSD = Number((row.observedCredits * 0.05 / 60).toFixed(5));
  return row;
}
module.exports = summarize;
if (require.main === module) {
  const [, , profile, instance] = process.argv;
  if (!profile || /recovery|rum-ses-check/i.test(profile) || !/^i-[0-9a-f]{17}$/.test(instance))
    throw Error("Use node credits.cjs <existing-monitoring-profile> <instance-id> or use the console");
  const read = (...args) => JSON.parse(execFileSync("aws",
    [...args,"--region","ap-southeast-1","--profile",profile,"--output","json","--no-cli-pager"],
    {encoding:"utf8",timeout:20000}));
  const now = Date.now();
  const mode = read("ec2","describe-instance-credit-specifications","--instance-ids",instance)
    .InstanceCreditSpecifications[0].CpuCredits;
  console.log("Mode",mode,"Observed 24 hours, five-minute buckets");
  const rows = ["CPUUtilization","CPUCreditBalance","CPUCreditUsage","CPUSurplusCreditBalance","CPUSurplusCreditsCharged"]
    .map(metric => summarize(metric,read("cloudwatch","get-metric-statistics","--namespace","AWS/EC2",
      "--metric-name",metric,"--dimensions","Name=InstanceId,Value="+instance,
      "--start-time",new Date(now-86400000).toISOString(),"--end-time",new Date(now).toISOString(),
      "--period","300","--statistics",/Usage|Charged/.test(metric) ? "Sum" : "Average").Datapoints,now));
  console.table(rows);
  if (rows.some(r=>r.stale || r.unavailable)) process.exitCode=1;
}
