# THCT Clinic – Hệ thống đặt lịch và quản lý khám bệnh

Khoá luận tốt nghiệp: website phòng khám cho phép bệnh nhân đặt lịch khám (form thường hoặc Trợ lý AI "Khỉ"), thanh toán chuyển khoản VietQR / SePay, xếp hàng theo phòng, bác sĩ khám – kê đơn, lễ tân check-in bằng mã QR, thu ngân thu tiền và quản trị xem thống kê.

## Vai trò trong hệ thống

| Vai trò | Chức năng chính |
|---|---|
| Bệnh nhân | Đặt lịch khám dịch vụ / BHYT, thanh toán online, xem lịch hẹn, hồ sơ y tế, đơn thuốc, đặt tái khám |
| Lễ tân | Tra cứu – check-in bằng QR, nhập thẻ BHYT tại quầy, đặt lịch hộ, gọi lại bệnh nhân lỡ lượt |
| Bác sĩ | Hàng đợi theo phòng, gọi số, khám bệnh, ghi hồ sơ, kê đơn thuốc, hẹn tái khám |
| Thu ngân | Thu phí khám và tiền thuốc tại quầy |
| Quản trị | Quản lý bác sĩ, chuyên khoa, danh mục thuốc, mức hưởng BHYT, thống kê (doanh thu, tỷ lệ không đến khám) |

## Công nghệ

- **Frontend:** React (Create React App)
- **Backend:** Node.js + Express
- **Database:** MySQL / MariaDB (XAMPP)
- **Khác:** Nodemailer (email xác nhận, nhắc tái khám), VietQR + SePay (thanh toán), Claude API (Trợ lý AI đặt lịch)

## Yêu cầu cài đặt

- [Node.js](https://nodejs.org) 18 trở lên
- [XAMPP](https://www.apachefriends.org) (dùng MySQL / MariaDB)
- Git

## Cách chạy dự án

### 1. Tải mã nguồn

```bash
git clone https://github.com/22002205dochitung/KLTN_CLINIC.git
cd KLTN_CLINIC
```

### 2. Tạo database

1. Mở **XAMPP Control Panel**, bấm **Start** ở dòng MySQL.
2. Dự án dùng MySQL ở **cổng 3307**. Nếu MySQL của bạn chạy cổng 3306 thì làm một trong hai cách:
   - sửa `DB_PORT=3306` trong file `backend/.env`, hoặc
   - trong XAMPP bấm **Config > my.ini** của MySQL, đổi `port=3306` thành `port=3307` (2 chỗ) rồi Stop/Start lại MySQL.
3. Nhập database: mở **phpMyAdmin** (http://localhost/phpmyadmin) > tab **Import** > chọn file `database/kltn_clinic.sql` > **Import**.
   Hoặc dùng dòng lệnh:

   ```bash
   C:\xampp\mysql\bin\mysql.exe -u root -P 3307 < database/kltn_clinic.sql
   ```

   File này tự tạo database `kltn_clinic` kèm đầy đủ bảng và dữ liệu mẫu.

### 3. Cài thư viện

```bash
cd backend
npm install
cd ../frontend
npm install
cd ..
```

### 4. Kiểm tra cấu hình

File `backend/.env` đã có sẵn. Thường chỉ cần kiểm tra:

| Biến | Ý nghĩa |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` | Kết nối MySQL (mặc định `localhost`, `3307`, `root`, không mật khẩu) |
| `APP_URL` | Địa chỉ trang web dùng trong link gửi qua email. Chạy trên máy mình thì đặt `APP_URL=http://localhost:3000` |
| `SMTP_*` | Tài khoản Gmail gửi email (để trống thì app vẫn chạy, chỉ không gửi email) |
| `ANTHROPIC_API_KEY` | Khoá Claude cho Trợ lý AI đặt lịch (để trống thì trợ lý không hoạt động) |
| `SEPAY_*`, `BANK_*` | Tài khoản nhận chuyển khoản và cổng SePay |

### 5. Chạy

**Cách nhanh (Windows):** nhấp đúp file `start.bat` ở thư mục gốc. Nó mở 2 cửa sổ chạy backend và frontend.

**Hoặc chạy tay** bằng 2 cửa sổ terminal:

```bash
# Cửa sổ 1 – backend (http://localhost:5000)
cd backend
npm start

# Cửa sổ 2 – frontend (http://localhost:3000)
cd frontend
npm start
```

Đợi khoảng 10–20 giây rồi mở **http://localhost:3000**.

## Tài khoản dùng thử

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

Màn hình hàng đợi cho TV sảnh chờ: http://localhost:3000/?page=queue-board

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Backend báo `ECONNREFUSED` / không kết nối được database | MySQL chưa Start trong XAMPP, hoặc sai cổng – xem bước 2 |
| `Unknown database 'kltn_clinic'` | Chưa import `database/kltn_clinic.sql` |
| Cổng 3000 hoặc 5000 đang bị dùng | Tắt chương trình đang chiếm cổng, hoặc đổi `PORT` trong `backend/.env` |
| Không đặt được lịch vì hết giờ | Giờ khám 06:30–18:00; khung giờ đã qua trong ngày không đặt được |

## Cấu trúc thư mục

```
backend/     API Express (controllers, services, routes, config)
frontend/    Giao diện React
database/    kltn_clinic.sql – toàn bộ cấu trúc và dữ liệu
deploy/      Script đóng gói, xuất database, cấu hình triển khai VPS
start.bat    Chạy nhanh backend + frontend trên Windows
```
