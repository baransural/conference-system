// Kullanıcı yönetimi endpoint'leri.
//
// Yetki özeti:
//   GET    /api/users       -> sadece admin
//   GET    /api/users/:id   -> admin veya kullanıcının kendisi
//   PUT    /api/users/:id   -> admin (her alan + rol) veya kullanıcının kendisi (ad, kurum, şifre)
//   DELETE /api/users/:id   -> sadece admin (kendini silemez)
const bcrypt = require('bcrypt');
const config = require('../config/env');
const userModel = require('../models/userModel');
const cache = require('../services/cacheService');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validators');

const ROLES = ['admin', 'author', 'reviewer'];

// GET /api/users?page=1&limit=10&role=reviewer&search=ali
async function list(req, res, next) {
  try {
    const { page, limit, offset } = v.pagination(req.query);
    const role = req.query.role ? v.oneOf(req.query.role, ROLES, 'role') : undefined;
    const search = v.text(req.query.search, 'search', { max: 100, required: false }) || undefined;

    const { rows, total } = await userModel.list({ role, search, limit, offset });
    res.status(200).json({
      data: rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

// Admin değilse yalnızca kendi kaydına erişebilir.
function assertSelfOrAdmin(req, targetId) {
  if (req.user.role !== 'admin' && req.user.id !== targetId) {
    throw new ApiError(403, 'Bu işlem için yetkiniz yok.');
  }
}

async function getOne(req, res, next) {
  try {
    const id = v.id(req.params.id);
    assertSelfOrAdmin(req, id);
    const user = await userModel.findById(id);
    if (!user) throw new ApiError(404, 'Kullanıcı bulunamadı.');
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = v.id(req.params.id);
    assertSelfOrAdmin(req, id);
    const isAdmin = req.user.role === 'admin';
    const body = req.body || {};

    const target = await userModel.findById(id);
    if (!target) throw new ApiError(404, 'Kullanıcı bulunamadı.');

    // Önce tüm girdiler doğrulanır, sonra yazma işlemleri yapılır (yarım güncelleme olmasın).
    const profile = {};
    if (body.fullName !== undefined) {
      profile.fullName = v.text(body.fullName, 'Ad soyad', { min: 2, max: 120 });
    }
    if (body.institution !== undefined) {
      profile.institution = v.text(body.institution, 'Kurum', { max: 190, required: false });
    }

    let newRole;
    if (body.role !== undefined) {
      if (!isAdmin) throw new ApiError(403, 'Rolü yalnızca yönetici değiştirebilir.');
      newRole = v.oneOf(body.role, ROLES, 'role');
      // Yönetici kendi yetkisini düşürürse sistemde yönetici kalmayabilir.
      if (id === req.user.id && newRole !== 'admin') {
        throw new ApiError(400, 'Kendi yönetici rolünüzü değiştiremezsiniz.');
      }
    }

    let newPasswordHash;
    if (body.newPassword !== undefined) {
      const newPassword = v.password(body.newPassword);
      // Kullanıcı kendi şifresini değiştiriyorsa mevcut şifreyi de doğrulamalı.
      if (id === req.user.id) {
        const currentHash = await userModel.getPasswordHash(id);
        const ok =
          typeof body.currentPassword === 'string' &&
          (await bcrypt.compare(body.currentPassword, currentHash));
        if (!ok) throw new ApiError(400, 'Mevcut şifre hatalı.', { field: 'currentPassword' });
      }
      newPasswordHash = await bcrypt.hash(newPassword, config.bcryptRounds);
    }

    await userModel.updateProfile(id, profile);
    if (newRole && newRole !== target.role) await userModel.updateRole(id, newRole);
    if (newPasswordHash) await userModel.updatePassword(id, newPasswordHash);
    // Ad/rol değişimi bildiri listelerindeki yazar adlarını ve istatistikleri etkiler.
    await cache.invalidate('papers:', 'dashboard:');

    res.status(200).json({ user: await userModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = v.id(req.params.id);
    if (id === req.user.id) throw new ApiError(400, 'Kendi hesabınızı silemezsiniz.');
    // Bildirisi olan yazar silinirse FOREIGN KEY (RESTRICT) hatası -> errorHandler 409 döner.
    const deleted = await userModel.remove(id);
    if (!deleted) throw new ApiError(404, 'Kullanıcı bulunamadı.');
    await cache.invalidate('papers:', 'dashboard:');
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, update, remove };
