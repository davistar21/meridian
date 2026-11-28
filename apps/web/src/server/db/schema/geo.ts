import { geometry, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const point = (name: string) => geometry(name, { type: "point", mode: "xy", srid: 4326 });

export const states = pgTable("states", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const lgas = pgTable(
  "lgas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    stateId: uuid("state_id")
      .notNull()
      .references(() => states.id),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lgas_state_id_idx").on(t.stateId)],
);

export const wards = pgTable(
  "wards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lgaId: uuid("lga_id")
      .notNull()
      .references(() => lgas.id),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    centroid: point("centroid").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("wards_lga_id_idx").on(t.lgaId),
    index("wards_centroid_gix").using("gist", t.centroid),
  ],
);

export const pollingUnits = pgTable(
  "polling_units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    location: point("location").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("polling_units_ward_id_idx").on(t.wardId),
    index("polling_units_location_gix").using("gist", t.location),
  ],
);
