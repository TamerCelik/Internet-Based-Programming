CREATE TABLE IF NOT EXISTS parents (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  daily_limit INT NOT NULL DEFAULT 30,
  bonus_minutes INT NOT NULL DEFAULT 5,
  remote_lock BOOLEAN NOT NULL DEFAULT TRUE,
  consent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Her ebeveyn hesabında tek çocuk (prototipteki gibi)
CREATE TABLE IF NOT EXISTS children (
  parent_id INT PRIMARY KEY REFERENCES parents(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  age INT NOT NULL,
  remaining_sec INT NOT NULL,
  usage_day DATE NOT NULL,
  last_beat TIMESTAMPTZ,
  study_group TEXT NOT NULL DEFAULT 'adaptive' CHECK (study_group IN ('adaptive','fixed')),
  streak INT NOT NULL DEFAULT 0,
  device_epoch INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS levels (
  parent_id INT REFERENCES parents(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  level INT NOT NULL,
  correct_run INT NOT NULL DEFAULT 0,
  pending JSONB,
  PRIMARY KEY (parent_id, domain)
);
CREATE TABLE IF NOT EXISTS attempts (
  id SERIAL PRIMARY KEY,
  parent_id INT REFERENCES parents(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  level INT NOT NULL,
  correct BOOLEAN NOT NULL,
  reaction_ms INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS contacts (
  id SERIAL PRIMARY KEY,
  parent_id INT REFERENCES parents(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  avatar TEXT NOT NULL,
  photo TEXT,
  busy BOOLEAN NOT NULL DEFAULT FALSE,
  is_self BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  parent_id INT REFERENCES parents(id) ON DELETE CASCADE,
  contact_id INT REFERENCES contacts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS voice_notes (
  id SERIAL PRIMARY KEY,
  parent_id INT REFERENCES parents(id) ON DELETE CASCADE,
  contact_id INT REFERENCES contacts(id) ON DELETE CASCADE,
  audio TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Pilot ölçümü: arama başlatma ve kurulum süreleri (içerik kaydedilmez)
CREATE TABLE IF NOT EXISTS call_metrics (
  id SERIAL PRIMARY KEY,
  parent_id INT REFERENCES parents(id) ON DELETE CASCADE,
  initiate_ms INT NOT NULL,
  setup_ms INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
