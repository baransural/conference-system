// Konferans endpoint'leri.
//   GET    /api/conferences      -> giriş yapmış herkes (aktif konferanslar; admin hepsini görür)
//   GET    /api/conferences/:id  -> giriş yapmış herkes
//   POST   /api/conferences      -> sadece admin
//   PUT    /api/conferences/:id  -> sadece admin
//   DELETE /api/conferences/:id  -> sadece admin (bildirisi olan konferans silinemez: FK RESTRICT -> 409)
const conferenceModel = require('../models/conferenceModel');
const cache = require('../services/cacheService');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validators');

/** Gövdeyi doğrular ve temizlenmiş konferans nesnesi döner. */
function parseBody(body) {
  const c = {
    name: v.text(body.name, 'Konferans adı', { min: 3, max: 190 }),
    description: v.text(body.description, 'Açıklama', { max: 2000, required: false }),
    location: v.text(body.location, 'Konum', { max: 190, required: false }),
    startDate: v.date(body.startDate, 'Başlangıç tarihi'),
    endDate: v.date(body.endDate, 'Bitiş tarihi'),
    submissionDeadline: v.date(body.submissionDeadline, 'Son gönderim tarihi'),
    isActive: body.isActive === undefined ? true : v.bool(body.isActive),
  };
  if (c.endDate < c.startDate) {
    throw new ApiError(400, 'Bitiş tarihi başlangıç tarihinden önce olamaz.', { field: 'endDate' });
  }
  return c;
}

async function list(req, res, next) {
  try {
    // CACHE-ASIDE: konferans listesi herkes için aynı olduğundan anahtar sadece "aktif/tümü" ayrımı yapar.
    const onlyActive = req.user.role !== 'admin';
    const key = `conferences:list:${onlyActive ? 'active' : 'all'}`;
    const { value, source } = await cache.getOrSet(key, undefined, () => conferenceModel.list({ onlyActive }));
    res.set('X-Cache', source);
    res.status(200).json({ data: value });
  } catch (err) {
    next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const conf = await conferenceModel.findById(v.id(req.params.id));
    if (!conf || (!conf.isActive && req.user.role !== 'admin')) {
      throw new ApiError(404, 'Konferans bulunamadı.');
    }
    res.status(200).json({ conference: conf });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const id = await conferenceModel.create(parseBody(req.body || {}));
    await cache.invalidate('conferences:', 'dashboard:');
    res.status(201).json({ conference: await conferenceModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = v.id(req.params.id);
    if (!(await conferenceModel.findById(id))) throw new ApiError(404, 'Konferans bulunamadı.');
    await conferenceModel.update(id, parseBody(req.body || {}));
    await cache.invalidate('conferences:', 'papers:', 'dashboard:'); // bildiri listesinde konferans adı da var
    res.status(200).json({ conference: await conferenceModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await conferenceModel.remove(v.id(req.params.id));
    if (!deleted) throw new ApiError(404, 'Konferans bulunamadı.');
    await cache.invalidate('conferences:', 'dashboard:');
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update, remove };
