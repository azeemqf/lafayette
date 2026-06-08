'use strict';
const { Router } = require('express');
const mock = require('../data/mock');

const router = Router();

router.get('/summary', (req, res) => {
  res.json({ data: mock.billingSummary, meta: { timestamp: new Date().toISOString() } });
});

router.get('/daily', (req, res) => {
  const days = Math.min(parseInt(req.query.days, 10) || 30, 90);
  const data = mock.billingDaily.slice(-days);
  res.json({ data, meta: { count: data.length, timestamp: new Date().toISOString() } });
});

router.get('/services', (req, res) => {
  res.json({ data: mock.billingServices, meta: { count: mock.billingServices.length, timestamp: new Date().toISOString() } });
});

module.exports = router;
