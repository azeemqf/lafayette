'use strict';
const express = require('express');
const path = require('path');

const computeRoutes = require('./routes/compute');
const storageRoutes = require('./routes/storage');
const networkingRoutes = require('./routes/networking');
const billingRoutes = require('./routes/billing');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'main.html'));
});

app.use('/api/v1/compute', computeRoutes);
app.use('/api/v1/storage', storageRoutes);
app.use('/api/v1/networking', networkingRoutes);
app.use('/api/v1/billing', billingRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.listen(PORT, () => {
  console.log(`Lafayette OCI Dashboard running at http://localhost:${PORT}`);
  console.log(`  Marketing site:  http://localhost:${PORT}/`);
  console.log(`  OCI Dashboard:   http://localhost:${PORT}/dashboard.html`);
});
