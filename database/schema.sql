-- =====================================================================
-- Konferans Bildiri Gönderim ve Hakem Değerlendirme Sistemi
-- Öğrenci: Baran Sural (2230656058) - BMB315
-- Veritabanı şeması (MySQL 8+)
--
-- İLİŞKİ ÖZETİ
--   users (1) ──── (0..1) authors         : bir kullanıcı yazar profiline sahip olabilir
--   users (1) ──── (0..1) reviewers       : bir kullanıcı hakem profiline sahip olabilir
--   conferences (1) ──── (N) papers       : bir konferansa çok bildiri gönderilir
--   authors (1) ──── (N) papers           : bildiriyi gönderen (sorumlu) yazar
--   papers (N) ──── (M) authors           : paper_authors ara tablosu (çok yazarlı bildiri)
--   papers (N) ──── (M) reviewers         : review_assignments ara tablosu (hakem ataması)
--   review_assignments (1) ──── (0..1) reviews : her atama için en fazla bir değerlendirme
-- =====================================================================

-- İstemci hangi karakter kümesiyle bağlanırsa bağlansın (örn. Windows komut satırı),
-- bu dosyadaki Türkçe karakterlerin (ENUM değerleri dahil) bozulmadan yüklenmesini sağlar.
SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS conference_system
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_turkish_ci;

USE conference_system;

-- Şemayı tekrar çalıştırabilmek için tabloları bağımlılık sırasının tersine siliyoruz.
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS review_assignments;
DROP TABLE IF EXISTS paper_authors;
DROP TABLE IF EXISTS papers;
DROP TABLE IF EXISTS conferences;
DROP TABLE IF EXISTS reviewers;
DROP TABLE IF EXISTS authors;
DROP TABLE IF EXISTS users;

-- ---------------------------------------------------------------------
-- 1. users: giriş yapan herkes (admin, yazar, hakem). Rol burada tutulur.
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,            -- bcrypt çıktısı, düz şifre asla saklanmaz
  role          ENUM('admin', 'author', 'reviewer') NOT NULL DEFAULT 'author',
  institution   VARCHAR(190) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. authors: yazar profili (users ile 1-1). Bildirilere bağlanan taraf budur.
-- ---------------------------------------------------------------------
CREATE TABLE authors (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  affiliation VARCHAR(190) NULL,                  -- kurum / üniversite
  orcid       VARCHAR(30)  NULL,
  bio         TEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_authors_user (user_id),
  CONSTRAINT fk_authors_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. reviewers: hakem profili (users ile 1-1).
-- ---------------------------------------------------------------------
CREATE TABLE reviewers (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id   INT UNSIGNED NOT NULL,
  expertise VARCHAR(255) NULL,                    -- uzmanlık alanları
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviewers_user (user_id),
  CONSTRAINT fk_reviewers_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. conferences
-- ---------------------------------------------------------------------
CREATE TABLE conferences (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name                VARCHAR(190) NOT NULL,
  description         TEXT NULL,
  location            VARCHAR(190) NULL,
  start_date          DATE NOT NULL,
  end_date            DATE NOT NULL,
  submission_deadline DATE NOT NULL,
  is_active           TINYINT(1) NOT NULL DEFAULT 1,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_conferences_active (is_active),
  CONSTRAINT chk_conf_dates CHECK (end_date >= start_date)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. papers
--    owner_author_id : bildiriyi sisteme yükleyen yazar (düzenleme/silme yetkisi bunda)
--    ON DELETE RESTRICT: bildirisi olan konferans/yazar yanlışlıkla silinemesin.
-- ---------------------------------------------------------------------
CREATE TABLE papers (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title             VARCHAR(255) NOT NULL,
  abstract          TEXT NOT NULL,
  keywords          VARCHAR(255) NOT NULL,        -- virgülle ayrılmış anahtar kelimeler
  conference_id     INT UNSIGNED NOT NULL,
  owner_author_id   INT UNSIGNED NOT NULL,
  file_path         VARCHAR(255) NULL,            -- sunucudaki güvenli (rastgele) dosya adı
  original_filename VARCHAR(255) NULL,            -- kullanıcının yüklediği özgün ad
  status            ENUM('Taslak', 'Gönderildi', 'Hakem Bekliyor', 'Değerlendiriliyor',
                         'Düzeltme İstendi', 'Kabul Edildi', 'Reddedildi')
                    NOT NULL DEFAULT 'Taslak',
  submitted_at      DATETIME NULL,                -- Taslak iken NULL, gönderilince dolar
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_papers_conference (conference_id),
  KEY idx_papers_owner (owner_author_id),
  KEY idx_papers_status (status),
  KEY idx_papers_submitted (submitted_at),
  CONSTRAINT fk_papers_conference FOREIGN KEY (conference_id)
    REFERENCES conferences (id) ON DELETE RESTRICT,
  CONSTRAINT fk_papers_owner FOREIGN KEY (owner_author_id)
    REFERENCES authors (id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. paper_authors: bildiri <-> yazar çoka-çok ilişkisi (ara tablo).
--    Bileşik birincil anahtar aynı yazarın aynı bildiriye iki kez eklenmesini engeller.
-- ---------------------------------------------------------------------
CREATE TABLE paper_authors (
  paper_id         INT UNSIGNED NOT NULL,
  author_id        INT UNSIGNED NOT NULL,
  author_order     TINYINT UNSIGNED NOT NULL DEFAULT 1,   -- yazar sırası (1. yazar, 2. yazar...)
  is_corresponding TINYINT(1) NOT NULL DEFAULT 0,         -- sorumlu yazar mı?
  PRIMARY KEY (paper_id, author_id),
  KEY idx_pa_author (author_id),
  CONSTRAINT fk_pa_paper FOREIGN KEY (paper_id)
    REFERENCES papers (id) ON DELETE CASCADE,
  CONSTRAINT fk_pa_author FOREIGN KEY (author_id)
    REFERENCES authors (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. review_assignments: bildiri <-> hakem çoka-çok ilişkisi (admin atar).
--    UNIQUE(paper_id, reviewer_id): aynı hakem aynı bildiriye iki kez atanamaz.
-- ---------------------------------------------------------------------
CREATE TABLE review_assignments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  paper_id    INT UNSIGNED NOT NULL,
  reviewer_id INT UNSIGNED NOT NULL,
  assigned_by INT UNSIGNED NULL,                  -- atamayı yapan admin (users.id)
  status      ENUM('Bekliyor', 'Tamamlandı') NOT NULL DEFAULT 'Bekliyor',
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_assignment (paper_id, reviewer_id),
  KEY idx_ra_reviewer (reviewer_id),
  CONSTRAINT fk_ra_paper FOREIGN KEY (paper_id)
    REFERENCES papers (id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_reviewer FOREIGN KEY (reviewer_id)
    REFERENCES reviewers (id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_admin FOREIGN KEY (assigned_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. reviews: hakemin yaptığı değerlendirme. Her atama için tek kayıt (UNIQUE assignment_id).
--    paper_id ve reviewer_id, atama üzerinden de bulunabilir; raporlama kolaylığı için
--    ayrıca tutulur ve FK ile doğrulanır.
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  assignment_id INT UNSIGNED NOT NULL,
  paper_id      INT UNSIGNED NOT NULL,
  reviewer_id   INT UNSIGNED NOT NULL,
  originality   TINYINT UNSIGNED NOT NULL,        -- Özgünlük
  contribution  TINYINT UNSIGNED NOT NULL,        -- Bilimsel katkı
  methodology   TINYINT UNSIGNED NOT NULL,        -- Yöntem
  writing       TINYINT UNSIGNED NOT NULL,        -- Yazım kalitesi
  overall       TINYINT UNSIGNED NOT NULL,        -- Genel değerlendirme
  comment       TEXT NOT NULL,                    -- Hakem yorumu
  suggestions   TEXT NULL,                        -- Yazara öneriler
  decision      ENUM('Kabul', 'Düzeltme', 'Ret') NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_review_assignment (assignment_id),
  KEY idx_reviews_paper (paper_id),
  KEY idx_reviews_reviewer (reviewer_id),
  CONSTRAINT fk_reviews_assignment FOREIGN KEY (assignment_id)
    REFERENCES review_assignments (id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_paper FOREIGN KEY (paper_id)
    REFERENCES papers (id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_reviewer FOREIGN KEY (reviewer_id)
    REFERENCES reviewers (id) ON DELETE CASCADE,
  -- Puanlar 1-10 aralığında olmak zorunda (MySQL 8.0.16+ CHECK kısıtını uygular)
  CONSTRAINT chk_scores CHECK (
    originality  BETWEEN 1 AND 10 AND contribution BETWEEN 1 AND 10 AND
    methodology  BETWEEN 1 AND 10 AND writing      BETWEEN 1 AND 10 AND
    overall      BETWEEN 1 AND 10
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Örnek konferanslar (örnek kullanıcılar bcrypt gerektirdiği için
-- "npm run db:init" ile seed script'i tarafından eklenecek).
-- ---------------------------------------------------------------------
INSERT INTO conferences (name, description, location, start_date, end_date, submission_deadline) VALUES
 ('Uluslararası Bilgisayar Mühendisliği Sempozyumu 2027',
  'Yapay zekâ, yazılım mühendisliği ve veri bilimi alanlarında özgün çalışmalar.',
  'İstanbul', '2027-05-14', '2027-05-16', '2027-02-28'),
 ('Ulusal Bilişim ve Güvenlik Konferansı 2027',
  'Siber güvenlik, ağ teknolojileri ve bulut bilişim konuları.',
  'Ankara', '2027-09-10', '2027-09-11', '2027-06-30');
