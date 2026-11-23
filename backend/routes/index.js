// Tüm API route'larının toplandığı yer. app.js bunu "/api" altına bağlar.
// Yeni modüller (papers, reviews, assignments, conferences) sonraki aşamalarda buraya eklenecek.
const express = require('express');

const router = express.Router();

router.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));

router.use('/auth', require('./authRoutes'));
router.use('/users', require('./userRoutes'));

module.exports = router;
