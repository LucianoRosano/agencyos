"use client";

import dynamic from "next/dynamic";

/** La hoja de edición se carga aparte: la ficha de proyecto no la necesita para mostrarse (< 170 KB). */
export const LazyEditProjectSheet = dynamic(() => import("./edit-project-sheet").then((m) => m.EditProjectSheet));
