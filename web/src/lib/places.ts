import type { Disease } from "./types";

export const DISEASES: Disease[] = ["dengue", "covid", "mpox", "influenza", "rsv", "chikungunya", "zika"];

/** Codes of municipalities have six digits, and those of health regions five. */
export const isPlace = (level: string, id: string) =>
  (level === "municipality" && /^43\d{4}$/.test(id)) || (level === "region" && /^430\d\d$/.test(id));
