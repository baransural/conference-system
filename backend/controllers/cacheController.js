// GET /api/cache/stats (admin): Redis'in gerçekten çalıştığını ve önbellekten veri geldiğini gösterir.
//   hits   : Redis'ten dönen istek sayısı (MySQL'e gidilmedi)
//   misses : Redis'te bulunamayıp MySQL'den getirilen istek sayısı
//   bypass : Redis kapalıyken doğrudan MySQL'e giden istek sayısı
const cache = require('../services/cacheService');

async function stats(req, res, next) {
  try {
    res.status(200).json({ cache: await cache.getStats() });
  } catch (err) {
    next(err);
  }
}

module.exports = { stats };
