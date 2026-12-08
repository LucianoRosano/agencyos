CREATE TABLE "learn_skill" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"why" text,
	"level" integer DEFAULT 0 NOT NULL,
	"target" integer DEFAULT 3 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"goal_id" uuid,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"resources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_practiced_on" date,
	CONSTRAINT "learn_skill_status" CHECK ("learn_skill"."status" in ('active','paused','done')),
	CONSTRAINT "learn_skill_level" CHECK ("learn_skill"."level" between 0 and 5 and "learn_skill"."target" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "mock_exam" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"course_id" uuid,
	"skill_id" uuid,
	"title" text NOT NULL,
	"card_ids" jsonb NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"minutes" integer,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"score" integer,
	"finished_at" timestamp with time zone,
	CONSTRAINT "mock_exam_owner_one" CHECK (("mock_exam"."course_id" is not null) <> ("mock_exam"."skill_id" is not null)),
	CONSTRAINT "mock_exam_status" CHECK ("mock_exam"."status" in ('in_progress','done'))
);
--> statement-breakpoint
CREATE TABLE "study_card" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"course_id" uuid,
	"skill_id" uuid,
	"unit_id" uuid,
	"kind" text DEFAULT 'card' NOT NULL,
	"front" text NOT NULL,
	"back" text NOT NULL,
	"ease" numeric(4, 2) DEFAULT '2.50' NOT NULL,
	"interval_days" integer DEFAULT 0 NOT NULL,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"due_on" date NOT NULL,
	"last_reviewed_on" date,
	"suspended" boolean DEFAULT false NOT NULL,
	CONSTRAINT "study_card_owner_one" CHECK (("study_card"."course_id" is not null) <> ("study_card"."skill_id" is not null)),
	CONSTRAINT "study_card_kind" CHECK ("study_card"."kind" in ('card','exercise'))
);
--> statement-breakpoint
CREATE TABLE "study_mistake" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"course_id" uuid,
	"skill_id" uuid,
	"unit_id" uuid,
	"card_id" uuid,
	"what" text NOT NULL,
	"cause" text DEFAULT 'concepto' NOT NULL,
	"fix" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"occurred_on" date NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "study_mistake_owner_one" CHECK (("study_mistake"."course_id" is not null) <> ("study_mistake"."skill_id" is not null)),
	CONSTRAINT "study_mistake_cause" CHECK ("study_mistake"."cause" in ('concepto','memoria','calculo','consigna','distraccion','tiempo','otro')),
	CONSTRAINT "study_mistake_source" CHECK ("study_mistake"."source" in ('manual','exam','review'))
);
--> statement-breakpoint
CREATE TABLE "study_review" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"grade" text NOT NULL,
	"correct" boolean NOT NULL,
	"source" text DEFAULT 'review' NOT NULL,
	"day" date NOT NULL,
	"before" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_review_grade" CHECK ("study_review"."grade" in ('again','hard','good','easy')),
	CONSTRAINT "study_review_source" CHECK ("study_review"."source" in ('review','exam'))
);
--> statement-breakpoint
CREATE TABLE "study_unit" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"course_id" uuid,
	"skill_id" uuid,
	"title" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "study_unit_owner_one" CHECK (("study_unit"."course_id" is not null) <> ("study_unit"."skill_id" is not null)),
	CONSTRAINT "study_unit_status" CHECK ("study_unit"."status" in ('pending','studying','done'))
);
--> statement-breakpoint
CREATE INDEX "learn_skill_ws" ON "learn_skill" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "mock_exam_owner" ON "mock_exam" USING btree ("workspace_id","course_id","skill_id");--> statement-breakpoint
CREATE INDEX "study_card_due" ON "study_card" USING btree ("workspace_id","due_on");--> statement-breakpoint
CREATE INDEX "study_card_owner" ON "study_card" USING btree ("course_id","skill_id");--> statement-breakpoint
CREATE INDEX "study_mistake_owner" ON "study_mistake" USING btree ("workspace_id","course_id","skill_id");--> statement-breakpoint
CREATE INDEX "study_review_card" ON "study_review" USING btree ("card_id","day");--> statement-breakpoint
CREATE INDEX "study_review_ws_day" ON "study_review" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE INDEX "study_unit_owner" ON "study_unit" USING btree ("workspace_id","course_id","skill_id");