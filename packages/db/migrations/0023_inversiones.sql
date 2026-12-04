CREATE TABLE "invest_asset" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"kind" text NOT NULL,
	"symbol" text NOT NULL,
	"name" text,
	"currency" text NOT NULL,
	"broker" text,
	"price_source" text DEFAULT 'manual' NOT NULL,
	"price_key" text,
	"price_per" integer DEFAULT 1 NOT NULL,
	"last_price" numeric(28, 10),
	"last_price_at" timestamp with time zone,
	"change_pct" numeric(9, 2),
	"watch" boolean DEFAULT false NOT NULL,
	"strategy" text,
	"thesis_md" text,
	"target_price" numeric(28, 10),
	"stop_price" numeric(28, 10),
	"buy_below" numeric(28, 10),
	"review_date" date,
	"target_weight" numeric(5, 2),
	"target_alert_at" timestamp with time zone,
	"stop_alert_at" timestamp with time zone,
	"buy_alert_at" timestamp with time zone,
	CONSTRAINT "invest_asset_currency" CHECK ("invest_asset"."currency" in ('ARS', 'USD')),
	CONSTRAINT "invest_asset_price_per" CHECK ("invest_asset"."price_per" in (1, 100)),
	CONSTRAINT "invest_asset_weight" CHECK ("invest_asset"."target_weight" is null or ("invest_asset"."target_weight" >= 0 and "invest_asset"."target_weight" <= 100))
);
--> statement-breakpoint
CREATE TABLE "invest_plan" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"asset_id" uuid NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"frequency" text NOT NULL,
	"next_date" date NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_notified_on" date,
	CONSTRAINT "invest_plan_amount" CHECK ("invest_plan"."amount" > 0),
	CONSTRAINT "invest_plan_frequency" CHECK ("invest_plan"."frequency" in ('weekly', 'biweekly', 'monthly'))
);
--> statement-breakpoint
CREATE TABLE "invest_price" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"day" date NOT NULL,
	"price" numeric(28, 10) NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invest_tx" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"asset_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"date" date NOT NULL,
	"quantity" numeric(28, 10),
	"price" numeric(28, 10),
	"fee" numeric(18, 2),
	"amount" numeric(18, 2),
	"note" text,
	CONSTRAINT "invest_tx_values" CHECK (coalesce("invest_tx"."quantity", 0) >= 0 and coalesce("invest_tx"."price", 0) >= 0 and coalesce("invest_tx"."fee", 0) >= 0 and coalesce("invest_tx"."amount", 0) >= 0)
);
--> statement-breakpoint
CREATE INDEX "invest_asset_ws" ON "invest_asset" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "invest_plan_ws" ON "invest_plan" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invest_price_asset_day" ON "invest_price" USING btree ("asset_id","day");--> statement-breakpoint
CREATE INDEX "invest_tx_asset" ON "invest_tx" USING btree ("asset_id","date");