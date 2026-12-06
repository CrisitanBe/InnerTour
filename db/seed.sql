INSERT INTO buses (id, nombre, capacidad) VALUES (1, 'Bus 01', 32), (2, 'Bus 02', 32);

-- Asientos 1..capacidad de cada bus
WITH  n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60)
INSERT INTO asientos (bus_id, numero)
SELECT b.id, n.i FROM buses b JOIN n ON n.i <= b.capacidad;

INSERT INTO tours (id, nombre, ruta, fecha, hora_inicio, hora_fin, bus_id, cupos_totales, minimo_requerido, estado) VALUES
 (1, 'Historias de Baquedano',   'Baquedano',     '2026-10-10', '09:30', '11:30', 1, 32, 20, 'por_confirmar'),
 (2, 'Remembranzas salitreras',  'Borde costero', '2026-10-10', '11:00', '13:30', 2, 32, 20, 'programado'),
 (3, 'Vistas del salitre',       'Baquedano',     '2026-10-10', '15:00', '17:00', 1, 32, 15, 'programado'),
 (4, 'Rutas de la memoria',      'Borde costero', '2026-10-10', '17:30', '19:30', 2, 32, 20, 'programado');

-- 24 inscritos del tour 1 (los 6 primeros son los del mockup)
INSERT INTO pasajeros (nombre, correo, telefono) VALUES
 ('Ana Martínez','ana.martinez@example.com','+56 9 5555 0101'),
 ('Camila Rojas','camila.rojas@example.com','+56 9 5555 0102'),
 ('Diego Soto','diego.soto@example.com','+56 9 5555 0103'),
 ('Valentina Pérez','valentina.perez@example.com','+56 9 5555 0104'),
 ('Javier Morales','javier.morales@example.com','+56 9 5555 0105'),
 ('Sofía González','sofia.gonzalez@example.com','+56 9 5555 0106'),
 ('Matías Fuentes','matias.fuentes@example.com','+56 9 5555 0107'),
 ('Fernanda Castro','fernanda.castro@example.com','+56 9 5555 0108'),
 ('Benjamín Silva','benjamin.silva@example.com','+56 9 5555 0109'),
 ('Javiera Núñez','javiera.nunez@example.com','+56 9 5555 0110'),
 ('Tomás Araya','tomas.araya@example.com','+56 9 5555 0111'),
 ('Constanza Vega','constanza.vega@example.com','+56 9 5555 0112'),
 ('Lucas Herrera','lucas.herrera@example.com','+56 9 5555 0113'),
 ('Isidora Rivera','isidora.rivera@example.com','+56 9 5555 0114'),
 ('Vicente Poblete','vicente.poblete@example.com','+56 9 5555 0115'),
 ('Antonia Cortés','antonia.cortes@example.com','+56 9 5555 0116'),
 ('Martín Tapia','martin.tapia@example.com','+56 9 5555 0117'),
 ('Catalina Reyes','catalina.reyes@example.com','+56 9 5555 0118'),
 ('Joaquín Mella','joaquin.mella@example.com','+56 9 5555 0119'),
 ('Florencia Ibáñez','florencia.ibanez@example.com','+56 9 5555 0120'),
 ('Felipe Carrasco','felipe.carrasco@example.com','+56 9 5555 0121'),
 ('Paulina Godoy','paulina.godoy@example.com','+56 9 5555 0122'),
 ('Nicolás Pizarro','nicolas.pizarro@example.com','+56 9 5555 0123'),
 ('Daniela Barraza','daniela.barraza@example.com','+56 9 5555 0124');

-- Reservas del tour 1: (correo, confirmado, número de asiento)
;WITH v(correo, conf, asiento) AS (
  SELECT correo, conf, asiento
  FROM (VALUES
    ('ana.martinez@example.com', 1, 2), ('camila.rojas@example.com', 0, NULL),
    ('diego.soto@example.com', 1, 3), ('valentina.perez@example.com', 0, NULL),
    ('javier.morales@example.com', 1, 7), ('sofia.gonzalez@example.com', 0, NULL),
    ('matias.fuentes@example.com', 1, 8), ('fernanda.castro@example.com', 0, NULL),
    ('benjamin.silva@example.com', 1, 10), ('javiera.nunez@example.com', 0, NULL),
    ('tomas.araya@example.com', 1, 15), ('constanza.vega@example.com', 0, NULL),
    ('lucas.herrera@example.com', 1, 18), ('isidora.rivera@example.com', 0, NULL),
    ('vicente.poblete@example.com', 1, 22), ('antonia.cortes@example.com', 0, NULL),
    ('martin.tapia@example.com', 1, 23), ('catalina.reyes@example.com', 0, NULL),
    ('joaquin.mella@example.com', 1, 27), ('florencia.ibanez@example.com', 0, NULL),
    ('felipe.carrasco@example.com', 1, 30), ('paulina.godoy@example.com', 0, NULL),
    ('nicolas.pizarro@example.com', 1, 31), ('daniela.barraza@example.com', 0, NULL)
  ) AS t(correo, conf, asiento)
)
INSERT INTO reservas (tour_id, pasajero_id, asiento_id, confirmado)
SELECT 1, p.id,
       (SELECT a.id FROM asientos a WHERE a.bus_id = 1 AND a.numero = v.asiento),
       v.conf
FROM v
JOIN pasajeros p ON p.correo = v.correo;
-- 60 personas demo para los tours 2, 3 y 4 (todas confirmadas, asientos 1..n)
;WITH n(i) AS (
  SELECT 1
  UNION ALL
  SELECT i + 1
  FROM n
  WHERE i < 60
)
INSERT INTO pasajeros (nombre, correo, telefono)
SELECT 'Persona Demo ' + RIGHT('00' + CAST(i AS VARCHAR(2)), 2),
       'demo' + RIGHT('00' + CAST(i AS VARCHAR(2)), 2) + '@example.com',
       '+56 9 5000 ' + RIGHT('0000' + CAST(i AS VARCHAR(4)), 4)
FROM n;

;WITH cfg(tour, bus, desde, hasta) AS (
  SELECT tour, bus, desde, hasta
  FROM (VALUES (2, 2, 1, 24), (3, 1, 25, 40), (4, 2, 41, 60)) AS t(tour, bus, desde, hasta)
)
INSERT INTO reservas (tour_id, pasajero_id, asiento_id, confirmado)
SELECT cfg.tour, p.id,
       (SELECT a.id FROM asientos a
         WHERE a.bus_id = cfg.bus
           AND a.numero = CAST(SUBSTRING(p.correo, 5, 2) AS INT) - cfg.desde + 1),
       1
FROM cfg JOIN pasajeros p
  ON p.correo LIKE 'demo%'
 AND CAST(SUBSTRING(p.correo, 5, 2) AS INT) BETWEEN cfg.desde AND cfg.hasta;

INSERT INTO notificaciones (categoria, tipo, titulo, mensaje, tour_id, clave_unica, leida, creada_en) VALUES
 ('operacion','minimo_pendiente','Mínimo pendiente','Historias de Baquedano: 12 de 20 confirmados. Faltan 8 para realizar el tour.',1,'minimo_pendiente:1:2026-10-10',0,'2026-10-10 08:45:00'),
 ('operacion','bus_asignado','Bus asignado','Bus 01 vinculado a Historias de Baquedano. 12 confirmados · 20 cupos disponibles.',1,NULL,0,'2026-10-10 08:40:00'),
 ('sistema','importacion_validada','Importación validada','personas_baquedano.xlsx · 24 personas válidas y sin duplicados.',1,NULL,0,'2026-10-10 08:32:00'),
 ('operacion','estado_actualizado','Estado actualizado','Remembranzas salitreras sigue programado con 24 de 32 cupos confirmados.',2,NULL,1,'2026-10-10 08:20:00');
