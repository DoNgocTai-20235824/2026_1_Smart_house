# Báo Cáo Hệ Thống SmartFarm IoT

## 1. Sơ đồ chân kết nối (Pinout)
Dựa vào mã nguồn, hệ thống ESP32 sử dụng các chân GPIO sau để kết nối với các cảm biến và cơ cấu chấp hành:

*   **Cảm biến Nhiệt độ & Độ ẩm (DHT11)**: `GPIO 4`
*   **Cảm biến Độ ẩm đất (Analog)**: `GPIO 34` (Đọc tín hiệu Analog)
*   **Module Relay Điều khiển Máy Bơm (Pump)**: `GPIO 26`
*   **Module Relay Điều khiển Quạt (Fan)**: `GPIO 25`
*   **Màn hình LCD I2C 16x2**: 
    *   Địa chỉ I2C: `0x27`
    *   Chân SDA: `GPIO 21` (Mặc định của ESP32)
    *   Chân SCL: `GPIO 22` (Mặc định của ESP32)

## 2. Luồng Thiết Kế & Hoạt Động (Design Flow)

Hệ thống hoạt động theo kiến trúc IoT vòng lặp thời gian thực, có khả năng vừa chạy tự động độc lập vừa nhận lệnh từ người dùng thông qua Web Dashboard.

### A. Luồng Hệ Thống Nhúng (ESP32)
1.  **Khởi tạo (Setup)**:
    *   Kết nối WiFi (SSID: `Bo PC`).
    *   Khởi tạo Firebase bằng API Key & Database URL để đồng bộ hóa dữ liệu.
    *   Khởi tạo các cảm biến (DHT11, Soil) và màn hình LCD.
2.  **Đọc Dữ Liệu Cảm Biến**:
    *   Mỗi 1 giây (`SENSOR_READ_INTERVAL`), đọc nhiệt độ, độ ẩm không khí (từ DHT11) và độ ẩm đất (từ Cảm biến Soil).
3.  **Cập Nhật Hiển Thị (Local)**:
    *   Mỗi 500ms (`LCD_UPDATE_INTERVAL`), hiển thị các thông số thu thập được lên màn hình LCD I2C cùng với trạng thái WiFi.
4.  **Đồng bộ Lên Đám Mây (Firebase)**:
    *   Mỗi 3 giây (`FIREBASE_SEND_INTERVAL`), đóng gói dữ liệu cảm biến vào chuỗi JSON và đẩy lên Realtime Database tại đường dẫn `/esp32/sensors`.
5.  **Nhận Cấu Hình & Điều Khiển (Auto/Manual)**:
    *   Mỗi 2 giây (`FIREBASE_READ_INTERVAL`), tải về chế độ hoạt động (`mode`: auto hoặc manual) và các cấu hình ngưỡng (`temp_threshold`, `soil_threshold`) từ `/esp32/settings`.
    *   **Nếu chế độ AUTO**: ESP32 tự quyết định việc bật quạt (khi nhiêt độ > ngưỡng) và bật bơm (khi độ ẩm đất < ngưỡng). Sau đó ghi đè lên Database để báo cáo cho giao diện web biết.
    *   **Nếu chế độ MANUAL**: Đọc lệnh Bật/Tắt từ `/esp32/control/fan` và `/esp32/control/pump` trên Firebase để ra lệnh cho Relay động cơ thực thi ngay lập tức.

### B. Luồng Ứng Dụng Web (Dashboard)
1.  **Giao Diện Người Dùng (UI/UX)**:
    *   Phát triển bằng HTML/CSS/JS thuần, sử dụng thiết kế Glassmorphism và cấu trúc Grid Responsive tạo cảm giác cao cấp.
2.  **Đồng bộ Realtime**:
    *   Lắng nghe qua WebSocket (Firebase SDK v9) sự thay đổi của `/esp32/sensors`. Bất cứ khi nào ESP32 gửi dữ liệu mới, Web sẽ lập tức cập nhật giá trị các thanh phần trăm (%) và cảnh báo (Badges).
    *   Hiển thị thông số lịch sử qua thư viện đồ thị Chart.js.
3.  **Giao tiếp 2 chiều**:
    *   Sử dụng giao diện Settings để sửa các ngưỡng môi trường. Khi người dùng lưu trên web, dữ liệu đi xuống ESP32, cho phép thay đổi điều kiện môi trường kích hoạt hệ thống ngay lập tức mà không cần nạp lại mã nguồn C++.
