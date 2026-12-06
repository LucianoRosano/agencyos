CREATE TABLE "backup_copy" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"storage_key" text,
	"bytes" integer,
	"sha256" text,
	"tables" integer,
	"rows" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "backup_copy_kind" CHECK ("backup_copy"."kind" in ('auto', 'manual')),
	CONSTRAINT "backup_copy_status" CHECK ("backup_copy"."status" in ('ok', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "invest_snapshot" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"day" date NOT NULL,
	"value_usd" numeric(18, 2) NOT NULL,
	"cost_usd" numeric(18, 2) NOT NULL,
	"fx_rate" numeric(14, 4),
	"positions" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "setup" text;--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "planned_stop" numeric(28, 10);--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "planned_target" numeric(28, 10);--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "emotion" text;--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "mistakes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "discipline" integer;--> statement-breakpoint
ALTER TABLE "invest_tx" ADD COLUMN "lesson" text;--> statement-breakpoint
CREATE INDEX "backup_copy_ws" ON "backup_copy" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "invest_snapshot_ws_day" ON "invest_snapshot" USING btree ("workspace_id","day");--> statement-breakpoint
ALTER TABLE "invest_tx" ADD CONSTRAINT "invest_tx_discipline" CHECK ("invest_tx"."discipline" is null or ("invest_tx"."discipline" between 1 and 5));