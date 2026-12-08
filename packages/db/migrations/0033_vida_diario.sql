CREATE TABLE "journal_entry" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"day" date NOT NULL,
	"kind" text DEFAULT 'free' NOT NULL,
	"prompt" text,
	"body_enc" "bytea" NOT NULL,
	"mood" integer,
	"energy" integer,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "journal_entry_kind" CHECK ("journal_entry"."kind" in ('free','reflection','gratitude','lesson')),
	CONSTRAINT "journal_entry_mood" CHECK ("journal_entry"."mood" is null or "journal_entry"."mood" between 1 and 5),
	CONSTRAINT "journal_entry_energy" CHECK ("journal_entry"."energy" is null or "journal_entry"."energy" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "life_decision" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"area" text,
	"status" text DEFAULT 'open' NOT NULL,
	"details_enc" "bytea" NOT NULL,
	"chosen" text,
	"confidence" integer,
	"decided_on" date,
	"review_on" date,
	"outcome_rating" integer,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "life_decision_area" CHECK ("life_decision"."area" is null or "life_decision"."area" in ('health','mind','money','work','relationships','learning','home','fun')),
	CONSTRAINT "life_decision_status" CHECK ("life_decision"."status" in ('open','decided','reviewed')),
	CONSTRAINT "life_decision_confidence" CHECK ("life_decision"."confidence" is null or "life_decision"."confidence" between 1 and 5),
	CONSTRAINT "life_decision_outcome" CHECK ("life_decision"."outcome_rating" is null or "life_decision"."outcome_rating" between 1 and 5)
);
--> statement-breakpoint
CREATE INDEX "journal_entry_ws_day" ON "journal_entry" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE INDEX "life_decision_ws" ON "life_decision" USING btree ("workspace_id","status");