CREATE TABLE "health_checkup" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"kind" text DEFAULT 'appointment' NOT NULL,
	"who" text,
	"due_on" date,
	"at" time,
	"every_months" integer,
	"done_on" date,
	"note_enc" "bytea",
	CONSTRAINT "health_checkup_kind" CHECK ("health_checkup"."kind" in ('appointment','checkup','test','vaccine')),
	CONSTRAINT "health_checkup_every" CHECK ("health_checkup"."every_months" is null or "health_checkup"."every_months" between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "health_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"value" numeric(10, 2),
	"minutes" integer,
	"quality" integer,
	"label" text,
	"note_enc" "bytea",
	"source" text DEFAULT 'manual' NOT NULL,
	"external_id" text,
	CONSTRAINT "health_log_kind" CHECK ("health_log"."kind" in ('sleep','steps','workout','water','weight','meal')),
	CONSTRAINT "health_log_source" CHECK ("health_log"."source" in ('manual','csv')),
	CONSTRAINT "health_log_quality" CHECK ("health_log"."quality" is null or "health_log"."quality" between 1 and 5),
	CONSTRAINT "health_log_value" CHECK ("health_log"."value" is null or "health_log"."value" >= 0),
	CONSTRAINT "health_log_minutes" CHECK ("health_log"."minutes" is null or "health_log"."minutes" between 0 and 1440)
);
--> statement-breakpoint
CREATE TABLE "health_target" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"kind" text NOT NULL,
	"value" numeric(10, 2) NOT NULL,
	CONSTRAINT "health_target_kind_chk" CHECK ("health_target"."kind" in ('sleep','steps','workouts','water')),
	CONSTRAINT "health_target_value" CHECK ("health_target"."value" > 0)
);
--> statement-breakpoint
CREATE INDEX "health_checkup_ws" ON "health_checkup" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "health_log_ws_day" ON "health_log" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "health_log_external" ON "health_log" USING btree ("workspace_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "health_target_kind" ON "health_target" USING btree ("workspace_id","kind");