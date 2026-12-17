// Redis CACHE-ASIDE (Lazy Loading) servisi.
//
// ÇALIŞMA MANTIĞI (sözlü anlatım için):
//   Uygulama önbelleği "kenarda" tutar; veriyi önbellek kendiliğinden getirmez,
//   UYGULAMA karar verir:
//     1. Liste istenince önce Redis'e bakılır                      -> getOrSet()
//     2. Redis'te varsa (HIT)  : MySQL'e hiç gidilmez, veri Redis'ten döner
//     3. Redis'te yoksa (MISS) : MySQL sorgulanır
//     4. MySQL'den gelen veri Redis'e yazılır, TTL (süre) konur
//     5. TTL dolunca Redis anahtarı kendiliğinden siler -> bir sonraki istek yine MISS olur
//     6. Veri değişince (ekleme/güncelleme/silme) ilgili anahtarlar silinir -> invalidate()
//        Böylece kullanıcı eski (bayat) veri görmez.
//     7. Redis çökerse / kapalıysa uygulama DURMAZ: her istek doğrudan MySQL'e gider (BYPASS).
//
//   Takip için: her çağrı konsola [CACHE] HIT / MISS / BYPASS / INVALIDATE yazar,
//   önbellekli endpoint'ler "X-Cache: HIT|MISS|BYPASS" başlığı döner ve
//   GET /api/cache/stats (admin) sayaçları gösterir.
const { createClient } = require('redis');
const config = require('../config/env');

let client = null;
let ready = false; // Redis şu an kullanılabilir mi?
let errorLogged = false; // bağlantı hatası loglarını tekrar tekrar basmamak için

const stats = { hits: 0, misses: 0, bypass: 0, errors: 0, invalidations: 0, startedAt: new Date() };

function log(tag, message) {
  if (process.env.NODE_ENV === 'test') return;
  console.log(`[CACHE] ${tag.padEnd(10)} ${message}`);
}

/** Redis bağlantısını başlatır. Bağlanamazsa uygulama MySQL ile çalışmaya devam eder. */
function connect() {
  if (!config.redis.enabled) {
    log('KAPALI', 'REDIS_ENABLED=false: önbellek devre dışı, tüm istekler MySQL üzerinden çalışacak.');
    return;
  }
  client = createClient({
    url: config.redis.url,
    // Bağlantı yokken komutlar kuyrukta BEKLEMEZ, hemen hata verir -> istek takılmaz, MySQL'e düşer.
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 2000,
      reconnectStrategy: () => 5000, // koparsa 5 saniyede bir yeniden dene
    },
  });

  client.on('ready', () => {
    ready = true;
    errorLogged = false;
    log('BAĞLANDI', `Redis hazır (${config.redis.url}). TTL: ${config.redis.ttl} sn.`);
  });
  client.on('reconnecting', () => {
    ready = false;
  });
  client.on('end', () => {
    ready = false;
  });
  client.on('error', (err) => {
    ready = ready && client.isReady;
    if (!errorLogged) {
      errorLogged = true;
      log('HATA', `Redis'e ulaşılamıyor (${err.code || err.message}). MySQL ile devam ediliyor.`);
    }
  });

  client.connect().catch(() => {}); // sonucu beklemiyoruz; hata 'error' olayında loglanır
}

/**
 * CACHE-ASIDE'ın kalbi.
 * @param {string}   key     Redis anahtarı (örn. "papers:list:admin:1:ab12...")
 * @param {number}   ttl     Saniye cinsinden yaşam süresi (verilmezse .env CACHE_TTL_SECONDS)
 * @param {Function} loader  Redis'te yoksa çağrılır; MySQL'den veriyi getiren async fonksiyon
 * @returns {{value: any, source: 'HIT'|'MISS'|'BYPASS'}}
 */
async function getOrSet(key, ttl, loader) {
  const seconds = ttl || config.redis.ttl;

  // 1-2) Önce Redis'e bak
  if (ready) {
    try {
      const raw = await client.get(key);
      if (raw !== null) {
        stats.hits++;
        log('HIT', key);
        return { value: JSON.parse(raw), source: 'HIT' };
      }
    } catch (err) {
      stats.errors++;
    }
  }

  // 3) Redis'te yok (veya Redis kapalı): MySQL'den getir
  const source = ready ? 'MISS' : 'BYPASS';
  if (source === 'MISS') stats.misses++;
  else stats.bypass++;
  log(source, key);
  const value = await loader();

  // 4-5) Redis'e yaz ve TTL koy. Başarısız olursa kullanıcı etkilenmez.
  if (ready) {
    try {
      await client.set(key, JSON.stringify(value), { EX: seconds });
    } catch (err) {
      stats.errors++;
    }
  }
  return { value, source };
}

/** Verilen önek(ler)le başlayan tüm anahtarları siler. Örn: invalidate('papers:', 'dashboard:') */
async function invalidate(...prefixes) {
  if (!ready) return 0;
  let removed = 0;
  try {
    for (const prefix of prefixes) {
      const keys = [];
      for await (const key of client.scanIterator({ MATCH: `${prefix}*`, COUNT: 100 })) {
        keys.push(key);
      }
      if (keys.length) removed += await client.del(keys);
    }
    stats.invalidations++;
    log('INVALIDATE', `${prefixes.join(', ')} -> ${removed} anahtar silindi`);
  } catch (err) {
    stats.errors++;
  }
  return removed;
}

/** Sayaçlar ve Redis durumu (admin için /api/cache/stats). */
async function getStats() {
  let keys = null;
  if (ready) {
    try {
      keys = await client.dbSize();
    } catch (err) {
      /* sayaçları yine de döneriz */
    }
  }
  const lookups = stats.hits + stats.misses;
  return {
    enabled: config.redis.enabled,
    connected: ready,
    ttlSeconds: config.redis.ttl,
    hits: stats.hits,
    misses: stats.misses,
    bypass: stats.bypass,
    errors: stats.errors,
    invalidations: stats.invalidations,
    hitRate: lookups ? Number((stats.hits / lookups).toFixed(2)) : 0,
    cachedKeys: keys,
    since: stats.startedAt,
  };
}

/** Redis şu an kullanılabilir mi? (testler ve izleme için) */
function isReady() {
  return ready;
}

/** Test/sunucu kapanışı için bağlantıyı kapatır. */
async function disconnect() {
  if (client) {
    try {
      await client.quit();
    } catch (err) {
      /* zaten kapalı */
    }
  }
  ready = false;
}

/** Sayaçları sıfırlar (testlerde kullanılır). */
function resetStats() {
  stats.hits = stats.misses = stats.bypass = stats.errors = stats.invalidations = 0;
}

module.exports = { connect, getOrSet, invalidate, getStats, disconnect, resetStats, isReady };
