-- CreateEnum
CREATE TYPE "message_permission" AS ENUM ('everyone', 'nobody');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "message_permission" "message_permission" NOT NULL DEFAULT 'everyone',
ADD COLUMN     "phone" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

