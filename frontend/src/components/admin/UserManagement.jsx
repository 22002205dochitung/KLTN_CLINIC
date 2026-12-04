import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './UserManagement.css';

import { API_BASE } from '../../config/api';

import Icon from '../common/Icon';
import ModalBrand from '../common/ModalBrand';
/**
 * UserManagement Component
 * Admin can view all users, add new users, and change user roles
 */
const UserManagement = ({ onBack }) => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('all');

  // Form state for adding new user
  const emptyUser = {
    email: '',
    password: '',
    fullName: '',
    phone: '',
    role: 'patient',
    dateOfBirth: '',
    gender: 'male'
  };
  const [newUser, setNewUser] = useState(emptyUser);
  const [addErrors, setAddErrors] = useState({}); // field -> message from the server
  const [adding, setAdding] = useState(false);

  const roles = [
    { value: 'patient', label: 'Bệnh nhân', icon: <Icon name="user" size="1em" className="ic-inline" />, color: '#10b981' },
    { value: 'doctor', label: 'Bác sĩ', icon: <Icon name="doctor" size="1em" className="ic-inline" />, color: '#3b82f6' },
    { value: 'receptionist', label: 'Lễ tân', icon: <Icon name="user" size="1em" className="ic-inline" />, color: '#f59e0b' },
    { value: 'admin', label: 'Quản trị viên', icon: <Icon name="doctor" size="1em" className="ic-inline" />, color: '#ef4444' }
  ];

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('auth_token');
      const response = await axios.get(`${API_BASE}/users/manage`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.data.success) {
        setUsers(response.data.data?.users || response.data.users || []);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.response?.data?.message || 'Không thể tải danh sách người dùng');
    } finally {
      setLoading(false);
    }
  };

  const openAddModal = () => {
    setNewUser(emptyUser);
    setAddErrors({});
    setShowAddModal(true);
  };

  const updateField = (field, value) => {
    setNewUser((u) => ({ ...u, [field]: value }));
    setAddErrors((errs) => (errs[field] ? { ...errs, [field]: undefined } : errs));
  };

  const handleAddUser = async (e) => {
    e.preventDefault();
    try {
      setAdding(true);
      setAddErrors({});
      // Admin endpoint: keeps the chosen role (the public sign-up always creates a patient)
      const token = localStorage.getItem('auth_token');
      const response = await axios.post(`${API_BASE}/users/manage`, newUser, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        alert(response.data.message || 'Thêm người dùng thành công!');
        setShowAddModal(false);
        setNewUser(emptyUser);
        fetchUsers();
      }
    } catch (err) {
      const apiError = err.response?.data?.error;
      if (apiError?.details && typeof apiError.details === 'object') {
        setAddErrors(apiError.details);
      } else {
        alert(apiError?.message || err.response?.data?.message || 'Không thể thêm người dùng');
      }
    } finally {
      setAdding(false);
    }
  };

  const handleUpdateRole = async (userId, newRole) => {
    if (!window.confirm(`Xác nhận thay đổi quyền người dùng thành "${roles.find(r => r.value === newRole)?.label}"?`)) {
      return;
    }

    try {
      const token = localStorage.getItem('auth_token');
      const response = await axios.put(
        `${API_BASE}/users/${userId}/role`,
        { newRole },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        alert('Cập nhật quyền thành công!');
        fetchUsers();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Không thể cập nhật quyền');
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa người dùng này?')) {
      return;
    }

    try {
      const token = localStorage.getItem('auth_token');
      const response = await axios.delete(
        `${API_BASE}/users/${userId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        alert('Xóa người dùng thành công!');
        fetchUsers();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Không thể xóa người dùng');
    }
  };

  const getRoleInfo = (role) => {
    return roles.find(r => r.value === role) || roles[0];
  };

  const filteredUsers = users.filter(user => {
    const matchesSearch = user.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         user.email?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = filterRole === 'all' || user.role === filterRole;
    return matchesSearch && matchesRole;
  });

  if (loading) {
    return <div className="loading-container">Đang tải...</div>;
  }

  return (
    <div className="user-management-container">
      <div className="user-management-header">
        <div>
          <button className="btn-back" onClick={onBack}>
            ← Quay lại
          </button>
          <h1>Quản lý người dùng</h1>
          <p>Quản lý tài khoản và phân quyền hệ thống</p>
        </div>
        <button className="btn-add-user" onClick={openAddModal}>
          <span>+</span> Thêm người dùng
        </button>
      </div>

      {error && (
        <div className="error-message">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="user-filters">
        <div className="search-box">
          <input
            type="text"
            placeholder="Tìm kiếm theo tên hoặc email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="role-filters">
          <button 
            className={`filter-btn ${filterRole === 'all' ? 'active' : ''}`}
            onClick={() => setFilterRole('all')}
          >
            Tất cả ({users.length})
          </button>
          {roles.map(role => (
            <button
              key={role.value}
              className={`filter-btn ${filterRole === role.value ? 'active' : ''}`}
              onClick={() => setFilterRole(role.value)}
              style={{ borderColor: role.color }}
            >
              {role.icon} {role.label} ({users.filter(u => u.role === role.value).length})
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="users-table-container">
        <table className="users-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Họ tên</th>
              <th>Email</th>
              <th>Số điện thoại</th>
              <th>Vai trò</th>
              <th>Ngày tạo</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan="7" className="no-data">
                  Không tìm thấy người dùng nào
                </td>
              </tr>
            ) : (
              filteredUsers.map(user => {
                const roleInfo = getRoleInfo(user.role);
                return (
                  <tr key={user.id}>
                    <td>{user.id}</td>
                    <td>
                      <div className="user-cell">
                        <div className="user-avatar-small" style={{ backgroundColor: roleInfo.color }}>
                          {user.fullName?.charAt(0).toUpperCase()}
                        </div>
                        <span>{user.fullName}</span>
                      </div>
                    </td>
                    <td>{user.email}</td>
                    <td>{user.phone || user.phoneNumber || '-'}</td>
                    <td>
                      <div className="role-badge" style={{ backgroundColor: `${roleInfo.color}15`, color: roleInfo.color }}>
                        {roleInfo.icon} {roleInfo.label}
                      </div>
                    </td>
                    <td>{new Date(user.createdAt).toLocaleDateString('vi-VN')}</td>
                    <td>
                      <div className="action-buttons">
                        <select
                          value={user.role}
                          onChange={(e) => handleUpdateRole(user.id, e.target.value)}
                          className="role-select"
                        >
                          {roles.map(role => (
                            <option key={role.value} value={role.value}>
                              {role.icon} {role.label}
                            </option>
                          ))}
                        </select>
                        <button
                          className="btn-delete"
                          onClick={() => handleDeleteUser(user.id)}
                          title="Xóa người dùng"
                        >
                          <Icon name="trash" size="1em" className="ic-inline" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add User Modal */}
      {showAddModal && (
        <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <ModalBrand />
            <div className="modal-header">
              <h2>Thêm người dùng mới</h2>
              <button type="button" className="modal-close btn-close-text" onClick={() => setShowAddModal(false)} aria-label="Đóng">
                Đóng
              </button>
            </div>
            <form onSubmit={handleAddUser} className="add-user-form" autoComplete="off">
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="nu-fullname">Họ và tên *</label>
                  <input
                    id="nu-fullname"
                    type="text"
                    value={newUser.fullName}
                    onChange={(e) => updateField('fullName', e.target.value)}
                    required
                    placeholder="Nhập họ và tên"
                    autoComplete="off"
                  />
                  {addErrors.fullName && <small className="field-error">{addErrors.fullName}</small>}
                </div>
                <div className="form-group">
                  <label htmlFor="nu-email">Email *</label>
                  <input
                    id="nu-email"
                    type="email"
                    name="new-user-email"
                    value={newUser.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    required
                    placeholder="example@email.com"
                    autoComplete="off"
                  />
                  {addErrors.email && <small className="field-error">{addErrors.email}</small>}
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="nu-password">Mật khẩu *</label>
                  <input
                    id="nu-password"
                    type="password"
                    name="new-user-password"
                    value={newUser.password}
                    onChange={(e) => updateField('password', e.target.value)}
                    required
                    placeholder="8+ ký tự, có chữ hoa, chữ thường và số"
                    minLength="8"
                    autoComplete="new-password"
                  />
                  {addErrors.password && <small className="field-error">{addErrors.password}</small>}
                </div>
                <div className="form-group">
                  <label htmlFor="nu-phone">Số điện thoại *</label>
                  <input
                    id="nu-phone"
                    type="tel"
                    inputMode="numeric"
                    value={newUser.phone}
                    onChange={(e) => updateField('phone', e.target.value.replace(/[^\d+]/g, ''))}
                    required
                    placeholder="10 số, VD: 0912345678"
                    maxLength="12"
                    autoComplete="off"
                  />
                  {addErrors.phone && <small className="field-error">{addErrors.phone}</small>}
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="nu-role">Vai trò *</label>
                  <select
                    id="nu-role"
                    value={newUser.role}
                    onChange={(e) => updateField('role', e.target.value)}
                    required
                  >
                    {roles.map(role => (
                      <option key={role.value} value={role.value}>
                        {role.icon} {role.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Giới tính</label>
                  <select
                    value={newUser.gender}
                    onChange={(e) => updateField('gender', e.target.value)}
                  >
                    <option value="male">Nam</option>
                    <option value="female">Nữ</option>
                    <option value="other">Khác</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="nu-dob">Ngày sinh{newUser.role === 'patient' ? ' *' : ''}</label>
                <input
                  id="nu-dob"
                  type="date"
                  value={newUser.dateOfBirth}
                  onChange={(e) => updateField('dateOfBirth', e.target.value)}
                  required={newUser.role === 'patient'}
                  max={new Date().toISOString().slice(0, 10)}
                />
                {addErrors.dateOfBirth && <small className="field-error">{addErrors.dateOfBirth}</small>}
              </div>

              {addErrors.role && <div className="field-error">{addErrors.role}</div>}
              {newUser.role !== 'patient' && (
                <p className="add-user-hint">
                  Tài khoản nhân viên dùng được ngay, không cần xác minh email.
                  {newUser.role === 'doctor' && ' Sau khi tạo, vào mục Bác sĩ để gán chuyên khoa.'}
                </p>
              )}

              <div className="modal-footer">
                <button type="button" className="btn-cancel" onClick={() => setShowAddModal(false)}>
                  Hủy
                </button>
                <button type="submit" className="btn-submit" disabled={adding}>
                  {adding ? 'Đang tạo…' : 'Thêm người dùng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserManagement;
