// Hakem atama endpoint'leri.
//   POST   /api/assignments       admin: bildiriyi hakeme atar
//   GET    /api/assignments       admin: hepsi (paperId/reviewerId/status filtreli) | hakem: sadece kendisine atananlar
//   DELETE /api/assignments/:id   admin: atamayı kaldırır (değerlendirme yapılmışsa kaldırılamaz)
const assignmentModel = require('../models/assignmentModel');
const paperModel = require('../models/paperModel');
const cache = require('../services/cacheService');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validators');

// Hakem atanabilecek bildiri durumları (taslak ve karara bağlanmış bildiriye atama yapılmaz).
const ASSIGNABLE = ['Gönderildi', 'Hakem Bekliyor', 'Değerlendiriliyor', 'Düzeltme İstendi'];

async function create(req, res, next) {
  try {
    const body = req.body || {};
    const paperId = v.id(body.paperId, 'paperId');
    const reviewerId = v.id(body.reviewerId, 'reviewerId');

    const paper = await paperModel.findById(paperId);
    if (!paper) throw new ApiError(404, 'Bildiri bulunamadı.');
    if (!ASSIGNABLE.includes(paper.status)) {
      throw new ApiError(400, `"${paper.status}" durumundaki bildiriye hakem atanamaz.`);
    }
    if (!(await assignmentModel.reviewerExists(reviewerId))) {
      throw new ApiError(400, 'Geçerli bir hakem seçiniz.', { field: 'reviewerId' });
    }
    if (await assignmentModel.isReviewerAuthorOfPaper(paperId, reviewerId)) {
      throw new ApiError(400, 'Hakem, kendi bildirisine atanamaz (çıkar çatışması).');
    }

    // Aynı hakemin aynı bildiriye ikinci kez atanması UNIQUE kısıtıyla engellenir (409).
    const id = await assignmentModel.create({ paperId, reviewerId, assignedBy: req.user.id });
    await cache.invalidate('papers:', 'dashboard:'); // bildiri durumu değişmiş olabilir
    res.status(201).json({ assignment: await assignmentModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

async function list(req, res, next) {
  try {
    const { page, limit, offset } = v.pagination(req.query);
    const filters = {
      paperId: req.query.paperId ? v.id(req.query.paperId, 'paperId') : undefined,
      status: req.query.status ? v.oneOf(req.query.status, ['Bekliyor', 'Tamamlandı'], 'status') : undefined,
      reviewerId: req.query.reviewerId ? v.id(req.query.reviewerId, 'reviewerId') : undefined,
      limit,
      offset,
    };
    // Hakem YALNIZCA kendi atamalarını görür: istemci reviewerId göndermiş olsa bile ezilir.
    if (req.user.role === 'reviewer') filters.reviewerId = req.user.reviewerId || 0;

    const { rows, total } = await assignmentModel.list(filters);
    res.status(200).json({ data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = v.id(req.params.id);
    const assignment = await assignmentModel.findById(id);
    if (!assignment) throw new ApiError(404, 'Atama bulunamadı.');
    if (assignment.reviewId) throw new ApiError(409, 'Değerlendirmesi yapılmış atama kaldırılamaz.');
    await assignmentModel.remove(id, assignment.paperId);
    await cache.invalidate('papers:', 'dashboard:');
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { create, list, remove };
