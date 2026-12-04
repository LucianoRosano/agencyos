"use client";

import { Button } from "@agencyos/ui";
import { MessageSquareText } from "lucide-react";
import { type ComponentType, useEffect, useState } from "react";

type Props = { clientId: string; clientName: string; openWith?: "pago"; initialOpen?: boolean };
const load = () => import("./quick-replies").then((m) => m.SendReplySheet as ComponentType<Props>);

/** «Respuesta rápida» en la ficha del cliente: la hoja se descarga al primer toque (presupuesto de JS < 170 KB). */
export function SendReplyButton(props: Omit<Props, "initialOpen">) {
  const [Sheet, setSheet] = useState<ComponentType<Props> | null>(null);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (props.openWith) void load().then((c) => setSheet(() => c));
  }, [props.openWith]);

  if (Sheet) return <Sheet {...props} initialOpen={opened} />;
  return (
    <Button
      variant="secondary"
      onClick={() => {
        setOpened(true);
        void load().then((c) => setSheet(() => c));
      }}
    >
      <MessageSquareText className="size-4" /> Respuesta rápida
    </Button>
  );
}
