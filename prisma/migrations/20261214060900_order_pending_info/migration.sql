/* Fase 6 — RN-O01: estado PENDING_INFO de la máquina de estados de pedidos */
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'PENDING_INFO' AFTER 'UNDER_REVIEW';
