import { z } from "zod";
import { APP_LOCALES } from "./app-locale";

export const AppLocaleSchema = z.enum(APP_LOCALES);
