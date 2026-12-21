import { redirect } from "next/navigation";
import { getMembership, getSession } from "@/lib/session";
import { EnrollTwoFactor } from "./enroll";

export const metadata = { title: "Activar 2FA" };

export default async function TwoFactorPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.user.twoFactorEnabled) redirect("/hoy");
  // El dueño que recién instala sigue a la bienvenida (datos del negocio y secciones); el resto del equipo, a Hoy.
  const m = await getMembership(s.user.id);
  const next = m?.m.role === "owner" && !m.w.settings?.onboardedAt ? "/bienvenida" : "/hoy";
  return <EnrollTwoFactor next={next} />;
}
