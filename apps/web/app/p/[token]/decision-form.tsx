"use client";

import { ClientDecisionForm } from "@/components/quotes/client-decision-form";
import { decideAction } from "./actions";

export function DecisionForm({ token, contact }: { token: string; contact?: string }) {
  return <ClientDecisionForm action={decideAction.bind(null, token)} contact={contact} />;
}
