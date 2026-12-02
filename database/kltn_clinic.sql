-- ==================================================================================
--  THCT Clinic – database đầy đủ (1 file duy nhất): cấu trúc + dữ liệu để chạy app
--  Nhập: phpMyAdmin > Import file này   hoặc   mysql -u root < kltn_clinic.sql
--  Tạo sẵn database `kltn_clinic`. Tài khoản demo: admin@clinic.com / Password123!
-- ==================================================================================
SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS `kltn_clinic` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `kltn_clinic`;
SET FOREIGN_KEY_CHECKS = 0;

-- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
--
-- Host: 127.0.0.1    Database: kltn_clinic
-- ------------------------------------------------------
-- Server version	10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `ai_chat_messages`
--

DROP TABLE IF EXISTS `ai_chat_messages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ai_chat_messages` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `patient_id` int(11) NOT NULL COMMENT 'Bệnh nhân trò chuyện (tài khoản đã đăng nhập)',
  `sender` enum('patient','ai') NOT NULL COMMENT 'Bệnh nhân / Trợ lý AI',
  `content` text NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_ai_chat_patient` (`patient_id`,`created_at`),
  CONSTRAINT `fk_ai_chat_patient` FOREIGN KEY (`patient_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=96 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `appointment_reviews`
--

DROP TABLE IF EXISTS `appointment_reviews`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `appointment_reviews` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `appointment_id` int(11) NOT NULL,
  `patient_id` int(11) NOT NULL,
  `doctor_id` int(11) NOT NULL,
  `rating` tinyint(4) NOT NULL,
  `comment` varchar(500) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_review_appointment` (`appointment_id`),
  KEY `idx_review_doctor` (`doctor_id`),
  CONSTRAINT `fk_review_appointment` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_review_doctor` FOREIGN KEY (`doctor_id`) REFERENCES `doctors` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_review_rating` CHECK (`rating` between 1 and 5)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `appointments`
--

DROP TABLE IF EXISTS `appointments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `appointments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `patient_id` int(11) DEFAULT NULL,
  `doctor_id` int(11) DEFAULT NULL,
  `appointment_date` date NOT NULL,
  `time_slot` varchar(20) NOT NULL,
  `qr_code_token` varchar(255) NOT NULL,
  `booking_code` varchar(32) DEFAULT NULL,
  `status` enum('booked','checked_in','completed','cancelled') DEFAULT 'booked',
  `checked_in_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `symptoms` text DEFAULT NULL,
  `consultation_fee` decimal(10,2) DEFAULT NULL,
  `fee_before_insurance` decimal(10,2) DEFAULT NULL,
  `insurance_discount_percent` tinyint(3) unsigned DEFAULT NULL,
  `payment_status` enum('unpaid','paid','refunded') NOT NULL DEFAULT 'unpaid',
  `payment_method` enum('cash','bank_transfer','card','momo','vnpay') DEFAULT NULL,
  `transfer_reported_at` timestamp NULL DEFAULT NULL,
  `called_at` datetime DEFAULT NULL COMMENT 'Lần gọi số gần nhất',
  `call_count` int(11) NOT NULL DEFAULT 0 COMMENT 'Số lần đã gọi',
  `skipped_at` datetime DEFAULT NULL COMMENT 'Bác sĩ đánh dấu vắng mặt khi gọi',
  `booking_source` varchar(30) DEFAULT NULL COMMENT 'NULL = tự chọn; specialty / slot / followup = đặt từ gợi ý',
  `exam_type` enum('service','insurance') NOT NULL DEFAULT 'service' COMMENT 'Khám dịch vụ / khám BHYT',
  `insurance_number` varchar(15) DEFAULT NULL COMMENT 'Số thẻ BHYT (15 ký tự)',
  `insurance_expiry` date DEFAULT NULL COMMENT 'Hạn sử dụng thẻ BHYT',
  `hold_expires_at` datetime DEFAULT NULL COMMENT 'Chuyển khoản online: hết hạn giữ chỗ nếu chưa thanh toán',
  `insurance_verify_status` enum('pending','verified','invalid') DEFAULT NULL COMMENT 'Khám BHYT: chưa xác minh (NULL/pending) / đã xác minh / không hợp lệ',
  `insurance_verify_note` varchar(255) DEFAULT NULL COMMENT 'Lý do thẻ BHYT không hợp lệ',
  `insurance_verified_by` int(11) DEFAULT NULL COMMENT 'Lễ tân/quản trị viên đã xác minh',
  `insurance_verified_at` datetime DEFAULT NULL,
  `reminder_day_sent_at` datetime DEFAULT NULL COMMENT 'Đã gửi mail nhắc trước 1 ngày',
  `reminder_soon_sent_at` datetime DEFAULT NULL COMMENT 'Đã gửi mail nhắc trước giờ khám',
  PRIMARY KEY (`id`),
  UNIQUE KEY `qr_code_token` (`qr_code_token`),
  UNIQUE KEY `uq_booking_code` (`booking_code`),
  KEY `patient_id` (`patient_id`),
  KEY `doctor_id` (`doctor_id`),
  KEY `idx_appointments_payment` (`payment_status`,`created_at`),
  KEY `idx_appointments_queue` (`doctor_id`,`appointment_date`,`status`,`checked_in_at`),
  KEY `idx_appt_queue_call` (`doctor_id`,`appointment_date`,`status`,`called_at`),
  KEY `idx_appt_hold` (`hold_expires_at`,`payment_status`,`status`),
  CONSTRAINT `appointments_ibfk_1` FOREIGN KEY (`patient_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `appointments_ibfk_2` FOREIGN KEY (`doctor_id`) REFERENCES `doctors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=310 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `audit_logs`
--

DROP TABLE IF EXISTS `audit_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `audit_logs` (
  `log_id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `event_type` varchar(50) NOT NULL,
  `event_details` text DEFAULT NULL,
  `ip_address` varchar(45) DEFAULT NULL,
  `user_agent` text DEFAULT NULL,
  `timestamp` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`log_id`),
  KEY `idx_audit_event` (`event_type`,`timestamp`),
  KEY `idx_audit_user` (`user_id`,`timestamp`)
) ENGINE=InnoDB AUTO_INCREMENT=386 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Nhật ký hoạt động nghiệp vụ';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `auth_audit_logs`
--

DROP TABLE IF EXISTS `auth_audit_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `auth_audit_logs` (
  `log_id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `action` varchar(50) NOT NULL,
  `ip_address` varchar(45) NOT NULL,
  `user_agent` text DEFAULT NULL,
  `success` tinyint(1) NOT NULL,
  `failure_reason` varchar(255) DEFAULT NULL,
  `timestamp` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`log_id`),
  KEY `idx_audit_user` (`user_id`),
  KEY `idx_audit_action` (`action`),
  KEY `idx_audit_timestamp` (`timestamp`),
  KEY `idx_audit_ip` (`ip_address`),
  CONSTRAINT `auth_audit_logs_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=785 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `booking_counters`
--

DROP TABLE IF EXISTS `booking_counters`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `booking_counters` (
  `department_id` int(11) NOT NULL,
  `visit_date` date NOT NULL,
  `last_no` int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY (`department_id`,`visit_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `consultation_fees`
--

DROP TABLE IF EXISTS `consultation_fees`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `consultation_fees` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `department_id` int(11) NOT NULL,
  `fee_amount` decimal(10,2) NOT NULL COMMENT 'Phí khám (VNĐ)',
  `description` varchar(255) DEFAULT NULL,
  `effective_from` date NOT NULL DEFAULT curdate(),
  `effective_to` date DEFAULT NULL,
  `is_active` tinyint(1) DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_consultation_fees_dept` (`department_id`,`is_active`),
  CONSTRAINT `consultation_fees_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Bảng giá khám theo chuyên khoa';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `departments`
--

DROP TABLE IF EXISTS `departments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `departments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(150) NOT NULL,
  `code` varchar(10) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `keywords` varchar(1000) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `doctor_leaves`
--

DROP TABLE IF EXISTS `doctor_leaves`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `doctor_leaves` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `doctor_id` int(11) NOT NULL,
  `leave_date` date NOT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_doctor_leave` (`doctor_id`,`leave_date`),
  KEY `idx_leave_date` (`leave_date`),
  CONSTRAINT `fk_leave_doctor` FOREIGN KEY (`doctor_id`) REFERENCES `doctors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `doctor_photos`
--

DROP TABLE IF EXISTS `doctor_photos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `doctor_photos` (
  `doctor_id` int(11) NOT NULL,
  `mime` varchar(20) NOT NULL,
  `data` mediumblob NOT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`doctor_id`),
  CONSTRAINT `fk_doctor_photos_doctor` FOREIGN KEY (`doctor_id`) REFERENCES `doctors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `doctor_shifts`
--

DROP TABLE IF EXISTS `doctor_shifts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `doctor_shifts` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `doctor_id` int(11) NOT NULL,
  `weekday` tinyint(4) DEFAULT NULL,
  `work_date` date DEFAULT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `note` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_shift_doctor` (`doctor_id`,`weekday`,`work_date`),
  CONSTRAINT `fk_shift_doctor` FOREIGN KEY (`doctor_id`) REFERENCES `doctors` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_shift_kind` CHECK (`weekday` is null <> (`work_date` is null)),
  CONSTRAINT `chk_shift_weekday` CHECK (`weekday` is null or `weekday` between 0 and 6),
  CONSTRAINT `chk_shift_time` CHECK (`start_time` < `end_time`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `doctors`
--

DROP TABLE IF EXISTS `doctors`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `doctors` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `department_id` int(11) DEFAULT NULL,
  `degree` varchar(50) DEFAULT NULL,
  `room` varchar(20) DEFAULT NULL COMMENT 'Số phòng khám, VD 101',
  `bio` text DEFAULT NULL COMMENT 'Giới thiệu bác sĩ',
  `experience_years` int(11) DEFAULT NULL COMMENT 'Số năm kinh nghiệm',
  `expertise` varchar(255) DEFAULT NULL COMMENT 'Thế mạnh chuyên môn, cách nhau dấu phẩy',
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `department_id` (`department_id`),
  CONSTRAINT `doctors_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `doctors_ibfk_2` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=153 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `insurance_age_discounts`
--

DROP TABLE IF EXISTS `insurance_age_discounts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `insurance_age_discounts` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `min_age` tinyint(3) unsigned NOT NULL,
  `max_age` tinyint(3) unsigned DEFAULT NULL COMMENT 'NULL = không giới hạn trên',
  `discount_percent` tinyint(3) unsigned NOT NULL,
  `label` varchar(100) DEFAULT NULL,
  `updated_by` int(11) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  CONSTRAINT `CONSTRAINT_1` CHECK (`discount_percent` <= 100),
  CONSTRAINT `CONSTRAINT_2` CHECK (`max_age` is null or `max_age` >= `min_age`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `medical_records`
--

DROP TABLE IF EXISTS `medical_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `medical_records` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `appointment_id` int(11) DEFAULT NULL,
  `symptoms` text DEFAULT NULL,
  `diagnosis` text DEFAULT NULL,
  `note` text DEFAULT NULL,
  `reexamination_date` date DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `medication_total` decimal(10,2) NOT NULL DEFAULT 0.00 COMMENT 'Tổng tiền thuốc',
  `medication_payment_status` enum('unpaid','paid','partial','refunded') NOT NULL DEFAULT 'unpaid' COMMENT 'Trạng thái thanh toán thuốc',
  `medication_payment_method` enum('cash','bank_transfer','card','momo','vnpay') DEFAULT NULL,
  `medication_paid_at` timestamp NULL DEFAULT NULL,
  `followup_reminded_at` datetime DEFAULT NULL COMMENT 'Đã gửi mail nhắc tái khám (KetQuaKham.daNhacTaiKham)',
  `followup_notified_at` datetime DEFAULT NULL COMMENT 'Đã gửi mail báo bác sĩ hẹn tái khám',
  PRIMARY KEY (`id`),
  UNIQUE KEY `appointment_id` (`appointment_id`),
  KEY `idx_medical_payment` (`medication_payment_status`,`created_at`),
  CONSTRAINT `medical_records_ibfk_1` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=34 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `medicines`
--

DROP TABLE IF EXISTS `medicines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `medicines` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(150) NOT NULL,
  `unit` varchar(30) NOT NULL DEFAULT 'viên',
  `price` decimal(10,2) NOT NULL DEFAULT 0.00,
  `stock` int(11) NOT NULL DEFAULT 0,
  `min_stock` int(11) NOT NULL DEFAULT 20,
  `active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_medicine_name` (`name`),
  CONSTRAINT `chk_medicine_stock` CHECK (`stock` >= 0),
  CONSTRAINT `chk_medicine_price` CHECK (`price` >= 0)
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `otp_codes`
--

DROP TABLE IF EXISTS `otp_codes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `otp_codes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `purpose` varchar(20) NOT NULL DEFAULT 'register',
  `code_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `attempts` int(11) NOT NULL DEFAULT 0,
  `consumed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_otp_user` (`user_id`,`purpose`,`created_at`),
  CONSTRAINT `fk_otp_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `payment_transactions`
--

DROP TABLE IF EXISTS `payment_transactions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `payment_transactions` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `transaction_type` enum('consultation','medication','other') NOT NULL COMMENT 'Loại thanh toán',
  `reference_id` int(11) NOT NULL COMMENT 'ID tham chiếu (appointment_id hoặc medical_record_id)',
  `patient_id` int(11) NOT NULL,
  `amount` decimal(10,2) NOT NULL COMMENT 'Số tiền',
  `payment_method` enum('cash','bank_transfer','card','momo','vnpay') NOT NULL DEFAULT 'cash',
  `payment_status` enum('pending','completed','failed','refunded') NOT NULL DEFAULT 'pending',
  `paid_at` timestamp NULL DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL COMMENT 'Người tạo giao dịch (receptionist/admin)',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `bank_reference` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_bank_reference` (`bank_reference`),
  KEY `created_by` (`created_by`),
  KEY `idx_reference` (`transaction_type`,`reference_id`),
  KEY `idx_patient` (`patient_id`),
  KEY `idx_status` (`payment_status`),
  CONSTRAINT `payment_transactions_ibfk_1` FOREIGN KEY (`patient_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `payment_transactions_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=26 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Giao dịch thanh toán';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `prescription_templates`
--

DROP TABLE IF EXISTS `prescription_templates`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `prescription_templates` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `doctor_id` int(11) NOT NULL,
  `name` varchar(120) NOT NULL,
  `category` varchar(60) DEFAULT NULL COMMENT 'Loại bệnh / nhóm bệnh, VD: Hô hấp, Tiêu hóa',
  `diagnosis` varchar(255) DEFAULT NULL,
  `items` longtext NOT NULL,
  `use_count` int(11) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_template_name` (`doctor_id`,`name`),
  KEY `idx_template_category` (`doctor_id`,`category`),
  CONSTRAINT `fk_template_doctor` FOREIGN KEY (`doctor_id`) REFERENCES `doctors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `prescriptions`
--

DROP TABLE IF EXISTS `prescriptions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `prescriptions` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `medical_record_id` int(11) DEFAULT NULL,
  `medicine_id` int(11) DEFAULT NULL,
  `medicine_name` varchar(150) NOT NULL,
  `dosage` varchar(100) NOT NULL,
  `quantity` int(11) NOT NULL,
  `unit` varchar(30) DEFAULT NULL,
  `instructions` text DEFAULT NULL,
  `unit_price` decimal(10,2) DEFAULT NULL COMMENT 'Đơn giá (VNĐ)',
  `dispensed_quantity` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `medical_record_id` (`medical_record_id`),
  CONSTRAINT `prescriptions_ibfk_1` FOREIGN KEY (`medical_record_id`) REFERENCES `medical_records` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `recommendation_settings`
--

DROP TABLE IF EXISTS `recommendation_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `recommendation_settings` (
  `setting_key` varchar(50) NOT NULL,
  `setting_value` varchar(100) NOT NULL,
  `label` varchar(200) NOT NULL,
  `updated_by` int(11) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `stock_movements`
--

DROP TABLE IF EXISTS `stock_movements`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `stock_movements` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `medicine_id` int(11) NOT NULL,
  `quantity_change` int(11) NOT NULL,
  `stock_after` int(11) NOT NULL,
  `reason` enum('import','dispense','adjust','return') NOT NULL,
  `medical_record_id` int(11) DEFAULT NULL,
  `note` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_movement_medicine` (`medicine_id`,`created_at`),
  CONSTRAINT `fk_movement_medicine` FOREIGN KEY (`medicine_id`) REFERENCES `medicines` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `user_sessions`
--

DROP TABLE IF EXISTS `user_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `user_sessions` (
  `session_id` varchar(255) NOT NULL,
  `user_id` int(11) NOT NULL,
  `token_hash` varchar(255) NOT NULL,
  `expires_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `is_active` tinyint(1) DEFAULT 1,
  PRIMARY KEY (`session_id`),
  KEY `idx_user_sessions_user` (`user_id`),
  KEY `idx_user_sessions_expires` (`expires_at`),
  KEY `idx_user_sessions_token` (`token_hash`),
  CONSTRAINT `user_sessions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `fullname` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `phone` varchar(15) NOT NULL,
  `citizen_id` varchar(12) DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `blood_type` varchar(5) DEFAULT NULL,
  `allergies` varchar(500) DEFAULT NULL,
  `chronic_conditions` varchar(500) DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `role` enum('patient','receptionist','doctor','admin') DEFAULT 'patient',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `email_verified` tinyint(1) DEFAULT 0,
  `last_login` timestamp NULL DEFAULT NULL,
  `login_attempts` int(11) DEFAULT 0,
  `locked_until` timestamp NULL DEFAULT NULL,
  `password_reset_token` varchar(255) DEFAULT NULL,
  `password_reset_expires` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `gender` enum('male','female','other') DEFAULT NULL,
  `otp_required` tinyint(1) NOT NULL DEFAULT 0,
  `insurance_number` varchar(15) DEFAULT NULL COMMENT 'Số thẻ BHYT (15 ký tự)',
  `insurance_expiry` date DEFAULT NULL COMMENT 'Hạn sử dụng thẻ BHYT',
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `phone` (`phone`),
  UNIQUE KEY `uq_users_citizen_id` (`citizen_id`),
  KEY `idx_users_email_verified` (`email`,`email_verified`),
  KEY `idx_users_reset_token` (`password_reset_token`),
  KEY `idx_users_locked_until` (`locked_until`)
) ENGINE=InnoDB AUTO_INCREMENT=431 DEFAULT CHARSET=utf8 COLLATE=utf8_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed

-- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
--
-- Host: 127.0.0.1    Database: kltn_clinic
-- ------------------------------------------------------
-- Server version	10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Dumping data for table `appointment_reviews`
--

LOCK TABLES `appointment_reviews` WRITE;
/*!40000 ALTER TABLE `appointment_reviews` DISABLE KEYS */;
INSERT INTO `appointment_reviews` VALUES (6,213,1,99,5,NULL,'2026-11-26 17:28:19',NULL);
/*!40000 ALTER TABLE `appointment_reviews` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `appointments`
--

LOCK TABLES `appointments` WRITE;
/*!40000 ALTER TABLE `appointments` DISABLE KEYS */;
INSERT INTO `appointments` VALUES (15,1,1,'2026-11-10','17:00-17:30','j2ziQ5qC_j5T_zJ0yP6ZBBNLT1Bx1SZtaprBhxNuRPU','261110-NTQ-001','booked',NULL,'2026-11-08 10:42:16',NULL,NULL,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(16,1,1,'2026-11-20','08:00-08:30','v6SoLNd64GgWbjF7YtgvBxsJpsfOADC_JabRtL-89oU','261120-NTQ-001','booked',NULL,'2026-11-08 10:47:28',NULL,NULL,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(17,1,3,'2026-11-19','08:00-08:30','3WnLzKP-mlPA3T9HrDm5N6_aCsLaP4SL-Gdq8_RpfTs','261119-NGTQ-001','booked',NULL,'2026-11-08 11:10:00',NULL,NULL,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(18,1,3,'2026-11-10','14:00-14:30','7mvZlZkb4MAPwigOQCwQW0gfITalVu8lEKYwIlV1ryQ','261110-NGTQ-001','booked',NULL,'2026-11-08 11:16:42',NULL,200000.00,NULL,NULL,'paid','momo',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(19,1,1,'2026-11-10','08:00-08:30','n_PcT7Z_Z2Vw4nNZY-ugUctI56bBxBXO6NZSSblASUs','261110-NTQ-002','booked',NULL,'2026-11-08 11:22:38',NULL,150000.00,NULL,NULL,'paid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(20,1,1,'2026-11-09','08:00-08:30','alEnIamh6rLUqaY6TKUBaOqzAJaW1F4Vf_taSdNExpI','261109-NTQ-001','booked',NULL,'2026-11-08 11:27:28',NULL,150000.00,NULL,NULL,'paid','cash',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(21,1,3,'2026-11-20','14:00-14:30','qOXCWd7dLFIdzkZ1j82aVr_8LvgPLMwpcwM-jmY7_x8','261120-NGTQ-001','booked',NULL,'2026-11-08 11:29:06',NULL,200000.00,NULL,NULL,'paid','card',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(22,1,3,'2026-11-19','08:00-08:30','m_MVePYSEUpU9TuR-LKGfw2EOb0ddxu1OyTwot5TfOc','261119-NGTQ-002','cancelled',NULL,'2026-11-08 11:33:35',NULL,NULL,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(23,1,5,'2026-11-25','14:00-14:30','IavjCWVCbHudEvHGSQPZb0Zw1FncAKxKkfPz27Q_H2A','261125-NTQ-001','cancelled',NULL,'2026-11-08 11:34:33',NULL,NULL,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(24,1,5,'2026-11-12','14:00-14:30','fSHSiBFDF-v1-kin_S9QKGxxcNc7vsUdWbQAgZCtEcU','261112-NTQ-001','checked_in','2026-11-12 04:49:15','2026-11-08 11:36:16',NULL,150000.00,NULL,NULL,'paid','vnpay',NULL,'2026-11-12 17:37:31',17,'2026-11-12 17:37:47',NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(25,41,1,'2026-11-13','14:00-14:30','AJf9f_btYxeG-fAMOiqCJQmVInaBmDOeaKztcUKHv58','261113-NTQ-001','booked',NULL,'2026-11-08 13:54:37',NULL,NULL,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(26,1,3,'2026-11-11','08:00-08:30','-cGxo90aKETZ1VUNWJoD8nTCl1D_dxILqgB25ig_znE','261111-NGTQ-001','booked',NULL,'2026-11-08 16:42:56','Đăng ký từ form đơn giản',150000.00,NULL,NULL,'paid','cash',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(27,43,6,'2026-11-17','17:00-17:30','gJIp0QBT6eYzN1F3czE0Q14RQCTJkOIPz2_uRtU-jr4','261117-NTQ-001','booked',NULL,'2026-11-08 17:25:49','Đăng ký từ form đơn giản',150000.00,NULL,NULL,'paid','cash',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(46,1,1,'2026-11-10','08:30-09:00','-2T2SjcfCSI5_OXJJSOk9qeQIiaokVuv8FZPn-lwAI0','261110-NTQ-003','booked',NULL,'2026-11-09 05:38:15',NULL,150000.00,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(47,1,5,'2026-11-11','09:00-09:30','1oYqRQwe-9tw_l9cjDvqT4qEHHBBw-YV3DVgX0JzY_o','261111-NTQ-001','booked',NULL,'2026-11-09 06:11:09',NULL,150000.00,NULL,NULL,'unpaid',NULL,NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(50,1,1,'2026-11-09','16:00-16:30','yCEnJEisuobOLtMdfYMqyYMVzAzCSsj52ChhQxe7ZS0','261109-NTQ-002','checked_in','2026-11-09 08:40:05','2026-11-09 08:39:39',NULL,150000.00,NULL,NULL,'paid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(55,1,1,'2026-11-10','09:00-09:30','3CysJ9q1LSYUszpm0jLUrNXUn6pESB7y_B9MHY8ai6o','261110-NTQ-004','booked',NULL,'2026-11-09 10:10:25',NULL,150000.00,NULL,NULL,'paid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(60,1,3,'2026-11-10','08:00-08:30','Dbh3cu_YU_unjkDybn_9TJGagYOfYKtM3lR1m5wtv_Q','261110-NGTQ-002','booked',NULL,'2026-11-09 10:29:32',NULL,200000.00,NULL,NULL,'paid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(61,1,3,'2026-11-10','15:00-15:30','xpOXYvn6tWXoGu2svoPk1fNWnnjZ_rqHEcLtLJXXH7o','261110-NGTQ-003','booked',NULL,'2026-11-09 10:40:35',NULL,200000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(64,1,2,'2026-11-11','15:00-15:30','oZEKdc7lKwnP-W_QhS59jci31iA6RZKqSvQEEK2nogI','261111-TM-001','booked',NULL,'2026-11-09 10:55:17',NULL,250000.00,NULL,NULL,'paid','bank_transfer','2026-11-09 10:55:33',NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(65,1,3,'2026-12-12','08:00-08:30','-ktrqkFLLFxsDTQNkn7z0lMjCPyXtCPTP9310qSU5bw','261212-NGTQ-001','booked',NULL,'2026-11-09 10:57:03',NULL,200000.00,NULL,NULL,'paid','bank_transfer','2026-11-09 10:57:34',NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(103,1,6,'2026-11-13','09:00-09:30','zTTdJS9JCbNzicb4aTTFfyL3NCU6BzMk97EcMRUQwno','261113-NTQ-002','booked',NULL,'2026-11-12 04:47:14',NULL,150000.00,NULL,NULL,'paid','bank_transfer','2026-11-12 10:41:10',NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(104,1,4,'2026-11-13','08:30-09:00','xI0pmE561NQ07Vd0AetL5wEQWfl5FqbM7DOrXvhVXAU','261113-TM-001','booked',NULL,'2026-11-12 04:53:01',NULL,250000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(142,1,6,'2026-11-13','08:00-08:30','yvnGN0WDLOm_ssnJtFsYrstNIcnDojaMr3JNa9sSP30','261113-NTQ-003','booked',NULL,'2026-11-12 10:39:53',NULL,150000.00,NULL,NULL,'paid','bank_transfer','2026-11-12 10:39:57',NULL,0,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(178,1,77,'2026-12-01','09:00-09:30','I31pL4C5p9mSEhfDS94D-K3Nm7wsrflFJpcGCAM6oBw','261201-TMH-001','booked',NULL,'2026-11-23 10:05:14','ho, đau cổ họng',200000.00,NULL,NULL,'paid','bank_transfer','2026-11-23 10:05:38',NULL,0,NULL,'slot','service',NULL,NULL,'2026-11-23 17:20:14',NULL,NULL,NULL,NULL,NULL,NULL),(181,1,92,'2026-11-24','08:00-08:30','JtoChqRgFtZL5MH2fN5kdXRka4Gqy93nFQ2deR4tJLo','261124-NHI-001','cancelled',NULL,'2026-11-23 10:46:40',NULL,180000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,'slot','service',NULL,NULL,'2026-11-23 18:01:40',NULL,NULL,NULL,NULL,NULL,NULL),(183,1,50,'2026-11-24','08:00-08:30','3WA_Ha8rVgSw8S1y5z6zHBv6OIeoArJGmfTj1cXz14o','261124-NGTQ-001','cancelled',NULL,'2026-11-23 14:46:27','đau lưng',200000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,'slot','service',NULL,NULL,'2026-11-23 22:01:27',NULL,NULL,NULL,NULL,NULL,NULL),(184,278,68,'2026-11-24','08:00-08:30','JznQO8QK5h2aJXHnSCUemk2IMWRQBGDRi4c5dLbunu8','261124-MAT-001','booked',NULL,'2026-11-23 14:49:08',NULL,200000.00,NULL,NULL,'unpaid','cash',NULL,NULL,0,NULL,'slot','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(185,279,68,'2026-11-24','08:00-08:30','Q4cGkQwqAbS-SHM5jHyBUcC3iHa2wCWGVE_RJwcdZeY','261124-MAT-002','cancelled',NULL,'2026-11-23 14:49:36',NULL,200000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,'slot','service',NULL,NULL,'2026-11-23 22:04:36',NULL,NULL,NULL,NULL,NULL,NULL),(186,280,87,'2026-11-25','10:00-10:30','ZAB7LVj-jOEMbfMTMpmnQZxl2x-r_9NS-ax5NDEJOzs','261125-NGTQ-001','booked',NULL,'2026-11-23 14:52:22','đau vai',200000.00,NULL,NULL,'paid','cash','2026-11-23 14:52:25',NULL,0,NULL,NULL,'service',NULL,NULL,'2026-11-23 22:07:22',NULL,NULL,NULL,NULL,NULL,NULL),(194,279,99,'2026-11-23','22:30-23:00','7hJQyaamtCLLHSQ6Fsn_RZ0qwS4MAZtTfAW2KRdQHfk','261123-NGTQ-001','completed','2026-11-23 15:10:05','2026-11-23 15:09:46',NULL,200000.00,NULL,NULL,'unpaid','cash',NULL,'2026-11-23 22:13:23',1,NULL,'slot','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(198,297,99,'2026-11-23','00:00-00:30','6EqlLE8JbyRDKsxsAX8oUGuEQ9qxZuPTCe_voWVExbA','261123-NGTQ-002','checked_in','2026-11-23 15:21:56','2026-11-23 15:21:34',NULL,200000.00,NULL,NULL,'unpaid','cash',NULL,'2026-11-23 22:36:21',12,'2026-11-23 22:36:41','slot','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(199,1,99,'2026-11-23','00:00-00:30','atQqFHrDTmj30UFKXkBTv3dzc0U2LebzTKmnNDSE_-U','261123-NGTQ-003','booked',NULL,'2026-11-23 15:26:48',NULL,200000.00,NULL,NULL,'unpaid','cash',NULL,NULL,0,NULL,'slot','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(201,278,99,'2026-11-23','00:00-00:30','2yUG_ys0BIuMqCTlSApkc7DyNC5mr5k9g_cSni_Khi4','261123-NGTQ-004','checked_in','2026-11-23 15:31:31','2026-11-23 15:30:26',NULL,200000.00,NULL,NULL,'unpaid','cash',NULL,'2026-11-23 22:37:57',3,'2026-11-23 22:38:38','slot','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(202,278,99,'2026-11-23','22:30-23:00','KWtQwT_Yb1f34kSLz6-4yUyJtkhdqFL2xJAIUsXxGnc','261123-NGTQ-005','checked_in','2026-11-23 15:33:37','2026-11-23 15:33:25',NULL,200000.00,NULL,NULL,'unpaid','cash',NULL,'2026-11-23 23:15:01',8,NULL,NULL,'service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(212,278,87,'2026-11-27','00:00-00:30','0qGRoMmhHJ7UqyQie1WjsLFq9lfwuWyXiq8PHs6XbRU','261127-NGTQ-001','checked_in','2026-11-26 17:06:11','2026-11-26 17:05:00','uygcdsskkljbvlife',200000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,'slot','service',NULL,NULL,'2026-11-27 00:20:00',NULL,NULL,NULL,NULL,NULL,NULL),(213,1,99,'2026-11-27','00:00-00:30','UeMQrZ-mQR00HeHCo1Y_3WIdDugAcnO8HdKaqPhO8iw','261127-NGTQ-002','completed','2026-11-26 17:15:13','2026-11-26 17:14:26','sdfghjk',200000.00,NULL,NULL,'unpaid','cash',NULL,'2026-11-27 00:26:39',3,NULL,'slot','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),(214,278,85,'2026-11-27','03:30-04:00','AGVaGfz3jxDEOezS69P-Iz0b7QdWjWz78soPKdSij_E','261127-NTQ-001','cancelled',NULL,'2026-11-26 17:51:20',NULL,150000.00,NULL,NULL,'unpaid','bank_transfer',NULL,NULL,0,NULL,NULL,'service',NULL,NULL,'2026-11-27 01:13:38',NULL,NULL,NULL,NULL,NULL,NULL),(221,41,41,'2026-11-28','09:00-09:30','8a19-wtrrV86czSRsU5mniC6Bv_-JJtYc_UvGScMxQ4','261128-TMH-001','booked',NULL,'2026-11-26 19:51:02','tôi cần khám tai vào sáng mai 9h',200000.00,NULL,NULL,'paid','bank_transfer',NULL,NULL,0,NULL,'specialty','service',NULL,NULL,'2026-11-27 03:11:02',NULL,NULL,NULL,NULL,NULL,NULL),(222,316,88,'2026-11-28','02:00-02:30','vzf174wM3-Ezx534-oqpScSRe8_HQeR3NT0-UrsJJ_Y','261128-NTQ-001','booked',NULL,'2026-11-26 19:53:47','tôi bị đau bụng, muốn khám vào 2h ngày mai',150000.00,NULL,NULL,'paid','card',NULL,NULL,0,NULL,'specialty','service',NULL,NULL,'2026-11-27 03:14:42',NULL,NULL,NULL,NULL,NULL,NULL),(228,329,63,'2026-11-28','23:30-23:59','zGWF7ptwL5WJfvA4ZTGnBiJVn7tQX39NvB0MNs6VlrY','261128-DL-001','booked',NULL,'2026-11-28 16:42:04','fff',180000.00,NULL,NULL,'unpaid','cash',NULL,NULL,0,NULL,'specialty','service',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
/*!40000 ALTER TABLE `appointments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `booking_counters`
--

LOCK TABLES `booking_counters` WRITE;
/*!40000 ALTER TABLE `booking_counters` DISABLE KEYS */;
INSERT INTO `booking_counters` VALUES (1,'2026-11-09',2),(1,'2026-11-10',4),(1,'2026-11-11',1),(1,'2026-11-12',1),(1,'2026-11-13',3),(1,'2026-11-17',1),(1,'2026-11-20',1),(1,'2026-11-25',1),(1,'2026-11-27',1),(1,'2026-11-28',1),(1,'2026-11-30',0),(1,'2026-12-30',29),(1,'2026-12-31',29),(2,'2026-11-11',1),(2,'2026-11-13',1),(2,'2026-11-30',0),(3,'2026-11-10',3),(3,'2026-11-11',1),(3,'2026-11-19',2),(3,'2026-11-20',1),(3,'2026-11-23',5),(3,'2026-11-24',1),(3,'2026-11-25',1),(3,'2026-11-27',2),(3,'2026-12-12',1),(5,'2026-11-24',1),(6,'2026-11-28',1),(7,'2026-11-24',2),(7,'2026-11-28',0),(7,'2026-11-30',0),(8,'2026-11-25',0),(8,'2026-11-26',0),(8,'2026-11-28',1),(8,'2026-11-29',0),(8,'2026-11-30',0),(8,'2026-12-01',1);
/*!40000 ALTER TABLE `booking_counters` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `consultation_fees`
--

LOCK TABLES `consultation_fees` WRITE;
/*!40000 ALTER TABLE `consultation_fees` DISABLE KEYS */;
INSERT INTO `consultation_fees` VALUES (1,1,150000.00,'Phí khám Khoa Khám Bệnh - Nội Tổng Quát','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(2,2,250000.00,'Phí khám Khoa Tim Mạch','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(3,3,200000.00,'Phí khám Khoa Ngoại Tổng Quát','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(4,4,220000.00,'Phí khám Khoa Sản - Phụ Khoa','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(5,5,180000.00,'Phí khám Khoa Nhi','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(6,6,180000.00,'Phí khám Khoa Da Liễu','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(7,7,200000.00,'Phí khám Khoa Mắt','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57'),(8,8,200000.00,'Phí khám Khoa Tai - Mũi - Họng','2026-11-09',NULL,1,'2026-11-08 18:12:57','2026-11-08 18:12:57');
/*!40000 ALTER TABLE `consultation_fees` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `departments`
--

LOCK TABLES `departments` WRITE;
/*!40000 ALTER TABLE `departments` DISABLE KEYS */;
INSERT INTO `departments` VALUES (1,'Khoa Khám Bệnh - Nội Tổng Quát','NTQ','Khám và điều trị các bệnh lý nội khoa tổng quát.','sốt, mệt mỏi, đau đầu, chóng mặt, tiêu hoá, đau bụng, tiêu chảy, táo bón, buồn nôn, dạ dày, tiểu đường, đường huyết, mỡ máu, gan, thận, khám tổng quát, kiểm tra sức khoẻ'),(2,'Khoa Tim Mạch','TM','Chuyên khoa sâu về tim mạch và huyết áp.','đau ngực, tức ngực, hồi hộp, đánh trống ngực, tim đập nhanh, khó thở, huyết áp, tăng huyết áp, cao huyết áp, tim, mạch vành, phù chân'),(3,'Khoa Ngoại Tổng Quát','NGTQ','Phẫu thuật và điều trị các bệnh lý ngoại khoa.','vết thương, chấn thương, gãy xương, khối u, u cục, thoát vị, ruột thừa, sỏi, trĩ, áp xe, phẫu thuật, mổ'),(4,'Khoa Sản - Phụ Khoa','SPK','Chăm sóc sức khỏe phụ nữ, thai sản.','mang thai, có thai, thai, trễ kinh, kinh nguyệt, rong kinh, đau bụng kinh, khí hư, phụ khoa, tiền sản, sau sinh, tránh thai'),(5,'Khoa Nhi','NHI','Khám và điều trị bệnh cho trẻ em.','trẻ em, bé, con tôi, sơ sinh, tiêm chủng, biếng ăn, chậm lớn, sốt ở trẻ, ho ở trẻ'),(6,'Khoa Da Liễu','DL','Điều trị các bệnh về da, tóc, móng.','ngứa, nổi mẩn, mẩn đỏ, dị ứng da, mụn, nám, rụng tóc, nấm da, chàm, vảy nến, phát ban, móng'),(7,'Khoa Mắt','MAT','Khám và điều trị các bệnh về mắt.','mắt, mờ mắt, nhìn mờ, đỏ mắt, đau mắt, khô mắt, cận thị, viễn thị, chảy nước mắt, mắt nhức'),(8,'Khoa Tai - Mũi - Họng','TMH','Điều trị các bệnh lý về tai, mũi, họng.','ho, đau họng, viêm họng, sổ mũi, nghẹt mũi, chảy mũi, viêm xoang, xoang, ù tai, đau tai, nghe kém, khàn tiếng, amidan, chảy máu cam');
/*!40000 ALTER TABLE `departments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `doctor_leaves`
--

LOCK TABLES `doctor_leaves` WRITE;
/*!40000 ALTER TABLE `doctor_leaves` DISABLE KEYS */;
/*!40000 ALTER TABLE `doctor_leaves` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `doctor_photos`
--

LOCK TABLES `doctor_photos` WRITE;
/*!40000 ALTER TABLE `doctor_photos` DISABLE KEYS */;
/*!40000 ALTER TABLE `doctor_photos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `doctor_shifts`
--

LOCK TABLES `doctor_shifts` WRITE;
/*!40000 ALTER TABLE `doctor_shifts` DISABLE KEYS */;
/*!40000 ALTER TABLE `doctor_shifts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `doctors`
--

LOCK TABLES `doctors` WRITE;
/*!40000 ALTER TABLE `doctors` DISABLE KEYS */;
INSERT INTO `doctors` VALUES (1,6,1,'Bác sĩ Chuyên khoa I','101','Bác sĩ công tác tại Khoa Khám Bệnh - Nội Tổng Quát, tận tâm thăm khám, tư vấn và theo dõi điều trị lâu dài cho người bệnh.',9,'Khám tổng quát, Tiêu hoá, Đái tháo đường, Rối loạn mỡ máu'),(2,7,2,'Bác sĩ Chuyên khoa II','102','Bác sĩ công tác tại Khoa Tim Mạch, tận tâm thăm khám, tư vấn và theo dõi điều trị lâu dài cho người bệnh.',10,'Tăng huyết áp, Rối loạn nhịp tim, Suy tim, Tầm soát tim mạch'),(3,8,3,'Bác sĩ Đa khoa','103','Bác sĩ công tác tại Khoa Ngoại Tổng Quát, tận tâm thăm khám, tư vấn và theo dõi điều trị lâu dài cho người bệnh.',11,'Chấn thương, Phẫu thuật tiêu hoá, Thoát vị, Sỏi mật'),(4,9,2,'Thạc sĩ - Bác sĩ','104','Bác sĩ công tác tại Khoa Tim Mạch, tận tâm thăm khám, tư vấn và theo dõi điều trị lâu dài cho người bệnh.',12,'Tăng huyết áp, Rối loạn nhịp tim, Suy tim, Tầm soát tim mạch'),(5,10,1,'Bác sĩ Chuyên khoa I','105','Bác sĩ công tác tại Khoa Khám Bệnh - Nội Tổng Quát, tận tâm thăm khám, tư vấn và theo dõi điều trị lâu dài cho người bệnh.',13,'Khám tổng quát, Tiêu hoá, Đái tháo đường, Rối loạn mỡ máu'),(6,11,1,'Bác sĩ Đa khoa','106','Bác sĩ công tác tại Khoa Khám Bệnh - Nội Tổng Quát, tận tâm thăm khám, tư vấn và theo dõi điều trị lâu dài cho người bệnh.',14,'Khám tổng quát, Tiêu hoá, Đái tháo đường, Rối loạn mỡ máu'),(41,196,8,'Bác sĩ Chuyên khoa II','209','Hơn 15 năm khám và nội soi tai mũi họng; điều trị viêm xoang, viêm mũi dị ứng.',15,'Viêm xoang, Viêm mũi dị ứng, Nội soi tai mũi họng, Ngủ ngáy'),(42,197,8,'Bác sĩ Chuyên khoa I','210','Điều trị viêm họng, viêm amidan, viêm tai giữa ở người lớn và trẻ em.',9,'Viêm họng - amidan, Viêm tai giữa, Ù tai, Khàn tiếng'),(43,198,6,'Bác sĩ Đa khoa','206','Khám và tư vấn điều trị vảy nến, rụng tóc, rối loạn sắc tố da.',6,'Vảy nến, Rụng tóc, Nám - tàn nhang, Chăm sóc da'),(44,199,4,'Thạc sĩ - Bác sĩ','202','Thạc sĩ Sản phụ khoa, chuyên quản lý thai kỳ nguy cơ cao và điều trị hiếm muộn.',14,'Thai kỳ nguy cơ cao, Vô sinh - hiếm muộn, Rối loạn kinh nguyệt, Tầm soát ung thư cổ tử cung'),(45,200,5,'Bác sĩ Chuyên khoa I','203','Khám và điều trị các bệnh thường gặp ở trẻ em; tư vấn lịch tiêm chủng và chăm sóc trẻ tại nhà.',9,'Hô hấp trẻ em, Sốt - nhiễm trùng, Tiêu chảy, Tiêm chủng'),(46,201,5,'Bác sĩ Chuyên khoa II','204','Chuyên dinh dưỡng và phát triển trẻ em, theo dõi trẻ sơ sinh và trẻ biếng ăn, chậm lớn.',13,'Dinh dưỡng trẻ em, Biếng ăn - chậm tăng cân, Dị ứng ở trẻ, Sơ sinh'),(47,202,6,'Bác sĩ Chuyên khoa I','205','Điều trị mụn, viêm da và các bệnh da do nấm, dị ứng; hướng dẫn chăm sóc da đúng cách.',8,'Mụn trứng cá, Viêm da cơ địa, Nấm da, Dị ứng - mề đay'),(48,203,4,'Bác sĩ Chuyên khoa I','201','Hơn 10 năm theo dõi thai kỳ và điều trị bệnh phụ khoa; tư vấn tiền sản, sau sinh và tránh thai an toàn.',11,'Khám thai định kỳ, Siêu âm thai, Phụ khoa, Kế hoạch hoá gia đình'),(49,204,7,'Bác sĩ Chuyên khoa I','207','Đo khúc xạ, khám và theo dõi đục thuỷ tinh thể, glôcôm; tư vấn kính phù hợp.',12,'Tật khúc xạ (cận, viễn, loạn), Đục thuỷ tinh thể, Glôcôm'),(50,205,3,'Bác sĩ Chuyên khoa I','211','Xử trí chấn thương, vết thương và các tiểu phẫu ngoại khoa thường gặp.',10,'Chấn thương phần mềm, Khâu vết thương, Áp xe, U bã đậu'),(51,206,7,'Bác sĩ Đa khoa','208','Khám và điều trị đỏ mắt, khô mắt, các bệnh mắt thường gặp ở người lớn và trẻ em.',7,'Viêm kết mạc, Khô mắt, Mắt trẻ em, Chấn thương mắt nhẹ'),(56,211,7,'Thạc sĩ - Bác sĩ','339','11 năm kinh nghiệm khám và điều trị các bệnh về mắt. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',11,'Tật khúc xạ, Đục thuỷ tinh thể, Glôcôm'),(57,212,8,'Thạc sĩ - Bác sĩ','346','17 năm kinh nghiệm khám, nội soi và điều trị bệnh tai mũi họng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',17,'Nội soi tai mũi họng, Viêm họng - amidan, Viêm tai giữa'),(58,213,1,'Tiến sĩ - Bác sĩ','302','10 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',10,'Đái tháo đường, Rối loạn mỡ máu, Bệnh gan'),(59,214,2,'Tiến sĩ - Bác sĩ','309','16 năm kinh nghiệm khám, tầm soát và điều trị bệnh tim mạch. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',16,'Suy tim, Tầm soát tim mạch, Bệnh mạch vành'),(60,215,3,'Tiến sĩ - Bác sĩ','316','22 năm kinh nghiệm xử trí chấn thương và điều trị bệnh ngoại khoa. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',22,'Tiểu phẫu, Khâu vết thương, Trĩ'),(61,216,4,'Tiến sĩ - Bác sĩ','323','5 năm kinh nghiệm theo dõi thai kỳ và chăm sóc sức khoẻ phụ nữ. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',5,'Tầm soát ung thư cổ tử cung, Khám thai định kỳ, Siêu âm thai'),(62,217,5,'Tiến sĩ - Bác sĩ','330','11 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',11,'Sốt - nhiễm trùng, Tiêu chảy, Tiêm chủng'),(63,218,6,'Tiến sĩ - Bác sĩ','337','17 năm kinh nghiệm điều trị bệnh da, tóc và móng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',17,'Viêm da cơ địa, Nấm da, Dị ứng - mề đay'),(64,219,7,'Tiến sĩ - Bác sĩ','344','23 năm kinh nghiệm khám và điều trị các bệnh về mắt. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',23,'Viêm kết mạc, Khô mắt, Mắt trẻ em'),(65,220,4,'Bác sĩ Chuyên khoa I','320','7 năm kinh nghiệm theo dõi thai kỳ và chăm sóc sức khoẻ phụ nữ. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',7,'Khám thai định kỳ, Siêu âm thai, Phụ khoa'),(66,221,5,'Bác sĩ Chuyên khoa I','327','13 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',13,'Tiêu chảy, Tiêm chủng, Dinh dưỡng trẻ em'),(67,222,6,'Bác sĩ Chuyên khoa I','334','19 năm kinh nghiệm điều trị bệnh da, tóc và móng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',19,'Nấm da, Dị ứng - mề đay, Vảy nến'),(68,223,7,'Bác sĩ Chuyên khoa I','341','25 năm kinh nghiệm khám và điều trị các bệnh về mắt. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',25,'Khô mắt, Mắt trẻ em, Đáy mắt'),(69,224,8,'Bác sĩ Chuyên khoa I','348','8 năm kinh nghiệm khám, nội soi và điều trị bệnh tai mũi họng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',8,'Khàn tiếng, Viêm xoang, Viêm mũi dị ứng'),(70,225,1,'Bác sĩ Đa khoa','301','3 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',3,'Khám tổng quát, Tiêu hoá, Đái tháo đường'),(71,226,2,'Bác sĩ Đa khoa','308','9 năm kinh nghiệm khám, tầm soát và điều trị bệnh tim mạch. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',9,'Tăng huyết áp, Rối loạn nhịp tim, Suy tim'),(72,227,3,'Bác sĩ Đa khoa','315','15 năm kinh nghiệm xử trí chấn thương và điều trị bệnh ngoại khoa. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',15,'Thoát vị, Sỏi mật, Tiểu phẫu'),(73,228,4,'Bác sĩ Đa khoa','322','21 năm kinh nghiệm theo dõi thai kỳ và chăm sóc sức khoẻ phụ nữ. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',21,'Hiếm muộn, Rối loạn kinh nguyệt, Tầm soát ung thư cổ tử cung'),(74,229,5,'Bác sĩ Đa khoa','329','4 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',4,'Dị ứng ở trẻ, Hô hấp trẻ em, Sốt - nhiễm trùng'),(75,230,6,'Bác sĩ Đa khoa','336','10 năm kinh nghiệm điều trị bệnh da, tóc và móng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',10,'Nám - tàn nhang, Mụn trứng cá, Viêm da cơ địa'),(76,231,7,'Bác sĩ Đa khoa','343','16 năm kinh nghiệm khám và điều trị các bệnh về mắt. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',16,'Đục thuỷ tinh thể, Glôcôm, Viêm kết mạc'),(77,232,8,'Bác sĩ Đa khoa','350','22 năm kinh nghiệm khám, nội soi và điều trị bệnh tai mũi họng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',22,'Viêm họng - amidan, Viêm tai giữa, Ù tai'),(78,233,1,'Bác sĩ Đa khoa','307','22 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',22,'Bệnh gan, Viêm dạ dày, Bệnh tuyến giáp'),(79,234,5,'Bác sĩ Chuyên khoa II','326','6 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',6,'Hô hấp trẻ em, Sốt - nhiễm trùng, Tiêu chảy'),(80,235,6,'Bác sĩ Chuyên khoa II','333','12 năm kinh nghiệm điều trị bệnh da, tóc và móng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',12,'Mụn trứng cá, Viêm da cơ địa, Nấm da'),(81,236,7,'Bác sĩ Chuyên khoa II','340','18 năm kinh nghiệm khám và điều trị các bệnh về mắt. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',18,'Glôcôm, Viêm kết mạc, Khô mắt'),(82,237,8,'Bác sĩ Chuyên khoa II','347','24 năm kinh nghiệm khám, nội soi và điều trị bệnh tai mũi họng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',24,'Viêm tai giữa, Ù tai, Khàn tiếng'),(83,238,1,'Bác sĩ Chuyên khoa I','306','15 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',15,'Đái tháo đường, Rối loạn mỡ máu, Bệnh gan'),(84,239,2,'Bác sĩ Chuyên khoa I','313','21 năm kinh nghiệm khám, tầm soát và điều trị bệnh tim mạch. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',21,'Tầm soát tim mạch, Bệnh mạch vành, Siêu âm tim'),(85,240,1,'Bác sĩ Chuyên khoa I','305','8 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',8,'Khám tổng quát, Tiêu hoá, Đái tháo đường'),(86,241,2,'Bác sĩ Chuyên khoa I','312','14 năm kinh nghiệm khám, tầm soát và điều trị bệnh tim mạch. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',14,'Rối loạn nhịp tim, Suy tim, Tầm soát tim mạch'),(87,242,3,'Bác sĩ Chuyên khoa I','319','20 năm kinh nghiệm xử trí chấn thương và điều trị bệnh ngoại khoa. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',20,'Sỏi mật, Tiểu phẫu, Khâu vết thương'),(88,243,1,'Bác sĩ Chuyên khoa II','304','24 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',24,'Bệnh tuyến giáp, Gout, Khám tổng quát'),(89,244,2,'Bác sĩ Chuyên khoa II','311','7 năm kinh nghiệm khám, tầm soát và điều trị bệnh tim mạch. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',7,'Điện tâm đồ, Tăng huyết áp, Rối loạn nhịp tim'),(90,245,3,'Bác sĩ Chuyên khoa II','318','13 năm kinh nghiệm xử trí chấn thương và điều trị bệnh ngoại khoa. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',13,'Phẫu thuật tiêu hoá, Thoát vị, Sỏi mật'),(91,246,4,'Bác sĩ Chuyên khoa II','325','19 năm kinh nghiệm theo dõi thai kỳ và chăm sóc sức khoẻ phụ nữ. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',19,'Kế hoạch hoá gia đình, Hiếm muộn, Rối loạn kinh nguyệt'),(92,247,5,'Bác sĩ Chuyên khoa II','332','25 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',25,'Sơ sinh, Dị ứng ở trẻ, Hô hấp trẻ em'),(93,248,1,'Thạc sĩ - Bác sĩ','303','17 năm kinh nghiệm khám, chẩn đoán và theo dõi các bệnh nội khoa thường gặp. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',17,'Bệnh gan, Viêm dạ dày, Bệnh tuyến giáp'),(94,249,2,'Thạc sĩ - Bác sĩ','310','23 năm kinh nghiệm khám, tầm soát và điều trị bệnh tim mạch. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',23,'Bệnh mạch vành, Siêu âm tim, Điện tâm đồ'),(95,250,3,'Thạc sĩ - Bác sĩ','317','6 năm kinh nghiệm xử trí chấn thương và điều trị bệnh ngoại khoa. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',6,'Trĩ, Chấn thương, Phẫu thuật tiêu hoá'),(96,251,4,'Thạc sĩ - Bác sĩ','324','12 năm kinh nghiệm theo dõi thai kỳ và chăm sóc sức khoẻ phụ nữ. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',12,'Siêu âm thai, Phụ khoa, Kế hoạch hoá gia đình'),(97,252,5,'Thạc sĩ - Bác sĩ','331','18 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',18,'Tiêm chủng, Dinh dưỡng trẻ em, Sơ sinh'),(98,253,6,'Thạc sĩ - Bác sĩ','338','24 năm kinh nghiệm điều trị bệnh da, tóc và móng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',24,'Dị ứng - mề đay, Vảy nến, Rụng tóc'),(99,254,3,'Bác sĩ Chuyên khoa I','314','8 năm kinh nghiệm xử trí chấn thương và điều trị bệnh ngoại khoa. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',8,'Chấn thương, Phẫu thuật tiêu hoá, Thoát vị'),(100,255,4,'Bác sĩ Chuyên khoa I','321','14 năm kinh nghiệm theo dõi thai kỳ và chăm sóc sức khoẻ phụ nữ. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',14,'Phụ khoa, Kế hoạch hoá gia đình, Hiếm muộn'),(101,256,5,'Bác sĩ Chuyên khoa I','328','20 năm kinh nghiệm khám và điều trị bệnh thường gặp ở trẻ em. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',20,'Dinh dưỡng trẻ em, Sơ sinh, Dị ứng ở trẻ'),(102,257,6,'Bác sĩ Chuyên khoa I','335','3 năm kinh nghiệm điều trị bệnh da, tóc và móng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',3,'Vảy nến, Rụng tóc, Nám - tàn nhang'),(103,258,7,'Bác sĩ Chuyên khoa I','342','9 năm kinh nghiệm khám và điều trị các bệnh về mắt. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',9,'Đáy mắt, Tật khúc xạ, Đục thuỷ tinh thể'),(104,259,8,'Bác sĩ Chuyên khoa I','349','15 năm kinh nghiệm khám, nội soi và điều trị bệnh tai mũi họng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',15,'Viêm mũi dị ứng, Nội soi tai mũi họng, Viêm họng - amidan'),(105,260,8,'Tiến sĩ - Bác sĩ','345','10 năm kinh nghiệm khám, nội soi và điều trị bệnh tai mũi họng. Tận tâm, giải thích rõ ràng và theo dõi người bệnh sau khám.',10,'Viêm xoang, Viêm mũi dị ứng, Nội soi tai mũi họng');
/*!40000 ALTER TABLE `doctors` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `insurance_age_discounts`
--

LOCK TABLES `insurance_age_discounts` WRITE;
/*!40000 ALTER TABLE `insurance_age_discounts` DISABLE KEYS */;
INSERT INTO `insurance_age_discounts` VALUES (8,0,5,100,'Trẻ em dưới 6 tuổi',NULL,'2026-11-29 11:47:28'),(9,6,17,80,'Học sinh từ 6 đến dưới 18 tuổi',NULL,'2026-11-29 11:47:28'),(10,18,59,80,'Từ 18 đến dưới 60 tuổi',NULL,'2026-11-29 11:47:28'),(11,60,69,95,'Độ tuổi nghỉ hưu (60–69 tuổi)',NULL,'2026-11-29 11:47:28'),(12,70,74,100,'Từ đủ 70 đến dưới 75 tuổi',NULL,'2026-11-29 11:47:28'),(13,75,79,100,'Từ đủ 75 đến dưới 80 tuổi',NULL,'2026-11-29 11:47:28'),(14,80,NULL,100,'Từ đủ 80 tuổi trở lên',NULL,'2026-11-29 11:47:28');
/*!40000 ALTER TABLE `insurance_age_discounts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `medical_records`
--

LOCK TABLES `medical_records` WRITE;
/*!40000 ALTER TABLE `medical_records` DISABLE KEYS */;
INSERT INTO `medical_records` VALUES (27,194,'ho, sốt, nhức đầu','đau cảm thông thường',NULL,'2026-11-28','2026-11-23 15:14:22',0.00,'unpaid',NULL,NULL,NULL),(30,213,'akugdhlkglkdh;lknkljd','bị đau bụng','ádfghfbdv','2026-11-30','2026-11-26 17:26:59',0.00,'unpaid',NULL,NULL,NULL);
/*!40000 ALTER TABLE `medical_records` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `medicines`
--

LOCK TABLES `medicines` WRITE;
/*!40000 ALTER TABLE `medicines` DISABLE KEYS */;
INSERT INTO `medicines` VALUES (1,'Paracetamol 500mg','viên',1000.00,500,100,1,'2026-11-12 05:52:38','2026-11-22 17:00:07'),(2,'Ibuprofen 400mg','viên',2000.00,300,60,1,'2026-11-12 05:52:38',NULL),(3,'Amoxicillin 500mg','viên',2500.00,400,80,1,'2026-11-12 05:52:38',NULL),(4,'Cefuroxime 500mg','viên',8000.00,150,40,1,'2026-11-12 05:52:38',NULL),(5,'Azithromycin 250mg','viên',9000.00,120,30,1,'2026-11-12 05:52:38',NULL),(6,'Loratadine 10mg','viên',1500.00,200,40,1,'2026-11-12 05:52:38',NULL),(7,'Cetirizine 10mg','viên',1200.00,200,40,1,'2026-11-12 05:52:38',NULL),(8,'Omeprazole 20mg','viên',3000.00,250,50,1,'2026-11-12 05:52:38',NULL),(9,'Domperidone 10mg','viên',1500.00,180,40,1,'2026-11-12 05:52:38',NULL),(10,'Vitamin C 500mg','viên',800.00,600,100,1,'2026-11-12 05:52:38',NULL),(11,'Oresol','gói',2000.00,150,30,1,'2026-11-12 05:52:38',NULL),(12,'Siro ho Prospan 100ml','chai',85000.00,40,10,1,'2026-11-12 05:52:38',NULL),(13,'Nước muối sinh lý 0.9%','chai',5000.00,100,20,1,'2026-11-12 05:52:38',NULL),(14,'Metformin 500mg','viên',1500.00,300,60,1,'2026-11-12 05:52:38',NULL),(15,'Amlodipine 5mg','viên',2000.00,300,60,1,'2026-11-12 05:52:38',NULL);
/*!40000 ALTER TABLE `medicines` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `payment_transactions`
--

LOCK TABLES `payment_transactions` WRITE;
/*!40000 ALTER TABLE `payment_transactions` DISABLE KEYS */;
INSERT INTO `payment_transactions` VALUES (1,'consultation',26,1,150000.00,'cash','completed','2026-11-08 16:42:56',NULL,1,'2026-11-08 16:42:56','2026-11-08 16:42:56',NULL),(2,'consultation',27,43,150000.00,'cash','completed','2026-11-08 17:25:49',NULL,43,'2026-11-08 17:25:49','2026-11-08 17:25:49',NULL),(6,'consultation',20,1,150000.00,'cash','completed','2026-11-09 05:26:57',NULL,2,'2026-11-09 05:26:57','2026-11-09 05:26:57',NULL),(7,'consultation',18,1,200000.00,'momo','completed','2026-11-09 05:27:05',NULL,2,'2026-11-09 05:27:05','2026-11-09 05:27:05',NULL),(9,'consultation',50,1,150000.00,'bank_transfer','completed','2026-11-09 09:11:32',NULL,2,'2026-11-09 09:11:32','2026-11-09 09:11:32',NULL),(10,'consultation',24,1,150000.00,'vnpay','completed','2026-11-09 09:11:38',NULL,2,'2026-11-09 09:11:38','2026-11-09 09:11:38',NULL),(11,'consultation',21,1,200000.00,'card','completed','2026-11-09 09:11:44',NULL,2,'2026-11-09 09:11:44','2026-11-09 09:11:44',NULL),(14,'consultation',64,1,250000.00,'bank_transfer','completed','2026-11-09 10:56:51',NULL,2,'2026-11-09 10:56:51','2026-11-09 10:56:51',NULL),(15,'consultation',60,1,200000.00,'bank_transfer','completed','2026-11-09 10:56:59',NULL,2,'2026-11-09 10:56:59','2026-11-09 10:56:59',NULL),(16,'consultation',65,1,200000.00,'bank_transfer','completed','2026-11-09 10:57:45',NULL,2,'2026-11-09 10:57:45','2026-11-09 10:57:45',NULL),(17,'consultation',142,1,150000.00,'bank_transfer','completed','2026-11-12 10:40:16',NULL,2,'2026-11-12 10:40:16','2026-11-12 10:40:16',NULL),(18,'consultation',19,1,150000.00,'bank_transfer','completed','2026-11-12 10:40:26',NULL,2,'2026-11-12 10:40:26','2026-11-12 10:40:26',NULL),(19,'consultation',103,1,150000.00,'bank_transfer','completed','2026-11-12 11:04:38',NULL,2,'2026-11-12 11:04:38','2026-11-12 11:04:38',NULL),(21,'consultation',178,1,200000.00,'bank_transfer','completed','2026-11-23 10:14:25',NULL,12,'2026-11-23 10:14:25','2026-11-23 10:14:25',NULL),(22,'consultation',55,1,150000.00,'bank_transfer','completed','2026-11-23 10:14:43',NULL,12,'2026-11-23 10:14:43','2026-11-23 10:14:43',NULL),(23,'consultation',186,280,200000.00,'cash','completed','2026-11-23 15:10:43',NULL,2,'2026-11-23 15:10:43','2026-11-23 15:10:43',NULL),(24,'consultation',221,41,200000.00,'bank_transfer','completed','2026-11-26 19:51:36','Cổng SePay (return) · đơn THCT221TMWXYWQA5',NULL,'2026-11-26 19:51:36','2026-11-26 19:51:36','SEPAYPG-c4ebbc4a-e9d2-11f1-8895-0afffe87053b'),(25,'consultation',222,316,150000.00,'card','completed','2026-11-26 19:55:11','Cổng SePay (return) · đơn THCT222TMWXZ1G9N',NULL,'2026-11-26 19:55:11','2026-11-26 19:55:11','SEPAYPG-47685585-e9d3-11f1-8895-0afffe87053b');
/*!40000 ALTER TABLE `payment_transactions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `prescription_templates`
--

LOCK TABLES `prescription_templates` WRITE;
/*!40000 ALTER TABLE `prescription_templates` DISABLE KEYS */;
INSERT INTO `prescription_templates` VALUES (1,1,'Viêm họng cấp – người lớn','Tai – Mũi – Họng','Viêm họng cấp','[{\"medicine_id\":1,\"medicine_name\":\"Paracetamol 500mg\",\"unit\":\"viên\",\"dosage\":\"1 viên/lần\",\"quantity\":10,\"instructions\":\"Uống khi sốt trên 38.5°C, cách nhau ít nhất 4 giờ\"},{\"medicine_id\":3,\"medicine_name\":\"Amoxicillin 500mg\",\"unit\":\"viên\",\"dosage\":\"1 viên x 2 lần/ngày\",\"quantity\":14,\"instructions\":\"Uống sau ăn, đủ 7 ngày\"}]',0,'2026-11-23 14:20:48','2026-11-29 13:50:17'),(4,1,'Viêm họng có sốt – người lớn','Tai – Mũi – Họng','Viêm họng cấp','[{\"medicine_id\":1,\"medicine_name\":\"Paracetamol 500mg\",\"unit\":\"viên\",\"dosage\":\"\",\"quantity\":20,\"instructions\":null},{\"medicine_id\":2,\"medicine_name\":\"Ibuprofen 400mg\",\"unit\":\"viên\",\"dosage\":\"1 viên x 2 lần/ngày\",\"quantity\":6,\"instructions\":\"Uống sau ăn no\"}]',0,'2026-11-23 14:26:30','2026-11-29 13:50:17');
/*!40000 ALTER TABLE `prescription_templates` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `prescriptions`
--

LOCK TABLES `prescriptions` WRITE;
/*!40000 ALTER TABLE `prescriptions` DISABLE KEYS */;
INSERT INTO `prescriptions` VALUES (14,27,9,'Domperidone 10mg','2 viên',20,'viên','sau ăn',1500.00,NULL),(15,27,2,'Ibuprofen 400mg','2 viên',20,'viên','',2000.00,NULL),(16,30,15,'Amlodipine 5mg','343333',78,'viên','Uống khi sốt trên 38,5°C, cách nhau ít nhất 4–6 giờ',2000.00,NULL);
/*!40000 ALTER TABLE `prescriptions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `recommendation_settings`
--

LOCK TABLES `recommendation_settings` WRITE;
/*!40000 ALTER TABLE `recommendation_settings` DISABLE KEYS */;
INSERT INTO `recommendation_settings` VALUES ('child_age','16','Dưới tuổi này gợi ý Khoa Nhi',NULL,'2026-11-22 16:49:35'),('enabled','1','Bật chức năng gợi ý lịch khám',NULL,'2026-11-22 16:49:35'),('history_months','12','Khoảng lịch sử khám được phân tích (tháng)',NULL,'2026-11-22 16:49:35'),('max_suggestions','3','Số chuyên khoa gợi ý tối đa',NULL,'2026-11-22 16:49:35'),('min_score','20','Điểm tối thiểu để hiển thị gợi ý',NULL,'2026-11-22 16:49:35'),('recency_days','90','Thế nào là \"gần đây\" (ngày)',NULL,'2026-11-22 16:49:35'),('slot_suggestions','3','Số khung giờ gợi ý tối đa',NULL,'2026-11-22 16:49:35'),('w_chronic','35','Điểm: bệnh mạn tính liên quan chuyên khoa',NULL,'2026-11-22 16:49:35'),('w_followup','100','Điểm: có hẹn tái khám từ bác sĩ',NULL,'2026-11-22 16:49:35'),('w_frequency','25','Điểm cho mỗi lần đã khám ở chuyên khoa',NULL,'2026-11-22 16:49:35'),('w_profile','25','Điểm: phù hợp độ tuổi / giới tính',NULL,'2026-11-22 16:49:35'),('w_recency','20','Điểm: vừa khám chuyên khoa này gần đây',NULL,'2026-11-22 16:49:35'),('w_symptom','30','Điểm cho mỗi từ khoá triệu chứng khớp',NULL,'2026-11-22 16:49:35');
/*!40000 ALTER TABLE `recommendation_settings` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `stock_movements`
--

LOCK TABLES `stock_movements` WRITE;
/*!40000 ALTER TABLE `stock_movements` DISABLE KEYS */;
/*!40000 ALTER TABLE `stock_movements` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES (1,'Đỗ Chí Tùng','chitung@gmail.com','0901234567',NULL,NULL,NULL,NULL,NULL,'$2b$12$K7ighnPCuC.kpuqf37kMYedqGeMtsZ/vXaK7b.SaLdjiD.ljzswlq','patient','2026-09-15 02:17:20',1,'2026-11-29 16:46:41',0,NULL,NULL,NULL,'2026-11-29 16:46:44',NULL,0,NULL,NULL),(2,'Lễ Tân 01','letan@gmail.com','0901234568',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','receptionist','2026-09-15 02:17:20',1,'2026-11-29 16:46:42',0,NULL,NULL,NULL,'2026-11-29 16:46:42',NULL,0,NULL,NULL),(3,'Nguyễn Văn An','vanan@gmail.com','0912345678',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','patient','2026-09-16 03:00:00',1,'2026-09-17 02:30:00',0,NULL,NULL,NULL,'2026-11-09 03:02:58',NULL,0,NULL,NULL),(4,'Trần Thị Bình','thibinh@gmail.com','0923456789',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','patient','2026-09-16 04:00:00',1,'2026-09-17 01:15:00',0,NULL,NULL,NULL,'2026-10-26 15:21:20',NULL,0,NULL,NULL),(5,'Lê Minh Châu','minhchau@gmail.com','0934567890',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','patient','2026-09-16 05:00:00',1,'2026-11-26 17:01:11',0,NULL,NULL,NULL,'2026-11-26 17:01:11',NULL,0,NULL,NULL),(6,'BS. Nguyễn Văn Phong','bsphong@clinic.com','0967890123',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-09-14 01:00:00',1,'2026-11-29 16:46:42',0,NULL,NULL,NULL,'2026-11-29 16:46:42',NULL,0,NULL,NULL),(7,'BS. Trần Thị Giang','bsgiang@clinic.com','0978901234',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-09-14 02:00:00',1,'2026-09-17 01:45:00',0,NULL,NULL,NULL,'2026-10-26 15:21:20',NULL,0,NULL,NULL),(8,'BS. Lê Minh Hiếu','bshieu@clinic.com','0989012345',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-09-14 03:00:00',1,'2026-09-16 09:00:00',0,NULL,NULL,NULL,'2026-10-26 15:21:20',NULL,0,NULL,NULL),(9,'ThS.BS. Phạm Thị Hoa','bshoa@clinic.com','0990123456',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-09-14 04:00:00',1,'2026-09-17 02:00:00',0,NULL,NULL,NULL,'2026-10-26 15:21:20',NULL,0,NULL,NULL),(10,'BS. Võ Văn Khánh','bskhanh@clinic.com','0901234572',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-09-14 05:00:00',1,'2026-11-12 10:15:37',0,NULL,NULL,NULL,'2026-11-12 10:15:37',NULL,0,NULL,NULL),(11,'BS. Hoàng Thị Lan','bslan@clinic.com','0901234573',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-09-14 06:00:00',1,'2026-09-16 07:00:00',0,NULL,NULL,NULL,'2026-10-26 15:21:20',NULL,0,NULL,NULL),(12,'Quản Trị Viên','admin@clinic.com','0901234571',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','admin','2026-09-15 01:00:00',1,'2026-11-29 17:51:29',0,NULL,NULL,NULL,'2026-11-29 17:51:29',NULL,0,NULL,NULL),(41,'Đỗ Chí Tùng','chitung568@gmail.com','0398266899',NULL,NULL,NULL,NULL,NULL,'$2b$10$63BTRmul.1ciVOWg7btqjuh.5KroR5bqDz8wKVrfuoHCuFSiG9KN2','patient','2026-11-03 16:30:59',0,'2026-11-03 16:31:43',0,NULL,NULL,NULL,'2026-11-09 02:38:23',NULL,0,NULL,NULL),(43,'Đỗ Chí Tùng','guest_0909888997@temp.com','0909888997',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-08 17:25:49',0,NULL,0,NULL,NULL,NULL,'2026-11-08 17:25:49',NULL,0,NULL,NULL),(53,'Người Khác','guest_0911000222@temp.com','0911000222',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-09 02:37:13',0,NULL,0,NULL,NULL,NULL,'2026-11-09 02:37:13',NULL,0,NULL,NULL),(196,'BS. Bùi Văn Đức','bsduc@clinic.com','0912000209',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,'2026-11-29 16:46:43',0,NULL,NULL,NULL,'2026-11-29 16:46:43','male',0,NULL,NULL),(197,'BS. Lý Thanh Hằng','bshang@clinic.com','0912000210',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','female',0,NULL,NULL),(198,'BS. Võ Thùy Linh','bslinh@clinic.com','0912000206',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','female',0,NULL,NULL),(199,'ThS.BS. Lê Thị Mai','bsmai@clinic.com','0912000202',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','female',0,NULL,NULL),(200,'BS. Trần Hoài Nam','bsnam@clinic.com','0912000203',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','male',0,NULL,NULL),(201,'BS. Phan Bảo Ngọc','bsngoc@clinic.com','0912000204',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','female',0,NULL,NULL),(202,'BS. Đặng Minh Quân','bsquan@clinic.com','0912000205',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','male',0,NULL,NULL),(203,'BS. Nguyễn Thị Thảo','bsthao@clinic.com','0912000201',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','female',0,NULL,NULL),(204,'BS. Huỳnh Anh Tuấn','bstuan@clinic.com','0912000207',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','male',0,NULL,NULL),(205,'BS. Đỗ Quang Vinh','bsvinh@clinic.com','0912000211',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','male',0,NULL,NULL),(206,'BS. Ngô Hải Yến','bsyen@clinic.com','0912000208',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:00:36',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:00:36','female',0,NULL,NULL),(211,'ThS.BS. Hoàng Lan Anh','bs.anh39@clinic.com','0913000339',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(212,'ThS.BS. Bùi Lan Anh','bs.anh46@clinic.com','0913000346',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(213,'TS.BS. Phạm Công Danh','bs.danh02@clinic.com','0913000302',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(214,'TS.BS. Đặng Công Danh','bs.danh09@clinic.com','0913000309',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(215,'TS.BS. Lý Công Danh','bs.danh16@clinic.com','0913000316',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(216,'TS.BS. Trần Công Danh','bs.danh23@clinic.com','0913000323',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(217,'TS.BS. Vũ Công Danh','bs.danh30@clinic.com','0913000330',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(218,'TS.BS. Ngô Công Danh','bs.danh37@clinic.com','0913000337',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(219,'TS.BS. Tô Công Danh','bs.danh44@clinic.com','0913000344',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(220,'BS. Hồ Ngọc Hân','bs.han20@clinic.com','0913000320',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(221,'BS. Mai Ngọc Hân','bs.han27@clinic.com','0913000327',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(222,'BS. Hoàng Ngọc Hân','bs.han34@clinic.com','0913000334',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(223,'BS. Bùi Ngọc Hân','bs.han41@clinic.com','0913000341',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(224,'BS. Trương Ngọc Hân','bs.han48@clinic.com','0913000348',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(225,'BS. Nguyễn Thị Hạnh','bs.hanh01@clinic.com','0913000301',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,'2026-11-23 10:01:30',0,NULL,NULL,NULL,'2026-11-23 10:01:30','female',0,NULL,NULL),(226,'BS. Phan Thị Hạnh','bs.hanh08@clinic.com','0913000308',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(227,'BS. Hồ Thị Hạnh','bs.hanh15@clinic.com','0913000315',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(228,'BS. Mai Thị Hạnh','bs.hanh22@clinic.com','0913000322',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(229,'BS. Hoàng Thị Hạnh','bs.hanh29@clinic.com','0913000329',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(230,'BS. Bùi Thị Hạnh','bs.hanh36@clinic.com','0913000336',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,'2026-11-29 17:51:29',0,NULL,NULL,NULL,'2026-11-29 17:51:29','female',0,NULL,NULL),(231,'BS. Trương Thị Hạnh','bs.hanh43@clinic.com','0913000343',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(232,'BS. Lê Thị Hạnh','bs.hanh50@clinic.com','0913000350',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(233,'BS. Mai Thị Liên','bs.lien07@clinic.com','0913000307',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(234,'BS. Lý Thành Long','bs.long26@clinic.com','0913000326',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(235,'BS. Trần Thành Long','bs.long33@clinic.com','0913000333',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(236,'BS. Vũ Thành Long','bs.long40@clinic.com','0913000340',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(237,'BS. Ngô Thành Long','bs.long47@clinic.com','0913000347',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(238,'BS. Lý Nhật Minh','bs.minh06@clinic.com','0913000306',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(239,'BS. Trần Nhật Minh','bs.minh13@clinic.com','0913000313',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(240,'BS. Hồ Bích Ngân','bs.ngan05@clinic.com','0913000305',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(241,'BS. Mai Bích Ngân','bs.ngan12@clinic.com','0913000312',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(242,'BS. Hoàng Bích Ngân','bs.ngan19@clinic.com','0913000319',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(243,'BS. Đặng Hữu Tâm','bs.tam04@clinic.com','0913000304',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(244,'BS. Lý Hữu Tâm','bs.tam11@clinic.com','0913000311',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(245,'BS. Trần Hữu Tâm','bs.tam18@clinic.com','0913000318',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(246,'BS. Vũ Hữu Tâm','bs.tam25@clinic.com','0913000325',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(247,'BS. Ngô Hữu Tâm','bs.tam32@clinic.com','0913000332',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(248,'ThS.BS. Phan Hoài Thương','bs.thuong03@clinic.com','0913000303',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(249,'ThS.BS. Hồ Hoài Thương','bs.thuong10@clinic.com','0913000310',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(250,'ThS.BS. Mai Hoài Thương','bs.thuong17@clinic.com','0913000317',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(251,'ThS.BS. Hoàng Hoài Thương','bs.thuong24@clinic.com','0913000324',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(252,'ThS.BS. Bùi Hoài Thương','bs.thuong31@clinic.com','0913000331',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(253,'ThS.BS. Trương Hoài Thương','bs.thuong38@clinic.com','0913000338',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','female',0,NULL,NULL),(254,'BS. Đặng Minh Trí','bs.tri14@clinic.com','0913000314',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,'2026-11-26 17:26:24',0,NULL,NULL,NULL,'2026-11-26 17:26:24','male',0,NULL,NULL),(255,'BS. Lý Minh Trí','bs.tri21@clinic.com','0913000321',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(256,'BS. Trần Minh Trí','bs.tri28@clinic.com','0913000328',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(257,'BS. Vũ Minh Trí','bs.tri35@clinic.com','0913000335',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(258,'BS. Ngô Minh Trí','bs.tri42@clinic.com','0913000342',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,'2026-11-23 15:19:15',0,NULL,NULL,NULL,'2026-11-23 15:19:15','male',0,NULL,NULL),(259,'BS. Tô Minh Trí','bs.tri49@clinic.com','0913000349',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(260,'TS.BS. Vũ Đình Trung','bs.trung45@clinic.com','0913000345',NULL,NULL,NULL,NULL,NULL,'$2b$12$qE2jIPV/DXJu5II5Ci8PwudLWn3JSfI0MkLPvxKHu5TAMhxStlmDa','doctor','2026-11-23 10:01:22',1,NULL,0,NULL,NULL,NULL,'2026-11-23 10:01:22','male',0,NULL,NULL),(278,'Đỗ Chí Tùng','guest_0987567779@temp.com','0987567779',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-23 14:49:08',0,NULL,0,NULL,NULL,NULL,'2026-11-23 14:49:08',NULL,0,NULL,NULL),(279,'Đỗ Chí Tùng','guest_0987567777@temp.com','0987567777',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-23 14:49:36',0,NULL,0,NULL,NULL,NULL,'2026-11-23 14:49:36',NULL,0,NULL,NULL),(280,'Nguyễn văn A','guest_0987778666@temp.com','0987778666',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-23 14:52:22',0,NULL,0,NULL,NULL,NULL,'2026-11-23 14:52:22',NULL,0,NULL,NULL),(297,'Hồ gia Huy','guest_0979778954@temp.com','0979778954',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-23 15:21:34',0,NULL,0,NULL,NULL,NULL,'2026-11-23 15:21:34',NULL,0,NULL,NULL),(316,'Đỗ Chí Tùng','guest_0339826689@temp.com','0339826689',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-26 19:53:47',0,NULL,0,NULL,NULL,NULL,'2026-11-26 19:53:47',NULL,0,NULL,NULL),(329,'Đỗ Chí Tùng','guest_0985468905@temp.com','0985468905',NULL,NULL,NULL,NULL,NULL,'N/A','patient','2026-11-28 16:42:04',0,NULL,0,NULL,NULL,NULL,'2026-11-28 16:42:04',NULL,0,NULL,NULL);
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed

SET FOREIGN_KEY_CHECKS = 1;
