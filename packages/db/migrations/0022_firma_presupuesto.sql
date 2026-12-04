ALTER TABLE "quote_decision" ADD COLUMN "signature" jsonb;--> statement-breakpoint
ALTER TABLE "quote_decision" ADD COLUMN "signature_kind" text;--> statement-breakpoint
ALTER TABLE "quote_decision" ADD COLUMN "doc_hash" text;--> statement-breakpoint
ALTER TABLE "quote_decision" ADD COLUMN "via" text;