// Redis CACHE-ASIDE testleri: gerçek Redis'e karşı HIT / MISS / invalidate / TTL / Redis kesilince MySQL'e düşme.
// Redis çalışmıyorsa bu testler ATLANIR (kırmızı değil, "skipped" görünür) ve nedeni yazılır.
const { app, request, resetDb, createUser, createConference, auth, postPaper, waitForRedis, closeAll, cache } = require('./helpers');

let redisUp = false;
let admin, author, confId;
const xcache = (res) => res.headers['x-cache'];

beforeAll(async () => {
  await resetDb();
  redisUp = await waitForRedis();
  if (!redisUp) console.warn('[cache.test] Redis çalışmıyor: cache testleri atlanacak. Redis/Memurai servisini başlatın.');
  admin = await createUser('admin');
  author = await createUser('author');
  confId = await createConference();
  await cache.invalidate('conferences:', 'papers:', 'dashboard:');
  cache.resetStats();
});
afterAll(closeAll);

const itRedis = (name, fn) => test(name, async () => { if (!redisUp) return; await fn(); });

describe('Cache-Aside davranışı (Redis açık)', () => {
  itRedis('1) İlk istek MISS (MySQL\'den), ikinci istek HIT (Redis\'ten) döner ve veri aynıdır', async () => {
    await cache.invalidate('conferences:');
    const first = await request(app).get('/api/conferences').set(auth(author.token));
    const second = await request(app).get('/api/conferences').set(auth(author.token));
    expect(xcache(first)).toBe('MISS');
    expect(xcache(second)).toBe('HIT');
    expect(second.body).toEqual(first.body);
  });

  itRedis('2) Konferans eklenince cache temizlenir: sonraki istek MISS ve yeni veriyi içerir', async () => {
    await request(app).get('/api/conferences').set(auth(author.token)); // önbelleği ısıt
    const created = await request(app).post('/api/conferences').set(auth(admin.token)).send({
      name: 'Yeni Eklenen Konferans', startDate: '2099-09-01', endDate: '2099-09-02', submissionDeadline: '2099-07-01' });
    expect(created.status).toBe(201);
    const after = await request(app).get('/api/conferences').set(auth(author.token));
    expect(xcache(after)).toBe('MISS');
    expect(after.body.data.some((c) => c.name === 'Yeni Eklenen Konferans')).toBe(true);
  });

  itRedis('3) Bildiri listesi önbelleğe alınır; bildiri eklenince temizlenir', async () => {
    await cache.invalidate('papers:');
    const miss = await request(app).get('/api/papers').set(auth(author.token));
    const hit = await request(app).get('/api/papers').set(auth(author.token));
    expect([xcache(miss), xcache(hit)]).toEqual(['MISS', 'HIT']);
    expect(miss.body.data).toHaveLength(0);

    await postPaper(author.token, confId, { title: 'Önbellek Testi Bildirisi' });
    const fresh = await request(app).get('/api/papers').set(auth(author.token));
    expect(xcache(fresh)).toBe('MISS');
    expect(fresh.body.data).toHaveLength(1); // bayat (eski) liste dönmedi
  });

  itRedis('4) Farklı filtreler farklı anahtarlardır; kullanıcılar birbirinin listesini görmez', async () => {
    const other = await createUser('author');
    await request(app).get('/api/papers').set(auth(author.token)); // ısıt
    const otherList = await request(app).get('/api/papers').set(auth(other.token));
    expect(xcache(otherList)).toBe('MISS'); // başka kullanıcı = başka anahtar
    expect(otherList.body.data).toHaveLength(0);
    const filtered = await request(app).get('/api/papers').query({ search: 'Önbellek' }).set(auth(author.token));
    expect(xcache(filtered)).toBe('MISS'); // farklı filtre = farklı anahtar
  });

  itRedis('5) Dashboard istatistikleri önbelleğe alınır ve hakem atanınca güncellenir', async () => {
    const reviewer = await createUser('reviewer');
    const first = await request(app).get('/api/dashboard/stats').set(auth(admin.token));
    const second = await request(app).get('/api/dashboard/stats').set(auth(admin.token));
    expect([xcache(first), xcache(second)]).toEqual(['MISS', 'HIT']);
    const [paper] = (await request(app).get('/api/papers').set(auth(admin.token))).body.data;
    await request(app).post('/api/assignments').set(auth(admin.token)).send({ paperId: paper.id, reviewerId: reviewer.user.reviewerId });
    const after = await request(app).get('/api/dashboard/stats').set(auth(admin.token));
    expect(xcache(after)).toBe('MISS');
    expect(after.body.stats.reviews.pendingAssignments).toBe(1);
  });

  itRedis('6) Admin /api/cache/stats ile hit/miss sayaçlarını ve bağlantı durumunu görür', async () => {
    const res = await request(app).get('/api/cache/stats').set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.cache).toMatchObject({ enabled: true, connected: true });
    expect(res.body.cache.hits).toBeGreaterThan(0);
    expect(res.body.cache.misses).toBeGreaterThan(0);
    expect(res.body.cache.invalidations).toBeGreaterThan(0);
  });

  itRedis('7) TTL dolunca anahtar Redis\'ten kendiliğinden silinir (sonraki istek MISS)', async () => {
    let loads = 0;
    const loader = async () => ({ n: ++loads });
    await cache.getOrSet('papers:ttl-test', 1, loader); // 1 saniyelik TTL
    expect((await cache.getOrSet('papers:ttl-test', 1, loader)).source).toBe('HIT');
    await new Promise((r) => setTimeout(r, 1300));
    expect((await cache.getOrSet('papers:ttl-test', 1, loader)).source).toBe('MISS');
    expect(loads).toBe(2);
  });
});

describe('Redis kesilirse uygulama çalışmaya devam eder (MySQL\'e düşme)', () => {
  // Bu blok en sonda çalışır: Redis bağlantısını kapatır.
  test('8) Redis yokken istekler başarılı döner ve X-Cache: BYPASS gelir', async () => {
    await cache.disconnect();
    const conf = await request(app).get('/api/conferences').set(auth(author.token));
    expect(conf.status).toBe(200);
    expect(xcache(conf)).toBe('BYPASS');
    expect(conf.body.data.length).toBeGreaterThan(0);
    const papers = await request(app).get('/api/papers').set(auth(author.token));
    expect(papers.status).toBe(200);
    expect(xcache(papers)).toBe('BYPASS');
    // Yazma işlemleri de (cache temizleme başarısız olsa bile) çalışır:
    const created = await postPaper(author.token, confId, { title: 'Redis kapalıyken gönderilen bildiri' });
    expect(created.status).toBe(201);
  });
});
