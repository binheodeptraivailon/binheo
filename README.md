# Nhật Ký Chung Real-Time (Shared Diary)

Ứng dụng web viết nhật ký trực tuyến theo thời gian thực dành cho hai người ở xa nhau.

## Tính năng chính
- **Viết bài nhật ký dài**: Tiêu đề, địa điểm/thời tiết, tâm trạng (8 trạng thái), nội dung nhiều đoạn, đính kèm tối đa 6 ảnh/bài.
- **Kết nối Real-Time (Socket.IO)**:
  - Hiển thị trạng thái ai đang online.
  - Chỉ báo *đang viết nhật ký* và chế độ **Xem trực tiếp khi gõ (Live Draft)** — có thể bật/tắt ngay trên khung soạn thảo.
  - Bài mới, chỉnh sửa, xóa, thả cảm xúc và bình luận hồi âm đồng bộ tức thì giữa hai máy.
- **Không cần đăng nhập**: Mở lên chọn tên hiển thị và màu đại diện là dùng ngay.
- **Lưu trữ cục bộ**: Dữ liệu bài viết lưu tại `data/diary.json` và ảnh lưu tại `uploads/`.

## Cách chạy trên máy (Local)
```bash
npm install
npm start
```
Sau đó mở trình duyệt tại `http://localhost:3000`. Bạn có thể mở **2 tab trình duyệt khác nhau** (và đổi tên ở góc phải trên) để thử nghiệm gửi nhật ký real-time qua lại ngay lập tức.

## Cách chạy Online với tên miền cố định (ngrok Static Domain)
1. Nhấn đúp `start-online.bat` (hoặc chạy `run-online.ps1`).
2. Máy chủ tự khởi động và mở tên miền cố định:
   `https://equivocal-unraveled-overstock.ngrok-free.dev`
   (cấu hình trong `data/ngrok.json`).
3. Giữ cửa sổ `start-online.bat` mở trong thời gian sử dụng để người ở xa và app điện thoại luôn kết nối được.

## Ứng dụng Android (.apk)
- File cài đặt: `Nhat-Ky-Chung.apk` (đã trỏ sẵn về tên miền cố định ở trên và tích hợp dịch vụ chạy nền báo thông báo khi có bài viết / hồi âm mới).
- Cài file `.apk` lên điện thoại Android, mở lên nhập tên hiển thị là dùng ngay.
