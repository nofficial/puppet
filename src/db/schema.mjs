import { pgTable, serial, varchar, text, integer, timestamp, pgEnum, uniqueIndex, index, boolean } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const providerEnum = pgEnum('provider', ['luluvid', 'streama2z', 'unknown']);
export const videoPartStatusEnum = pgEnum('video_part_status', ['pending', 'in_progress', 'completed', 'failed']);

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 256 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  uq_categories_title: uniqueIndex('uq_categories_title').on(t.title),
}));

export const reactionEnum = pgEnum('reaction', ['like', 'dislike']);

export const videoReactions = pgTable('video_reactions', {
  id: serial('id').primaryKey(),
  videoPartId: integer('video_part_id').notNull().references(() => videoParts.id, { onDelete: 'cascade' }),
  clientId: varchar('client_id', { length: 128 }).notNull(),
  reaction: reactionEnum('reaction').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  uq_reaction_per_client: uniqueIndex('uq_video_reactions_part_client').on(t.videoPartId, t.clientId),
  idx_reaction_part: index('idx_video_reactions_part').on(t.videoPartId),
}));

export const subcategories = pgTable('subcategories', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 256 }).notNull(),
  externalUrl: text('external_url').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  uq_subcategories_external_url: uniqueIndex('uq_subcategories_external_url').on(t.externalUrl),
}));

export const videoPages = pgTable('video_pages', {
  id: serial('id').primaryKey(),
  subcategoryId: integer('subcategory_id').notNull().references(() => subcategories.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 512 }).notNull(),
  externalUrl: text('external_url').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  isExtracted: boolean('is_extracted').notNull().default(false),
  viewed: boolean('viewed').notNull().default(false),
  pageNumber: integer('page_number').notNull().default(1),
}, (t) => ({
  uq_video_pages_external_url: uniqueIndex('uq_video_pages_external_url').on(t.externalUrl),
  idx_video_pages_deleted_at: index('idx_video_pages_deleted_at').on(t.deletedAt),
  idx_video_pages_is_extracted: index('idx_video_pages_is_extracted').on(t.isExtracted),
  idx_video_pages_viewed: index('idx_video_pages_viewed').on(t.viewed),
  idx_video_pages_page_number: index('idx_video_pages_page_number').on(t.pageNumber),
}));

export const videoParts = pgTable('video_parts', {
  id: serial('id').primaryKey(),
  videoPageId: integer('video_page_id').notNull().references(() => videoPages.id, { onDelete: 'cascade' }),
  provider: providerEnum('provider').notNull().default('unknown'),
  url: text('url').notNull(),
  status: videoPartStatusEnum('status').notNull().default('pending'),
  errorMessage: text('error_message'),
  downloadedPath: text('downloaded_path'),
  downloadedAt: timestamp('downloaded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  uq_page_url: uniqueIndex('uq_video_parts_page_url').on(t.videoPageId, t.url),
  idx_video_parts_status: index('idx_video_parts_status').on(t.status),
  idx_video_parts_created_at: index('idx_video_parts_created_at').on(t.createdAt),
}));

// Optional relations (for type-safety in TS; harmless in JS)
export const categoriesRelations = relations(categories, ({ many }) => ({
  subcategories: many(subcategories),
}));

export const subcategoriesRelations = relations(subcategories, ({ one, many }) => ({
  category: one(categories, { fields: [subcategories.categoryId], references: [categories.id] }),
  videoPages: many(videoPages),
}));

export const videoPagesRelations = relations(videoPages, ({ one, many }) => ({
  subcategory: one(subcategories, { fields: [videoPages.subcategoryId], references: [subcategories.id] }),
  videoParts: many(videoParts),
}));
