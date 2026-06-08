'use strict';
const { Router } = require('express');
const mock = require('../data/mock');

const router = Router();

router.get('/buckets', (req, res) => {
  const { tier, region } = req.query;
  let data = mock.buckets;
  if (tier) data = data.filter(b => b.storageTier === tier);
  if (region) data = data.filter(b => b.region === region);
  res.json({ data, meta: { count: data.length, timestamp: new Date().toISOString() } });
});

router.get('/buckets/:name', (req, res) => {
  const bucket = mock.buckets.find(b => b.name === req.params.name);
  if (!bucket) return res.status(404).json({ error: 'Bucket not found' });
  res.json({ data: bucket, meta: { timestamp: new Date().toISOString() } });
});

router.get('/summary', (req, res) => {
  const { region } = req.query;
  let data = mock.buckets;
  if (region) data = data.filter(b => b.region === region);
  const totalSizeGb = data.reduce((s, b) => s + b.approximateSizeGb, 0);
  const totalObjects = data.reduce((s, b) => s + b.objectCount, 0);
  res.json({
    data: {
      totalBuckets: data.length,
      totalSizeGb: Math.round(totalSizeGb * 10) / 10,
      totalObjects,
      archiveCount: data.filter(b => b.storageTier === 'Archive').length,
    },
    meta: { timestamp: new Date().toISOString() },
  });
});

module.exports = router;
