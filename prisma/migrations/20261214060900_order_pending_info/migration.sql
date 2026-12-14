/* Fase 6 — RN-O01: estado PENDING_INFO de la máquina de estados de pedidos */
ALTER TYPE "OrderStatus" ADD VALUE 'PENDING_INFO' AFTER 'UNDER_REVIEW';
