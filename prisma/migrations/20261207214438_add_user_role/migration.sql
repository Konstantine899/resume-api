-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'USER';

-- CreateIndex
CREATE INDEX "SiteSettings_updatedAt_idx" ON "SiteSettings"("updatedAt");
