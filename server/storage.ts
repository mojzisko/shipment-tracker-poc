import {
  type User, type InsertUser, users,
  shipmentEdits, type ShipmentEdit, type InsertShipmentEdit,
  invoiceCosts, type InvoiceCost, type InsertInvoiceCost,
  invoiceAdditionalCharges, type InvoiceAdditionalCharge, type InsertInvoiceAdditionalCharge,
  billingSettings, type BillingSettings, type InsertBillingSettings,
  billingOverrides, type BillingOverride, type InsertBillingOverride,
  generatedInvoices, type GeneratedInvoice, type InsertGeneratedInvoice,
  quotes, type Quote, type InsertQuote,
  shipmentComments, type ShipmentComment, type InsertShipmentComment,
  shipmentTasks, type ShipmentTask, type InsertShipmentTask,
  shipmentAttachments, type ShipmentAttachment, type InsertShipmentAttachment,
  appUsers, type AppUser, type InsertAppUser,
  automationLog, type AutomationLog, type InsertAutomationLog,
} from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, asc, and } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

export const rawDb = sqlite; // raw better-sqlite3 handle for direct SQL
export const db = drizzle(sqlite);

// ─── Bootstrap: create all tables if they don't exist ──────────────────
// A fresh clone has no data.db at all. We create everything from scratch using
// IF NOT EXISTS so the same boot sequence is safe on an existing populated DB.
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipment_edits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    job_key TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invoice_costs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    category TEXT NOT NULL,
    est_amount TEXT NOT NULL DEFAULT '',
    est_currency TEXT NOT NULL DEFAULT 'CZK',
    real_amount TEXT NOT NULL DEFAULT '',
    real_currency TEXT NOT NULL DEFAULT 'CZK',
    invoice_number TEXT NOT NULL DEFAULT '',
    vendor TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS invoice_additional_charges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    invoice_number TEXT NOT NULL DEFAULT '',
    vendor TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    est_amount TEXT NOT NULL DEFAULT '',
    est_currency TEXT NOT NULL DEFAULT 'CZK',
    real_amount TEXT NOT NULL DEFAULT '',
    real_currency TEXT NOT NULL DEFAULT 'CZK',
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS billing_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL UNIQUE,
    billing_currency TEXT NOT NULL DEFAULT 'CZK',
    roe TEXT NOT NULL DEFAULT '1'
  );

  CREATE TABLE IF NOT EXISTS billing_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    row_key TEXT NOT NULL,
    billing_amount TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS generated_invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    invoice_number TEXT NOT NULL UNIQUE,
    invoice_type TEXT NOT NULL,
    billing_currency TEXT NOT NULL,
    total_amount TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS quotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote_number TEXT NOT NULL UNIQUE,
    data TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipment_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT 'User',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipment_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    task_key TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS shipment_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    file_type TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS automation_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_number TEXT NOT NULL,
    rule_name TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    triggered_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wh_tasks (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL DEFAULT 'Import',
    priority TEXT NOT NULL DEFAULT 'Medium',
    status TEXT NOT NULL DEFAULT 'Pending',
    assignee TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    cargo TEXT NOT NULL DEFAULT '',
    weight TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wh_task_json_data (
    task_id TEXT NOT NULL,
    section TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (task_id, section)
  );

  CREATE TABLE IF NOT EXISTS wh_job_counter (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    next_num INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS wh_deleted_ids (
    job_id TEXT PRIMARY KEY
  );
`);

// ─── Idempotent column-level migrations ─────────────────────────
function safeAddColumn(table: string, columnDef: string) {
  try {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  } catch (err) {
    const msg = (err as Error)?.message || "";
    if (!/duplicate column|already exists/i.test(msg)) throw err;
  }
}
safeAddColumn("billing_settings", `quote_ref TEXT DEFAULT ''`);
safeAddColumn("shipment_tasks", `completed_by TEXT`);

// ─── Seed default users on a fresh database ───────────────────────
// Only inserts when the app_users table is completely empty — leaves any
// existing users (and their potentially rotated passwords) alone.
const userCount = (sqlite.prepare("SELECT COUNT(*) AS c FROM app_users").get() as { c: number }).c;
if (userCount === 0) {
  const now = new Date().toISOString();
  const seed = sqlite.prepare(
    "INSERT INTO app_users (email, password, display_name, role, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const seedUsers: Array<[string, string, string, string]> = [
    ["lukas@ourfuture.biz",  "Wjj7AkeRr-ICruJ%zaBuKx", "Lukas",  "admin"],
    ["ad@ourfuture.biz",     "Zt8&hQw3LcY6bF",         "Admin",  "admin"],
    ["martin@ourfuture.biz", "Rw3&mZp8KxJ5Vn",         "Martin", "user"],
    ["marek@ourfuture.biz",  "Vx7#nKq4RwL9Tp",         "Marek",  "user"],
    ["eva@ourfuture.biz",    "Kx9#vNp4RmW7eJ",         "Eva",    "user"],
    ["monca@ourfuture.biz",  "Pj7$wNx3KrL8mQ",         "Monca",  "user"],
  ];
  const tx = sqlite.transaction((rows: typeof seedUsers) => {
    for (const [email, pw, name, role] of rows) seed.run(email, pw, name, role, now);
  });
  tx(seedUsers);
  console.log(`[db] seeded ${seedUsers.length} default users`);
}

// Ensure the warehouse counter row exists
sqlite.exec(`INSERT OR IGNORE INTO wh_job_counter (id, next_num) VALUES (1, 1)`);

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  // Shipment persistence
  getAllEdits(): ShipmentEdit[];
  addEdit(edit: InsertShipmentEdit): ShipmentEdit;
  deleteEditsByJobKey(jobKey: string): void;
  // Invoicing
  getInvoiceCosts(jobNumber: string): InvoiceCost[];
  upsertInvoiceCost(data: InsertInvoiceCost): InvoiceCost;
  getAdditionalCharges(jobNumber: string): InvoiceAdditionalCharge[];
  addAdditionalCharge(data: InsertInvoiceAdditionalCharge): InvoiceAdditionalCharge;
  updateAdditionalCharge(id: number, data: Partial<InsertInvoiceAdditionalCharge>): InvoiceAdditionalCharge | undefined;
  deleteAdditionalCharge(id: number): void;
  // Billing
  getBillingSettings(jobNumber: string): BillingSettings | undefined;
  getAllBillingSettings(): BillingSettings[];
  upsertBillingSettings(data: InsertBillingSettings): BillingSettings;
  getBillingOverrides(jobNumber: string): BillingOverride[];
  upsertBillingOverride(jobNumber: string, rowKey: string, billingAmount: string): BillingOverride;
  getGeneratedInvoices(jobNumber: string): GeneratedInvoice[];
  getNextInvoiceNumber(jobNumber: string): string;
  createGeneratedInvoice(data: InsertGeneratedInvoice): GeneratedInvoice;
  // Quotes
  getAllQuotes(): Quote[];
  getQuote(quoteNumber: string): Quote | undefined;
  createQuote(data: InsertQuote): Quote;
  updateQuote(quoteNumber: string, dataBlob: string): Quote | undefined;
  deleteQuote(quoteNumber: string): void;
  // Comments
  getComments(jobNumber: string): ShipmentComment[];
  addComment(data: InsertShipmentComment): ShipmentComment;
  deleteComment(id: number): void;
  // Tasks
  getTasks(jobNumber: string): ShipmentTask[];
  upsertTask(jobNumber: string, taskKey: string, completed: number, completedBy?: string): ShipmentTask;
  // Attachments
  getAttachments(jobNumber: string): ShipmentAttachment[];
  addAttachment(data: InsertShipmentAttachment): ShipmentAttachment;
  deleteAttachment(id: number): void;
  // Auth
  getAppUserByEmail(email: string): AppUser | undefined;
  createAppUser(data: InsertAppUser): AppUser;
  // Automation
  addAutomationLog(data: InsertAutomationLog): AutomationLog;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    return db.select().from(users).where(eq(users.id, id)).get();
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return db.select().from(users).where(eq(users.username, username)).get();
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    return db.insert(users).values(insertUser).returning().get();
  }

  // ─── Shipment edits ────────────────────────────────────────────────
  getAllEdits(): ShipmentEdit[] {
    return db.select().from(shipmentEdits).orderBy(asc(shipmentEdits.id)).all();
  }

  addEdit(edit: InsertShipmentEdit): ShipmentEdit {
    return db.insert(shipmentEdits).values(edit).returning().get();
  }

  deleteEditsByJobKey(jobKey: string): void {
    db.delete(shipmentEdits).where(eq(shipmentEdits.jobKey, jobKey)).run();
  }

  // ─── Invoicing ────────────────────────────────────────────────────
  getInvoiceCosts(jobNumber: string): InvoiceCost[] {
    return db.select().from(invoiceCosts)
      .where(eq(invoiceCosts.jobNumber, jobNumber))
      .all();
  }

  upsertInvoiceCost(data: InsertInvoiceCost): InvoiceCost {
    // Check if row already exists for this job+category
    const existing = db.select().from(invoiceCosts)
      .where(and(eq(invoiceCosts.jobNumber, data.jobNumber), eq(invoiceCosts.category, data.category)))
      .get();
    if (existing) {
      return db.update(invoiceCosts)
        .set({
          estAmount: data.estAmount,
          estCurrency: data.estCurrency,
          realAmount: data.realAmount,
          realCurrency: data.realCurrency,
          invoiceNumber: data.invoiceNumber,
          vendor: data.vendor,
        })
        .where(eq(invoiceCosts.id, existing.id))
        .returning().get();
    }
    return db.insert(invoiceCosts).values(data).returning().get();
  }

  getAdditionalCharges(jobNumber: string): InvoiceAdditionalCharge[] {
    return db.select().from(invoiceAdditionalCharges)
      .where(eq(invoiceAdditionalCharges.jobNumber, jobNumber))
      .orderBy(asc(invoiceAdditionalCharges.sortOrder))
      .all();
  }

  addAdditionalCharge(data: InsertInvoiceAdditionalCharge): InvoiceAdditionalCharge {
    return db.insert(invoiceAdditionalCharges).values(data).returning().get();
  }

  updateAdditionalCharge(id: number, data: Partial<InsertInvoiceAdditionalCharge>): InvoiceAdditionalCharge | undefined {
    return db.update(invoiceAdditionalCharges)
      .set(data)
      .where(eq(invoiceAdditionalCharges.id, id))
      .returning().get();
  }

  deleteAdditionalCharge(id: number): void {
    db.delete(invoiceAdditionalCharges).where(eq(invoiceAdditionalCharges.id, id)).run();
  }

  // ─── Billing ─────────────────────────────────────────────────────
  getBillingSettings(jobNumber: string): BillingSettings | undefined {
    return db.select().from(billingSettings)
      .where(eq(billingSettings.jobNumber, jobNumber))
      .get();
  }

  getAllBillingSettings(): BillingSettings[] {
    return db.select().from(billingSettings).all();
  }

  upsertBillingSettings(data: InsertBillingSettings): BillingSettings {
    const existing = db.select().from(billingSettings)
      .where(eq(billingSettings.jobNumber, data.jobNumber))
      .get();
    if (existing) {
      // Build a partial update so callers can persist only the fields they want.
      // Notably, the Invoicing tab's currency/ROE inputs should NOT clobber the
      // separately-set quoteRef, and vice-versa.
      const updates: Partial<InsertBillingSettings> = {};
      if (data.billingCurrency !== undefined) updates.billingCurrency = data.billingCurrency;
      if (data.roe !== undefined) updates.roe = data.roe;
      if (data.quoteRef !== undefined) updates.quoteRef = data.quoteRef;
      return db.update(billingSettings)
        .set(updates)
        .where(eq(billingSettings.id, existing.id))
        .returning().get();
    }
    return db.insert(billingSettings).values(data).returning().get();
  }

  getBillingOverrides(jobNumber: string): BillingOverride[] {
    return db.select().from(billingOverrides)
      .where(eq(billingOverrides.jobNumber, jobNumber))
      .all();
  }

  upsertBillingOverride(jobNumber: string, rowKey: string, billingAmount: string): BillingOverride {
    const existing = db.select().from(billingOverrides)
      .where(and(eq(billingOverrides.jobNumber, jobNumber), eq(billingOverrides.rowKey, rowKey)))
      .get();
    if (existing) {
      return db.update(billingOverrides)
        .set({ billingAmount })
        .where(eq(billingOverrides.id, existing.id))
        .returning().get();
    }
    return db.insert(billingOverrides).values({ jobNumber, rowKey, billingAmount }).returning().get();
  }

  getGeneratedInvoices(jobNumber: string): GeneratedInvoice[] {
    return db.select().from(generatedInvoices)
      .where(eq(generatedInvoices.jobNumber, jobNumber))
      .orderBy(asc(generatedInvoices.id))
      .all();
  }

  getNextInvoiceNumber(jobNumber: string): string {
    const existing = db.select().from(generatedInvoices)
      .where(eq(generatedInvoices.jobNumber, jobNumber))
      .all();
    const nextSeq = existing.length + 1;
    return `${jobNumber}-${String(nextSeq).padStart(3, "0")}`;
  }

  createGeneratedInvoice(data: InsertGeneratedInvoice): GeneratedInvoice {
    return db.insert(generatedInvoices).values(data).returning().get();
  }

  // ─── Quotes ────────────────────────────────────────────────────
  getAllQuotes(): Quote[] {
    return db.select().from(quotes).orderBy(asc(quotes.id)).all();
  }

  getQuote(quoteNumber: string): Quote | undefined {
    return db.select().from(quotes).where(eq(quotes.quoteNumber, quoteNumber)).get();
  }

  createQuote(data: InsertQuote): Quote {
    return db.insert(quotes).values(data).returning().get();
  }

  updateQuote(quoteNumber: string, dataBlob: string): Quote | undefined {
    return db.update(quotes)
      .set({ data: dataBlob })
      .where(eq(quotes.quoteNumber, quoteNumber))
      .returning().get();
  }

  deleteQuote(quoteNumber: string): void {
    // Soft-delete: mark as deleted in data JSON blob instead of hard-deleting
    // Preserves quote number sequence and allows recovery
    const quote = db.select().from(quotes).where(eq(quotes.quoteNumber, quoteNumber)).get();
    if (!quote) return;
    const data = typeof quote.data === "string" ? JSON.parse(quote.data) : (quote.data || {});
    data.__deleted__ = true;
    data.__deletedAt__ = new Date().toISOString();
    db.update(quotes).set({ data: JSON.stringify(data) }).where(eq(quotes.quoteNumber, quoteNumber)).run();
  }

  // ─── Comments ─────────────────────────────────────────────────
  getComments(jobNumber: string): ShipmentComment[] {
    return db.select().from(shipmentComments)
      .where(eq(shipmentComments.jobNumber, jobNumber))
      .orderBy(asc(shipmentComments.id))
      .all();
  }

  addComment(data: InsertShipmentComment): ShipmentComment {
    return db.insert(shipmentComments).values(data).returning().get();
  }

  deleteComment(id: number): void {
    db.delete(shipmentComments).where(eq(shipmentComments.id, id)).run();
  }

  // ─── Tasks ───────────────────────────────────────────────────
  getTasks(jobNumber: string): ShipmentTask[] {
    return db.select().from(shipmentTasks)
      .where(eq(shipmentTasks.jobNumber, jobNumber)).all();
  }

  upsertTask(jobNumber: string, taskKey: string, completed: number, completedBy?: string): ShipmentTask {
    const existing = db.select().from(shipmentTasks)
      .where(and(eq(shipmentTasks.jobNumber, jobNumber), eq(shipmentTasks.taskKey, taskKey)))
      .get();
    if (existing) {
      // Once completed, cannot be unchecked
      if (existing.completed === 1) return existing;
      return db.update(shipmentTasks)
        .set({ completed, completedAt: completed ? new Date().toISOString() : null, completedBy: completedBy || null })
        .where(eq(shipmentTasks.id, existing.id))
        .returning().get();
    }
    return db.insert(shipmentTasks).values({
      jobNumber, taskKey, completed,
      completedAt: completed ? new Date().toISOString() : null,
      completedBy: completedBy || null,
    }).returning().get();
  }

  // ─── Attachments ────────────────────────────────────────────
  getAttachments(jobNumber: string): ShipmentAttachment[] {
    return db.select().from(shipmentAttachments)
      .where(eq(shipmentAttachments.jobNumber, jobNumber))
      .orderBy(asc(shipmentAttachments.id)).all();
  }

  addAttachment(data: InsertShipmentAttachment): ShipmentAttachment {
    return db.insert(shipmentAttachments).values(data).returning().get();
  }

  deleteAttachment(id: number): void {
    db.delete(shipmentAttachments).where(eq(shipmentAttachments.id, id)).run();
  }

  // ─── Auth ────────────────────────────────────────────────────
  getAppUserByEmail(email: string): AppUser | undefined {
    return db.select().from(appUsers).where(eq(appUsers.email, email)).get();
  }

  createAppUser(data: InsertAppUser): AppUser {
    return db.insert(appUsers).values(data).returning().get();
  }

  // ─── Automation ──────────────────────────────────────────────
  addAutomationLog(data: InsertAutomationLog): AutomationLog {
    return db.insert(automationLog).values(data).returning().get();
  }
}

export const storage = new DatabaseStorage();
