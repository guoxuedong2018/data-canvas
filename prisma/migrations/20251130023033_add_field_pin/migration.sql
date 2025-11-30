-- Add isPinned flag to Field table
ALTER TABLE "Field" ADD COLUMN "isPinned" BOOLEAN NOT NULL DEFAULT false;
