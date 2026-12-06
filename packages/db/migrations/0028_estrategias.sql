CREATE TABLE "strategy" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"symbol" text NOT NULL,
	"unit" text DEFAULT 'USD' NOT NULL,
	"cost_pct" numeric(6, 3) DEFAULT '0.5' NOT NULL,
	"rules" jsonb NOT NULL,
	"origin" text DEFAULT 'manual' NOT NULL,
	"notes_md" text,
	"following" boolean DEFAULT false NOT NULL,
	"snapshot" jsonb,
	"tested_at" timestamp with time zone,
	"last_signal" jsonb,
	"last_signal_day" date,
	"follow_since" date,
	CONSTRAINT "strategy_unit" CHECK ("strategy"."unit" in ('USD', 'ARS')),
	CONSTRAINT "strategy_origin" CHECK ("strategy"."origin" in ('busqueda', 'plantilla', 'manual'))
);
--> statement-breakpoint
CREATE TABLE "strategy_search" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"symbol" text NOT NULL,
	"unit" text DEFAULT 'USD' NOT NULL,
	"options" jsonb NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"evaluated" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"from_day" date,
	"to_day" date,
	"split_day" date
);
--> statement-breakpoint
CREATE TABLE "strategy_signal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"strategy_id" uuid NOT NULL,
	"day" date NOT NULL,
	"action" text NOT NULL,
	"price" numeric(20, 6) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategy_signal_action" CHECK ("strategy_signal"."action" in ('comprar', 'vender'))
);
--> statement-breakpoint
CREATE INDEX "strategy_ws" ON "strategy" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "strategy_search_ws" ON "strategy_search" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_signal_day" ON "strategy_signal" USING btree ("strategy_id","day");--> statement-breakpoint
CREATE INDEX "strategy_signal_ws" ON "strategy_signal" USING btree ("workspace_id");