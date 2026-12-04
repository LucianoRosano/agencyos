"use client";

import { ClientDecisionForm } from "@/components/quotes/client-decision-form";
import { decideAction } from "./actions";

export function DecisionForm({ token }: { token: string }) {
  return <ClientDecisionForm action={decideAction.bind(null, token)} />;
}
