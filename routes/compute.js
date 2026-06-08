'use strict';
const { Router } = require('express');
const mock = require('../data/mock');

const router = Router();

router.get('/instances', (req, res) => {
  const { state, region } = req.query;
  let data = mock.instances;
  if (state) data = data.filter(i => i.state === state.toUpperCase());
  if (region) data = data.filter(i => i.region === region);
  res.json({ data, meta: { count: data.length, timestamp: new Date().toISOString() } });
});

router.get('/instances/:id', (req, res) => {
  const instance = mock.instances.find(i => i.id === req.params.id);
  if (!instance) return res.status(404).json({ error: 'Instance not found' });
  res.json({ data: instance, meta: { timestamp: new Date().toISOString() } });
});

router.get('/summary', (req, res) => {
  const { region } = req.query;
  let data = mock.instances;
  if (region) data = data.filter(i => i.region === region);
  const states = data.reduce((acc, i) => { acc[i.state] = (acc[i.state] || 0) + 1; return acc; }, {});
  res.json({
    data: {
      total: data.length,
      running: states.RUNNING || 0,
      stopped: states.STOPPED || 0,
      provisioning: states.PROVISIONING || 0,
    },
    meta: { timestamp: new Date().toISOString() },
  });
});

module.exports = router;
