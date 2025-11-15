import { Grocery } from "@/types/model";
import * as SQLite from "expo-sqlite";
import { SQLiteDatabase } from "expo-sqlite";

const DB_NAME = "grocery_list.db";


// ============================================================
// 🏁 OPEN DATABASE + INIT
// ============================================================

/**
 * Mở kết nối và đảm bảo bảng được tạo.
 */
export const openDatabase = async (): Promise<SQLiteDatabase> => {
  const db = await SQLite.openDatabaseAsync(DB_NAME);

  await initTable(db);

  console.log("Database opened & ready.");
  return db;
};


/**
 * Tạo bảng nếu chưa có, sau đó seed nếu bảng trống.
 */
export const initTable = async (db: SQLiteDatabase) => {
  await db.execAsync(`
      CREATE TABLE IF NOT EXISTS grocery_items(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        quantity INTEGER DEFAULT 1,
        category TEXT,
        bought INTEGER DEFAULT 0,
        created_at INTEGER
      )
  `);

  await seedSampleData(db);
};


// ============================================================
// 🌱 SAMPLE DATA (Chỉ chạy 1 lần)
// ============================================================

export const seedSampleData = async (db: SQLiteDatabase) => {
  const count = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(id) AS count FROM grocery_items"
  );

  if (count?.count > 0) {
    console.log("Table has data → skip seeding.");
    return;
  }

  console.log("Seeding sample grocery items...");

  const items = [
    { name: "Sữa tươi không đường", quantity: 2, category: "Đồ uống", bought: false },
    { name: "Trứng gà", quantity: 10, category: "Thực phẩm", bought: false },
    { name: "Bánh mì sandwich", quantity: 1, category: "Bánh", bought: true },
  ];

  await Promise.all(
    items.map((item, idx) =>
      db.runAsync(
        `INSERT INTO grocery_items (name, quantity, category, bought, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          item.name,
          item.quantity,
          item.category ?? null,
          item.bought ? 1 : 0,
          Math.floor(Date.now() / 1000) - idx * 500,
        ]
      )
    )
  );

  console.log("Sample data inserted.");
};


// ============================================================
// 📝 CREATE
// ============================================================

export const createGroceryItem = async (db: SQLiteDatabase, data: Grocery) => {
  const created_at = Math.floor(Date.now() / 1000);

  await db.runAsync(
    `INSERT INTO grocery_items (name, quantity, category, bought, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [data.name, data.quantity, data.category, data.bought ? 1 : 0, created_at]
  );

  await db.execAsync("PRAGMA wal_checkpoint(FULL)");
};


// ============================================================
// 📥 READ
// ============================================================

export const getAllGroceryItems = async (
  db: SQLiteDatabase,
  isBought: number | null = null
): Promise<Grocery[]> => {
  let query = "SELECT * FROM grocery_items";
  const params: any[] = [];

  if (isBought !== null) {
    query += " WHERE bought = ?";
    params.push(isBought);
  }

  query += " ORDER BY created_at DESC";

  return await db.getAllAsync<Grocery>(query, params);
};

export const getGroceryItemById = async (db: SQLiteDatabase, id: number) => {
  return await db.getFirstAsync<Grocery>(
    "SELECT * FROM grocery_items WHERE id = ?",
    [id]
  );
};


// ============================================================
// ✏️ UPDATE
// ============================================================

export const updateGroceryItem = async (db: SQLiteDatabase, data: Grocery) => {
  await db.runAsync(
    `UPDATE grocery_items
     SET name = ?, quantity = ?, category = ?, bought = ?
     WHERE id = ?`,
    [data.name, data.quantity, data.category ?? null, data.bought ? 1 : 0, data.id]
  );

  await db.execAsync("PRAGMA wal_checkpoint(FULL)");
};


/**
 * Toggle trạng thái đã mua / chưa mua.
 */
export const toggleBoughtStatus = async (
  db: SQLiteDatabase,
  id: number,
  bought: 0 | 1
) => {
  await db.runAsync(
    `UPDATE grocery_items SET bought = ? WHERE id = ?`,
    [bought, id]
  );

  await db.execAsync("PRAGMA wal_checkpoint(FULL)");
};


// ============================================================
// 🗑️ DELETE
// ============================================================

export const deleteGroceryItem = async (db: SQLiteDatabase, id: number) => {
  await db.runAsync(
    `DELETE FROM grocery_items WHERE id = ?`,
    [id]
  );

  // 🔥 FIX QUAN TRỌNG:
  // Buộc SQLite merge WAL → đảm bảo SELECT trả về dữ liệu mới nhất
  await db.execAsync("PRAGMA wal_checkpoint(FULL)");
};
// Trong src/db/index.ts, bổ sung vào phần 📥 READ
// ============================================================
// 📥 READ (Bổ sung hàm getExistingItemNames)
// ============================================================
// ... (các hàm READ hiện có)

/**
 * Lấy tất cả tên món hàng hiện có trong DB (chuyển sang chữ thường).
 * Dùng để kiểm tra trùng lặp (merge logic).
 */
export const getExistingItemNames = async (db: SQLiteDatabase): Promise<string[]> => {
    // Chỉ lấy tên và chuyển tất cả sang chữ thường để so sánh không phân biệt hoa/thường
    const result = await db.getAllAsync<{ name: string }>(
        "SELECT LOWER(name) AS name FROM grocery_items"
    );
    // Trả về một mảng các tên đã chuyển sang chữ thường (string[])
    return result.map(row => row.name); 
};


// Trong src/db/index.ts, bổ sung vào phần 📝 CREATE
// ============================================================
// 📝 CREATE (Bổ sung hàm bulkCreateGroceryItems)
// ============================================================
// ... (hàm createGroceryItem hiện có)

/**
 * Thêm nhiều mục vào DB trong một transaction.
 * Giả định các mục đã được lọc bỏ trùng lặp trước khi gọi hàm này.
 */
export const bulkCreateGroceryItems = async (db: SQLiteDatabase, data: Grocery[]) => {
    const created_at = Math.floor(Date.now() / 1000);

    // Sử dụng transaction để đảm bảo tất cả đều thành công hoặc không gì cả
    // và tăng tốc độ insert.
    await db.withTransactionAsync(async () => {
        for (const item of data) {
            await db.runAsync(
                `INSERT INTO grocery_items (name, quantity, category, bought, created_at)
                 VALUES (?, ?, ?, ?, ?)`,
                [item.name, item.quantity, item.category, item.bought ? 1 : 0, created_at]
            );
        }
    });
    
    // Buộc SQLite merge WAL sau khi transaction hoàn tất
    await db.execAsync("PRAGMA wal_checkpoint(FULL)");
};
