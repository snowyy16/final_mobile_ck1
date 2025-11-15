import React, { useState, useEffect, useCallback, useMemo } from 'react'; // Import useMemo
import { View, Text, FlatList, TouchableOpacity, Alert, RefreshControl, TextInput, ActivityIndicator } from 'react-native'; // Import TextInput, ActivityIndicator
import { useDatabase } from './_layout';
// Cập nhật import: thêm getExistingItemNames, bulkCreateGroceryItems
import { getAllGroceryItems, toggleBoughtStatus, deleteGroceryItem, getExistingItemNames, bulkCreateGroceryItems } from '@/db/index'; 
import { Grocery } from '@/types/model';
import { useFocusEffect, Link } from 'expo-router';
import { Feather } from '@expo/vector-icons';

// 💡 CÂU 9: Định nghĩa kiểu dữ liệu mẫu từ API (giả định)
type ApiItem = {
    id: number;
    name: string; // Tên món hàng
    quantity?: number; // Tùy chọn, mặc định 1
    category?: string; // Tùy chọn, mặc định null
    completed: boolean; // Trạng thái đã hoàn thành (map sang bought)
};

export default function GroceryListScreen() {
    const db = useDatabase();
    const [items, setItems] = useState<Grocery[]>([]);
    const [refreshing, setRefreshing] = useState(false);
    // 💡 CÂU 8: State cho thanh tìm kiếm
    const [searchQuery, setSearchQuery] = useState(''); 
    // 💡 CÂU 9: State cho Import
    const [isImporting, setIsImporting] = useState(false); 
    const [importError, setImportError] = useState<string | null>(null); 

    /**
     * Tải dữ liệu từ database (Đã bọc trong useCallback để tránh re-render không cần thiết)
     */
    const loadItems = useCallback(async () => {
        if (!db) return;
        try {
            // Tải TẤT CẢ items (chưa lọc theo bought, dùng null)
            const loadedItems = await getAllGroceryItems(db, null); 
            
            // 💡 CHẨN ĐOÁN: LOG SỐ LƯỢNG MÓN SAU KHI TẢI
            console.log(`[LOAD ITEMS]: Tải thành công ${loadedItems.length} món.`); 
            
            setItems(loadedItems);
        } catch (error) {
            console.error("Lỗi khi tải danh sách:", error);
            Alert.alert("Lỗi", "Không thể tải danh sách món cần mua.");
        }
    }, [db]);

    // Tải danh sách mỗi khi màn hình được focus
    useFocusEffect(
        useCallback(() => {
            loadItems();
        }, [loadItems]) // Phụ thuộc vào loadItems
    );

    // Xử lý Pull to Refresh
    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await loadItems();
        setRefreshing(false);
    }, [loadItems]); // Phụ thuộc vào loadItems


    /**
     * Xử lý đánh dấu đã mua/chưa mua (Câu 5 - Đã bọc trong useCallback)
     */
    const handleToggleBought = useCallback(async (item: Grocery) => {
        if (!db) return;
        // Lấy trạng thái mới (0 hoặc 1)
        const newStatus = item.bought ? 0 : 1; 
        
        try {
            await toggleBoughtStatus(db, item.id, newStatus as 0 | 1);
            
            // Cập nhật state cục bộ ngay lập tức (UI Optimistic Update)
            setItems(prevItems => prevItems.map(i => 
                i.id === item.id ? { ...i, bought: newStatus === 1 } : i
            ));

        } catch (error) {
            console.error("Lỗi khi cập nhật trạng thái:", error);
            Alert.alert("Lỗi", "Không thể cập nhật trạng thái món hàng.");
        }
    }, [db]);

    /**
     * Xử lý xóa món (Câu 7 - Đã bọc trong useCallback)
     */
   const handleDelete = useCallback((item: Grocery) => {
    if (!db) return;

    Alert.alert(
        "Xác nhận xóa",
        `Bạn có muốn xóa "${item.name}" không?`,
        [
            { text: "Hủy", style: "cancel" },
            {
                text: "Xóa",
                style: "destructive",
                onPress: async () => {
                    try {
                        console.log("Deleting ID:", item.id);

                        await deleteGroceryItem(db, item.id);

                        // 🟢 Xóa ngay trong state (không cần chờ loadItems)
                        setItems(prev => prev.filter(i => i.id !== item.id));

                        console.log("Delete success!");
                    } catch (error) {
                        console.error("Delete error:", error);
                        Alert.alert("Lỗi", "Không thể xóa món này.");
                    }
                }
            }
        ]
    );
}, [db]); 

    /**
     * 💡 CÂU 9: Xử lý Import từ API
     */
    const handleImportFromApi = useCallback(async () => {
        if (!db) return;
        setImportError(null);
        setIsImporting(true);

        // 1. Fetch data từ API mẫu
        const API_URL = "https://67f3f732cbef97f40d2cdc6f.mockapi.io/products"; 
        
        try {
            const response = await fetch(API_URL);
            if (!response.ok) {
                throw new Error(`Lỗi HTTP: ${response.status}`);
            }
            const apiItems: ApiItem[] = await response.json();
            
            // 2. Lấy tất cả tên món đã tồn tại trong DB (chuyển sang chữ thường)
            const existingNames = await getExistingItemNames(db);
            const existingNamesSet = new Set(existingNames); // Tên đã có ở dạng chữ thường

            // 3. Lọc và ánh xạ dữ liệu (Merge logic)
            const newItemsToInsert: Grocery[] = [];

            for (const apiItem of apiItems) {
                // Kiểm tra dữ liệu hợp lệ tối thiểu
                if (!apiItem.name || apiItem.completed === undefined) {
                    console.log(`[Import Skip]: Dữ liệu API không hợp lệ: ${JSON.stringify(apiItem)}`);
                    continue;
                }
                
                const normalizedName = apiItem.name.trim();
                const lowerCaseName = normalizedName.toLowerCase();

                // 3.1. Kiểm tra trùng lặp (nếu tên đã có trong Set -> bỏ qua)
                if (existingNamesSet.has(lowerCaseName)) {
                    console.log(`[Import Skip]: Món "${normalizedName}" đã tồn tại. Bỏ qua.`);
                    continue; // Bỏ qua item này
                }

                // 3.2. Ánh xạ sang cấu trúc Grocery
                const newItem: Grocery = {
                    id: 0, // Sẽ được set bởi SQLite
                    name: normalizedName,
                    quantity: apiItem.quantity || 1, // Mặc định 1
                    category: apiItem.category?.trim() || null, // Mặc định null
                    bought: apiItem.completed, // Ánh xạ completed -> bought
                    created_at: new Date(), // Sẽ được set bởi DB
                } as Grocery; 

                newItemsToInsert.push(newItem);
            }

            // 4. Insert các mục mới
            if (newItemsToInsert.length > 0) {
                await bulkCreateGroceryItems(db, newItemsToInsert);
                Alert.alert("Thành công", `Đã thêm ${newItemsToInsert.length} món mới vào danh sách!`);
                
                // 5. Tải lại danh sách UI
                await loadItems(); 
            } else {
                Alert.alert("Thông báo", "Không có món mới nào để thêm (tất cả đều đã tồn tại hoặc không hợp lệ).");
            }

        } catch (error) {
            console.error("Lỗi khi import từ API:", error);
            const errorMessage = error instanceof Error ? error.message : "Lỗi không xác định khi fetch API.";
            setImportError(`Không thể kết nối hoặc xử lý dữ liệu: ${errorMessage}`);
        } finally {
            setIsImporting(false);
        }
    }, [db, loadItems]);


    /**
     * 💡 CÂU 8: Lọc danh sách theo tên (sử dụng useMemo để tối ưu hóa)
     */
    const filteredItems = useMemo(() => {
        if (!searchQuery || searchQuery.trim() === '') {
            // Không có từ khóa tìm kiếm, trả về danh sách gốc
            return items;
        }

        const lowercasedQuery = searchQuery.toLowerCase().trim();
        
        // Lọc danh sách: name có chứa chuỗi tìm kiếm (không phân biệt hoa/thường)
        return items.filter(item => 
            item.name.toLowerCase().includes(lowercasedQuery)
        );
    }, [items, searchQuery]); // Chỉ tính toán lại khi items HOẶC searchQuery thay đổi
 

    /**
     * Render từng item trong danh sách
     */
    const renderItem = ({ item }: { item: Grocery }) => (
        <View className="flex-row items-center justify-between p-4 border-b border-gray-100 bg-white">
            {/* Vùng chạm để toggle bought status */}
            <TouchableOpacity 
                onPress={() => handleToggleBought(item)}
                className="flex-row items-center flex-1"
            >
                {/* 1. Icon trạng thái (Đã mua / Chưa mua) */}
                <Feather 
                    name={item.bought ? "check-circle" : "circle"} 
                    size={24} 
                    color={item.bought ? "green" : "gray"} 
                    className="mr-3" 
                />
                
                {/* 2. Tên và Số lượng */}
                <View className="flex-1 ml-3">
                    <Text 
                        className={`text-lg ${item.bought ? 'line-through text-gray-500' : 'text-gray-800'}`}
                    >
                        {item.name}
                    </Text>
                    <Text className="text-sm text-gray-400">
                        {item.quantity} {item.category ? `(${item.category})` : ''}
                    </Text>
                </View>
            </TouchableOpacity>
            
            {/* Các nút thao tác (Được cách ly ở bên phải) */}
            <View className="flex-row items-center pl-4"> 
                {/* Nút Sửa (Câu 6) */}
                <Link 
                    href={{ pathname: "/add", params: { id: item.id } }}
                    asChild
                >
                    <TouchableOpacity className="p-2"> 
                        <Feather name="edit" size={20} color="orange" />
                    </TouchableOpacity>
                </Link>

                {/* Nút Xóa (Câu 7) */}
                <TouchableOpacity 
                    onPress={() => handleDelete(item)}
                    className="p-2 ml-2" 
                >
                    <Feather name="trash-2" size={20} color="red" />
                </TouchableOpacity>
            </View>
        </View>
    );

    return (
        <View style={{ flex: 1 }} className="bg-gray-50">
            {/* Header và nút Thêm + Import (CÂU 9) */}
            <View className="p-4 flex-row justify-between items-center border-b border-gray-200 bg-white">
                <Text className="text-3xl font-bold">🛒 Danh Sách Cần Mua</Text>
                
                <View className="flex-row items-center">
                    {/* Nút Import từ API */}
                    <TouchableOpacity
                        onPress={handleImportFromApi}
                        disabled={isImporting}
                        className={`p-2 rounded-full mr-3 ${isImporting ? 'bg-gray-400' : 'bg-green-600'}`}
                    >
                        {isImporting ? (
                            <ActivityIndicator size="small" color="white" />
                        ) : (
                            <Feather name="download-cloud" size={24} color="white" />
                        )}
                    </TouchableOpacity>

                    {/* Nút Thêm */}
                    <Link href="/add" asChild>
                        <TouchableOpacity className="p-2 bg-blue-600 rounded-full" disabled={isImporting}>
                            <Feather name="plus" size={24} color="white" />
                        </TouchableOpacity>
                    </Link>
                </View>
            </View>
            
            {/* 💡 CÂU 8: Thanh tìm kiếm */}
            <View className="p-4 bg-white border-b border-gray-200">
                <TextInput
                    className="border border-gray-300 rounded-lg p-3 text-lg bg-gray-50"
                    placeholder="Tìm kiếm món hàng theo tên..."
                    value={searchQuery}
                    onChangeText={setSearchQuery} // Cập nhật state tìm kiếm
                />
            </View>

            {/* Hiển thị lỗi Import (CÂU 9) */}
            {importError && (
                <View className="p-3 bg-red-100 border-l-4 border-red-500">
                    <Text className="text-red-700 font-medium">Lỗi Import: {importError}</Text>
                </View>
            )}


            {/* Danh sách đã lọc (filteredItems) */}
            <FlatList
                // 💡 Sử dụng filteredItems thay vì items
                data={filteredItems} 
                keyExtractor={(item) => item.id.toString()}
                renderItem={renderItem}
                ListEmptyComponent={() => (
                    <Text className="text-center text-gray-500 mt-20">
                        {
                            searchQuery.trim() 
                            ? `Không tìm thấy món hàng nào khớp với "${searchQuery.trim()}"`
                            : "Danh sách trống. Bấm (+) để thêm món."
                        }
                    </Text>
                )}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
                }
            />
        </View>
    );
}