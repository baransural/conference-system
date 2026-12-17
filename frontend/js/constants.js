// Sunucudaki enum değerleriyle birebir aynı olmalı (database/schema.sql ve paperModel.js).
export const STATUSES = [
  'Taslak', 'Gönderildi', 'Hakem Bekliyor', 'Değerlendiriliyor',
  'Düzeltme İstendi', 'Kabul Edildi', 'Reddedildi',
];

// Yazarın düzenleyebildiği durumlar (paperController.EDITABLE ile aynı).
export const EDITABLE = ['Taslak', 'Düzeltme İstendi'];

// Hakem atanabilen durumlar (assignmentController.ASSIGNABLE ile aynı).
export const ASSIGNABLE = ['Gönderildi', 'Hakem Bekliyor', 'Değerlendiriliyor', 'Düzeltme İstendi'];

// Değerlendirme yazılabilen bildiri durumları (reviewController.OPEN_STATUSES ile aynı).
export const REVIEW_OPEN = ['Hakem Bekliyor', 'Değerlendiriliyor'];

export const CRITERIA = [
  ['originality', 'Özgünlük'],
  ['contribution', 'Bilimsel katkı'],
  ['methodology', 'Yöntem'],
  ['writing', 'Yazım kalitesi'],
  ['overall', 'Genel değerlendirme'],
];

export const DECISIONS = [['Kabul', 'Kabul'], ['Düzeltme', 'Düzeltme'], ['Ret', 'Ret']];
