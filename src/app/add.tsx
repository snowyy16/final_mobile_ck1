import React, { useState, useEffect, useCallback } from 'react'; // Thêm useEffect, useCallback
import { View, Text, TextInput, Alert, TouchableOpacity, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useDatabase } from './_layout';
import { createGroceryItem, updateGroceryItem, getGroceryItemById } from '@/db/index'; // Import update và getById
import { Grocery } from '@/types/model';
import { useRouter, useLocalSearchParams } from 'expo-router'; // Import useLocalSearchParams
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function AddGroceryItemModal() {
    const db = useDatabase();
    const router = useRouter();
    const insets = useSafeAreaInsets();
    // Lấy params từ URL
    const { id: itemIdParam } = useLocalSearchParams(); 
    // Chuyển ID từ string (param) sang number, null nếu không có
    const itemId = itemIdParam ? Number(itemIdParam) : null; 
    
    // State cho form fields
    const [name, setName] = useState('');
    const [quantity, setQuantity] = useState('1');
    const [category, setCategory] = useState('');
    const [bought, setBought] = useState(false); // Thêm bought status
    const [isLoading, setIsLoading] = useState(false);
    const [isFetching, setIsFetching] = useState(itemId !== null); // State khi đang tải dữ liệu cũ (chỉ cho Edit)

    /**
     * Tải dữ liệu cũ nếu là màn hình Edit
     */
    useEffect(() => {
        if (itemId) {
            const fetchItem = async () => {
                try {
                    const item = await getGroceryItemById(db, itemId);
                    if (item) {
                        setName(item.name);
                        setQuantity(item.quantity.toString());
                        setCategory(item.category || '');
                        setBought(item.bought); // Set trạng thái bought
                        // Lưu ý: không cần set created_at vì chỉ update các trường trên
                    } else {
                        Alert.alert("Lỗi", "Không tìm thấy món hàng để chỉnh sửa.");
                        router.back();
                    }
                } catch (error) {
                    console.error("Lỗi khi tải dữ liệu món hàng:", error);
                    Alert.alert("Lỗi", "Không thể tải dữ liệu. Vui lòng thử lại.");
                    router.back();
                } finally {
                    setIsFetching(false);
                }
            };
            fetchItem();
        } else {
            setIsFetching(false); // Nếu là Add thì xong ngay
        }
    }, [itemId, db]); // Chạy lại khi ID hoặc DB thay đổi

    const handleSave = async () => {
        // Validate: name không được rỗng
        if (!name.trim()) {
            Alert.alert("Lỗi nhập liệu", "Tên món cần mua không được để trống.", [{ text: "Đã hiểu" }]);
            return;
        }

        setIsLoading(true);

        const newQuantity = parseInt(quantity) || 1; 

        // Chuẩn bị dữ liệu (sử dụng type assertion vì id, created_at là bắt buộc trong Grocery)
        const itemToSave: Grocery = {
            id: itemId || 0, // Dùng ID cũ nếu là EDIT
            name: name.trim(),
            quantity: newQuantity,
            category: category.trim() || null,
            bought: bought,
            created_at: new Date(), // Sẽ bị bỏ qua khi UPDATE, nhưng cần cho type
        } as Grocery;

        try {
            if (itemId) {
                // TRƯỜNG HỢP 1: UPDATE (EDIT)
                await updateGroceryItem(db, itemToSave);
                Alert.alert("Thành công", "Đã cập nhật món hàng!");
            } else {
                // TRƯỜNG HỢP 2: CREATE (ADD)
                await createGroceryItem(db, itemToSave);
            }
            
            // Đóng Modal và quay lại màn hình chính
            router.back(); 

        } catch (error) {
            console.error("Lỗi khi lưu mặt hàng:", error);
            Alert.alert("Lỗi", "Không thể lưu món cần mua. Vui lòng thử lại.");
        } finally {
            setIsLoading(false);
        }
    };

    const isActionLoading = isLoading || isFetching;
    const title = itemId ? "✏️ Sửa Món Cần Mua" : "➕ Thêm Món Cần Mua"; // Thay đổi tiêu đề
    const buttonText = itemId ? (isLoading ? 'Đang Cập Nhật...' : 'Cập Nhật') : (isLoading ? 'Đang Lưu...' : 'Lưu');

    if (isFetching && itemId) {
        return (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: insets.top }} className="bg-white">
                <ActivityIndicator size="large" />
                <Text style={{ marginTop: 10 }}>Đang tải dữ liệu món hàng...</Text>
            </View>
        );
    }

    return (
        <View style={{ flex: 1, paddingTop: insets.top }} className="bg-white p-4">
            <View className="flex-row justify-between items-center mb-6 border-b border-gray-200 pb-3">
                <Text className="text-2xl font-bold">{title}</Text>
                <TouchableOpacity onPress={() => router.back()} disabled={isActionLoading}>
                    <Text className="text-red-500 text-lg">Hủy</Text>
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
                {/* Trường Name (BẮT BUỘC) */}
                <Text className="text-base font-semibold text-gray-700 mt-2 mb-1">Tên món (*)</Text>
                <TextInput
                    className={`border rounded-lg p-3 text-lg border-gray-300`}
                    placeholder="Ví dụ: Sữa tươi, Bánh mì"
                    value={name}
                    onChangeText={setName}
                    editable={!isActionLoading}
                />
                
                {/* Trường Quantity (Mặc định 1) */}
                <Text className="text-base font-semibold text-gray-700 mt-4 mb-1">Số lượng</Text>
                <TextInput
                    className="border border-gray-300 rounded-lg p-3 text-lg"
                    placeholder="1"
                    keyboardType="numeric"
                    value={quantity}
                    onChangeText={setQuantity}
                    editable={!isActionLoading}
                />
                
                {/* Trường Category (Tùy chọn) */}
                <Text className="text-base font-semibold text-gray-700 mt-4 mb-1">Loại/Danh mục (Tùy chọn)</Text>
                <TextInput
                    className="border border-gray-300 rounded-lg p-3 text-lg"
                    placeholder="Ví dụ: Thực phẩm, Đồ uống"
                    value={category}
                    onChangeText={setCategory}
                    editable={!isActionLoading}
                />

                {/* Nút Lưu/Cập Nhật */}
                <TouchableOpacity
                    onPress={handleSave}
                    disabled={isActionLoading}
                    className={`mt-8 p-4 rounded-lg ${isActionLoading ? 'bg-blue-300' : 'bg-blue-600'}`}
                >
                    <Text className="text-white text-xl font-bold text-center">
                        {buttonText}
                    </Text>
                </TouchableOpacity>
            </ScrollView>
        </View>
    );
}