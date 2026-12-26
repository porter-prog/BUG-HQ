import { integer, jsonb, pgTable, serial, timestamp } from "drizzle-orm/pg-core";
import type { DevState, Pack } from "../core/types";

/** Состояние главного разработчика (одна строка id=1) */
export const devState = pgTable("dev_state", {
  id: integer("id").primaryKey(),
  data: jsonb("data").$type<{ state: DevState; exported: DevState; previous?: DevState }>().notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Журнал всех действий разработчика — только добавление, для восстановления */
export const devHistory = pgTable("dev_history", {
  id: serial("id").primaryKey(),
  entry: jsonb("entry").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Импортированные пакеты агентов — только добавление */
export const importedPacks = pgTable("imported_packs", {
  id: serial("id").primaryKey(),
  payload: jsonb("payload").$type<Pack>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
