ALTER TABLE "CustomerCard" ADD COLUMN "statementDay" INTEGER, ADD COLUMN "paymentDueDay" INTEGER,
ADD COLUMN "statementDate" TEXT, ADD COLUMN "paymentDueDate" TEXT,
ADD COLUMN "statementDueAmount" DECIMAL(18,2), ADD COLUMN "minimumDueAmount" DECIMAL(18,2),
ADD COLUMN "reminderDays" INTEGER;
ALTER TABLE "FinancialAccount" ADD COLUMN "statementDay" INTEGER, ADD COLUMN "paymentDueDay" INTEGER,
ADD COLUMN "statementDate" TEXT, ADD COLUMN "paymentDueDate" TEXT,
ADD COLUMN "statementDueAmount" DECIMAL(18,2), ADD COLUMN "minimumDueAmount" DECIMAL(18,2),
ADD COLUMN "reminderDays" INTEGER;
