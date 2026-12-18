-- =====================================================================
-- Smart Vending Platform - database schema
-- WARNING: re-running this file DROPS all tables (development reset).
-- Money is stored as INT yen. Times are Japan Standard Time.
-- =====================================================================

-- utf8mb4 stores every Unicode character, including Japanese text and emoji.
CREATE DATABASE IF NOT EXISTS vending_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE vending_db;

-- Drop in any order by disabling foreign-key checks temporarily.
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS scheduled_price_changes, restock_tasks, visits, sales, stock_movements,
  vehicle_stock, warehouse_stock, vehicles, warehouses,
  price_schedule_items, price_schedules, machine_slots,
  products, machines, locations, users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Users & locations
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('ADMIN', 'OPERATOR') NOT NULL DEFAULT 'OPERATOR',
  phone         VARCHAR(20),
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE locations (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  name              VARCHAR(150) NOT NULL,
  location_type     ENUM('OFFICE', 'STATION', 'SCHOOL', 'HOSPITAL', 'FACTORY', 'OUTDOOR', 'OTHER') NOT NULL DEFAULT 'OTHER',
  address           VARCHAR(255) NOT NULL,
  prefecture        VARCHAR(20) NOT NULL,
  latitude          DECIMAL(9, 6),
  longitude         DECIMAL(9, 6),
  -- A location owner may charge a fixed monthly fee, a % of sales, or both.
  fee_fixed_monthly INT NOT NULL DEFAULT 0,
  fee_percent       DECIMAL(5, 2) NOT NULL DEFAULT 0,
  contact_name      VARCHAR(100),
  contact_phone     VARCHAR(20),
  is_active         TINYINT(1) NOT NULL DEFAULT 1,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- Machines, products, slots
-- ---------------------------------------------------------------------
CREATE TABLE machines (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  machine_code VARCHAR(20) NOT NULL UNIQUE,
  model        VARCHAR(100) NOT NULL,
  location_id  INT NULL, -- NULL = not installed (in storage)
  slot_rows    TINYINT NOT NULL,
  slot_cols    TINYINT NOT NULL,
  status       ENUM('ACTIVE', 'MAINTENANCE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  installed_at DATE,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (location_id) REFERENCES locations(id)
);

CREATE TABLE products (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  sku        VARCHAR(30) NOT NULL UNIQUE,
  name       VARCHAR(150) NOT NULL,
  category   VARCHAR(50) NOT NULL,
  volume_ml  SMALLINT,
  base_price INT NOT NULL,
  cost_price INT NOT NULL,
  temp_type  ENUM('HOT', 'COLD', 'BOTH') NOT NULL DEFAULT 'COLD',
  image_url  VARCHAR(255),
  is_active  TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (base_price >= 0 AND cost_price >= 0)
);

CREATE TABLE machine_slots (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  machine_id  INT NOT NULL,
  slot_code   VARCHAR(5) NOT NULL, -- e.g. A1, B3
  row_no      TINYINT NOT NULL,
  col_no      TINYINT NOT NULL,
  product_id  INT NULL,            -- NULL = empty / unassigned slot
  capacity    SMALLINT NOT NULL,
  current_qty SMALLINT NOT NULL DEFAULT 0,
  par_level   SMALLINT NOT NULL DEFAULT 0, -- at or below this = low stock
  price       INT NULL,            -- NULL = use products.base_price
  temp_mode   ENUM('HOT', 'COLD') NOT NULL DEFAULT 'COLD',
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_machine_slot (machine_id, slot_code),
  FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id),
  CHECK (current_qty >= 0 AND current_qty <= capacity)
);

-- ---------------------------------------------------------------------
-- Dynamic pricing (max 3 schedules per machine, enforced in the service)
-- ---------------------------------------------------------------------
CREATE TABLE price_schedules (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  machine_id     INT NOT NULL,
  name           VARCHAR(100) NOT NULL,
  start_time     TIME NOT NULL,
  end_time       TIME NOT NULL, -- may be earlier than start_time (crosses midnight)
  effective_from DATE NOT NULL,
  effective_to   DATE NULL,     -- NULL = no end date
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
);

CREATE TABLE price_schedule_items (
  schedule_id INT NOT NULL,
  product_id  INT NOT NULL,
  price       INT NOT NULL,
  PRIMARY KEY (schedule_id, product_id),
  FOREIGN KEY (schedule_id) REFERENCES price_schedules(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- A price change that takes effect automatically at a future time (e.g. April price revision).
-- machine_id NULL = change the product's base price everywhere;
-- otherwise set the slot price for that product on one machine.
-- A background job applies due rows and records the old price for the audit trail.
CREATE TABLE scheduled_price_changes (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  product_id   INT NOT NULL,
  machine_id   INT NULL,
  new_price    INT NOT NULL,
  old_price    INT NULL,
  effective_at DATETIME NOT NULL,
  status       ENUM('PENDING', 'APPLIED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  applied_at   DATETIME NULL,
  note         VARCHAR(255),
  created_by   INT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_price_changes_due (status, effective_at),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (machine_id) REFERENCES machines(id),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CHECK (new_price >= 0)
);

-- ---------------------------------------------------------------------
-- Inventory: warehouses, vehicles, stock, movement ledger
-- ---------------------------------------------------------------------
CREATE TABLE warehouses (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(100) NOT NULL,
  address    VARCHAR(255) NOT NULL,
  is_active  TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE vehicles (
  id                   INT AUTO_INCREMENT PRIMARY KEY,
  plate_no             VARCHAR(30) NOT NULL UNIQUE,
  name                 VARCHAR(100) NOT NULL,
  home_warehouse_id    INT NULL,
  assigned_operator_id INT NULL,
  is_active            TINYINT(1) NOT NULL DEFAULT 1,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (home_warehouse_id) REFERENCES warehouses(id),
  FOREIGN KEY (assigned_operator_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE warehouse_stock (
  warehouse_id INT NOT NULL,
  product_id   INT NOT NULL,
  qty          INT NOT NULL DEFAULT 0,
  PRIMARY KEY (warehouse_id, product_id),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  CHECK (qty >= 0)
);

CREATE TABLE vehicle_stock (
  vehicle_id INT NOT NULL,
  product_id INT NOT NULL,
  qty        INT NOT NULL DEFAULT 0,
  PRIMARY KEY (vehicle_id, product_id),
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  CHECK (qty >= 0)
);

-- Every stock change (except customer sales, recorded in `sales`) is logged here.
-- from_id / to_id point to the warehouse, vehicle or machine_slot row.
CREATE TABLE stock_movements (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  qty        INT NOT NULL,
  from_type  ENUM('SUPPLIER', 'WAREHOUSE', 'VEHICLE', 'SLOT') NULL,
  from_id    INT NULL,
  to_type    ENUM('WAREHOUSE', 'VEHICLE', 'SLOT', 'DISPOSAL') NULL,
  to_id      INT NULL,
  reason     ENUM('PURCHASE', 'TRANSFER', 'RESTOCK', 'ADJUSTMENT', 'DISPOSAL') NOT NULL,
  note       VARCHAR(255),
  user_id    INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_movements_product (product_id, created_at),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CHECK (qty > 0)
);

-- ---------------------------------------------------------------------
-- Sales (one row per vend). unit_price and location_id are copied at sale
-- time so later price changes or machine moves never alter history.
-- ---------------------------------------------------------------------
CREATE TABLE sales (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  machine_id     INT NOT NULL,
  location_id    INT NULL,
  slot_id        INT NULL,
  product_id     INT NOT NULL,
  quantity       TINYINT NOT NULL DEFAULT 1,
  unit_price     INT NOT NULL,
  total_amount   INT NOT NULL,
  payment_method ENUM('CASH', 'IC_CARD', 'QR', 'CREDIT') NOT NULL DEFAULT 'CASH',
  sold_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sales_machine_time (machine_id, sold_at),
  INDEX idx_sales_product_time (product_id, sold_at),
  INDEX idx_sales_time (sold_at),
  INDEX idx_sales_location_time (location_id, sold_at),
  FOREIGN KEY (machine_id) REFERENCES machines(id),
  FOREIGN KEY (location_id) REFERENCES locations(id),
  FOREIGN KEY (slot_id) REFERENCES machine_slots(id) ON DELETE SET NULL,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- ---------------------------------------------------------------------
-- Field operations
-- ---------------------------------------------------------------------
CREATE TABLE visits (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  operator_id    INT NOT NULL,
  machine_id     INT NOT NULL,
  vehicle_id     INT NULL,
  scheduled_date DATE NOT NULL,
  status         ENUM('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  started_at     DATETIME NULL,
  completed_at   DATETIME NULL,
  notes          VARCHAR(500),
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_visits_operator_date (operator_id, scheduled_date),
  FOREIGN KEY (operator_id) REFERENCES users(id),
  FOREIGN KEY (machine_id) REFERENCES machines(id),
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id)
);

CREATE TABLE restock_tasks (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  visit_id    INT NOT NULL,
  slot_id     INT NOT NULL,
  product_id  INT NOT NULL,
  planned_qty SMALLINT NOT NULL,
  actual_qty  SMALLINT NULL,
  status      ENUM('PENDING', 'DONE', 'SKIPPED') NOT NULL DEFAULT 'PENDING',
  FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE,
  FOREIGN KEY (slot_id) REFERENCES machine_slots(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);
