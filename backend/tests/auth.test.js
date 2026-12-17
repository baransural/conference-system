// Kimlik doğrulama ve rol bazlı yetkilendirme testleri (gerçek MySQL test veritabanı).
const { app, request, resetDb, createUser, auth, closeAll, query } = require('./helpers');

beforeAll(resetDb);
afterAll(closeAll);

describe('Kayıt (POST /api/auth/register)', () => {
  const body = { fullName: 'Ali Veli', email: 'ali@test.local', password: 'Sifre1234', institution: 'ABC Üniv.' };

  test('1) Yeni kullanıcı kaydolur: 201, rol "author", token döner, şifre hash\'i sızmaz', async () => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: 'ali@test.local', role: 'author' });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  test('2) Şifre veritabanında düz metin değil bcrypt hash\'i olarak saklanır', async () => {
    const [row] = await query('SELECT password_hash FROM users WHERE email = ?', [body.email]);
    expect(row.password_hash).toMatch(/^\$2[aby]\$/);
    expect(row.password_hash).not.toBe(body.password);
  });

  test('3) Aynı e-posta ile ikinci kayıt 409 döner', async () => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(409);
  });

  test('4) Geçersiz veri 400 döner (zayıf şifre, hatalı e-posta)', async () => {
    const weak = await request(app).post('/api/auth/register').send({ ...body, email: 'x@test.local', password: 'kisa' });
    expect(weak.status).toBe(400);
    const badMail = await request(app).post('/api/auth/register').send({ ...body, email: 'gecersiz', password: 'Sifre1234' });
    expect(badMail.status).toBe(400);
  });

  test('5) Kayıtta rol gönderilse bile "admin" olunamaz (rol yükseltme engellenir)', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ fullName: 'Hileci', email: 'hileci@test.local', password: 'Sifre1234', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('author');
  });
});

describe('Giriş (POST /api/auth/login)', () => {
  test('6) Doğru bilgilerle giriş: 200 ve token; /me ile kullanıcı doğrulanır', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'ali@test.local', password: 'Sifre1234' });
    expect(login.status).toBe(200);
    const me = await request(app).get('/api/auth/me').set(auth(login.body.token));
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('ali@test.local');
  });

  test('7) Hatalı şifre 401 döner; olmayan kullanıcı ile AYNI mesaj (kullanıcı varlığı sızmaz)', async () => {
    const wrongPass = await request(app).post('/api/auth/login').send({ email: 'ali@test.local', password: 'Yanlis1234' });
    const noUser = await request(app).post('/api/auth/login').send({ email: 'yok@test.local', password: 'Sifre1234' });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body.error.message).toBe(noUser.body.error.message);
  });

  test('8) Token olmadan / sahte token ile korumalı endpoint 401 döner', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth('sahte.token.degeri'))).status).toBe(401);
  });
});

describe('Rol bazlı yetkilendirme', () => {
  test('9) Yetkisiz kullanıcı (yazar) yönetici endpoint\'ine erişemez: 403', async () => {
    const author = await createUser('author');
    expect((await request(app).get('/api/users').set(auth(author.token))).status).toBe(403);
    expect((await request(app).post('/api/conferences').set(auth(author.token)).send({ name: 'x' })).status).toBe(403);
    expect((await request(app).get('/api/cache/stats').set(auth(author.token))).status).toBe(403);
  });

  test('10) Yönetici kullanıcı listesine erişir; sayfalama bilgisi döner', async () => {
    const admin = await createUser('admin');
    const res = await request(app).get('/api/users').set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.pagination).toMatchObject({ page: 1 });
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  test('11) Kullanıcı kendi rolünü yükseltemez; admin rol değiştirebilir', async () => {
    const author = await createUser('author');
    const admin = await createUser('admin');
    const self = await request(app).put(`/api/users/${author.id}`).set(auth(author.token)).send({ role: 'admin' });
    expect(self.status).toBe(403);
    const byAdmin = await request(app).put(`/api/users/${author.id}`).set(auth(admin.token)).send({ role: 'reviewer' });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.user.role).toBe('reviewer');
    expect(byAdmin.body.user.reviewerId).toEqual(expect.any(Number)); // hakem profili oluşturuldu
  });

  test('12) Kullanıcı başkasının profiline erişemez: 403; admin kendini silemez: 400', async () => {
    const a = await createUser('author');
    const b = await createUser('author');
    expect((await request(app).get(`/api/users/${b.id}`).set(auth(a.token))).status).toBe(403);
    const admin = await createUser('admin');
    expect((await request(app).delete(`/api/users/${admin.id}`).set(auth(admin.token))).status).toBe(400);
  });
});
