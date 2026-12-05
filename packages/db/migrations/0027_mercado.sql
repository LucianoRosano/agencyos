CREATE TABLE "market_bar" (
	"symbol" text NOT NULL,
	"day" date NOT NULL,
	"close" numeric(20, 6) NOT NULL,
	"volume" numeric(22, 2),
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_bar_symbol_day_pk" PRIMARY KEY("symbol","day")
);
--> statement-breakpoint
CREATE TABLE "market_signal" (
	"symbol" text NOT NULL,
	"day" date NOT NULL,
	"score" numeric(5, 1),
	"level" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_signal_symbol_day_pk" PRIMARY KEY("symbol","day")
);
