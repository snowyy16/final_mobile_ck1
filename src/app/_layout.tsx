import "../global.css";
import { Slot } from "expo-router";
// Bổ sung các import cần thiết
import React, { useEffect, useState, createContext, useContext } from 'react'; 
import { Text, View, ActivityIndicator } from "react-native";
import { openDatabase } from "@/db/index";
import { SQLiteDatabase } from "expo-sqlite";

// 1. Tạo Context để lưu trữ đối tượng DB
const DatabaseContext = createContext<SQLiteDatabase | null>(null);

// 2. Custom hook để các component con sử dụng đối tượng DB
export const useDatabase = () => {
    const db = useContext(DatabaseContext);
    if (!db) {
        // Báo lỗi nếu hook được gọi ngoài phạm vi Provider
        throw new Error("useDatabase must be used within a DatabaseProvider");
    }
    return db;
};


function useLoadedDatabase() {
    const [db, setDb] = useState<SQLiteDatabase | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function loadDb() {
            try {
                const openedDb = await openDatabase(); 
                setDb(openedDb);
            } catch (e) {
                console.error("Failed to load database:", e);
            } finally {
                setIsLoading(false);
            }
        }
        loadDb();
    }, []);

    return { db, isLoading };
}

export default function Layout() {
    const { db, isLoading } = useLoadedDatabase();
    
    if (isLoading) {
        // Màn hình chờ khi đang kết nối DB
        return (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'white' }}>
                <ActivityIndicator size="large" />
                <Text style={{ marginTop: 10 }}>Đang tải ứng dụng và kết nối cơ sở dữ liệu...</Text>
            </View>
        );
    }

    // 3. Truyền đối tượng DB qua Context Provider
    return (
        <DatabaseContext.Provider value={db}>
            <Slot />
        </DatabaseContext.Provider>
    );
}