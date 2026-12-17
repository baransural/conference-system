// Bildiri, PDF yükleme, arama/filtre/sayfalama, hakem atama ve değerlendirme testleri.
const fs = require('fs');
const config = require('../config/env');
const { app, request, resetDb, createUser, createConference, auth, postPaper, tinyPdf, closeAll, query } = require('./helpers');

let admin, author, other, reviewer, reviewer2, confId;

beforeAll(async () => {
  await resetDb();
  admin = await createUser('admin', 'Yönetici');
  author = await createUser('author', 'Ayşe Yazar');
  other = await createUser('author', 'Başka Yazar');
  reviewer = await createUser('reviewer', 'Mehmet Hakem');
  reviewer2 = await createUser('reviewer', 'Zeynep Hakem');
  confId = await createConference();
});
afterAll(closeAll);

describe('Bildiri oluşturma ve doğrulama', () => {
  test('1) Yazar PDF ile bildiri gönderir: 201, durum "Gönderildi", dosya rastgele adla kaydedilir', async () => {
    const res = await postPaper(author.token, confId);
    expect(res.status).toBe(201);
    expect(res.body.paper).toMatchObject({ status: 'Gönderildi', hasFile: true, authorNames: 'Ayşe Yazar' });
    const [row] = await query('SELECT file_path FROM papers WHERE id = ?', [res.body.paper.id]);
    expect(row.file_path).toMatch(/^[a-f0-9]{32}\.pdf$/); // kullanıcının verdiği ad kullanılmaz
    expect(fs.existsSync(`${config.upload.dir}/${row.file_path}`)).toBe(true);
  });

  test('2) PDF olmadan taslak kaydedilebilir (durum "Taslak"), ama PDF olmadan gönderilemez', async () => {
    const draft = await postPaper(author.token, confId, { title: 'Taslak Bildiri Başlığı', withFile: false, submit: false });
    expect(draft.status).toBe(201);
    expect(draft.body.paper.status).toBe('Taslak');
    const noFile = await postPaper(author.token, confId, { withFile: false, submit: true });
    expect(noFile.status).toBe(400);
  });

  test('3) Sahte PDF (içerik PDF değil) ve yanlış uzantı reddedilir', async () => {
    const fake = await request(app).post('/api/papers').set(auth(author.token))
      .field('title', 'Sahte dosya denemesi').field('abstract', 'x'.repeat(60)).field('keywords', 'a, b')
      .field('conferenceId', String(confId)).field('submit', 'true')
      .attach('file', Buffer.from('MZ bu bir exe dosyasi'), { filename: 'bildiri.pdf', contentType: 'application/pdf' });
    expect(fake.status).toBe(400);
    const exe = await request(app).post('/api/papers').set(auth(author.token))
      .field('title', 'Uzantı denemesi').field('abstract', 'x'.repeat(60)).field('keywords', 'a, b')
      .field('conferenceId', String(confId)).field('submit', 'true')
      .attach('file', tinyPdf(), { filename: 'virus.exe', contentType: 'application/pdf' });
    expect(exe.status).toBe(400);
  });

  test('4) Sunucu tarafı doğrulama: kısa başlık/özet 400; olmayan konferans 400; hakem bildiri gönderemez 403', async () => {
    const short = await request(app).post('/api/papers').set(auth(author.token))
      .field('title', 'Kısa').field('abstract', 'kısa').field('keywords', 'a').field('conferenceId', String(confId));
    expect(short.status).toBe(400);
    expect((await postPaper(author.token, 99999)).status).toBe(400);
    expect((await postPaper(reviewer.token, confId)).status).toBe(403);
  });

  test('5) XSS: başlıktaki HTML etiketleri temizlenir', async () => {
    const res = await postPaper(author.token, confId, { title: '<script>alert(1)</script>Güvenli Başlık Metni', withFile: false, submit: false });
    expect(res.status).toBe(201);
    expect(res.body.paper.title).not.toMatch(/[<>]/);
  });
});

describe('Bildiri okuma ve yetki', () => {
  test('6) Olmayan bildiri 404 döner', async () => {
    expect((await request(app).get('/api/papers/999999').set(auth(admin.token))).status).toBe(404);
    expect((await request(app).get('/api/papers/abc').set(auth(admin.token))).status).toBe(400);
  });

  test('7) Yazar yalnızca kendi bildirisini görür; başkasının bildirisi 403, listede yok', async () => {
    const [mine] = (await request(app).get('/api/papers').set(auth(author.token))).body.data;
    expect((await request(app).get(`/api/papers/${mine.id}`).set(auth(other.token))).status).toBe(403);
    expect((await request(app).get('/api/papers').set(auth(other.token))).body.data).toHaveLength(0);
    expect((await request(app).get('/api/papers').set(auth(admin.token))).body.data.length).toBeGreaterThan(1);
  });

  test('8) Düzenleme: yalnızca sahibi, yalnızca Taslak/Düzeltme durumunda', async () => {
    const draft = (await postPaper(author.token, confId, { title: 'Düzenlenecek Taslak', withFile: false, submit: false })).body.paper;
    const ok = await request(app).put(`/api/papers/${draft.id}`).set(auth(author.token)).field('title', 'Güncellenmiş Başlık');
    expect(ok.status).toBe(200);
    expect(ok.body.paper.title).toBe('Güncellenmiş Başlık');
    expect((await request(app).put(`/api/papers/${draft.id}`).set(auth(other.token)).field('title', 'Çalıntı Başlık')).status).toBe(403);
    const sent = (await postPaper(author.token, confId, { title: 'Gönderilmiş Bildiri' })).body.paper;
    expect((await request(app).put(`/api/papers/${sent.id}`).set(auth(author.token)).field('title', 'Değişmez Başlık')).status).toBe(403);
  });

  test('9) PDF indirme: yetkili indirir, yetkisiz 403', async () => {
    const [p] = (await request(app).get('/api/papers').query({ status: 'Gönderildi' }).set(auth(author.token))).body.data;
    const ok = await request(app).get(`/api/papers/${p.id}/file`).set(auth(author.token));
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toMatch(/pdf/);
    expect((await request(app).get(`/api/papers/${p.id}/file`).set(auth(other.token))).status).toBe(403);
  });
});

describe('Arama, filtreleme ve sayfalama (backend)', () => {
  beforeAll(async () => {
    const conf2 = await createConference({ name: 'İkinci Konferans' });
    for (let i = 1; i <= 4; i++) await postPaper(other.token, conf2, { title: `Blockchain Uygulamaları Bölüm ${i}` });
  });

  test('10) Başlığa göre arama', async () => {
    const res = await request(app).get('/api/papers').query({ search: 'Blockchain' }).set(auth(admin.token));
    expect(res.body.pagination.total).toBe(4);
    expect(res.body.data.every((p) => /Blockchain/.test(p.title))).toBe(true);
  });

  test('11) Yazar adına göre arama', async () => {
    const res = await request(app).get('/api/papers').query({ author: 'Başka' }).set(auth(admin.token));
    expect(res.body.pagination.total).toBe(4);
  });

  test('12) Konferansa ve duruma göre filtreleme', async () => {
    const confs = (await request(app).get('/api/conferences').set(auth(admin.token))).body.data;
    const second = confs.find((c) => c.name === 'İkinci Konferans');
    const byConf = await request(app).get('/api/papers').query({ conferenceId: second.id }).set(auth(admin.token));
    expect(byConf.body.pagination.total).toBe(4);
    const drafts = await request(app).get('/api/papers').query({ status: 'Taslak' }).set(auth(admin.token));
    expect(drafts.body.data.every((p) => p.status === 'Taslak')).toBe(true);
    expect((await request(app).get('/api/papers').query({ status: 'Uydurma' }).set(auth(admin.token))).status).toBe(400);
  });

  test('13) Tarih aralığına göre filtreleme', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const inRange = await request(app).get('/api/papers').query({ dateFrom: today, dateTo: today }).set(auth(admin.token));
    expect(inRange.body.pagination.total).toBeGreaterThan(0);
    const past = await request(app).get('/api/papers').query({ dateTo: '2000-01-01' }).set(auth(admin.token));
    expect(past.body.pagination.total).toBe(0);
    expect((await request(app).get('/api/papers').query({ dateFrom: '2027-02-30' }).set(auth(admin.token))).status).toBe(400);
  });

  test('14) Sayfalama: limit/page doğru çalışır ve sayfalar çakışmaz', async () => {
    const p1 = await request(app).get('/api/papers').query({ search: 'Blockchain', limit: 3, page: 1 }).set(auth(admin.token));
    const p2 = await request(app).get('/api/papers').query({ search: 'Blockchain', limit: 3, page: 2 }).set(auth(admin.token));
    expect(p1.body.pagination).toMatchObject({ page: 1, limit: 3, total: 4, totalPages: 2 });
    expect(p1.body.data).toHaveLength(3);
    expect(p2.body.data).toHaveLength(1);
    const ids = [...p1.body.data, ...p2.body.data].map((p) => p.id);
    expect(new Set(ids).size).toBe(4);
  });

  test('15) SQL Injection denemesi sonuçları bozmaz (parametreli sorgu)', async () => {
    const res = await request(app).get('/api/papers').query({ search: "' OR '1'='1" }).set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(0);
  });
});

describe('Hakem atama ve değerlendirme akışı', () => {
  let paper;
  const scores = { originality: 8, contribution: 7, methodology: 8, writing: 9, overall: 8 };
  const review = { ...scores, comment: 'Yöntem sağlam, sonuçlar tutarlıdır.', suggestions: 'İlgili çalışmalar genişletilebilir.', decision: 'Kabul' };

  beforeAll(async () => {
    paper = (await postPaper(author.token, confId, { title: 'Hakem Akışı Bildirisi' })).body.paper;
  });

  test('16) Yalnızca admin hakem atar; yazar atayamaz 403', async () => {
    const body = { paperId: paper.id, reviewerId: reviewer.user.reviewerId };
    expect((await request(app).post('/api/assignments').set(auth(author.token)).send(body)).status).toBe(403);
    const ok = await request(app).post('/api/assignments').set(auth(admin.token)).send(body);
    expect(ok.status).toBe(201);
    expect((await request(app).get(`/api/papers/${paper.id}`).set(auth(admin.token))).body.paper.status).toBe('Hakem Bekliyor');
  });

  test('17) Aynı hakem aynı bildiriye iki kez atanamaz: 409', async () => {
    const res = await request(app).post('/api/assignments').set(auth(admin.token)).send({ paperId: paper.id, reviewerId: reviewer.user.reviewerId });
    expect(res.status).toBe(409);
  });

  test('18) Hakem yalnızca kendisine atanan bildiriyi görür', async () => {
    const mine = await request(app).get('/api/papers').set(auth(reviewer.token));
    expect(mine.body.data.map((p) => p.id)).toEqual([paper.id]);
    expect((await request(app).get('/api/papers').set(auth(reviewer2.token))).body.data).toHaveLength(0);
    expect((await request(app).get(`/api/papers/${paper.id}`).set(auth(reviewer2.token))).status).toBe(403);
  });

  test('19) Atanmamış hakem değerlendirme yazamaz: 403', async () => {
    const [a] = (await request(app).get('/api/assignments').set(auth(reviewer.token))).body.data;
    const res = await request(app).post('/api/reviews').set(auth(reviewer2.token)).send({ assignmentId: a.id, ...review });
    expect(res.status).toBe(403);
  });

  test('20) Puan 1-10 dışındaysa 400 döner', async () => {
    const [a] = (await request(app).get('/api/assignments').set(auth(reviewer.token))).body.data;
    expect((await request(app).post('/api/reviews').set(auth(reviewer.token)).send({ assignmentId: a.id, ...review, overall: 11 })).status).toBe(400);
    expect((await request(app).post('/api/reviews').set(auth(reviewer.token)).send({ assignmentId: a.id, ...review, originality: 0 })).status).toBe(400);
  });

  test('21) Atanan hakem değerlendirir: 201, bildiri "Değerlendiriliyor", atama "Tamamlandı"; ikinci kez 409', async () => {
    const [a] = (await request(app).get('/api/assignments').set(auth(reviewer.token))).body.data;
    const ok = await request(app).post('/api/reviews').set(auth(reviewer.token)).send({ assignmentId: a.id, ...review });
    expect(ok.status).toBe(201);
    expect(ok.body.review).toMatchObject({ overall: 8, decision: 'Kabul' });
    expect((await request(app).get(`/api/papers/${paper.id}`).set(auth(admin.token))).body.paper.status).toBe('Değerlendiriliyor');
    const [after] = (await request(app).get('/api/assignments').set(auth(reviewer.token))).body.data;
    expect(after.status).toBe('Tamamlandı');
    expect((await request(app).post('/api/reviews').set(auth(reviewer.token)).send({ assignmentId: a.id, ...review })).status).toBe(409);
  });

  test('22) Yazar değerlendirmeyi karardan ÖNCE göremez; karardan sonra hakem adı gizli görür', async () => {
    const before = await request(app).get(`/api/papers/${paper.id}`).set(auth(author.token));
    expect(before.body.paper.reviews).toHaveLength(0);

    expect((await request(app).put(`/api/papers/${paper.id}/status`).set(auth(author.token)).send({ status: 'Kabul Edildi' })).status).toBe(403);
    const decided = await request(app).put(`/api/papers/${paper.id}/status`).set(auth(admin.token)).send({ status: 'Kabul Edildi' });
    expect(decided.status).toBe(200);

    const afterRes = await request(app).get(`/api/papers/${paper.id}`).set(auth(author.token));
    expect(afterRes.body.paper.reviews).toHaveLength(1);
    expect(JSON.stringify(afterRes.body.paper.reviews)).not.toMatch(/Mehmet Hakem|reviewerName/); // kör hakemlik
    const adminView = await request(app).get(`/api/papers/${paper.id}`).set(auth(admin.token));
    expect(adminView.body.paper.reviews[0].reviewerName).toBe('Mehmet Hakem');
  });

  test('23) Karara bağlanmış bildiriye atama yapılamaz ve değerlendirme güncellenemez: 400', async () => {
    expect((await request(app).post('/api/assignments').set(auth(admin.token)).send({ paperId: paper.id, reviewerId: reviewer2.user.reviewerId })).status).toBe(400);
    const [r] = (await request(app).get('/api/reviews').set(auth(reviewer.token))).body.data;
    expect((await request(app).put(`/api/reviews/${r.id}`).set(auth(reviewer.token)).send({ ...review, overall: 3 })).status).toBe(400);
  });

  test('24) Silme: yazar yalnızca taslağını siler (204), gönderilmiş bildiriyi 403; olmayan 404', async () => {
    const draft = (await postPaper(author.token, confId, { title: 'Silinecek Taslak', withFile: false, submit: false })).body.paper;
    expect((await request(app).delete(`/api/papers/${draft.id}`).set(auth(author.token))).status).toBe(204);
    expect((await request(app).delete(`/api/papers/${draft.id}`).set(auth(author.token))).status).toBe(404);
    expect((await request(app).delete(`/api/papers/${paper.id}`).set(auth(author.token))).status).toBe(403);
  });
});
