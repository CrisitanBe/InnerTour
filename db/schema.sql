PRAGMA foreign_keys = ON;

CREATE TABLE buses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE CHECK (length(trim(nombre)) >= 3),
  capacidad INTEGER NOT NULL CHECK (capacidad BETWEEN 1 AND 60)
);

-- Un asiento por número. En el mapa: fila = (numero - 1) / 4 + 1; posiciones 1 y 2 a la izquierda, 3 y 4 a la derecha.
CREATE TABLE asientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL CHECK (numero BETWEEN 1 AND 60),
  UNIQUE (bus_id, numero)
);

CREATE TABLE tours (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 3 AND 80),
  ruta TEXT NOT NULL CHECK (length(trim(ruta)) BETWEEN 2 AND 60),
  fecha TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(fecha) IS NOT NULL),
  hora_inicio TEXT NOT NULL CHECK (hora_inicio GLOB '[0-2][0-9]:[0-5][0-9]'),
  hora_fin TEXT NOT NULL CHECK (hora_fin GLOB '[0-2][0-9]:[0-5][0-9]' AND hora_fin > hora_inicio),
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE RESTRICT,
  cupos_totales INTEGER NOT NULL CHECK (cupos_totales BETWEEN 1 AND 60),
  minimo_requerido INTEGER NOT NULL CHECK (minimo_requerido >= 1),
  estado TEXT NOT NULL DEFAULT 'por_confirmar'
    CHECK (estado IN ('por_confirmar','programado','realizado','cancelado')),
  embarque_iniciado_en TEXT,
  CHECK (minimo_requerido <= cupos_totales),
  UNIQUE (bus_id, fecha, hora_inicio)
);
CREATE INDEX idx_tours_fecha ON tours (fecha, ruta);

CREATE TABLE pasajeros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 100),
  correo TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (correo LIKE '%_@_%._%'),
  telefono TEXT CHECK (telefono IS NULL OR length(telefono) BETWEEN 8 AND 20)
);

CREATE TABLE reservas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tour_id INTEGER NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  pasajero_id INTEGER NOT NULL REFERENCES pasajeros(id) ON DELETE CASCADE,
  asiento_id INTEGER REFERENCES asientos(id) ON DELETE SET NULL,
  confirmado INTEGER NOT NULL DEFAULT 0 CHECK (confirmado IN (0,1)),
  asistio INTEGER NOT NULL DEFAULT 0 CHECK (asistio IN (0,1)),
  UNIQUE (tour_id, pasajero_id),                 -- una persona no se repite en el mismo tour
  UNIQUE (tour_id, asiento_id),                  -- un asiento no se asigna dos veces en el mismo tour
  CHECK (asiento_id IS NULL OR confirmado = 1),  -- solo los confirmados tienen asiento
  CHECK (asistio = 0 OR confirmado = 1)          -- solo los confirmados pueden asistir
);
CREATE INDEX idx_reservas_tour ON reservas (tour_id, confirmado);

-- Un único administrador: usuario fijo 'admin'. Solo se guarda el hash de la contraseña, nunca la contraseña.
CREATE TABLE acceso (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  clave_hash TEXT NOT NULL,
  cambiada INTEGER NOT NULL DEFAULT 0 CHECK (cambiada IN (0,1))   -- 0 = todavía usa la contraseña predeterminada
);

CREATE TABLE notificaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  categoria TEXT NOT NULL CHECK (categoria IN ('operacion','sistema')),
  tipo TEXT NOT NULL CHECK (tipo IN ('minimo_pendiente','bus_asignado','estado_actualizado','importacion_validada','sistema')),
  titulo TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  tour_id INTEGER REFERENCES tours(id) ON DELETE CASCADE,
  clave_unica TEXT UNIQUE,                       -- evita avisos repetidos (ej. 'minimo_pendiente:1:2026-10-10')
  leida INTEGER NOT NULL DEFAULT 0 CHECK (leida IN (0,1)),
  creada_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_notif_leida ON notificaciones (leida, creada_en DESC);

-- ===== ANTI-SOBREVENTA Y REGLAS DE INTEGRIDAD (triggers) =====

CREATE TRIGGER trg_reservas_sobreventa_ins BEFORE INSERT ON reservas
WHEN NEW.confirmado = 1
BEGIN
  SELECT RAISE(ABORT, 'SOBREVENTA: no quedan cupos disponibles en este tour')
  WHERE (SELECT COUNT(*) FROM reservas WHERE tour_id = NEW.tour_id AND confirmado = 1)
        >= (SELECT cupos_totales FROM tours WHERE id = NEW.tour_id);
END;

CREATE TRIGGER trg_reservas_sobreventa_upd BEFORE UPDATE OF confirmado ON reservas
WHEN NEW.confirmado = 1 AND OLD.confirmado = 0
BEGIN
  SELECT RAISE(ABORT, 'SOBREVENTA: no quedan cupos disponibles en este tour')
  WHERE (SELECT COUNT(*) FROM reservas WHERE tour_id = NEW.tour_id AND confirmado = 1)
        >= (SELECT cupos_totales FROM tours WHERE id = NEW.tour_id);
END;

CREATE TRIGGER trg_reservas_asiento_bus_ins BEFORE INSERT ON reservas
WHEN NEW.asiento_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'ASIENTO_INVALIDO: el asiento no pertenece al bus del tour')
  WHERE (SELECT bus_id FROM asientos WHERE id = NEW.asiento_id)
        IS NOT (SELECT bus_id FROM tours WHERE id = NEW.tour_id);
END;

CREATE TRIGGER trg_reservas_asiento_bus_upd BEFORE UPDATE OF asiento_id, tour_id ON reservas
WHEN NEW.asiento_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'ASIENTO_INVALIDO: el asiento no pertenece al bus del tour')
  WHERE (SELECT bus_id FROM asientos WHERE id = NEW.asiento_id)
        IS NOT (SELECT bus_id FROM tours WHERE id = NEW.tour_id);
END;

CREATE TRIGGER trg_tours_cupos_bus_ins BEFORE INSERT ON tours
BEGIN
  SELECT RAISE(ABORT, 'CUPOS_EXCEDEN_BUS: los cupos totales superan la capacidad del bus')
  WHERE NEW.cupos_totales > (SELECT capacidad FROM buses WHERE id = NEW.bus_id);
END;

CREATE TRIGGER trg_tours_cupos_bus_upd BEFORE UPDATE OF bus_id, cupos_totales ON tours
BEGIN
  SELECT RAISE(ABORT, 'CUPOS_EXCEDEN_BUS: los cupos totales superan la capacidad del bus')
  WHERE NEW.cupos_totales > (SELECT capacidad FROM buses WHERE id = NEW.bus_id);
END;

CREATE TRIGGER trg_tours_cupos_vs_confirmados BEFORE UPDATE OF cupos_totales ON tours
BEGIN
  SELECT RAISE(ABORT, 'CUPOS_MENOR_QUE_CONFIRMADOS: hay más confirmados que cupos totales')
  WHERE (SELECT COUNT(*) FROM reservas WHERE tour_id = NEW.id AND confirmado = 1) > NEW.cupos_totales;
END;

CREATE TRIGGER trg_tours_bus_libre_ins BEFORE INSERT ON tours
WHEN NEW.estado <> 'cancelado'
BEGIN
  SELECT RAISE(ABORT, 'BUS_OCUPADO: el bus ya tiene otro tour en ese horario')
  WHERE EXISTS (SELECT 1 FROM tours t
                WHERE t.bus_id = NEW.bus_id AND t.fecha = NEW.fecha AND t.estado <> 'cancelado'
                  AND t.hora_inicio < NEW.hora_fin AND NEW.hora_inicio < t.hora_fin);
END;

CREATE TRIGGER trg_tours_bus_libre_upd BEFORE UPDATE OF bus_id, fecha, hora_inicio, hora_fin, estado ON tours
WHEN NEW.estado <> 'cancelado'
BEGIN
  SELECT RAISE(ABORT, 'BUS_OCUPADO: el bus ya tiene otro tour en ese horario')
  WHERE EXISTS (SELECT 1 FROM tours t
                WHERE t.id <> NEW.id AND t.bus_id = NEW.bus_id AND t.fecha = NEW.fecha AND t.estado <> 'cancelado'
                  AND t.hora_inicio < NEW.hora_fin AND NEW.hora_inicio < t.hora_fin);
END;

-- Si se cambia el bus, los asientos asignados ya no sirven: se liberan (quedan confirmados sin asiento).
CREATE TRIGGER trg_tours_cambio_bus AFTER UPDATE OF bus_id ON tours
WHEN OLD.bus_id <> NEW.bus_id
BEGIN
  UPDATE reservas SET asiento_id = NULL WHERE tour_id = NEW.id;
END;

-- ===== VISTA ÚNICA DE FÓRMULAS (sección 1.3) =====
CREATE VIEW v_tour_resumen AS
SELECT t.id AS tour_id,
       t.cupos_totales,
       t.minimo_requerido,
       COUNT(r.id) AS inscritos,
       COALESCE(SUM(r.confirmado), 0) AS confirmados,
       COUNT(r.id) - COALESCE(SUM(r.confirmado), 0) AS sin_confirmar,
       t.cupos_totales - COALESCE(SUM(r.confirmado), 0) AS cupos_disponibles,
       MAX(0, t.minimo_requerido - COALESCE(SUM(r.confirmado), 0)) AS faltan,
       COALESCE(SUM(r.asistio), 0) AS asistieron
FROM tours t LEFT JOIN reservas r ON r.tour_id = t.id
GROUP BY t.id;
