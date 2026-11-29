-- Feita com `prisma migrate diff`, sem o DROP/CREATE de "Reservation_courtId_startsAt_key"
-- que o diff traz: aquele índice único parcial (RN01) fica como está (Issue #27).

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'APPROVED';

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "simulatedPaidAt" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN     "cancelCodePending" TEXT;

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_providerEventId_key" ON "PaymentEvent"("providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_cancelCodeHash_key" ON "Purchase"("cancelCodeHash");

-- AddForeignKey
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
