CREATE TABLE "econ_series" (
	"series" text NOT NULL,
	"day" date NOT NULL,
	"value" numeric(18, 6) NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "econ_series_series_day_pk" PRIMARY KEY("series","day")
);
--> statement-breakpoint
CREATE TABLE "fx_alert" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"user_id" text NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"threshold" numeric(14, 4) NOT NULL,
	"note" text,
	"last_fired_day" date,
	"last_fired_at" timestamp with time zone,
	CONSTRAINT "fx_alert_kind" CHECK ("fx_alert"."kind" in ('above','below','move','gap')),
	CONSTRAINT "fx_alert_threshold_pos" CHECK ("fx_alert"."threshold" > 0)
);
--> statement-breakpoint
CREATE INDEX "fx_alert_ws" ON "fx_alert" USING btree ("workspace_id");