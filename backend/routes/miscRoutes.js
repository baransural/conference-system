// Dashboard istatistikleri ve önbellek izleme route'ları.
const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const cacheController = require('../controllers/cacheController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// authenticate her route'a tek tek bağlanır (router.use DEĞİL): bu router "/api" köküne bağlı olduğu için
// router.use kullanılsaydı tanımsız adresler de 404 yerine 401 dönerdi.
router.get('/dashboard/stats', authenticate, dashboardController.stats); // her rol kendi istatistiğini görür
router.get('/cache/stats', authenticate, authorize('admin'), cacheController.stats);

module.exports = router;
