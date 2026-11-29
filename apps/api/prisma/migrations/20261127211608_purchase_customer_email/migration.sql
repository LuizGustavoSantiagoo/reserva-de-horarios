-- RenameColumn: renomeia em vez de DROP + ADD para não perder o dado do banco de dev.
ALTER TABLE "Purchase" RENAME COLUMN "customerName" TO "customerEmail";
