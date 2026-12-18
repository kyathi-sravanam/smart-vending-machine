-- utf8mb4 stores every Unicode character, including Japanese text and emoji.
CREATE DATABASE IF NOT EXISTS vending_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE vending_db;

-- Tables are added in Phase 1.
