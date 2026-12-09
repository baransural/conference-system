// GET /api/dashboard/stats  -> role göre istatistik kartları (admin / yazar / hakem).
// Cache-Aside: önce Redis'e bakılır, yoksa MySQL'den hesaplanıp Redis'e yazılır.
// Anahtar kullanıcıya özeldir: "dashboard:stats:<rol>:<kullanıcı id>".
const dashboardModel = require('../models/dashboardModel');
const cache = require('../services/cacheService');

async function stats(req, res, next) {
  try {
    const u = req.user;
    const key = `dashboard:stats:${u.role}:${u.id}`;
    const loader = () => {
      if (u.role === 'admin') return dashboardModel.adminStats();
      if (u.role === 'author') return dashboardModel.authorStats(u.authorId);
      return dashboardModel.reviewerStats(u.reviewerId);
    };
    const { value, source } = await cache.getOrSet(key, undefined, loader);
    res.set('X-Cache', source); // HIT / MISS / BYPASS: önbellekten mi geldi, tarayıcının Network sekmesinden görülür
    res.status(200).json({ stats: value });
  } catch (err) {
    next(err);
  }
}

module.exports = { stats };
