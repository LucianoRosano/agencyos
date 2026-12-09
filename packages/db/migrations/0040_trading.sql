CREATE TABLE "trading_account" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"kind" text DEFAULT 'paper' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"initial_capital" numeric(14, 2) NOT NULL,
	"costs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "trading_account_kind" CHECK ("trading_account"."kind" in ('paper','replay'))
);
--> statement-breakpoint
CREATE TABLE "trading_alert" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"instrument" text NOT NULL,
	"tf" text DEFAULT '1h' NOT NULL,
	"kind" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"cooldown_min" integer DEFAULT 240 NOT NULL,
	"last_triggered_at" timestamp with time zone,
	"last_checked_at" timestamp with time zone,
	"last_state" boolean
);
--> statement-breakpoint
CREATE TABLE "trading_alert_hit" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"alert_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"bar_ts" timestamp with time zone,
	"value" double precision,
	"message" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_analysis" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"kind" text NOT NULL,
	"instrument" text,
	"tf" text,
	"content" jsonb NOT NULL,
	"data_as_of" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "trading_backtest" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"strategy_id" uuid,
	"version" integer,
	"series_id" uuid NOT NULL,
	"instrument" text NOT NULL,
	"tf" text NOT NULL,
	"from_ts" timestamp with time zone NOT NULL,
	"to_ts" timestamp with time zone NOT NULL,
	"spec" jsonb NOT NULL,
	"exec" jsonb NOT NULL,
	"metrics" jsonb NOT NULL,
	"trades" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"equity" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"validation" jsonb,
	"assumptions" text NOT NULL,
	"bar_count" integer NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_bar" (
	"series_id" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"o" double precision NOT NULL,
	"h" double precision NOT NULL,
	"l" double precision NOT NULL,
	"c" double precision NOT NULL,
	"v" double precision,
	"bv" double precision,
	CONSTRAINT "trading_bar_series_id_ts_pk" PRIMARY KEY("series_id","ts")
);
--> statement-breakpoint
CREATE TABLE "trading_competition" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"series_id" uuid NOT NULL,
	"instrument" text NOT NULL,
	"tf" text NOT NULL,
	"from_ts" timestamp with time zone NOT NULL,
	"to_ts" timestamp with time zone NOT NULL,
	"exec" jsonb NOT NULL,
	"weights" jsonb NOT NULL,
	"entries" jsonb NOT NULL,
	"results" jsonb NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_cot" (
	"code" text NOT NULL,
	"report_date" date NOT NULL,
	"market" text NOT NULL,
	"open_interest" double precision,
	"comm_long" double precision,
	"comm_short" double precision,
	"noncomm_long" double precision,
	"noncomm_short" double precision,
	"nonrept_long" double precision,
	"nonrept_short" double precision,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trading_cot_code_report_date_pk" PRIMARY KEY("code","report_date")
);
--> statement-breakpoint
CREATE TABLE "trading_drawing" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"instrument" text NOT NULL,
	"tf" text,
	"kind" text NOT NULL,
	"points" jsonb NOT NULL,
	"style" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"group_name" text DEFAULT 'General' NOT NULL,
	"label" text,
	"hidden" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_indicator_template" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"indicators" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_layout" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"config" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_macro" (
	"series_code" text NOT NULL,
	"day" date NOT NULL,
	"value" double precision NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trading_macro_series_code_day_pk" PRIMARY KEY("series_code","day")
);
--> statement-breakpoint
CREATE TABLE "trading_news" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"guid" text NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"published_at" timestamp with time zone,
	"category" text DEFAULT 'otros' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_order" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"client_order_id" text NOT NULL,
	"instrument" text NOT NULL,
	"side" text NOT NULL,
	"type" text NOT NULL,
	"qty" double precision NOT NULL,
	"price" double precision,
	"stop" double precision,
	"target" double precision,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"reject_reason" text,
	"filled_price" double precision,
	"filled_at" timestamp with time zone,
	"trade_id" uuid,
	"replay_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trading_order_side" CHECK ("trading_order"."side" in ('long','short')),
	CONSTRAINT "trading_order_type" CHECK ("trading_order"."type" in ('market','limit','stop')),
	CONSTRAINT "trading_order_status" CHECK ("trading_order"."status" in ('pendiente','ejecutada','cancelada','rechazada'))
);
--> statement-breakpoint
CREATE TABLE "trading_replay" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"series_id" uuid NOT NULL,
	"instrument" text NOT NULL,
	"tf" text NOT NULL,
	"start_ts" timestamp with time zone NOT NULL,
	"cursor_ts" timestamp with time zone NOT NULL,
	"end_ts" timestamp with time zone NOT NULL,
	"account_id" uuid NOT NULL,
	"challenge" text,
	"status" text DEFAULT 'en_curso' NOT NULL,
	"allow_back" boolean DEFAULT false NOT NULL,
	"result" jsonb
);
--> statement-breakpoint
CREATE TABLE "trading_risk" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"rules" jsonb NOT NULL,
	"kill_switch" boolean DEFAULT false NOT NULL,
	"mode" text DEFAULT 'paper' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "trading_series" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid,
	"key" text NOT NULL,
	"provider" text NOT NULL,
	"symbol" text NOT NULL,
	"tf" text NOT NULL,
	"kind" text NOT NULL,
	"price_type" text NOT NULL,
	"label" text NOT NULL,
	"contract" text,
	"delay" text,
	"bar_count" integer DEFAULT 0 NOT NULL,
	"first_ts" timestamp with time zone,
	"last_ts" timestamp with time zone,
	"fetched_at" timestamp with time zone,
	"last_error" text,
	"quality" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "trading_series_provider" CHECK ("trading_series"."provider" in ('binance','frankfurter','fred','csv')),
	CONSTRAINT "trading_series_price" CHECK ("trading_series"."price_type" in ('last','mid','reference','settlement','close'))
);
--> statement-breakpoint
CREATE TABLE "trading_strategy" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"description" text,
	"category" text DEFAULT 'propia' NOT NULL,
	"instrument" text NOT NULL,
	"tf" text NOT NULL,
	"status" text DEFAULT 'borrador' NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"template_key" text,
	CONSTRAINT "trading_strategy_status" CHECK ("trading_strategy"."status" in ('borrador','en_prueba','validada','descartada'))
);
--> statement-breakpoint
CREATE TABLE "trading_strategy_version" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"strategy_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"spec" jsonb NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_trade" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"account_id" uuid,
	"replay_id" uuid,
	"source" text NOT NULL,
	"instrument" text NOT NULL,
	"market" text NOT NULL,
	"side" text NOT NULL,
	"tf" text,
	"strategy_id" uuid,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"entry" double precision NOT NULL,
	"exit" double precision,
	"stop" double precision,
	"target" double precision,
	"qty" double precision NOT NULL,
	"point_value" double precision DEFAULT 1 NOT NULL,
	"risk_amount" numeric(14, 2),
	"pnl" numeric(14, 2),
	"fees" numeric(14, 2) DEFAULT '0' NOT NULL,
	"r" double precision,
	"mae" double precision,
	"mfe" double precision,
	"status" text DEFAULT 'abierta' NOT NULL,
	"exit_kind" text,
	"entry_reason" text,
	"exit_reason" text,
	"emotion" text,
	"confidence" integer,
	"plan_followed" boolean,
	"mistakes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"snapshot" jsonb,
	CONSTRAINT "trading_trade_source" CHECK ("trading_trade"."source" in ('paper','replay','manual')),
	CONSTRAINT "trading_trade_side" CHECK ("trading_trade"."side" in ('long','short')),
	CONSTRAINT "trading_trade_status" CHECK ("trading_trade"."status" in ('abierta','cerrada')),
	CONSTRAINT "trading_trade_conf" CHECK ("trading_trade"."confidence" is null or "trading_trade"."confidence" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "trading_watch_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"watchlist_id" uuid NOT NULL,
	"instrument" text NOT NULL,
	"note" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_watchlist" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "trading_account_ws" ON "trading_account" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "trading_alert_ws" ON "trading_alert" USING btree ("workspace_id","active");--> statement-breakpoint
CREATE INDEX "trading_alert_hit_ws" ON "trading_alert_hit" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE INDEX "trading_analysis_ws" ON "trading_analysis" USING btree ("workspace_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "trading_backtest_ws" ON "trading_backtest" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "trading_backtest_strategy" ON "trading_backtest" USING btree ("strategy_id");--> statement-breakpoint
CREATE INDEX "trading_competition_ws" ON "trading_competition" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "trading_drawing_inst" ON "trading_drawing" USING btree ("workspace_id","instrument");--> statement-breakpoint
CREATE INDEX "trading_ind_tpl_ws" ON "trading_indicator_template" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "trading_layout_ws" ON "trading_layout" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trading_news_guid" ON "trading_news" USING btree ("source","guid");--> statement-breakpoint
CREATE INDEX "trading_news_pub" ON "trading_news" USING btree ("published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "trading_order_client" ON "trading_order" USING btree ("workspace_id","client_order_id");--> statement-breakpoint
CREATE INDEX "trading_order_acc" ON "trading_order" USING btree ("account_id","status");--> statement-breakpoint
CREATE INDEX "trading_replay_ws" ON "trading_replay" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "trading_series_key" ON "trading_series" USING btree ("key");--> statement-breakpoint
CREATE INDEX "trading_series_ws" ON "trading_series" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "trading_strategy_ws" ON "trading_strategy" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trading_strategy_version_uq" ON "trading_strategy_version" USING btree ("strategy_id","version");--> statement-breakpoint
CREATE INDEX "trading_trade_ws" ON "trading_trade" USING btree ("workspace_id","opened_at");--> statement-breakpoint
CREATE INDEX "trading_trade_acc" ON "trading_trade" USING btree ("account_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "trading_watch_item_uq" ON "trading_watch_item" USING btree ("watchlist_id","instrument");--> statement-breakpoint
CREATE INDEX "trading_watch_item_ws" ON "trading_watch_item" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "trading_watchlist_ws" ON "trading_watchlist" USING btree ("workspace_id");