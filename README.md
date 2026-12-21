# THCT Clinic – Hệ thống đặt lịch và quản lý khám bệnh

> Khoá luận tốt nghiệp – Website phòng khám đa khoa: đặt lịch khám trực tuyến, thanh toán chuyển khoản, xếp hàng theo phòng, khám và kê đơn, quản lý hồ sơ y tế.

## Mục lục

1. [Giới thiệu](#1-giới-thiệu)
2. [Mục tiêu đề tài](#2-mục-tiêu-đề-tài)
3. [Chức năng theo vai trò](#3-chức-năng-theo-vai-trò)
4. [Quy trình khám bệnh](#4-quy-trình-khám-bệnh)
5. [Công nghệ sử dụng](#5-công-nghệ-sử-dụng)
6. [Hướng dẫn cài đặt và chạy](#6-hướng-dẫn-cài-đặt-và-chạy)
7. [Tài khoản dùng thử](#7-tài-khoản-dùng-thử)
8. [Lỗi thường gặp](#8-lỗi-thường-gặp)
9. [Cấu trúc thư mục](#9-cấu-trúc-thư-mục)

---

## 1. Giới thiệu

Ở nhiều phòng khám, bệnh nhân vẫn phải đến sớm, xếp hàng lấy số, chờ lâu mà không biết khi nào tới lượt; lễ tân ghi chép bằng tay, thông tin bệnh nhân và lịch sử khám nằm rải rác.

**THCT Clinic** số hoá toàn bộ quy trình đó trên một website:

- Bệnh nhân **đặt lịch trước** theo chuyên khoa, bác sĩ, khung giờ – qua form hoặc bằng cách **nhắn tin với Trợ lý AI "THCT"** ("Mai 9 giờ khám tai mũi họng bằng BHYT").
- Thanh toán phí khám bằng **chuyển khoản VietQR / SePay**, hệ thống **tự đối soát** khi tiền về.
- Đến bệnh viện chỉ cần đưa **mã QR** cho lễ tân check-in, nhận số thứ tự và theo dõi trên **màn hình hàng đợi**.
- Bác sĩ khám, ghi **hồ sơ y tế điện tử**, **kê đơn** từ danh mục thuốc, hẹn **tái khám**.
- Quản trị theo dõi **thống kê**: doanh thu, lượt khám, tỷ lệ bệnh nhân không đến khám.

## 2. Mục tiêu đề tài

- Giảm thời gian chờ đợi và tình trạng quá tải tại quầy tiếp đón.
- Hỗ trợ cả **khám dịch vụ** và **khám bảo hiểm y tế (BHYT)**, tính mức hưởng BHYT theo độ tuổi.
- Lưu trữ hồ sơ y tế tập trung, bệnh nhân tự xem lại lịch sử khám và đơn thuốc.
- Ứng dụng AI để việc đặt lịch tự nhiên như nhắn tin.
- Cung cấp số liệu thống kê giúp phòng khám ra quyết định.

## 3. Chức năng theo vai trò

### Bệnh nhân
- Đăng ký, đăng nhập, quên mật khẩu (OTP qua email); khai báo sức khoẻ: CCCD, nhóm máu, dị ứng, bệnh mãn tính, thẻ BHYT.
- Đặt lịch khám: chọn chuyên khoa → bác sĩ → ngày → khung giờ 30 phút (06:30–18:00), chọn khám dịch vụ hoặc BHYT.
- Đặt lịch bằng **Trợ lý AI "THCT"** (chat tiếng Việt, tự hiểu triệu chứng để gợi ý chuyên khoa).
- Thanh toán chuyển khoản bằng mã **VietQR** hoặc cổng **SePay**; nhận **email xác nhận kèm mã QR** check-in.
- "Lịch hẹn của tôi": xem, huỷ lịch, **đặt tái khám** theo lịch bác sĩ hẹn.
- Xem **hồ sơ y tế**, chẩn đoán, **đơn thuốc**, lịch sử thanh toán; nhận email **nhắc tái khám**.

### Lễ tân
- Tra cứu lịch hẹn theo mã đặt lịch / số điện thoại / quét QR, **check-in** và cấp số thứ tự.
- **Nhập và kiểm tra thẻ BHYT tại quầy** (kiểm tra định dạng và hạn thẻ ngay khi nhập).
- Đặt lịch hộ bệnh nhân, đánh dấu vắng mặt, **gọi lại bệnh nhân lỡ lượt**.

### Bác sĩ
- **Hàng đợi theo phòng**: gọi số tiếp theo, gọi lại, bỏ qua; số liệu đang chờ / đã khám.
- Khám bệnh: ghi triệu chứng, chẩn đoán, **kê đơn thuốc** từ danh mục (gợi ý tên, đơn giá, tồn kho), hẹn tái khám.
- Xem hồ sơ và lịch sử khám của bệnh nhân; tự cập nhật hồ sơ cá nhân của bác sĩ.

### Thu ngân
- Thu **phí khám** và **tiền thuốc** tại quầy; tồn kho thuốc tự trừ khi thu tiền.

### Quản trị viên
- Quản lý tài khoản, **bác sĩ** (ảnh, phòng khám, chuyên khoa), **chuyên khoa**, **bảng giá**, **danh mục thuốc**.
- Cấu hình **mức hưởng BHYT theo độ tuổi**.
- **Thống kê**: doanh thu phí khám / tiền thuốc, lượt khám, **biểu đồ tỷ lệ không đến khám** theo chuyên khoa và theo ngày.

### Màn hình hàng đợi (TV sảnh chờ)
- Hiển thị số đang được gọi, họ tên và phòng khám; có **loa đọc số** tự động.

## 4. Quy trình khám bệnh

```
Đặt lịch (web / Trợ lý AI)
   → Thanh toán chuyển khoản (khám dịch vụ)   |  Khám BHYT: không thanh toán online
   → Nhận email xác nhận + mã QR
   → Đến bệnh viện: lễ tân quét QR, check-in, (nhập thẻ BHYT) → nhận số thứ tự
   → Chờ trên màn hình hàng đợi → bác sĩ gọi số
   → Khám, ghi hồ sơ, kê đơn, hẹn tái khám
   → Thu ngân thu tiền thuốc → nhận thuốc
   → Email nhắc tái khám → đặt lịch tái khám
```

## 5. Công nghệ sử dụng

| Thành phần | Công nghệ |
|---|---|
| Giao diện | React (Create React App), CSS thuần |
| Máy chủ | Node.js, Express, JWT, bcrypt |
| Cơ sở dữ liệu | MySQL / MariaDB (XAMPP) |
| Email | Nodemailer (Gmail SMTP) |
| Thanh toán | VietQR, SePay (webhook tự đối soát) |
| Trí tuệ nhân tạo | Claude API (Anthropic) – Trợ lý đặt lịch |

## 6. Hướng dẫn cài đặt và chạy

### Yêu cầu

- [Node.js](https://nodejs.org) 18 trở lên
- [XAMPP](https://www.apachefriends.org) (MySQL / MariaDB)
- Git

### Bước 1 – Tải mã nguồn

```bash
git clone https://github.com/22002205dochitung/KLTN_CLINIC.git
cd KLTN_CLINIC
```

### Bước 2 – Tạo database

1. Mở **XAMPP Control Panel**, bấm **Start** ở dòng MySQL.
2. Dự án dùng MySQL **cổng 3307**. Nếu MySQL của bạn chạy cổng 3306, chọn một trong hai cách:
   - sửa `DB_PORT=3306` trong file `backend/.env`, hoặc
   - trong XAMPP bấm **Config > my.ini** của MySQL, đổi `port=3306` thành `port=3307` (2 chỗ) rồi Stop/Start lại MySQL.
3. Nhập database: mở **phpMyAdmin** (http://localhost/phpmyadmin) → tab **Import** → chọn file `database/kltn_clinic.sql` → **Import**.
   Hoặc dùng dòng lệnh:

   ```bash
   C:\xampp\mysql\bin\mysql.exe -u root -P 3307 < database/kltn_clinic.sql
   ```

   File này tự tạo database `kltn_clinic` cùng toàn bộ bảng và dữ liệu mẫu (bác sĩ, chuyên khoa, thuốc, tài khoản demo).

### Bước 3 – Cài thư viện

```bash
cd backend
npm install
cd ../frontend
npm install
cd ..
```

### Bước 4 – Kiểm tra cấu hình `backend/.env`

| Biến | Ý nghĩa |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` | Kết nối MySQL (mặc định `localhost`, `3307`, `root`, không mật khẩu) |
| `APP_URL` | Địa chỉ trang web dùng trong link email. Chạy trên máy mình: `APP_URL=http://localhost:3000` |
| `SMTP_*` | Gmail gửi email (để trống: app vẫn chạy, chỉ không gửi email) |
| `ANTHROPIC_API_KEY` | Khoá Claude cho Trợ lý AI (tạo tại console.anthropic.com; để trống: trợ lý không hoạt động) |
| `SEPAY_*`, `BANK_*` | Tài khoản nhận chuyển khoản và cổng SePay |

### Bước 5 – Chạy

**Cách nhanh (Windows):** nhấp đúp `start.bat` ở thư mục gốc – mở 2 cửa sổ chạy backend và frontend.

**Hoặc chạy tay** bằng 2 cửa sổ terminal:

```bash
# Cửa sổ 1 – backend (http://localhost:5000)
cd backend
npm start

# Cửa sổ 2 – frontend (http://localhost:3000)
cd frontend
npm start
```

Đợi 10–20 giây rồi mở **http://localhost:3000**.
Màn hình hàng đợi cho TV sảnh chờ: **http://localhost:3000/?page=queue-board**

## 7. Tài khoản dùng thử

Mật khẩu chung: **Password123!**

| Vai trò | Email |
|---|---|
| Quản trị | admin@clinic.com |
| Lễ tân | letan@gmail.com |
| Bác sĩ | bsphong@clinic.com |
| Bác sĩ | bshieu@clinic.com |
| Bác sĩ | bsgiang@clinic.com |
| Bác sĩ | bshoa@clinic.com |
| Bệnh nhân | vanan@gmail.com |
| Bệnh nhân | thibinh@gmail.com |
| Bệnh nhân | minhchau@gmail.com |

## 8. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Backend báo `ECONNREFUSED`, không kết nối được database | MySQL chưa Start trong XAMPP hoặc sai cổng – xem Bước 2 |
| `Unknown database 'kltn_clinic'` | Chưa import `database/kltn_clinic.sql` |
| Cổng 3000 hoặc 5000 đang bị dùng | Tắt chương trình chiếm cổng, hoặc đổi `PORT` trong `backend/.env` |
| Không chọn được khung giờ | Giờ khám 06:30–18:00; khung giờ đã qua trong ngày không đặt được |
| Trợ lý AI không trả lời | Chưa có `ANTHROPIC_API_KEY` trong `backend/.env` |

## 9. Cấu trúc thư mục

```
backend/     API Express (controllers, services, routes, config)
frontend/    Giao diện React
database/    kltn_clinic.sql – toàn bộ cấu trúc và dữ liệu
deploy/      Script đóng gói, xuất database, cấu hình triển khai VPS
start.bat    Chạy nhanh backend + frontend trên Windows
```
