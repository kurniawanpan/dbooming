// Returns the id of the live deployment. Installed copies of the app poll this
// and reload (or offer to) when a new version has been deployed.
module.exports = (req, res) => {
  const v = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'dev';
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify({ v: v }));
};
