"use client";

import dynamic from "next/dynamic";

/** Registro de horas cargado aparte: la ficha de proyecto no lo necesita para mostrarse (< 170 KB de JS inicial). */
export const LazyRegisterTimeButton = dynamic(() => import("./time-ui").then((m) => m.RegisterTimeButton));
export const LazyTimeEntryList = dynamic(() => import("./time-ui").then((m) => m.TimeEntryList));
