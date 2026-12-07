CREATE TABLE "forecast_run" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"subject_name" text NOT NULL,
	"first_period" text NOT NULL,
	"method" text NOT NULL,
	"horizon" integer NOT NULL,
	"points" jsonb NOT NULL,
	"backtest" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"n" integer NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "forecast_run_subject_chk" CHECK ("forecast_run"."subject" in ('venture_sales', 'venture_net'))
);
--> statement-breakpoint
CREATE TABLE "import_estimate" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"venture_id" uuid,
	"quote_id" uuid,
	"input" jsonb NOT NULL,
	"result" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incident" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"description" text,
	"severity" text NOT NULL,
	"status" text DEFAULT 'abierto' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_key" text,
	"risk_id" uuid,
	"venture_id" uuid,
	"impact" text,
	"root_cause" text,
	"lessons" text,
	"timeline" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"mitigated_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "incident_severity" CHECK ("incident"."severity" in ('baja', 'media', 'alta', 'critica')),
	CONSTRAINT "incident_status" CHECK ("incident"."status" in ('abierto', 'investigando', 'mitigado', 'resuelto')),
	CONSTRAINT "incident_source" CHECK ("incident"."source" in ('manual', 'monitor'))
);
--> statement-breakpoint
CREATE TABLE "objective" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"description_md" text DEFAULT '' NOT NULL,
	"kind" text DEFAULT 'otro' NOT NULL,
	"parent_id" uuid,
	"venture_id" uuid,
	"project_id" uuid,
	"owner" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"autonomy_level" integer DEFAULT 2 NOT NULL,
	"start_on" date,
	"due_on" date,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"budget" numeric(14, 2),
	"spent" numeric(14, 2) DEFAULT '0' NOT NULL,
	"kpis" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"iterations" integer DEFAULT 0 NOT NULL,
	"replans" integer DEFAULT 0 NOT NULL,
	"paused_reason" text,
	"result_md" text,
	"last_run_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "objective_status" CHECK ("objective"."status" in ('draft', 'active', 'paused', 'done', 'cancelled', 'failed')),
	CONSTRAINT "objective_kind" CHECK ("objective"."kind" in ('crecer_ventas', 'mejorar_margen', 'reducir_costos', 'lanzar_producto', 'abrir_sucursal', 'importar', 'personal', 'otro')),
	CONSTRAINT "objective_autonomy" CHECK ("objective"."autonomy_level" between 1 and 5),
	CONSTRAINT "objective_currency" CHECK ("objective"."currency" in ('ARS', 'USD'))
);
--> statement-breakpoint
CREATE TABLE "objective_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"objective_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_type" text NOT NULL,
	"actor_name" text,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "objective_step" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"objective_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"engine" text,
	"action" text DEFAULT 'analyze' NOT NULL,
	"depends_on" integer[] DEFAULT ARRAY[]::integer[] NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"owner" text,
	"due_on" date,
	"detail_md" text,
	"result_md" text,
	"data" jsonb,
	"task_id" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "objective_step_kind" CHECK ("objective_step"."kind" in ('engine', 'simulate', 'forecast', 'risk', 'task', 'approval', 'measure')),
	CONSTRAINT "objective_step_status" CHECK ("objective_step"."status" in ('pending', 'running', 'done', 'failed', 'skipped', 'waiting_approval', 'waiting_human'))
);
--> statement-breakpoint
CREATE TABLE "purchase_order" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"number" integer NOT NULL,
	"venture_id" uuid,
	"supplier_id" uuid,
	"supplier_name" text NOT NULL,
	"quote_id" uuid,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"status" text DEFAULT 'borrador' NOT NULL,
	"expected_on" date,
	"total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"approved_at" timestamp with time zone,
	"approved_by" text,
	CONSTRAINT "purchase_order_status" CHECK ("purchase_order"."status" in ('borrador', 'aprobada', 'enviada', 'recibida_parcial', 'recibida', 'cancelada')),
	CONSTRAINT "purchase_order_currency" CHECK ("purchase_order"."currency" in ('ARS', 'USD', 'CNY', 'EUR'))
);
--> statement-breakpoint
CREATE TABLE "purchase_order_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"description" text NOT NULL,
	"qty" integer NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"received_qty" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "purchase_order_item_qty" CHECK ("purchase_order_item"."qty" > 0 and "purchase_order_item"."received_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "risk" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"description" text,
	"category" text NOT NULL,
	"probability" integer NOT NULL,
	"impact" integer NOT NULL,
	"status" text DEFAULT 'abierto' NOT NULL,
	"venture_id" uuid,
	"objective_id" uuid,
	"owner" text,
	"mitigation" text,
	"contingency" text,
	"review_on" date,
	"last_reviewed_at" timestamp with time zone,
	CONSTRAINT "risk_category" CHECK ("risk"."category" in ('financiero', 'operativo', 'legal', 'tecnologico', 'comercial', 'reputacional', 'personal')),
	CONSTRAINT "risk_status" CHECK ("risk"."status" in ('abierto', 'mitigando', 'aceptado', 'cerrado')),
	CONSTRAINT "risk_probability" CHECK ("risk"."probability" between 1 and 5),
	CONSTRAINT "risk_impact" CHECK ("risk"."impact" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "simulation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"venture_id" uuid,
	"objective_id" uuid,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"baseline" jsonb NOT NULL,
	"context" jsonb NOT NULL,
	"levers" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"notes" text,
	CONSTRAINT "simulation_currency" CHECK ("simulation"."currency" in ('ARS', 'USD'))
);
--> statement-breakpoint
CREATE TABLE "supplier_quote" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"venture_id" uuid,
	"supplier_id" uuid,
	"supplier_name" text NOT NULL,
	"product" text NOT NULL,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"min_qty" integer,
	"lead_time_days" integer,
	"payment_terms_days" integer,
	"valid_until" date,
	"origin" text DEFAULT 'manual' NOT NULL,
	"url" text,
	"notes" text,
	CONSTRAINT "supplier_quote_currency" CHECK ("supplier_quote"."currency" in ('ARS', 'USD', 'CNY', 'EUR')),
	CONSTRAINT "supplier_quote_origin" CHECK ("supplier_quote"."origin" in ('manual', 'alibaba', '1688', 'otro'))
);
--> statement-breakpoint
ALTER TABLE "agency_memory" DROP CONSTRAINT "agency_memory_scope";--> statement-breakpoint
CREATE UNIQUE INDEX "forecast_run_origin" ON "forecast_run" USING btree ("workspace_id","subject","subject_id","first_period");--> statement-breakpoint
CREATE INDEX "import_estimate_ws" ON "import_estimate" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "incident_ws" ON "incident" USING btree ("workspace_id","status","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "incident_open_key" ON "incident" USING btree ("workspace_id","source_key") WHERE "incident"."source_key" is not null and "incident"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "objective_ws" ON "objective" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "objective_parent" ON "objective" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "objective_event_obj" ON "objective_event" USING btree ("objective_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "objective_step_idx" ON "objective_step" USING btree ("objective_id","idx");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_order_number" ON "purchase_order" USING btree ("workspace_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_order_item_idx" ON "purchase_order_item" USING btree ("order_id","idx");--> statement-breakpoint
CREATE INDEX "risk_ws" ON "risk" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "simulation_ws" ON "simulation" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "supplier_quote_ws" ON "supplier_quote" USING btree ("workspace_id","product");--> statement-breakpoint
ALTER TABLE "agency_memory" ADD CONSTRAINT "agency_memory_scope" CHECK ("agency_memory"."scope" in ('personal', 'business', 'project', 'department', 'task', 'agent'));