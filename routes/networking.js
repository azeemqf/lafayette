'use strict';
const { Router } = require('express');
const mock = require('../data/mock');

const router = Router();

router.get('/vcns', (req, res) => {
  const { region } = req.query;
  let data = mock.vcns;
  if (region) data = data.filter(v => v.region === region);
  const withSubnetCount = data.map(v => ({
    ...v,
    subnetCount: mock.subnets.filter(s => s.vcnId === v.id).length,
  }));
  res.json({ data: withSubnetCount, meta: { count: data.length, timestamp: new Date().toISOString() } });
});

router.get('/vcns/:id', (req, res) => {
  const vcn = mock.vcns.find(v => v.id === req.params.id);
  if (!vcn) return res.status(404).json({ error: 'VCN not found' });
  const subnets = mock.subnets.filter(s => s.vcnId === vcn.id);
  res.json({ data: { ...vcn, subnets }, meta: { timestamp: new Date().toISOString() } });
});

router.get('/subnets', (req, res) => {
  const { vcnId, region } = req.query;
  let data = mock.subnets;
  if (vcnId) data = data.filter(s => s.vcnId === vcnId);
  if (region) data = data.filter(s => s.region === region);
  res.json({ data, meta: { count: data.length, timestamp: new Date().toISOString() } });
});

router.get('/summary', (req, res) => {
  const { region } = req.query;
  let vcns = mock.vcns;
  let subnets = mock.subnets;
  if (region) {
    vcns = vcns.filter(v => v.region === region);
    subnets = subnets.filter(s => s.region === region);
  }
  res.json({
    data: {
      vcnCount: vcns.length,
      subnetCount: subnets.length,
      publicSubnets: subnets.filter(s => !s.prohibitPublicIpOnVnic).length,
      privateSubnets: subnets.filter(s => s.prohibitPublicIpOnVnic).length,
    },
    meta: { timestamp: new Date().toISOString() },
  });
});

module.exports = router;
