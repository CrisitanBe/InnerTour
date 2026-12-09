DROP VIEW IF EXISTS v_tour_resumen;
DROP TRIGGER IF EXISTS trg_reservas_sobreventa_ins;
DROP TRIGGER IF EXISTS trg_reservas_sobreventa_upd;
DROP TRIGGER IF EXISTS trg_reservas_asiento_bus_ins;
DROP TRIGGER IF EXISTS trg_reservas_asiento_bus_upd;
DROP TRIGGER IF EXISTS trg_tours_cupos_bus_ins;
DROP TRIGGER IF EXISTS trg_tours_cupos_bus_upd;
DROP TRIGGER IF EXISTS trg_tours_cupos_vs_confirmados;
DROP TRIGGER IF EXISTS trg_tours_bus_libre_ins;
DROP TRIGGER IF EXISTS trg_tours_bus_libre_upd;
DROP TRIGGER IF EXISTS trg_tours_cambio_bus;

CREATE TABLE tours_nuevo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 3 AND 80),
  ruta TEXT NOT NULL CHECK (length(trim(ruta)) BETWEEN 2 AND 60),
  fecha TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(fecha) IS NOT NULL),
  hora_inicio TEXT NOT NULL CHECK (hora_inicio GLOB '[0-2][0-9]:[0-5][0-9]'),
  hora_fin TEXT NOT NULL CHECK (hora_fin GLOB '[0-2][0-9]:[0-5][0-9]' AND hora_fin > hora_inicio),
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE RESTRICT,
  cupos_totales INTEGER NOT NULL CHECK (cupos_totales >= 1),
  minimo_requerido INTEGER NOT NULL CHECK (minimo_requerido >= 1),
  estado TEXT NOT NULL DEFAULT 'por_confirmar'
    CHECK (estado IN ('por_confirmar','programado','realizado','cancelado')),
  embarque_iniciado_en TEXT,
  CHECK (minimo_requerido <= cupos_totales)
);

INSERT INTO tours_nuevo
  (id, nombre, ruta, fecha, hora_inicio, hora_fin, bus_id, cupos_totales, minimo_requerido, estado, embarque_iniciado_en)
SELECT id, nombre, ruta, fecha, hora_inicio, hora_fin, bus_id, cupos_totales, minimo_requerido, estado, embarque_iniciado_en
FROM tours;
DROP TABLE tours;
ALTER TABLE tours_nuevo RENAME TO tours;

CREATE INDEX idx_tours_fecha ON tours (fecha, ruta);
CREATE TABLE tour_buses (
  tour_id INTEGER NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE RESTRICT,
  PRIMARY KEY (tour_id, bus_id)
);
INSERT INTO tour_buses (tour_id, bus_id) SELECT id, bus_id FROM tours;
CREATE INDEX idx_tour_buses_bus ON tour_buses (bus_id, tour_id);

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
  WHERE NOT EXISTS (SELECT 1 FROM asientos a JOIN tour_buses tb ON tb.bus_id = a.bus_id
                    WHERE a.id = NEW.asiento_id AND tb.tour_id = NEW.tour_id);
END;

CREATE TRIGGER trg_reservas_asiento_bus_upd BEFORE UPDATE OF asiento_id, tour_id ON reservas
WHEN NEW.asiento_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'ASIENTO_INVALIDO: el asiento no pertenece al bus del tour')
  WHERE NOT EXISTS (SELECT 1 FROM asientos a JOIN tour_buses tb ON tb.bus_id = a.bus_id
                    WHERE a.id = NEW.asiento_id AND tb.tour_id = NEW.tour_id);
END;

CREATE TRIGGER trg_tours_cupos_bus_upd BEFORE UPDATE OF cupos_totales ON tours
BEGIN
  SELECT RAISE(ABORT, 'CUPOS_EXCEDEN_BUS: los cupos totales superan la capacidad del bus')
  WHERE NEW.cupos_totales > COALESCE(
    (SELECT SUM(b.capacidad) FROM tour_buses tb JOIN buses b ON b.id = tb.bus_id WHERE tb.tour_id = NEW.id),
    (SELECT capacidad FROM buses WHERE id = NEW.bus_id)
  );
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
  WHERE EXISTS (SELECT 1 FROM tour_buses tb JOIN tours t ON t.id = tb.tour_id
                WHERE tb.bus_id = NEW.bus_id AND t.fecha = NEW.fecha AND t.estado <> 'cancelado'
                  AND t.hora_inicio < NEW.hora_fin AND NEW.hora_inicio < t.hora_fin);
END;

CREATE TRIGGER trg_tours_bus_libre_upd BEFORE UPDATE OF bus_id, fecha, hora_inicio, hora_fin, estado ON tours
WHEN NEW.estado <> 'cancelado'
BEGIN
  SELECT RAISE(ABORT, 'BUS_OCUPADO: el bus ya tiene otro tour en ese horario')
  WHERE EXISTS (SELECT 1 FROM tour_buses asignado
                JOIN tour_buses ocupado ON ocupado.bus_id = asignado.bus_id
                JOIN tours otro ON otro.id = ocupado.tour_id
                WHERE asignado.tour_id = NEW.id AND otro.id <> NEW.id AND otro.fecha = NEW.fecha
                  AND otro.estado <> 'cancelado' AND otro.hora_inicio < NEW.hora_fin
                  AND NEW.hora_inicio < otro.hora_fin);
END;

CREATE TRIGGER trg_tour_buses_bus_libre_ins BEFORE INSERT ON tour_buses
BEGIN
  SELECT RAISE(ABORT, 'BUS_OCUPADO: el bus ya tiene otro tour en ese horario')
  WHERE EXISTS (SELECT 1 FROM tours nuevo JOIN tours otro ON otro.fecha = nuevo.fecha
                WHERE nuevo.id = NEW.tour_id AND nuevo.estado <> 'cancelado'
                  AND otro.id <> nuevo.id AND otro.estado <> 'cancelado'
                  AND otro.hora_inicio < nuevo.hora_fin AND nuevo.hora_inicio < otro.hora_fin
                  AND EXISTS (SELECT 1 FROM tour_buses tb WHERE tb.tour_id = otro.id AND tb.bus_id = NEW.bus_id));
END;

CREATE TRIGGER trg_tour_buses_cambio_bus AFTER DELETE ON tour_buses
BEGIN
  UPDATE reservas SET asiento_id = NULL
  WHERE tour_id = OLD.tour_id AND asiento_id IN (SELECT id FROM asientos WHERE bus_id = OLD.bus_id);
END;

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
