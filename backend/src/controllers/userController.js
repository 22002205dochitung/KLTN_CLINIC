const validators = require('../utils/validators');
const passwordService = require('../services/passwordService');
const { executeQuery, queryFirst, transaction } = require('../config/database');
const auditLogService = require('../services/auditLogService');

/**
 * User Management Controller
 * Handles user profile management operations and admin user management functions
 * Implements Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6
 * 
 * Features:
 * - User profile retrieval and updates
 * - Password change with old password verification
 * - Admin-only user management and role updates
 * - Profile validation with uniqueness checks
 */

class UserController {
    /**
     * Get User Profile - Returns authenticated user's profile information
     * GET /api/users/profile
     * 
     * @param {Object} req - Express request object (contains authenticated user)
     * @param {Object} res - Express response object
     * 
     * Validates Requirements:
     * - 9.1: WHEN người dùng đã đăng nhập truy cập profile, 
     *   THE Authentication_System SHALL hiển thị thông tin cá nhân (trừ mật khẩu)
     */
    /** POST /api/users/profile/verify-email/send – gửi mã xác minh tới email của tài khoản đang đăng nhập */
    async sendEmailVerification(req, res) {
        try {
            const otpService = require('../services/otpService');
            const user = await queryFirst('SELECT id, email, fullname, email_verified FROM users WHERE id = ?', [req.user.id]);
            if (!user) return res.status(404).json({ success: false, error: { code: 'USER_NOT_FOUND', message: 'Không tìm thấy tài khoản' } });
            if (Number(user.email_verified) === 1) {
                return res.json({ success: true, alreadyVerified: true, message: 'Email đã được xác minh' });
            }
            const otp = await otpService.issue(user, 'verify');
            res.json({
                success: true,
                message: `Đã gửi mã xác minh 6 số tới ${user.email}. Mã có hiệu lực ${otp.ttlMinutes} phút.`,
                otp
            });
        } catch (error) {
            if (error.status) {
                return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message, retryAfter: error.retryAfter } });
            }
            console.error('Send email verification error:', error);
            res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không thể gửi email xác minh' } });
        }
    }

    /** POST /api/users/profile/verify-email/confirm { code } */
    async confirmEmailVerification(req, res) {
        try {
            const otpService = require('../services/otpService');
            const result = await otpService.verifyProfileEmail(req.user.id, req.body?.code);
            res.json({ success: true, message: result.alreadyVerified ? 'Email đã được xác minh trước đó' : 'Xác minh email thành công' });
        } catch (error) {
            if (error.status) {
                return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message } });
            }
            console.error('Confirm email verification error:', error);
            res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không thể xác minh email' } });
        }
    }

    async getProfile(req, res) {
        try {
            const user = req.user; // Set by authMiddleware

            // Get complete user profile information from database
            const userProfile = await queryFirst(
                `SELECT id AS user_id, fullname AS full_name, email, phone,
                        DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth, role,
                        insurance_number, DATE_FORMAT(insurance_expiry, '%Y-%m-%d') AS insurance_expiry,
                        citizen_id, blood_type, allergies, chronic_conditions,
                        created_at, last_login, email_verified, updated_at 
                 FROM users WHERE id = ?`,
                [user.userId]
            );

            if (!userProfile) {
                return res.status(404).json({
                    success: false,
                    error: {
                        code: 'USER_NOT_FOUND',
                        message: 'Không tìm thấy thông tin người dùng'
                    }
                });
            }

            // Return profile data (excluding password and sensitive fields)
            res.json({
                success: true,
                user: {
                    id: userProfile.user_id,
                    fullName: userProfile.full_name,
                    email: userProfile.email,
                    phone: userProfile.phone,
                    dateOfBirth: userProfile.date_of_birth,
                    // thẻ BHYT lưu trong hồ sơ (bảng BenhNhan: soTheBHYT, hanTheBHYT)
                    insuranceNumber: userProfile.insurance_number || null,
                    insuranceExpiry: userProfile.insurance_expiry || null,
                    citizenId: userProfile.citizen_id || '',
                    bloodType: userProfile.blood_type || '',
                    allergies: userProfile.allergies || '',
                    chronicConditions: userProfile.chronic_conditions || '',
                    role: userProfile.role,
                    emailVerified: userProfile.email_verified,
                    createdAt: userProfile.created_at,
                    lastLogin: userProfile.last_login,
                    updatedAt: userProfile.updated_at
                }
            });

        } catch (error) {
            console.error('Get profile error:', error);
            
            res.status(500).json({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'Lỗi server khi lấy thông tin người dùng'
                }
            });
        }
    }

    /**
     * Update User Profile - Updates authenticated user's profile information
     * PUT /api/users/profile
     * 
     * @param {Object} req - Express request object
     * @param {Object} res - Express response object
     * 
     * Validates Requirements:
     * - 9.2: WHEN người dùng cập nhật thông tin cá nhân, 
     *   THE Authentication_System SHALL validate dữ liệu trước khi lưu
     * - 9.3: WHEN người dùng cập nhật email, 
     *   THE Email_Validator SHALL kiểm tra email mới chưa được sử dụng
     * - 9.4: WHEN người dùng cập nhật số điện thoại, 
     *   THE Authentication_System SHALL kiểm tra số điện thoại mới chưa được sử dụng
     * - 9.5: THE Authentication_System SHALL không cho phép người dùng thay đổi role của chính họ
     */
    async updateProfile(req, res) {
        try {
            const user = req.user; // Set by authMiddleware
            const { fullName, email, phone, dateOfBirth, insuranceNumber, insuranceExpiry, citizenId, bloodType, allergies, chronicConditions } = req.body;

            // Validate that user is not trying to change their role
            if (req.body.hasOwnProperty('role')) {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'ROLE_CHANGE_FORBIDDEN',
                        message: 'Không thể thay đổi vai trò của chính bạn'
                    }
                });
            }

            // Build update data object with only provided fields
            const updateData = {};
            const validationErrors = {};

            // Validate and sanitize full name if provided
            if (fullName !== undefined) {
                const nameValidation = validators.validateAndSanitizeName(fullName);
                if (!nameValidation.isValid) {
                    validationErrors.fullName = nameValidation.error;
                } else {
                    updateData.fullname = nameValidation.sanitized;
                }
            }

            // Validate email if provided
            if (email !== undefined) {
                const emailValidation = validators.validateEmail(email);
                if (!emailValidation.isValid) {
                    validationErrors.email = emailValidation.error;
                } else {
                    const normalizedEmail = email.trim().toLowerCase();
                    
                    // Check if email is different from current email
                    if (normalizedEmail !== user.email.toLowerCase()) {
                        // Check email uniqueness
                        const existingUser = await queryFirst(
                            'SELECT id AS user_id FROM users WHERE email = ? AND id != ?',
                            [normalizedEmail, user.userId]
                        );

                        if (existingUser) {
                            validationErrors.email = 'Email đã được sử dụng bởi tài khoản khác';
                        } else {
                            updateData.email = normalizedEmail;
                            // Reset email verification when email changes
                            updateData.email_verified = false;
                        }
                    }
                }
            }

            // Validate phone if provided
            if (phone !== undefined) {
                const phoneValidation = validators.validateVietnamesePhone(phone);
                if (!phoneValidation.isValid) {
                    validationErrors.phone = phoneValidation.error;
                } else {
                    // Check phone uniqueness
                    const existingUser = await queryFirst(
                        'SELECT id AS user_id FROM users WHERE phone = ? AND id != ?',
                        [phoneValidation.formatted, user.userId]
                    );

                    if (existingUser) {
                        validationErrors.phone = 'Số điện thoại đã được sử dụng bởi tài khoản khác';
                    } else {
                        updateData.phone = phoneValidation.formatted;
                    }
                }
            }

            // Validate date of birth if provided
            if (dateOfBirth !== undefined) {
                if (dateOfBirth === null || dateOfBirth === '') {
                    updateData.date_of_birth = null;
                } else {
                    const dobValidation = validators.validateDateOfBirth(dateOfBirth);
                    if (!dobValidation.isValid) {
                        validationErrors.dateOfBirth = dobValidation.error;
                    } else {
                        updateData.date_of_birth = dateOfBirth;
                    }
                }
            }

            // Thẻ BHYT (số thẻ 15 ký tự + hạn thẻ); gửi rỗng = xoá thẻ khỏi hồ sơ
            if (insuranceNumber !== undefined) {
                const card = String(insuranceNumber || '').replace(/\s+/g, '').toUpperCase();
                if (!card) {
                    updateData.insurance_number = null;
                    updateData.insurance_expiry = null;
                } else if (!/^[A-Z]{2}[1-5]\d{12}$/.test(card)) {
                    validationErrors.insuranceNumber = 'Số thẻ BHYT gồm 15 ký tự (VD: DN4797915396725)';
                } else {
                    updateData.insurance_number = card;
                }
            }
            if (insuranceExpiry !== undefined && updateData.insurance_number !== null) {
                if (!insuranceExpiry) updateData.insurance_expiry = null;
                else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(insuranceExpiry))) validationErrors.insuranceExpiry = 'Hạn thẻ BHYT không hợp lệ';
                else updateData.insurance_expiry = insuranceExpiry;
            }

            // Health declaration: CCCD (12 digits, one account each), blood group, allergies, chronic conditions
            if (citizenId !== undefined) {
                const cccd = String(citizenId || '').replace(/\s+/g, '');
                if (!cccd) {
                    updateData.citizen_id = null;
                } else if (!/^\d{12}$/.test(cccd)) {
                    validationErrors.citizenId = 'CCCD gồm đúng 12 chữ số';
                } else {
                    const owner = await queryFirst('SELECT id AS user_id FROM users WHERE citizen_id = ? AND id != ?', [cccd, user.userId]);
                    if (owner) validationErrors.citizenId = 'CCCD này đã được dùng cho tài khoản khác';
                    else updateData.citizen_id = cccd;
                }
            }
            if (bloodType !== undefined) {
                const bt = String(bloodType || '').trim().toUpperCase();
                if (!bt) updateData.blood_type = null;
                else if (!['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(bt)) validationErrors.bloodType = 'Nhóm máu không hợp lệ';
                else updateData.blood_type = bt;
            }
            [['allergies', allergies, 'allergies', 'Dị ứng'], ['chronicConditions', chronicConditions, 'chronic_conditions', 'Bệnh nền']].forEach(([key, value, column, label]) => {
                if (value === undefined) return;
                const text = String(value || '').trim();
                if (text.length > 500) validationErrors[key] = `${label} tối đa 500 ký tự`;
                else updateData[column] = text || null;
            });

            // Return validation errors if any
            if (Object.keys(validationErrors).length > 0) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'VALIDATION_ERROR',
                        message: 'Dữ liệu không hợp lệ',
                        details: validationErrors
                    }
                });
            }

            // Check if there are any fields to update
            if (Object.keys(updateData).length === 0) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'NO_UPDATES',
                        message: 'Không có thông tin nào để cập nhật'
                    }
                });
            }

            // Add updated_at timestamp
            updateData.updated_at = new Date();

            // Build dynamic update query
            const setClause = Object.keys(updateData).map(key => `${key} = ?`).join(', ');
            const values = [...Object.values(updateData), user.userId];

            const updateQuery = `UPDATE users SET ${setClause} WHERE id = ?`;

            // Execute update using transaction for data integrity
            await transaction(async (connection) => {
                await connection.execute(updateQuery, values);
            });

            // Get updated user profile
            const updatedProfile = await queryFirst(
                `SELECT id AS user_id, fullname AS full_name, email, phone, DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth, citizen_id, blood_type, allergies, chronic_conditions, role, 
                        created_at, last_login, email_verified, updated_at 
                 FROM users WHERE id = ?`,
                [user.userId]
            );

            // Return success response with updated profile
            res.json({
                success: true,
                message: 'Cập nhật thông tin cá nhân thành công',
                user: {
                    id: updatedProfile.user_id,
                    fullName: updatedProfile.full_name,
                    email: updatedProfile.email,
                    phone: updatedProfile.phone,
                    dateOfBirth: updatedProfile.date_of_birth,
                    citizenId: updatedProfile.citizen_id || '',
                    bloodType: updatedProfile.blood_type || '',
                    allergies: updatedProfile.allergies || '',
                    chronicConditions: updatedProfile.chronic_conditions || '',
                    role: updatedProfile.role,
                    emailVerified: updatedProfile.email_verified,
                    createdAt: updatedProfile.created_at,
                    lastLogin: updatedProfile.last_login,
                    updatedAt: updatedProfile.updated_at
                }
            });

            // Log profile update for audit
            console.log(`Profile updated for user: ${user.email} (ID: ${user.userId}) - Fields: ${Object.keys(updateData).join(', ')}`);

        } catch (error) {
            console.error('Update profile error:', error);
            
            // Handle specific database errors
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({
                    success: false,
                    error: {
                        code: 'DUPLICATE_DATA',
                        message: 'Email hoặc số điện thoại đã được sử dụng'
                    }
                });
            }

            res.status(500).json({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'Lỗi server khi cập nhật thông tin'
                }
            });
        }
    }

    /**
     * Change Password - Updates user password with old password verification
     * PUT /api/users/change-password
     * 
     * @param {Object} req - Express request object
     * @param {Object} res - Express response object
     * 
     * Validates Requirements:
     * - 5.5: THE Authentication_System SHALL cung cấp chức năng đổi mật khẩu yêu cầu xác nhận mật khẩu cũ
     * - 5.3: WHEN người dùng đổi mật khẩu, THE Password_Hasher SHALL hash mật khẩu mới trước khi lưu
     */
    async changePassword(req, res) {
        try {
            const user = req.user; // Set by authMiddleware
            const { currentPassword, newPassword, confirmPassword } = req.body;

            // Validate required fields
            if (!currentPassword || !newPassword || !confirmPassword) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'MISSING_FIELDS',
                        message: 'Mật khẩu hiện tại, mật khẩu mới và xác nhận mật khẩu là bắt buộc'
                    }
                });
            }

            // Check that new password and confirmation match
            if (newPassword !== confirmPassword) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'PASSWORD_MISMATCH',
                        message: 'Mật khẩu mới và xác nhận mật khẩu không khớp'
                    }
                });
            }

            // Check that new password is different from current password
            if (currentPassword === newPassword) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'SAME_PASSWORD',
                        message: 'Mật khẩu mới phải khác mật khẩu hiện tại'
                    }
                });
            }

            // Get current user data including password hash
            const userData = await queryFirst(
                'SELECT id AS user_id, email, password FROM users WHERE id = ?',
                [user.userId]
            );

            if (!userData) {
                return res.status(404).json({
                    success: false,
                    error: {
                        code: 'USER_NOT_FOUND',
                        message: 'Không tìm thấy thông tin người dùng'
                    }
                });
            }

            // Verify current password
            const isCurrentPasswordValid = await passwordService.comparePassword(
                currentPassword, 
                userData.password
            );

            if (!isCurrentPasswordValid) {
                return res.status(401).json({
                    success: false,
                    error: {
                        code: 'INVALID_CURRENT_PASSWORD',
                        message: 'Mật khẩu hiện tại không đúng'
                    }
                });
            }

            // Validate new password strength
            const passwordValidation = validators.validatePassword(newPassword);
            if (!passwordValidation.isValid) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'WEAK_PASSWORD',
                        message: 'Mật khẩu mới không đủ mạnh',
                        details: passwordValidation.errors
                    }
                });
            }

            // Hash the new password
            const hashedNewPassword = await passwordService.hashPassword(newPassword);

            // Update password in database using transaction
            await transaction(async (connection) => {
                await connection.execute(
                    'UPDATE users SET password = ?, updated_at = NOW() WHERE id = ?',
                    [hashedNewPassword, user.userId]
                );
            });

            // Log password change for audit (without sensitive data)
            console.log(`Password changed for user: ${userData.email} (ID: ${user.userId}) at ${new Date().toISOString()}`);

            res.json({
                success: true,
                message: 'Đổi mật khẩu thành công'
            });

        } catch (error) {
            console.error('Change password error:', error);
            
            res.status(500).json({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'Lỗi server khi đổi mật khẩu'
                }
            });
        }
    }

    /**
     * Get User Management (Admin Only) - Returns paginated list of all users
     * GET /api/users/manage
     * 
     * @param {Object} req - Express request object
     * @param {Object} res - Express response object
     * 
     * Validates Requirements:
     * - 9.6: Admin functionality for user management
     * - Admin-only access control for user management operations
     */
    async getUserManagement(req, res) {
        try {
            const user = req.user; // Set by authMiddleware

            // Verify admin role
            if (user.role !== 'admin') {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'INSUFFICIENT_PERMISSIONS',
                        message: 'Chỉ admin mới có quyền truy cập chức năng này'
                    }
                });
            }

            // Simple query without complex filtering for now
            const usersQuery = `
                SELECT id, fullname, email, phone, date_of_birth, role, 
                       created_at, updated_at
                FROM users
                ORDER BY created_at DESC
                LIMIT 100
            `;

            const users = await executeQuery(usersQuery, []);

            // Format user data
            const formattedUsers = users.map(userRecord => ({
                id: userRecord.user_id ?? userRecord.id,
                fullName: userRecord.full_name ?? userRecord.fullname ?? userRecord.fullName,
                email: userRecord.email,
                phone: userRecord.phone,
                dateOfBirth: userRecord.date_of_birth ?? userRecord.dateOfBirth,
                role: userRecord.role,
                createdAt: userRecord.created_at ?? userRecord.createdAt,
                updatedAt: userRecord.updated_at ?? userRecord.updatedAt
            }));

            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || formattedUsers.length || 10;
            const totalUsers = formattedUsers.length;
            const totalPages = Math.max(1, Math.ceil(totalUsers / limit));

            res.json({
                success: true,
                users: formattedUsers,
                pagination: {
                    currentPage: page,
                    totalPages,
                    totalUsers,
                    pageSize: limit
                },
                filters: {
                    role: req.query.role || 'all',
                    search: req.query.search || ''
                }
            });

        } catch (error) {
            console.error('Get user management error:', error);
            
            res.status(500).json({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'Lỗi server khi lấy danh sách người dùng',
                    details: error.message
                }
            });
        }
    }

    /**
     * Update User Role (Admin Only) - Updates another user's role
     * PUT /api/users/:id/role
     * 
     * @param {Object} req - Express request object
     * @param {Object} res - Express response object
     * 
     * Validates Requirements:
     * - 9.6: WHEN admin cập nhật thông tin người dùng khác, 
     *   THE Role_Manager SHALL cho phép thay đổi role
     */
    async updateUserRole(req, res) {
        try {
            const adminUser = req.user; // Set by authMiddleware
            const targetUserId = parseInt(req.params.id);
            const { role } = req.body;

            // Verify admin role (should be handled by middleware but double-check)
            if (adminUser.role !== 'admin') {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'INSUFFICIENT_PERMISSIONS',
                        message: 'Chỉ admin mới có quyền thay đổi vai trò người dùng'
                    }
                });
            }

            // Validate target user ID
            if (!targetUserId || isNaN(targetUserId)) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'INVALID_USER_ID',
                        message: 'ID người dùng không hợp lệ'
                    }
                });
            }

            // Validate new role
            const roleValidation = validators.validateUserRole(role);
            if (!roleValidation.isValid) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'INVALID_ROLE',
                        message: roleValidation.error
                    }
                });
            }

            const newRole = role.toLowerCase();

            // Prevent admin from changing their own role
            if (targetUserId === adminUser.userId) {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'SELF_ROLE_CHANGE_FORBIDDEN',
                        message: 'Không thể thay đổi vai trò của chính bạn'
                    }
                });
            }

            // Get target user information
            const targetUser = await queryFirst(
                'SELECT id AS user_id, fullname AS full_name, email, role FROM users WHERE id = ?',
                [targetUserId]
            );

            if (!targetUser) {
                return res.status(404).json({
                    success: false,
                    error: {
                        code: 'USER_NOT_FOUND',
                        message: 'Không tìm thấy người dùng cần cập nhật'
                    }
                });
            }

            // Check if role is actually changing
            if (targetUser.role === newRole) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'NO_ROLE_CHANGE',
                        message: 'Vai trò mới trùng với vai trò hiện tại'
                    }
                });
            }

            // Update user role using transaction.
            // A doctor account needs a row in `doctors` (department, degree), otherwise it can
            // neither appear in booking nor open its queue / create medical records.
            let createdDoctorProfile = false;
            await transaction(async (connection) => {
                await connection.execute(
                    'UPDATE users SET role = ?, updated_at = NOW() WHERE id = ?',
                    [newRole, targetUserId]
                );
                if (newRole === 'doctor') {
                    const [existing] = await connection.execute(
                        'SELECT id FROM doctors WHERE user_id = ?',
                        [targetUserId]
                    );
                    if (existing.length === 0) {
                        await connection.execute(
                            'INSERT INTO doctors (user_id, department_id, degree) VALUES (?, NULL, NULL)',
                            [targetUserId]
                        );
                        createdDoctorProfile = true;
                    }
                }
            });

            const ipAddress = req.ip || 'unknown';
            const userAgent = req.get ? req.get('User-Agent') : null;
            await auditLogService.logRoleChange(adminUser.userId, targetUserId, targetUser.role, newRole, ipAddress, userAgent);

            // Get updated user data
            const updatedUser = await queryFirst(
                'SELECT id AS user_id, fullname AS full_name, email, role, updated_at FROM users WHERE id = ?',
                [targetUserId]
            );

            // Log role change for audit
            console.log(`Role changed by admin ${adminUser.email} (ID: ${adminUser.userId}): User ${targetUser.email} (ID: ${targetUserId}) from '${targetUser.role}' to '${newRole}' at ${new Date().toISOString()}`);

            res.json({
                success: true,
                message: `Cập nhật vai trò thành công: ${targetUser.full_name} từ '${targetUser.role}' thành '${newRole}'`
                    + (createdDoctorProfile ? '. Hãy gán chuyên khoa cho bác sĩ này để bệnh nhân có thể đặt lịch.' : ''),
                user: {
                    id: updatedUser.user_id,
                    fullName: updatedUser.full_name,
                    email: updatedUser.email,
                    role: updatedUser.role,
                    updatedAt: updatedUser.updated_at
                }
            });

        } catch (error) {
            console.error('Update user role error:', error);

            res.status(500).json({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'Lỗi server khi cập nhật vai trò người dùng'
                }
            });
        }
    }

    /**
     * Admin creates an account with any role - POST /api/users/manage
     * Body: { fullName, email, phone, password, role, gender?, dateOfBirth? }
     *
     * Unlike the public sign-up (always a patient, OTP by email), the account is usable at once:
     * email marked verified, no OTP. A doctor also gets an empty `doctors` profile so the admin
     * can assign the department in "Bác sĩ". Date of birth is required for patients only
     * (the BHYT share depends on the age).
     */
    async createUserByAdmin(req, res) {
        const fail = (status, code, message, details) =>
            res.status(status).json({ success: false, error: { code, message, ...(details ? { details } : {}) } });
        try {
            const body = req.body || {};
            const role = String(body.role || 'patient').toLowerCase();
            const fullName = String(body.fullName || '').trim();
            const email = String(body.email || '').trim();
            const phone = String(body.phone || '').trim();
            const password = String(body.password || '');
            const dateOfBirth = String(body.dateOfBirth || '').trim();
            const gender = ['male', 'female', 'other'].includes(body.gender) ? body.gender : null;

            const errors = {};
            if (!validators.validateUserRole(role).isValid) errors.role = 'Vai trò không hợp lệ';
            const name = validators.validateAndSanitizeName(fullName);
            const cleanName = name.sanitized || '';
            let nameOk = name.isValid;
            // a staff desk account may carry a number ("Lễ Tân 2", "Quầy thuốc 1"); a patient's name may not
            if (!nameOk && role !== 'patient' && cleanName.length >= 2 && cleanName.length <= 100
                && /^[a-zA-ZÀ-ỹ0-9\s.-]+$/.test(cleanName) && /[a-zA-ZÀ-ỹ]/.test(cleanName)) {
                nameOk = true;
            }
            if (!nameOk) {
                errors.fullName = cleanName.length < 2 || cleanName.length > 100
                    ? 'Họ tên phải có từ 2 đến 100 ký tự'
                    : `Họ tên chỉ gồm chữ cái${role !== 'patient' ? ', số' : ''}, khoảng trắng, dấu chấm và gạch nối`;
            }
            if (!validators.validateEmail(email).isValid) errors.email = 'Email không hợp lệ';
            const phoneCheck = validators.validateVietnamesePhone(phone);
            if (!phoneCheck.isValid) errors.phone = 'Số điện thoại không hợp lệ – gồm 10 số, VD: 0912345678';
            const pw = validators.validatePassword(password);
            if (!pw.isValid) {
                errors.password = pw.errors.some((e) => /weak patterns/.test(e))
                    ? 'Mật khẩu quá dễ đoán (không bắt đầu bằng password, admin, 123, abc…)'
                    : 'Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, chữ thường và số';
            }
            if (dateOfBirth || role === 'patient') {
                if (!validators.validateDateOfBirth(dateOfBirth).isValid) {
                    errors.dateOfBirth = role === 'patient' && !dateOfBirth
                        ? 'Bệnh nhân cần có ngày sinh (để tính mức BHYT theo tuổi)'
                        : 'Ngày sinh không hợp lệ';
                }
            }
            if (Object.keys(errors).length > 0) {
                return fail(400, 'VALIDATION_ERROR', Object.values(errors).join('. '), errors);
            }

            const normalizedEmail = email.toLowerCase();
            if (await queryFirst('SELECT id FROM users WHERE email = ?', [normalizedEmail])) {
                return fail(409, 'DUPLICATE_EMAIL', `Email ${normalizedEmail} đã có tài khoản`, { email: 'Email đã được sử dụng' });
            }
            if (await queryFirst('SELECT id FROM users WHERE phone = ?', [phoneCheck.formatted])) {
                return fail(409, 'DUPLICATE_PHONE', `Số điện thoại ${phoneCheck.formatted} đã có tài khoản`, { phone: 'Số điện thoại đã được sử dụng' });
            }

            const hashedPassword = await passwordService.hashPassword(password);
            const userId = await transaction(async (connection) => {
                const [result] = await connection.execute(
                    `INSERT INTO users (fullname, email, phone, password, date_of_birth, gender, role, email_verified, otp_required, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, NOW())`,
                    [cleanName, normalizedEmail, phoneCheck.formatted, hashedPassword, dateOfBirth || null, gender, role]
                );
                if (role === 'doctor') {
                    await connection.execute(
                        'INSERT INTO doctors (user_id, department_id, degree) VALUES (?, NULL, NULL)',
                        [result.insertId]
                    );
                }
                return result.insertId;
            });

            await auditLogService.logActivity({
                userId: req.user.userId || req.user.id,
                eventType: 'admin_create_user',
                eventDetails: { createdUserId: userId, role, email: normalizedEmail },
                ipAddress: req.ip || null,
                userAgent: req.get ? req.get('User-Agent') : null
            }).catch(() => {});

            res.status(201).json({
                success: true,
                message: `Đã tạo tài khoản ${cleanName}`
                    + (role === 'doctor' ? '. Vào mục Bác sĩ để gán chuyên khoa cho bác sĩ này.' : ''),
                user: { id: userId, fullName: cleanName, email: normalizedEmail, phone: phoneCheck.formatted, role }
            });
        } catch (error) {
            console.error('Admin create user error:', error);
            if (error.code === 'ER_DUP_ENTRY') return fail(409, 'DUPLICATE_DATA', 'Email hoặc số điện thoại đã được sử dụng');
            fail(500, 'INTERNAL_ERROR', 'Lỗi server khi tạo tài khoản');
        }
    }

    /**
     * Search patients (staff) - GET /api/users/search?query=
     * Matches name, phone or email. Used by the receptionist "patient records lookup".
     */
    async searchUsers(req, res) {
        try {
            const query = String(req.query.query || req.query.q || '').trim();
            if (query.length < 2) {
                return res.status(400).json({
                    success: false,
                    error: { code: 'QUERY_TOO_SHORT', message: 'Nhập ít nhất 2 ký tự để tìm kiếm' }
                });
            }

            const like = `%${query}%`;
            // A doctor only finds patients who have (had) an appointment with them
            let doctorFilter = '';
            const params = [like, like, like];
            if (req.user && req.user.role === 'doctor') {
                const [doc] = await executeQuery('SELECT id FROM doctors WHERE user_id = ?', [req.user.id]);
                doctorFilter = ' AND EXISTS (SELECT 1 FROM appointments x WHERE x.patient_id = u.id AND x.doctor_id = ?)';
                params.push(doc ? doc.id : 0);
            }
            const rows = await executeQuery(
                `SELECT u.id, u.fullname, u.email, u.phone, u.date_of_birth, u.created_at,
                        (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = u.id) AS appointment_count,
                        (SELECT MAX(a.appointment_date) FROM appointments a WHERE a.patient_id = u.id) AS last_appointment_date
                 FROM users u
                 WHERE u.role = 'patient'
                   AND (u.fullname LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)${doctorFilter}
                 ORDER BY u.fullname
                 LIMIT 50`,
                params
            );

            res.json({
                success: true,
                users: rows.map(r => ({
                    id: r.id,
                    fullName: r.fullname,
                    // Guest placeholder emails are not real contact data
                    email: /^guest_\d+@temp\.com$/.test(r.email || '') ? null : r.email,
                    phone: r.phone,
                    dateOfBirth: r.date_of_birth,
                    appointmentCount: Number(r.appointment_count),
                    lastAppointmentDate: r.last_appointment_date,
                    isGuest: /^guest_\d+@temp\.com$/.test(r.email || '')
                }))
            });
        } catch (error) {
            console.error('Search users error:', error);
            res.status(500).json({
                success: false,
                error: { code: 'INTERNAL_ERROR', message: 'Lỗi server khi tìm kiếm bệnh nhân' }
            });
        }
    }

    /**
     * Doctor profile of the logged-in doctor - GET /api/users/doctor-info
     */
    async getDoctorInfo(req, res) {
        try {
            const doctor = await queryFirst(
                `SELECT d.id AS doctor_id, d.degree, d.department_id, dep.name AS department_name,
                        u.fullname, u.email, u.phone
                 FROM doctors d
                 JOIN users u ON d.user_id = u.id
                 LEFT JOIN departments dep ON d.department_id = dep.id
                 WHERE d.user_id = ?`,
                [req.user.userId]
            );

            if (!doctor) {
                return res.status(404).json({
                    success: false,
                    error: { code: 'DOCTOR_PROFILE_NOT_FOUND', message: 'Tài khoản chưa được gán hồ sơ bác sĩ' }
                });
            }

            res.json({
                success: true,
                doctorId: doctor.doctor_id,
                doctor: {
                    id: doctor.doctor_id,
                    fullName: doctor.fullname,
                    email: doctor.email,
                    phone: doctor.phone,
                    degree: doctor.degree,
                    departmentId: doctor.department_id,
                    departmentName: doctor.department_name
                }
            });
        } catch (error) {
            console.error('Get doctor info error:', error);
            res.status(500).json({
                success: false,
                error: { code: 'INTERNAL_ERROR', message: 'Lỗi server khi lấy thông tin bác sĩ' }
            });
        }
    }

    /**
     * Delete user (admin) - DELETE /api/users/:id
     * Only accounts without clinical/financial history can be deleted; otherwise the
     * history (appointments, records, payments) would be orphaned or cascade-deleted.
     */
    async deleteUser(req, res) {
        try {
            const targetUserId = parseInt(req.params.id, 10);
            if (!targetUserId) {
                return res.status(400).json({
                    success: false,
                    error: { code: 'INVALID_USER_ID', message: 'ID người dùng không hợp lệ' }
                });
            }
            if (targetUserId === req.user.userId) {
                return res.status(403).json({
                    success: false,
                    message: 'Không thể xoá tài khoản của chính bạn',
                    error: { code: 'SELF_DELETE_FORBIDDEN', message: 'Không thể xoá tài khoản của chính bạn' }
                });
            }

            const target = await queryFirst('SELECT id, email, role FROM users WHERE id = ?', [targetUserId]);
            if (!target) {
                return res.status(404).json({
                    success: false,
                    message: 'Không tìm thấy người dùng',
                    error: { code: 'USER_NOT_FOUND', message: 'Không tìm thấy người dùng' }
                });
            }

            const usage = await queryFirst(
                `SELECT
                    (SELECT COUNT(*) FROM appointments WHERE patient_id = ?) AS patient_appointments,
                    (SELECT COUNT(*) FROM appointments a JOIN doctors d ON a.doctor_id = d.id WHERE d.user_id = ?) AS doctor_appointments,
                    (SELECT COUNT(*) FROM payment_transactions WHERE patient_id = ? OR created_by = ?) AS payments`,
                [targetUserId, targetUserId, targetUserId, targetUserId]
            );
            const inUse = Number(usage.patient_appointments) + Number(usage.doctor_appointments) + Number(usage.payments);
            if (inUse > 0) {
                const message = 'Không thể xoá: tài khoản đã có lịch hẹn hoặc giao dịch. Hãy đổi vai trò hoặc khoá tài khoản thay vì xoá.';
                return res.status(409).json({ success: false, message, error: { code: 'USER_IN_USE', message } });
            }

            await transaction(async (connection) => {
                await connection.execute('DELETE FROM doctors WHERE user_id = ?', [targetUserId]);
                await connection.execute('DELETE FROM user_sessions WHERE user_id = ?', [targetUserId]);
                await connection.execute('DELETE FROM users WHERE id = ?', [targetUserId]);
            });

            await auditLogService.logActivity({
                userId: req.user.userId,
                eventType: 'user_deleted',
                eventDetails: { targetUserId, email: target.email, role: target.role },
                ipAddress: req.ip || 'unknown',
                userAgent: req.get ? req.get('User-Agent') : null
            });

            res.json({ success: true, message: 'Đã xoá người dùng' });
        } catch (error) {
            console.error('Delete user error:', error);
            res.status(500).json({
                success: false,
                message: 'Lỗi server khi xoá người dùng',
                error: { code: 'INTERNAL_ERROR', message: 'Lỗi server khi xoá người dùng' }
            });
        }
    }
}

module.exports = new UserController();