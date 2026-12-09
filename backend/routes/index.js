// Tüm API route'larının toplandığı yer. app.js bunu "/api" altına bağlar.
const express = require('express');

const router = express.Router();

router.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));

router.use('/auth', require('./authRoutes'));
router.use('/users', require('./userRoutes'));
router.use('/conferences', require('./conferenceRoutes'));
router.use('/papers', require('./paperRoutes'));
router.use('/assignments', require('./assignmentRoutes'));
router.use('/reviews', require('./reviewRoutes'));
router.use('/', require('./miscRoutes')); // /dashboard/stats ve /cache/stats

module.exports = router;
