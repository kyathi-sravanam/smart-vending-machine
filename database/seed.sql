-- =====================================================================
-- Sample master data (Tokyo area). Sales history comes in Phase 5 (simulator).
-- =====================================================================
USE vending_db;

-- Demo logins (bcrypt hashes, never store plain passwords):
--   admin@vending.local    / Admin@123
--   yamada@vending.local   / Operator@123
--   kobayashi@vending.local / Operator@123
INSERT INTO users (name, email, password_hash, role, phone) VALUES
  ('System Admin',   'admin@vending.local',     '$2b$10$4zia6f.bmz61/.mY8Ud/mOjvajdhv8zpSmExwPyenxsQFbVeC6xbW', 'ADMIN',    '03-0000-0000'),
  ('Yamada Taro',    'yamada@vending.local',    '$2b$10$BQByeNmAJt8u98e7eFkIUeG4/gzmLn1U73NcQyJaIumYbJtBhTbLu', 'OPERATOR', '090-1111-2222'),
  ('Kobayashi Hana', 'kobayashi@vending.local', '$2b$10$BQByeNmAJt8u98e7eFkIUeG4/gzmLn1U73NcQyJaIumYbJtBhTbLu', 'OPERATOR', '090-3333-4444');

INSERT INTO locations (name, location_type, address, prefecture, latitude, longitude, fee_fixed_monthly, fee_percent, contact_name, contact_phone) VALUES
  ('Shinagawa Station East Exit', 'STATION',  '3-26-27 Konan, Minato-ku',       'Tokyo', 35.628471, 139.738760, 30000, 10.00, 'Tanaka Hiroshi', '03-1234-5678'),
  ('Shibuya Office Tower 5F',     'OFFICE',   '2-21-1 Shibuya, Shibuya-ku',     'Tokyo', 35.658034, 139.701636, 0,     15.00, 'Suzuki Yuki',    '03-2345-6789'),
  ('Waseda University Building 3','SCHOOL',   '1-6-1 Nishiwaseda, Shinjuku-ku', 'Tokyo', 35.709130, 139.719810, 10000, 5.00,  'Sato Kenji',     '03-3456-7890'),
  ('Toyosu General Hospital',     'HOSPITAL', '5-1-38 Toyosu, Koto-ku',         'Tokyo', 35.654960, 139.796140, 20000, 0.00,  'Ito Mai',        '03-4567-8901'),
  ('Odaiba Seaside Park',         'OUTDOOR',  '1-4 Daiba, Minato-ku',           'Tokyo', 35.629900, 139.775660, 15000, 8.00,  'Watanabe Ken',   '03-5678-9012');

INSERT INTO machines (machine_code, model, location_id, slot_rows, slot_cols, status, installed_at) VALUES
  ('VM-0001', 'DV-3500 Hybrid', 1, 3, 5, 'ACTIVE',      '2024-04-01'),
  ('VM-0002', 'DV-3500 Hybrid', 1, 3, 5, 'ACTIVE',      '2024-04-01'),
  ('VM-0003', 'DV-2800 Compact', 2, 3, 5, 'ACTIVE',     '2024-07-15'),
  ('VM-0004', 'DV-2800 Compact', 3, 3, 5, 'ACTIVE',     '2025-01-10'),
  ('VM-0005', 'DV-3500 Hybrid', 4, 3, 5, 'MAINTENANCE', '2025-03-20'),
  ('VM-0006', 'DV-3500 Hybrid', 5, 3, 5, 'ACTIVE',      '2025-06-01'),
  ('VM-0007', 'DV-2800 Compact', NULL, 3, 5, 'INACTIVE', NULL);

INSERT INTO products (sku, name, category, volume_ml, base_price, cost_price, temp_type) VALUES
  ('DRK-001', 'Hot Canned Coffee Black', 'COFFEE', 185, 130, 55, 'HOT'),
  ('DRK-002', 'Hot Cafe Latte',          'COFFEE', 280, 150, 65, 'HOT'),
  ('DRK-003', 'Hot Green Tea',           'TEA',    345, 150, 60, 'HOT'),
  ('DRK-004', 'Hot Corn Soup',           'SOUP',   185, 130, 55, 'HOT'),
  ('DRK-005', 'Green Tea',               'TEA',    525, 160, 60, 'COLD'),
  ('DRK-006', 'Barley Tea',              'TEA',    600, 150, 50, 'COLD'),
  ('DRK-007', 'Mineral Water',           'WATER',  550, 120, 35, 'COLD'),
  ('DRK-008', 'Sports Drink',            'SPORTS', 500, 160, 60, 'COLD'),
  ('DRK-009', 'Cola',                    'SODA',   500, 180, 70, 'COLD'),
  ('DRK-010', 'Orange Juice',            'JUICE',  350, 150, 60, 'COLD'),
  ('DRK-011', 'Energy Drink',            'ENERGY', 250, 210, 95, 'COLD'),
  ('DRK-012', 'Milk Tea',                'TEA',    500, 160, 65, 'COLD');

-- Same 3x5 layout for every machine: row A = hot drinks (winter), rows B-C = cold.
-- CROSS JOIN pairs every machine with every slot position.
-- current_qty uses a formula to produce varied stock levels (some 0 = stockout).
INSERT INTO machine_slots (machine_id, slot_code, row_no, col_no, product_id, capacity, current_qty, par_level, temp_mode)
SELECT m.id,
       CONCAT(CHAR(64 + pos.row_no), pos.col_no), -- 65 = 'A'
       pos.row_no,
       pos.col_no,
       pos.product_id,
       30,
       (m.id * 7 + pos.row_no * 3 + pos.col_no * 5) % 31,
       8,
       IF(pos.row_no = 1, 'HOT', 'COLD')
FROM machines m
CROSS JOIN (
  SELECT 1 AS row_no, 1 AS col_no, 1 AS product_id
  UNION ALL SELECT 1, 2, 2  UNION ALL SELECT 1, 3, 3  UNION ALL SELECT 1, 4, 4  UNION ALL SELECT 1, 5, 1
  UNION ALL SELECT 2, 1, 5  UNION ALL SELECT 2, 2, 6  UNION ALL SELECT 2, 3, 7  UNION ALL SELECT 2, 4, 8  UNION ALL SELECT 2, 5, 9
  UNION ALL SELECT 3, 1, 10 UNION ALL SELECT 3, 2, 11 UNION ALL SELECT 3, 3, 12 UNION ALL SELECT 3, 4, 5  UNION ALL SELECT 3, 5, 7
) AS pos;

-- Dynamic pricing examples (max 3 time windows per machine, no overlaps).
-- Station machine VM-0001: cheaper coffee for commuters, late-night premium (crosses midnight).
-- Office machine VM-0003: lunch-time tea deal.
INSERT INTO price_schedules (machine_id, name, start_time, end_time, effective_from) VALUES
  (1, 'Morning Commute Discount', '06:00:00', '09:00:00', '2026-01-01'),
  (1, 'Late Night Premium',       '22:00:00', '05:00:00', '2026-01-01'),
  (3, 'Lunch Tea Deal',           '11:30:00', '13:30:00', '2026-01-01');

INSERT INTO price_schedule_items (schedule_id, product_id, price) VALUES
  (1, 1, 110), (1, 2, 130),
  (2, 9, 200), (2, 11, 230),
  (3, 5, 140), (3, 6, 130), (3, 12, 140);

-- April price revision (値上げ): Cola base price ¥180 -> ¥190 everywhere.
INSERT INTO scheduled_price_changes (product_id, machine_id, new_price, effective_at, note, created_by) VALUES
  (9, NULL, 190, '2027-04-01 00:00:00', 'Supplier price increase', 1);

INSERT INTO warehouses (name, address) VALUES
  ('Tokyo Central Warehouse', '2-5-10 Shinkiba, Koto-ku, Tokyo');

INSERT INTO vehicles (plate_no, name, home_warehouse_id, assigned_operator_id) VALUES
  ('品川 400 あ 12-34', 'Route Truck 1', 1, 2),
  ('品川 400 あ 56-78', 'Route Truck 2', 1, 3);

INSERT INTO warehouse_stock (warehouse_id, product_id, qty)
SELECT 1, id, 240 + (id * 37) % 200 FROM products;

-- Opening balances recorded in the ledger so stock history is complete.
INSERT INTO stock_movements (product_id, qty, from_type, to_type, to_id, reason, note)
SELECT product_id, qty, 'SUPPLIER', 'WAREHOUSE', warehouse_id, 'PURCHASE', 'Opening stock'
FROM warehouse_stock;

INSERT INTO stock_movements (product_id, qty, to_type, to_id, reason, note)
SELECT product_id, current_qty, 'SLOT', id, 'ADJUSTMENT', 'Opening balance'
FROM machine_slots
WHERE current_qty > 0;
