-- =============================================================================
-- Pixele Arena — Supabase / PostgreSQL Schema & Seed Migration (Idempotent)
-- Safe to run directly in the Supabase SQL Editor on both fresh and existing DBs.
-- =============================================================================

-- 1. Core tables (existing)
CREATE TABLE IF NOT EXISTS public.weapons (
  id integer NOT NULL,
  name character varying(32) NOT NULL UNIQUE,
  ammo integer NOT NULL,
  damage integer NOT NULL,
  cooldown integer NOT NULL,
  design character varying(32) NOT NULL,
  max_range double precision NOT NULL DEFAULT 38,
  max_yaw_offset double precision NOT NULL DEFAULT 0.55,
  max_pitch_offset double precision NOT NULL DEFAULT 0.35,
  spread_angle double precision NOT NULL DEFAULT 0.04,
  CONSTRAINT weapons_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.saved_props (
  id character varying NOT NULL,
  shape character varying NOT NULL,
  pos_x double precision NOT NULL,
  pos_y double precision NOT NULL,
  pos_z double precision NOT NULL,
  size double precision NOT NULL,
  color character varying NOT NULL,
  density double precision NOT NULL,
  is_movable boolean NOT NULL DEFAULT true,
  CONSTRAINT saved_props_pkey PRIMARY KEY (id)
);

-- 2. Potions catalog
CREATE TABLE IF NOT EXISTS public.potions (
  id character varying(32) NOT NULL,
  name character varying(48) NOT NULL UNIQUE,
  effect_type character varying(32) NOT NULL,
  multiplier double precision NOT NULL DEFAULT 1.0,
  duration_ms integer NOT NULL CHECK (duration_ms > 0),
  cooldown_ms integer NOT NULL DEFAULT 45000 CHECK (cooldown_ms > 0),
  color character varying(16) NOT NULL,
  summary character varying(120) NOT NULL,
  CONSTRAINT potions_pkey PRIMARY KEY (id)
);

-- 3. Player categories (classes)
CREATE TABLE IF NOT EXISTS public.categories (
  id character varying(32) NOT NULL,
  name character varying(48) NOT NULL UNIQUE,
  role_summary character varying(120) NOT NULL,
  color character varying(16) NOT NULL,
  accent_color character varying(16) NOT NULL,
  appearance_style character varying(32) NOT NULL,
  max_hp integer NOT NULL DEFAULT 100 CHECK (max_hp > 0),
  move_speed double precision NOT NULL DEFAULT 9.5 CHECK (move_speed > 0),
  jump_force double precision NOT NULL DEFAULT 9.6 CHECK (jump_force > 0),
  default_potion_id character varying(32),
  CONSTRAINT categories_pkey PRIMARY KEY (id),
  CONSTRAINT categories_default_potion_fkey
    FOREIGN KEY (default_potion_id) REFERENCES public.potions(id) ON DELETE SET NULL
);

-- 4. Join tables: each category owns its own weapons (slots 1..3) and potions
CREATE TABLE IF NOT EXISTS public.category_weapons (
  category_id character varying(32) NOT NULL,
  weapon_id integer NOT NULL,
  slot_order integer NOT NULL CHECK (slot_order BETWEEN 1 AND 3),
  CONSTRAINT category_weapons_pkey PRIMARY KEY (category_id, weapon_id),
  CONSTRAINT category_weapons_slot_unique UNIQUE (category_id, slot_order),
  CONSTRAINT category_weapons_category_fkey
    FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE,
  CONSTRAINT category_weapons_weapon_fkey
    FOREIGN KEY (weapon_id) REFERENCES public.weapons(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.category_potions (
  category_id character varying(32) NOT NULL,
  potion_id character varying(32) NOT NULL,
  CONSTRAINT category_potions_pkey PRIMARY KEY (category_id, potion_id),
  CONSTRAINT category_potions_category_fkey
    FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE,
  CONSTRAINT category_potions_potion_fkey
    FOREIGN KEY (potion_id) REFERENCES public.potions(id) ON DELETE CASCADE
);

-- 5. Players table (add category_id safely if upgrading an existing database)
CREATE TABLE IF NOT EXISTS public.players (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  username character varying NOT NULL UNIQUE,
  color character varying NOT NULL DEFAULT '#38bdf8'::character varying,
  category_id character varying(32) DEFAULT 'tank'::character varying,
  kills integer NOT NULL DEFAULT 0,
  deaths integer NOT NULL DEFAULT 0,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT players_pkey PRIMARY KEY (id)
);

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS category_id character varying(32) DEFAULT 'tank';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'players_category_id_fkey'
  ) THEN
    ALTER TABLE public.players
      ADD CONSTRAINT players_category_id_fkey
      FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_players_category_id ON public.players(category_id);

-- =============================================================================
-- Seed Data (idempotent upserts)
-- =============================================================================

-- Weapons
INSERT INTO public.weapons (id, name, ammo, damage, cooldown, design, max_range, max_yaw_offset, max_pitch_offset, spread_angle)
VALUES
  (1, 'Pistol',  12, 20,  350, 'compact-cyan',   38, 0.55, 0.35, 0.04),
  (2, 'Shotgun',  6, 15,  850, 'spread-orange',  18, 0.85, 0.45, 0.16),
  (3, 'Bazooka',  3, 75, 1600, 'heavy-red',      42, 0.42, 0.28, 0.03),
  (4, 'SMG',     30, 12,  130, 'rapid-yellow',   26, 0.70, 0.40, 0.08),
  (5, 'Sniper',   4, 90, 1400, 'long-teal',      75, 0.22, 0.16, 0.01),
  (6, 'Laser',   10, 35,  450, 'beam-magenta',   55, 0.35, 0.25, 0.02)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  ammo = EXCLUDED.ammo,
  damage = EXCLUDED.damage,
  cooldown = EXCLUDED.cooldown,
  design = EXCLUDED.design,
  max_range = EXCLUDED.max_range,
  max_yaw_offset = EXCLUDED.max_yaw_offset,
  max_pitch_offset = EXCLUDED.max_pitch_offset,
  spread_angle = EXCLUDED.spread_angle;

-- Potions (45s cooldown across all potions for fairness)
INSERT INTO public.potions (id, name, effect_type, multiplier, duration_ms, cooldown_ms, color, summary)
VALUES
  ('shield',       'Shield Slam',  'shield',      0.50,  7000, 45000, '#38bdf8', '-50% damage taken · 7s'),
  ('low_gravity',  'Low Gravity',  'low_gravity', 1.35,  8000, 45000, '#818cf8', 'Float jump & airtime · 8s'),
  ('trap',         'Trap Surge',   'trap',        1.25,  7000, 45000, '#22c55e', '+25% dmg & lockdown · 7s'),
  ('heal',         'Heal Pulse',   'heal',        45.0,  3000, 45000, '#10b981', 'Restore +45 HP · instant'),
  ('jump',         'Jump Boost',   'jump',        1.45,  8000, 45000, '#0ea5e9', '+45% jump height · 8s'),
  ('damage',       'Berserk Rage', 'damage',      1.35,  7000, 45000, '#ef4444', '+35% weapon damage · 7s'),
  ('speed',        'Speed Rush',   'speed',       1.40,  8000, 45000, '#facc15', '+40% move speed · 8s'),
  ('invisibility', 'Invisibility', 'invisibility', 1.0,  6000, 45000, '#a855f7', 'Hidden · 6s (breaks on hit/shot)')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  effect_type = EXCLUDED.effect_type,
  multiplier = EXCLUDED.multiplier,
  duration_ms = EXCLUDED.duration_ms,
  cooldown_ms = EXCLUDED.cooldown_ms,
  color = EXCLUDED.color,
  summary = EXCLUDED.summary;

-- Categories (6 distinct roles)
INSERT INTO public.categories (id, name, role_summary, color, accent_color, appearance_style, max_hp, move_speed, jump_force, default_potion_id)
VALUES
  ('tank',      'Tank',            'Tower holder, shield & knockback slam',         '#64748b', '#38bdf8', 'tank',      135,  8.4,  9.2, 'shield'),
  ('mage',      'Mage',            'Physics control, low-gravity & knockback',      '#6366f1', '#c084fc', 'mage',       90,  9.6, 10.4, 'low_gravity'),
  ('trapper',   'Trapper',         'Chokepoint lockdown & tactical traps',          '#16a34a', '#facc15', 'trapper',   100,  9.4,  9.6, 'trap'),
  ('support',   'Support / Medic', 'Healing, shields & team buffs',                 '#10b981', '#f8fafc', 'support',   105,  9.8,  9.8, 'heal'),
  ('grappler',  'Grappler',        'Hook pulls, vertical mobility & prop yanking',  '#f97316', '#38bdf8', 'grappler',   95, 10.4, 11.2, 'jump'),
  ('berserker', 'Berserker',       'Close-range rush, low-HP rage & speed boost',   '#dc2626', '#fbbf24', 'berserker', 110, 10.2,  9.8, 'damage')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  role_summary = EXCLUDED.role_summary,
  color = EXCLUDED.color,
  accent_color = EXCLUDED.accent_color,
  appearance_style = EXCLUDED.appearance_style,
  max_hp = EXCLUDED.max_hp,
  move_speed = EXCLUDED.move_speed,
  jump_force = EXCLUDED.jump_force,
  default_potion_id = EXCLUDED.default_potion_id;

-- Category -> Weapons (3 unique slots per category)
INSERT INTO public.category_weapons (category_id, weapon_id, slot_order)
VALUES
  -- Tank: heavy close/mid hold
  ('tank',      2, 1), ('tank',      3, 2), ('tank',      1, 3),
  -- Mage: energy & physics knockback
  ('mage',      6, 1), ('mage',      3, 2), ('mage',      5, 3),
  -- Trapper: chokepoint control
  ('trapper',   4, 1), ('trapper',   2, 2), ('trapper',   5, 3),
  -- Support / Medic: reliable utility kit
  ('support',   1, 1), ('support',   4, 2), ('support',   6, 3),
  -- Grappler: agile skirmisher
  ('grappler',  2, 1), ('grappler',  4, 2), ('grappler',  1, 3),
  -- Berserker: aggressive close-range
  ('berserker', 2, 1), ('berserker', 4, 2), ('berserker', 3, 3)
ON CONFLICT (category_id, weapon_id) DO UPDATE SET
  slot_order = EXCLUDED.slot_order;

-- Category -> Potions (each category has its own curated potions)
INSERT INTO public.category_potions (category_id, potion_id)
VALUES
  ('tank',      'shield'),
  ('tank',      'jump'),
  ('mage',      'low_gravity'),
  ('mage',      'invisibility'),
  ('trapper',   'trap'),
  ('trapper',   'invisibility'),
  ('support',   'heal'),
  ('support',   'speed'),
  ('grappler',  'jump'),
  ('grappler',  'speed'),
  ('berserker', 'damage'),
  ('berserker', 'speed')
ON CONFLICT (category_id, potion_id) DO NOTHING;

-- Backfill existing players with a valid default category
UPDATE public.players
SET category_id = 'tank'
WHERE category_id IS NULL;
