-- CreateEnum
CREATE TYPE "BookOrderKind" AS ENUM ('INITIAL', 'RESTOCK');

-- CreateEnum
CREATE TYPE "BookOrderStatus" AS ENUM ('ORDERED', 'IN_PRODUCTION', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BookMovementKind" AS ENUM ('RECEIVED', 'RESTOCKED', 'ISSUED', 'CARRIED_FORWARD');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "vendorId" TEXT;

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "dedupeKey" TEXT,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_outbox" (
    "id" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "grade" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "unitPrice" INTEGER,
    "coverUrl" TEXT,
    "handoutUrl" TEXT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "books_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "book_orders" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "kind" "BookOrderKind" NOT NULL DEFAULT 'INITIAL',
    "status" "BookOrderStatus" NOT NULL DEFAULT 'ORDERED',
    "requestedById" TEXT NOT NULL,
    "teacherId" TEXT,
    "note" TEXT,
    "expectedDate" DATE,
    "confirmedAt" TIMESTAMPTZ(3),
    "deliveredOn" DATE,
    "deliveredAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "book_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "book_order_lines" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "book_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "book_movements" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "kind" "BookMovementKind" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "occurredOn" DATE NOT NULL,
    "orderId" TEXT,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settlementId" TEXT,

    CONSTRAINT "book_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "book_settlements" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "settledById" TEXT NOT NULL,
    "settledAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "carried" INTEGER NOT NULL,
    "received" INTEGER NOT NULL,
    "restocked" INTEGER NOT NULL,
    "issued" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,

    CONSTRAINT "book_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "notifications"("dedupeKey");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "email_outbox_status_createdAt_idx" ON "email_outbox"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_name_key" ON "vendors"("name");

-- CreateIndex
CREATE INDEX "books_term_idx" ON "books"("term");

-- CreateIndex
CREATE UNIQUE INDEX "books_teamId_term_grade_title_key" ON "books"("teamId", "term", "grade", "title");

-- CreateIndex
CREATE INDEX "book_orders_branchId_createdAt_idx" ON "book_orders"("branchId", "createdAt");

-- CreateIndex
CREATE INDEX "book_orders_vendorId_status_idx" ON "book_orders"("vendorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "book_order_lines_orderId_bookId_key" ON "book_order_lines"("orderId", "bookId");

-- CreateIndex
CREATE INDEX "book_movements_branchId_bookId_settlementId_idx" ON "book_movements"("branchId", "bookId", "settlementId");

-- CreateIndex
CREATE INDEX "book_settlements_branchId_bookId_idx" ON "book_settlements"("branchId", "bookId");

-- CreateIndex
CREATE INDEX "users_vendorId_idx" ON "users"("vendorId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books" ADD CONSTRAINT "books_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books" ADD CONSTRAINT "books_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_orders" ADD CONSTRAINT "book_orders_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_orders" ADD CONSTRAINT "book_orders_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_orders" ADD CONSTRAINT "book_orders_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_orders" ADD CONSTRAINT "book_orders_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teachers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_order_lines" ADD CONSTRAINT "book_order_lines_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "book_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_order_lines" ADD CONSTRAINT "book_order_lines_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_movements" ADD CONSTRAINT "book_movements_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_movements" ADD CONSTRAINT "book_movements_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_movements" ADD CONSTRAINT "book_movements_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "book_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_movements" ADD CONSTRAINT "book_movements_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_movements" ADD CONSTRAINT "book_movements_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "book_settlements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_settlements" ADD CONSTRAINT "book_settlements_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_settlements" ADD CONSTRAINT "book_settlements_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_settlements" ADD CONSTRAINT "book_settlements_settledById_fkey" FOREIGN KEY ("settledById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
